import {
  Color3,
  DynamicTexture,
  Matrix,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Quaternion,
  Scene,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import type {
  DismembermentController,
  ModelWorldBounds,
  SeverableZoneId,
  SeverExecutionResult,
} from './dismembermentEngine';
import type { OrganPhysicsController } from './organPhysics';
import type { BloodSimulationSystem } from './scene/bloodSystem';
import type { SlashSimulationResult } from './scene/slashEngine';
import type { StabSimulationResult } from './scene/stabEngine';
import type { ShotReport, SimulatorMode } from './types';

// ============================================================================
// Constants & Strict 60fps Mobile Budget Caps
// ============================================================================

const BAKE_STEPS = 84; // 84 fixed substeps @ 60Hz = 1.40s full spill/tumble/coil motion
const BAKE_DT = 1 / 60;
const GRAVITY_Y = -9.81;
const VERLET_ITERATIONS = 3;
const RIGID_RESTITUTION = 0.18;

const MAX_BOWEL_OMENTUM_LOOPS = 4;
const MAX_TENDON_STRANDS = 6;
const MAX_RIGID_CHUNKS = 12;

const DEFAULT_SEVER_SLASH_START_T = 0.50;
const DEFAULT_FIREARM_START_T = 0.50;
const DEFAULT_STAB_WITHDRAW_START_T = 0.72;

const LIVE_SPILL_DURATION_SEC = 1.25;
const MANUAL_WITHDRAW_DURATION_SEC = 0.70;

const BOWEL_NODES_BISECTION = 15;
const BOWEL_NODES_EVISCERATION = 14;
const OMENTUM_NODES = 7;
const TENDON_NODES = 6;
const ARTERIAL_ARC_NODES = 10;

// Thai forensic findings (deduplicated into CumulativeTraumaAnalyzer)
const FINDING_TORSO_BISECTION_TH =
  'ลำตัวขาดครึ่งท่อนร่วมกับภาวะไส้ทะลักและอวัยวะในช่องท้องหลุดออกนอกร่างกาย (Complete Torso Bisection with Evisceration)';
const FINDING_ABDOMINAL_SLASH_EVISCERATION_TH =
  'ภาวะลำไส้ทะลักออกนอกผนังหน้าท้องจากแผลฟันลึก (Traumatic Bowel Evisceration)';
const FINDING_STAB_OMENTUM_TH =
  'พบเยื่อแขวนไขมันช่องท้อง (Omentum) ปลิ้นออกทางปากแผลหลังชักใบมีดออก (Omental Protrusion Post-Withdrawal)';
const FINDING_GUNSHOT_ABDOMEN_EXIT_TH =
  'พบชิ้นเนื้อเยื่อช่องท้องและเยื่อบุลำไส้ฉีกกระเด็นออกทางแผลทางออกพลังงานสูง (High-Velocity Abdominal Exit Tissue Ejection)';
const FINDING_CHEST_SLASH_RIB_LUNG_TH =
  'พบปลายกระดูกซี่โครงหักโผล่ในปากแผลร่วมกับเนื้อปอดเปิดเผยต่ออากาศภายนอก (Open Chest Wound with Rib Fracture & Exposed Lung)';
const FINDING_LIMB_SEVER_STUMP_TH =
  'พบหน้าตัดแกนกระดูกและเส้นเอ็น/หลอดเลือดฉีกขาดห้อยบริเวณตอแขนขา (Exposed Limb Bone Stump & Avulsed Tendons)';
const FINDING_NECK_TRACHEA_CAROTID_TH =
  'พบวงแหวนกระดูกอ่อนหลอดลมและหลอดอาหารฉีกขาดร่วมกับเลือดแดงพุ่งเป็นเส้นโค้ง (Tracheal Cartilage & Carotid Arterial Spray)';
const FINDING_CRANIAL_BRAIN_EJECTION_TH =
  'พบเศษกระดูกกะโหลกและเนื้อสมองกระเด็นออกตามแนวแรงกระแทกพลังงานสูง (Cranial Bone & Brain Parenchyma Ejection)';

// ============================================================================
// Public Options & Types
// ============================================================================

export interface VisceralPhysicsOptions {
  readonly scene: Scene;
  readonly subjectRig: TransformNode | null;
  readonly dismembermentController: DismembermentController | null;
  readonly organPhysics: OrganPhysicsController | null;
  readonly bloodSystem: BloodSimulationSystem | null;
  readonly floorY?: number;
  readonly characterBounds?: ModelWorldBounds | null;
}

export interface VisceralDismembermentTrigger {
  readonly woundId: string;
  readonly severResult: SeverExecutionResult;
  readonly slashResult: SlashSimulationResult;
}

export interface VisceralSlashTrigger {
  readonly woundId: string;
  readonly result: SlashSimulationResult;
  readonly wrappedContourPoints?: readonly Vector3[];
  readonly wrappedContourNormals?: readonly Vector3[];
}

export interface VisceralStabTrigger {
  readonly woundId: string;
  readonly result: StabSimulationResult;
  readonly isEmbedded: boolean;
}

// ============================================================================
// Internal Data Structures (Zero-Alloc Runtime Playback)
// ============================================================================

interface AnalyticCapsule {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  radius: number;
}

type VerletCategory = 'bowel_omentum' | 'tendon';

interface BakedVerletChain {
  readonly id: string;
  readonly category: VerletCategory;
  readonly nodeCount: number;
  readonly baseRadius: number;
  readonly radiusFn: (index: number, distance: number) => number;
  readonly frames: Float32Array; // length = (BAKE_STEPS + 1) * nodeCount * 3
  readonly pathScratch: Vector3[];
  readonly mesh: Mesh;
  readonly tubeUpdateOpts: {
    path: Vector3[];
    radius: number;
    radiusFunction: (index: number, distance: number) => number;
    instance: Mesh;
  };
  readonly anchorWorldY: number;
  readonly isAbdominalEvisceration: boolean;
  lastAppliedU: number;
  disposed: boolean;
}

interface BakedRigidBody {
  readonly id: string;
  readonly mesh: Mesh;
  readonly posFrames: Float32Array; // length = (BAKE_STEPS + 1) * 3
  readonly quatFrames: Float32Array; // length = (BAKE_STEPS + 1) * 4
  readonly impactProgress: number; // normalized [0..1] first floor hit time
  readonly floorStain: Mesh | null;
  lastAppliedU: number;
  disposed: boolean;
}

interface BakedArterialArc {
  readonly nodeCount: number;
  readonly frames: Float32Array; // length = (BAKE_STEPS + 1) * nodeCount * 3
  readonly pathScratch: Vector3[];
  readonly mesh: Mesh;
  readonly tubeUpdateOpts: {
    path: Vector3[];
    radius: number;
    instance: Mesh;
  };
  lastAppliedU: number;
  disposed: boolean;
}

interface StaticPropEntry {
  readonly mesh: Mesh;
  readonly baseScaling: Vector3;
  readonly pulseWithLung: boolean;
  readonly revealMinU: number;
  readonly anchorWorldY: number;
  disposed: boolean;
}

interface VisceralGroup {
  readonly id: string;
  readonly sourceMode: SimulatorMode;
  readonly startT: number;
  readonly isTorsoBisection: boolean;
  readonly isAbdominalEvisceration: boolean;
  readonly verletChains: BakedVerletChain[];
  readonly rigidBodies: BakedRigidBody[];
  readonly arterialArcs: BakedArterialArc[];
  readonly staticProps: StaticPropEntry[];
  autoPlay: boolean;
  autoPlayElapsed: number;
  autoPlayDuration: number;
  autoPlayDelay: number;
  currentU: number;
  visible: boolean;
  committed: boolean;
  disposed: boolean;
}

interface PendingAbdominalStab {
  readonly woundId: string;
  readonly entryPoint: Vector3;
  readonly entryNormal: Vector3;
  readonly depthCm: number;
  spawned: boolean;
}

interface MaterialCache {
  readonly matIntestine: PBRMaterial;
  readonly matVisceralOrgan: PBRMaterial;
  readonly matOmentum: PBRMaterial;
  readonly matBoneCartilage: PBRMaterial;
  readonly matTendonVessel: PBRMaterial;
  readonly matLungLobe: PBRMaterial;
  readonly matBrainTissue: PBRMaterial;
  readonly matArterialArc: PBRMaterial;
  readonly matFallbackStain: PBRMaterial;
  readonly textures: DynamicTexture[];
}

// ============================================================================
// Deterministic Math & Geometry Helpers (No Math.random)
// ============================================================================

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function detHash(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function detSigned(seed: number): number {
  return detHash(seed) * 2 - 1;
}

function buildOrthonormalBasis(
  normal: Vector3,
  outRight: Vector3,
  outForward: Vector3
): void {
  const refX = Math.abs(normal.y) > 0.88 ? 1 : 0;
  const refY = Math.abs(normal.y) > 0.88 ? 0 : 1;
  const refZ = 0;

  // outRight = normalize(cross(ref, normal))
  let rx = refY * normal.z - refZ * normal.y;
  let ry = refZ * normal.x - refX * normal.z;
  let rz = refX * normal.y - refY * normal.x;
  const rLen = Math.hypot(rx, ry, rz);
  if (rLen > 1e-6) {
    rx /= rLen;
    ry /= rLen;
    rz /= rLen;
  } else {
    rx = 1;
    ry = 0;
    rz = 0;
  }
  outRight.set(rx, ry, rz);

  // outForward = normalize(cross(normal, outRight))
  let fx = normal.y * rz - normal.z * ry;
  let fy = normal.z * rx - normal.x * rz;
  let fz = normal.x * ry - normal.y * rx;
  const fLen = Math.hypot(fx, fy, fz);
  if (fLen > 1e-6) {
    fx /= fLen;
    fy /= fLen;
    fz /= fLen;
  } else {
    fx = 0;
    fy = 0;
    fz = 1;
  }
  outForward.set(fx, fy, fz);
}

function pushPointOutOfCapsule(
  pos: Float32Array,
  idx3: number,
  nodeRadius: number,
  cap: AnalyticCapsule,
  fallbackDirX: number,
  fallbackDirZ: number
): boolean {
  const px = pos[idx3];
  const py = pos[idx3 + 1];
  const pz = pos[idx3 + 2];

  const abx = cap.bx - cap.ax;
  const aby = cap.by - cap.ay;
  const abz = cap.bz - cap.az;
  const abLenSq = abx * abx + aby * aby + abz * abz;

  let t = 0;
  if (abLenSq > 1e-8) {
    t = clamp(((px - cap.ax) * abx + (py - cap.ay) * aby + (pz - cap.az) * abz) / abLenSq, 0, 1);
  }
  const cx = cap.ax + abx * t;
  const cy = cap.ay + aby * t;
  const cz = cap.az + abz * t;

  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  const minDist = cap.radius + nodeRadius;
  const distSq = dx * dx + dy * dy + dz * dz;

  if (distSq >= minDist * minDist) return false;

  const dist = Math.sqrt(distSq);
  if (dist > 1e-5) {
    const push = (minDist - dist) / dist;
    pos[idx3] = px + dx * push;
    pos[idx3 + 1] = py + dy * push;
    pos[idx3 + 2] = pz + dz * push;
  } else {
    const fLen = Math.hypot(fallbackDirX, fallbackDirZ) || 1;
    pos[idx3] = cx + (fallbackDirX / fLen) * minDist;
    pos[idx3 + 1] = cy;
    pos[idx3 + 2] = cz + (fallbackDirZ / fLen) * minDist;
  }
  return true;
}

// ============================================================================
// Procedural Cached PBR + Clearcoat Material Factory (Created ONCE)
// ============================================================================

function createMaterialCache(scene: Scene): MaterialCache {
  const textures: DynamicTexture[] = [];

  // 1. Wet glistening pink-red segmented intestine (haustra ridges + clearcoat)
  const texIntestine = new DynamicTexture(
    'visceral_tex_intestine',
    { width: 256, height: 256 },
    scene,
    true
  );
  textures.push(texIntestine);
  const ctxI = texIntestine.getContext();
  const gradI = ctxI.createLinearGradient(0, 0, 0, 256);
  gradI.addColorStop(0, '#b54149');
  gradI.addColorStop(0.5, '#cf6269');
  gradI.addColorStop(1, '#9d2d36');
  ctxI.fillStyle = gradI;
  ctxI.fillRect(0, 0, 256, 256);

  // Rhythmic haustra / plica transverse segmentation bands
  const bands = 16;
  const bandW = 256 / bands;
  for (let b = 0; b < bands; b++) {
    const x0 = b * bandW;
    const ridgeGrad = ctxI.createLinearGradient(x0, 0, x0 + bandW, 0);
    ridgeGrad.addColorStop(0.0, 'rgba(84, 14, 22, 0.55)');
    ridgeGrad.addColorStop(0.28, 'rgba(228, 138, 142, 0.36)');
    ridgeGrad.addColorStop(0.55, 'rgba(242, 168, 172, 0.42)');
    ridgeGrad.addColorStop(0.84, 'rgba(130, 32, 42, 0.25)');
    ridgeGrad.addColorStop(1.0, 'rgba(72, 12, 18, 0.58)');
    ctxI.fillStyle = ridgeGrad;
    ctxI.fillRect(x0, 0, bandW, 256);
  }
  // Fine branching dark crimson mesenteric capillaries
  ctxI.strokeStyle = 'rgba(110, 12, 18, 0.42)';
  ctxI.lineWidth = 1.4;
  for (let v = 0; v < 28; v++) {
    const sx = detHash(v * 3.1) * 256;
    const sy = detHash(v * 5.7) * 256;
    ctxI.beginPath();
    ctxI.moveTo(sx, sy);
    ctxI.quadraticCurveTo(
      sx + detSigned(v * 7.3) * 24,
      sy + detSigned(v * 9.1) * 28,
      sx + detSigned(v * 11.9) * 42,
      sy + detSigned(v * 13.7) * 44
    );
    ctxI.stroke();
  }
  texIntestine.update();
  texIntestine.uScale = 3.5;
  texIntestine.vScale = 1.0;

  const matIntestine = new PBRMaterial('visceral_mat_intestine', scene);
  matIntestine.albedoTexture = texIntestine;
  matIntestine.albedoColor = new Color3(0.95, 0.78, 0.78);
  matIntestine.emissiveColor = new Color3(0.055, 0.012, 0.014);
  matIntestine.metallic = 0.04;
  matIntestine.roughness = 0.20;
  matIntestine.backFaceCulling = false;
  matIntestine.clearCoat.isEnabled = true;
  matIntestine.clearCoat.intensity = 0.94;
  matIntestine.clearCoat.roughness = 0.07;
  matIntestine.clearCoat.indexOfRefraction = 1.48;

  // 2. Glossy dark reddish-brown visceral organs (stomach / liver / spleen)
  const texOrgan = new DynamicTexture(
    'visceral_tex_organ',
    { width: 128, height: 128 },
    scene,
    true
  );
  textures.push(texOrgan);
  const ctxO = texOrgan.getContext();
  ctxO.fillStyle = '#5c171c';
  ctxO.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 42; i++) {
    const cx = detHash(i * 4.3 + 10) * 128;
    const cy = detHash(i * 6.1 + 20) * 128;
    const r = 8 + detHash(i * 8.9) * 20;
    const g = ctxO.createRadialGradient(cx, cy, 1, cx, cy, r);
    const bright = i % 3 === 0;
    g.addColorStop(0, bright ? 'rgba(136, 38, 42, 0.44)' : 'rgba(54, 10, 14, 0.45)');
    g.addColorStop(1, 'rgba(92, 23, 28, 0)');
    ctxO.fillStyle = g;
    ctxO.beginPath();
    ctxO.arc(cx, cy, r, 0, Math.PI * 2);
    ctxO.fill();
  }
  texOrgan.update();

  const matVisceralOrgan = new PBRMaterial('visceral_mat_organ', scene);
  matVisceralOrgan.albedoTexture = texOrgan;
  matVisceralOrgan.albedoColor = new Color3(0.92, 0.80, 0.80);
  matVisceralOrgan.emissiveColor = new Color3(0.04, 0.008, 0.009);
  matVisceralOrgan.metallic = 0.05;
  matVisceralOrgan.roughness = 0.19;
  matVisceralOrgan.clearCoat.isEnabled = true;
  matVisceralOrgan.clearCoat.intensity = 0.96;
  matVisceralOrgan.clearCoat.roughness = 0.06;
  matVisceralOrgan.clearCoat.indexOfRefraction = 1.5;

  // 3. Translucent pale-yellow bloody omentum / fatty mesentery
  const texOmentum = new DynamicTexture(
    'visceral_tex_omentum',
    { width: 128, height: 128 },
    scene,
    true
  );
  textures.push(texOmentum);
  const ctxM = texOmentum.getContext();
  ctxM.fillStyle = '#dec47b';
  ctxM.fillRect(0, 0, 128, 128);
  // Lobulated adipose globules
  for (let i = 0; i < 48; i++) {
    const cx = detHash(i * 3.7 + 50) * 128;
    const cy = detHash(i * 5.9 + 60) * 128;
    const r = 5 + detHash(i * 9.3) * 11;
    ctxM.fillStyle = i % 2 === 0 ? 'rgba(244, 224, 152, 0.65)' : 'rgba(204, 168, 92, 0.45)';
    ctxM.beginPath();
    ctxM.arc(cx, cy, r, 0, Math.PI * 2);
    ctxM.fill();
  }
  // Bloody vascular smears across the omentum
  for (let i = 0; i < 18; i++) {
    const cx = detHash(i * 11.3 + 80) * 128;
    const cy = detHash(i * 13.1 + 90) * 128;
    const r = 6 + detHash(i * 15.7) * 16;
    const g = ctxM.createRadialGradient(cx, cy, 1, cx, cy, r);
    g.addColorStop(0, 'rgba(138, 18, 24, 0.72)');
    g.addColorStop(1, 'rgba(138, 18, 24, 0)');
    ctxM.fillStyle = g;
    ctxM.beginPath();
    ctxM.arc(cx, cy, r, 0, Math.PI * 2);
    ctxM.fill();
  }
  texOmentum.update();

  const matOmentum = new PBRMaterial('visceral_mat_omentum', scene);
  matOmentum.albedoTexture = texOmentum;
  matOmentum.albedoColor = new Color3(0.98, 0.93, 0.80);
  matOmentum.emissiveColor = new Color3(0.04, 0.028, 0.012);
  matOmentum.alpha = 0.91;
  matOmentum.metallic = 0.02;
  matOmentum.roughness = 0.26;
  matOmentum.backFaceCulling = false;
  matOmentum.clearCoat.isEnabled = true;
  matOmentum.clearCoat.intensity = 0.80;
  matOmentum.clearCoat.roughness = 0.12;

  // 4. Pale off-white bone & tracheal cartilage rings
  const texBone = new DynamicTexture(
    'visceral_tex_bone_cartilage',
    { width: 128, height: 128 },
    scene,
    true
  );
  textures.push(texBone);
  const ctxB = texBone.getContext();
  ctxB.fillStyle = '#e9e2d2';
  ctxB.fillRect(0, 0, 128, 128);
  // Subtle periosteal/cartilage striation + bloody margin hint
  for (let y = 0; y < 128; y += 8) {
    ctxB.fillStyle = y % 16 === 0 ? 'rgba(195, 184, 164, 0.35)' : 'rgba(252, 248, 238, 0.30)';
    ctxB.fillRect(0, y, 128, 4);
  }
  const bGrad = ctxB.createLinearGradient(0, 0, 0, 128);
  bGrad.addColorStop(0, 'rgba(155, 30, 34, 0.32)');
  bGrad.addColorStop(0.24, 'rgba(155, 30, 34, 0)');
  bGrad.addColorStop(0.76, 'rgba(155, 30, 34, 0)');
  bGrad.addColorStop(1, 'rgba(140, 24, 28, 0.38)');
  ctxB.fillStyle = bGrad;
  ctxB.fillRect(0, 0, 128, 128);
  texBone.update();

  const matBoneCartilage = new PBRMaterial('visceral_mat_bone_cartilage', scene);
  matBoneCartilage.albedoTexture = texBone;
  matBoneCartilage.albedoColor = new Color3(0.96, 0.94, 0.89);
  matBoneCartilage.emissiveColor = new Color3(0.03, 0.025, 0.022);
  matBoneCartilage.metallic = 0.02;
  matBoneCartilage.roughness = 0.40;
  matBoneCartilage.clearCoat.isEnabled = true;
  matBoneCartilage.clearCoat.intensity = 0.42;
  matBoneCartilage.clearCoat.roughness = 0.24;

  // 5. Dark crimson tendon / vessel strands
  const matTendonVessel = new PBRMaterial('visceral_mat_tendon_vessel', scene);
  matTendonVessel.albedoColor = new Color3(0.36, 0.045, 0.06);
  matTendonVessel.emissiveColor = new Color3(0.045, 0.006, 0.008);
  matTendonVessel.metallic = 0.05;
  matTendonVessel.roughness = 0.22;
  matTendonVessel.backFaceCulling = false;
  matTendonVessel.clearCoat.isEnabled = true;
  matTendonVessel.clearCoat.intensity = 0.88;
  matTendonVessel.clearCoat.roughness = 0.09;

  // 6. Glossy crimson lung lobe (Case 5 chest slash)
  const matLungLobe = new PBRMaterial('visceral_mat_lung_lobe', scene);
  matLungLobe.albedoColor = new Color3(0.64, 0.14, 0.18);
  matLungLobe.emissiveColor = new Color3(0.06, 0.012, 0.015);
  matLungLobe.metallic = 0.04;
  matLungLobe.roughness = 0.22;
  matLungLobe.clearCoat.isEnabled = true;
  matLungLobe.clearCoat.intensity = 0.92;
  matLungLobe.clearCoat.roughness = 0.08;

  // 7. Pale pinkish-grey bloody brain parenchyma (Case 8 cranial exit/slash)
  const matBrainTissue = new PBRMaterial('visceral_mat_brain_tissue', scene);
  matBrainTissue.albedoColor = new Color3(0.76, 0.54, 0.53);
  matBrainTissue.emissiveColor = new Color3(0.05, 0.018, 0.018);
  matBrainTissue.metallic = 0.03;
  matBrainTissue.roughness = 0.25;
  matBrainTissue.clearCoat.isEnabled = true;
  matBrainTissue.clearCoat.intensity = 0.85;
  matBrainTissue.clearCoat.roughness = 0.11;

  // 8. Bright crimson arterial spray arc (Case 7 neck)
  const matArterialArc = new PBRMaterial('visceral_mat_arterial_arc', scene);
  matArterialArc.albedoColor = new Color3(0.66, 0.035, 0.045);
  matArterialArc.emissiveColor = new Color3(0.14, 0.01, 0.012);
  matArterialArc.alpha = 0.85;
  matArterialArc.metallic = 0.04;
  matArterialArc.roughness = 0.12;
  matArterialArc.backFaceCulling = false;
  matArterialArc.clearCoat.isEnabled = true;
  matArterialArc.clearCoat.intensity = 0.95;
  matArterialArc.clearCoat.roughness = 0.05;

  // 9. Fallback floor stain material (only used if bloodSystem is null)
  const matFallbackStain = new PBRMaterial('visceral_mat_fallback_stain', scene);
  matFallbackStain.albedoColor = new Color3(0.32, 0.02, 0.025);
  matFallbackStain.emissiveColor = new Color3(0.03, 0.002, 0.002);
  matFallbackStain.alpha = 0.88;
  matFallbackStain.metallic = 0.06;
  matFallbackStain.roughness = 0.12;
  matFallbackStain.clearCoat.isEnabled = true;
  matFallbackStain.clearCoat.intensity = 0.95;
  matFallbackStain.clearCoat.roughness = 0.05;

  return {
    matIntestine,
    matVisceralOrgan,
    matOmentum,
    matBoneCartilage,
    matTendonVessel,
    matLungLobe,
    matBrainTissue,
    matArterialArc,
    matFallbackStain,
    textures,
  };
}

// ============================================================================
// Standalone Hybrid Visceral & Tissue Physics Engine
// ============================================================================

export class VisceralPhysicsEngine {
  private readonly scene: Scene;
  private readonly subjectRig: TransformNode | null;
  private readonly dismembermentController: DismembermentController | null;
  private readonly organPhysics: OrganPhysicsController | null;
  private readonly bloodSystem: BloodSimulationSystem | null;
  private readonly floorY: number;

  private readonly worldRoot: TransformNode;
  private readonly bodyRoot: TransformNode;
  private readonly mats: MaterialCache;

  private characterBounds: ModelWorldBounds;
  private pelvisCapsules: AnalyticCapsule[] = [];
  private torsoCapsule: AnalyticCapsule | null = null;

  private readonly groups: VisceralGroup[] = [];
  private latestGroup: VisceralGroup | null = null;
  private readonly activeBowelLoops: BakedVerletChain[] = [];
  private readonly activeTendonStrands: BakedVerletChain[] = [];
  private readonly activeRigidBodies: BakedRigidBody[] = [];

  private readonly pendingAbdominalStabs = new Map<string, PendingAbdominalStab>();
  private readonly forensicFindings = new Set<string>();

  private torsoBisectionCommitted = false;
  private uidCounter = 0;
  private stainStaggerCounter = 0;
  private disposed = false;

  // Pre-allocated scratch math objects (ZERO allocations during update/onScrub)
  private readonly scratchQuatA = new Quaternion();
  private readonly scratchQuatB = new Quaternion();
  private readonly scratchQuatOut = new Quaternion();
  private readonly scratchRight = new Vector3();
  private readonly scratchForward = new Vector3();
  private readonly scratchInvRigMat = new Matrix();
  private readonly scratchRotMat = new Matrix();
  private readonly scratchLocalPos = new Vector3();
  private readonly scratchLocalNormal = new Vector3();
  private readonly scratchLocalRight = new Vector3();
  private readonly scratchLocalForward = new Vector3();
  private readonly scratchWorldVec = new Vector3();

  constructor(options: VisceralPhysicsOptions) {
    this.scene = options.scene;
    this.subjectRig = options.subjectRig;
    this.dismembermentController = options.dismembermentController;
    this.organPhysics = options.organPhysics;
    this.bloodSystem = options.bloodSystem;
    this.floorY = options.floorY ?? 0;

    this.worldRoot = new TransformNode('visceral_world_root', this.scene);
    this.bodyRoot = new TransformNode('visceral_body_root', this.scene);
    if (this.subjectRig) {
      this.bodyRoot.parent = this.subjectRig;
    }

    this.mats = createMaterialCache(this.scene);

    this.characterBounds = options.characterBounds
      ? {
          min: options.characterBounds.min.clone(),
          max: options.characterBounds.max.clone(),
        }
      : {
          min: new Vector3(-0.24, 0, -0.14),
          max: new Vector3(0.24, 1.62, 0.14),
        };
    this.rebuildAnalyticCapsules();
  }

  /** Updates pelvis/thigh/torso analytic collision capsules when the character model swaps. */
  public setCharacterBounds(bounds: ModelWorldBounds): void {
    this.characterBounds = {
      min: bounds.min.clone(),
      max: bounds.max.clone(),
    };
    this.rebuildAnalyticCapsules();
  }

  /** Returns deduplicated Thai forensic findings generated by active visceral trauma events. */
  public getForensicFindingsTh(): readonly string[] {
    return Array.from(this.forensicFindings);
  }

  // ==========================================================================
  // Analytic Pelvis / Thigh / Torso Capsules (Computed from Character Bounds)
  // ==========================================================================

  private rebuildAnalyticCapsules(): void {
    const minY = this.characterBounds.min.y;
    const height = Math.max(0.8, this.characterBounds.max.y - minY);
    const width = Math.max(0.24, this.characterBounds.max.x - this.characterBounds.min.x);
    const depth = Math.max(0.14, this.characterBounds.max.z - this.characterBounds.min.z);
    const cx = (this.characterBounds.min.x + this.characterBounds.max.x) * 0.5;
    const cz = (this.characterBounds.min.z + this.characterBounds.max.z) * 0.5;
    const scale = height / 1.62;

    const pelvisRadius = clamp(Math.min(width * 0.21, depth * 0.44), 0.068 * scale, 0.125 * scale);
    const thighOffset = clamp(width * 0.135, 0.065 * scale, 0.105 * scale);
    const thighRadius = clamp(pelvisRadius * 0.60, 0.048 * scale, 0.075 * scale);

    this.pelvisCapsules = [
      // Lower belly / pelvis core
      {
        ax: cx,
        ay: minY + height * 0.47,
        az: cz,
        bx: cx,
        by: minY + height * 0.58,
        bz: cz,
        radius: pelvisRadius,
      },
      // Left thigh
      {
        ax: cx - thighOffset,
        ay: minY + height * 0.49,
        az: cz,
        bx: cx - thighOffset * 0.94,
        by: minY + height * 0.25,
        bz: cz,
        radius: thighRadius,
      },
      // Right thigh
      {
        ax: cx + thighOffset,
        ay: minY + height * 0.49,
        az: cz,
        bx: cx + thighOffset * 0.94,
        by: minY + height * 0.25,
        bz: cz,
        radius: thighRadius,
      },
    ];

    // Upper abdominal/thoracic core (used for non-severing evisceration/omentum draping)
    this.torsoCapsule = {
      ax: cx,
      ay: minY + height * 0.55,
      az: cz,
      bx: cx,
      by: minY + height * 0.78,
      bz: cz,
      radius: pelvisRadius * 0.95,
    };
  }

  private getNormalizedHeight(worldY: number): number {
    const h = Math.max(0.5, this.characterBounds.max.y - this.characterBounds.min.y);
    return (worldY - this.characterBounds.min.y) / h;
  }

  private getHeightScale(): number {
    const h = Math.max(0.5, this.characterBounds.max.y - this.characterBounds.min.y);
    return h / 1.62;
  }

  // ==========================================================================
  // CRITICAL Interrupt Guard: Commit Previous Latest Group Before New Attack/Mode
  // ==========================================================================

  /**
   * Immediately snaps the previous latest visceral group to its final `u = 1.0` resting frame
   * (with all floor stains visible and torso bisection organ hiding locked in) so starting a new
   * attack or switching modes while Slow-Mo is paused at `t < 1.0` NEVER loses committed viscera.
   */
  public commitLatestToFinal(): void {
    if (this.disposed || !this.latestGroup) return;
    const g = this.latestGroup;
    if (!g.disposed) {
      g.autoPlay = false;
      g.committed = true;
      this.applyGroupAtU(g, 1.0, true);
      if (g.isTorsoBisection) {
        this.torsoBisectionCommitted = true;
        this.organPhysics?.setAbdominalOrgansHidden(true);
      }
    }
    this.latestGroup = null;
  }

  // ==========================================================================
  // Complete 8-Case Anatomical Trigger Matrix
  // ==========================================================================

  /**
   * Handles Cases 1 (torso_waist), 6 (limbs), and 7 (neck_head) dismemberments.
   * Always queries actual live stump position/normal from `dismembermentController`.
   */
  public handleDismemberment(trigger: VisceralDismembermentTrigger): void {
    if (this.disposed) return;
    this.commitLatestToFinal();

    const { severResult, slashResult } = trigger;
    const zone = severResult.zone;

    // Query live stump metadata from dismembermentEngine (NEVER hardcode stump height/side!)
    const liveStump = this.dismembermentController?.getStumpInfo(zone) ?? null;
    const stumpPos = (liveStump?.stumpWorldPosition ?? severResult.stumpWorldPosition).clone();
    const stumpNormal = (liveStump?.stumpOutwardNormal ?? severResult.stumpOutwardNormal)
      .clone()
      .normalize();
    const stumpCapMesh = liveStump?.stumpCapMesh ?? severResult.stumpCapMesh;
    const stumpRadius = this.measureStumpRadius(stumpCapMesh, zone);

    if (zone === 'torso_waist') {
      this.spawnTorsoBisection(stumpPos, stumpNormal, stumpRadius, slashResult.cutDir);
      return;
    }

    if (zone === 'neck_head') {
      this.spawnNeckSever(stumpPos, stumpNormal, stumpRadius, slashResult.cutDir);
      return;
    }

    // Case 6: Limb Severing (left_arm, right_arm, left_leg, right_leg)
    this.spawnLimbSever(zone, stumpPos, stumpNormal, stumpRadius);
  }

  /**
   * Handles Cases 2 (Deep Abdominal Slash > 4.5cm), 5 (Deep Chest Slash > 4.0cm),
   * 7 (Deep Neck Slash), and 8 (Deep Cranial Slash). Non-severing slashes only.
   */
  public handleSlash(trigger: VisceralSlashTrigger): void {
    if (this.disposed) return;
    this.commitLatestToFinal();

    const { result, wrappedContourPoints, wrappedContourNormals } = trigger;
    const pts =
      wrappedContourPoints && wrappedContourPoints.length >= 2
        ? wrappedContourPoints
        : result.arcPoints;
    const norms =
      wrappedContourNormals && wrappedContourNormals.length >= 2
        ? wrappedContourNormals
        : result.arcNormals;

    if (pts.length < 2) return;

    const midIdx = Math.floor(pts.length * 0.5);
    const midPt = pts[midIdx];
    const midNorm = (norms[midIdx] ?? new Vector3(0, 0, 1)).clone();
    if (midNorm.lengthSquared() < 1e-6) {
      midNorm.set(0, 0, 1);
    } else {
      midNorm.normalize();
    }

    const normY = this.getNormalizedHeight(midPt.y);
    const maxDepthCm = result.maxDepthCm;

    let hitAbdOrgan = false;
    let hitChestOrgan = false;
    let hitNeckStruct = false;
    let hitCranialStruct = false;

    for (let i = 0; i < result.report.damagedStructures.length; i++) {
      const s = result.report.damagedStructures[i];
      const lower = s.organName.toLowerCase();
      if (
        s.organId === 'stomach' ||
        s.organId === 'liver' ||
        s.organId === 'spleen' ||
        s.organId === 'smallIntestine' ||
        s.organId === 'largeIntestine' ||
        s.organId === 'kidneys'
      ) {
        hitAbdOrgan = true;
      } else if (
        s.organId === 'lungs' ||
        s.organId === 'heart' ||
        s.tissueClass === 'lung' ||
        lower.includes('rib') ||
        lower.includes('sternum')
      ) {
        hitChestOrgan = true;
      } else if (
        s.organId === 'esophagus' ||
        lower.includes('trachea') ||
        lower.includes('carotid') ||
        lower.includes('jugular') ||
        lower.includes('cervical')
      ) {
        hitNeckStruct = true;
      } else if (s.organId === 'brain' || lower.includes('skull') || lower.includes('crani')) {
        hitCranialStruct = true;
      }
    }

    // Case 8: Deep Cranial Slash
    if ((hitCranialStruct || normY >= 0.895) && maxDepthCm >= 2.2) {
      this.spawnCranialFragments(midPt, midNorm, result.cutDir, 'slash', DEFAULT_SEVER_SLASH_START_T);
      return;
    }

    // Case 7: Deep Neck Slash (NO intestines at the neck!)
    if ((hitNeckStruct || (normY >= 0.815 && normY < 0.895)) && maxDepthCm >= 2.4) {
      this.spawnDeepNeckSlash(midPt, midNorm, result.cutDir);
      return;
    }

    // Case 5: Deep Chest Slash (> 4.0 cm)
    if ((hitChestOrgan || (normY >= 0.655 && normY < 0.815)) && maxDepthCm > 4.0) {
      this.spawnDeepChestSlash(pts, norms, midIdx, midNorm, maxDepthCm);
      return;
    }

    // Case 2: Deep Abdominal Slash (> 4.5 cm)
    if ((hitAbdOrgan || (normY >= 0.46 && normY < 0.655)) && maxDepthCm > 4.5) {
      // Do not spawn floating abdominal evisceration if torso is already bisected
      if (this.torsoBisectionCommitted || this.dismembermentController?.isZoneSevered('torso_waist')) {
        return;
      }
      this.spawnAbdominalSlashEvisceration(pts, norms, midIdx);
    }
  }

  /**
   * Handles Case 3 (Deep Abdominal Stab — On Withdrawal ONLY).
   * While embedded (`isEmbedded === true`), spawns NOTHING and records wound for later manual withdraw.
   */
  public handleStabPuncture(trigger: VisceralStabTrigger): void {
    if (this.disposed) return;
    this.commitLatestToFinal();

    const { woundId, result, isEmbedded } = trigger;
    const entryPoint = result.entryPoint;
    const entryNormal = result.entryNormal;
    const depthCm = result.actualDepthCm;
    const normY = this.getNormalizedHeight(entryPoint.y);

    let hitAbdOrgan = false;
    for (let i = 0; i < result.report.penetratedStructures.length; i++) {
      const s = result.report.penetratedStructures[i];
      if (
        s.organId === 'stomach' ||
        s.organId === 'liver' ||
        s.organId === 'spleen' ||
        s.organId === 'smallIntestine' ||
        s.organId === 'largeIntestine' ||
        s.organId === 'kidneys'
      ) {
        hitAbdOrgan = true;
        break;
      }
    }

    const isDeepAbdominal =
      depthCm >= 4.0 &&
      (hitAbdOrgan || (normY >= 0.46 && normY <= 0.67)) &&
      !this.torsoBisectionCommitted &&
      !this.dismembermentController?.isZoneSevered('torso_waist');

    if (!isDeepAbdominal) return;

    if (isEmbedded) {
      // Embedded blade: spawn NOTHING until manual withdraw click!
      this.pendingAbdominalStabs.set(woundId, {
        woundId,
        entryPoint: entryPoint.clone(),
        entryNormal: entryNormal.clone().normalize(),
        depthCm,
        spawned: false,
      });
      return;
    }

    // Immediate withdraw (`keepEmbedded === false`): start at t = 0.72 matching blade pull-out
    this.spawnStabOmentumLoop(entryPoint, entryNormal, DEFAULT_STAB_WITHDRAW_START_T, 0.34, MANUAL_WITHDRAW_DURATION_SEC);
  }

  /**
   * Triggered when user clicks manual Withdraw on an embedded stab wound.
   * Plays baked `0 -> 1` omentum protrusion smoothly over `0.7s` in `update(dt)`.
   */
  public handleStabManualWithdraw(woundId: string): void {
    if (this.disposed) return;
    const pending = this.pendingAbdominalStabs.get(woundId);
    if (!pending || pending.spawned) return;
    if (this.torsoBisectionCommitted || this.dismembermentController?.isZoneSevered('torso_waist')) {
      this.pendingAbdominalStabs.delete(woundId);
      return;
    }

    pending.spawned = true;
    this.pendingAbdominalStabs.delete(woundId);
    this.commitLatestToFinal();
    this.spawnStabOmentumLoop(
      pending.entryPoint,
      pending.entryNormal,
      DEFAULT_STAB_WITHDRAW_START_T,
      0,
      MANUAL_WITHDRAW_DURATION_SEC
    );
  }

  /**
   * Handles Cases 4 (High-Velocity Abdominal Gunshot Exit) and 8 (High-Velocity Headshot Exit).
   */
  public handleFirearmShot(report: ShotReport): void {
    if (this.disposed) return;
    this.commitLatestToFinal();

    const impactVel = report.ballistics.impactVelocityMs;
    const impactEnergy = report.ballistics.impactEnergyJ;

    let selectedAbdomenProj: { exitPos: Vector3; exitNorm: Vector3; ratio: number } | null = null;
    let selectedHeadProj: { exitPos: Vector3; exitNorm: Vector3; ratio: number } | null = null;

    for (let i = 0; i < report.projectiles.length; i++) {
      const proj = report.projectiles[i];
      if (!proj.hitCharacter || !proj.isThroughAndThrough || !proj.exitPoint || !proj.exitNormal) {
        continue;
      }
      const exitPos = new Vector3(proj.exitPoint.x, proj.exitPoint.y, proj.exitPoint.z);
      const exitNorm = new Vector3(proj.exitNormal.x, proj.exitNormal.y, proj.exitNormal.z);
      if (exitNorm.lengthSquared() < 1e-6) {
        exitNorm.set(0, 0, -1);
      } else {
        exitNorm.normalize();
      }
      const normY = this.getNormalizedHeight(exitPos.y);

      let hitBrain = false;
      let hitAbdomen = false;
      for (let j = 0; j < proj.organHits.length; j++) {
        const oh = proj.organHits[j];
        if (oh.organId === 'brain') hitBrain = true;
        if (
          oh.organId === 'stomach' ||
          oh.organId === 'liver' ||
          oh.organId === 'spleen' ||
          oh.organId === 'smallIntestine' ||
          oh.organId === 'largeIntestine' ||
          oh.organId === 'kidneys'
        ) {
          hitAbdomen = true;
        }
      }

      const isHighVelOrLargeHead =
        impactVel >= 360 || impactEnergy >= 480 || proj.exitToEntryRatio >= 1.35;
      const isHighVelOrLargeAbd =
        impactVel >= 410 || impactEnergy >= 620 || proj.exitToEntryRatio >= 1.48;

      if (
        !selectedHeadProj &&
        isHighVelOrLargeHead &&
        (hitBrain || proj.fallbackZone === 'head_face' || normY >= 0.89)
      ) {
        selectedHeadProj = { exitPos, exitNorm, ratio: proj.exitToEntryRatio };
      } else if (
        !selectedAbdomenProj &&
        isHighVelOrLargeAbd &&
        (hitAbdomen ||
          proj.fallbackZone === 'abdomen_wall' ||
          proj.fallbackZone === 'pelvis_hip' ||
          (normY >= 0.45 && normY <= 0.67))
      ) {
        selectedAbdomenProj = { exitPos, exitNorm, ratio: proj.exitToEntryRatio };
      }
    }

    if (selectedHeadProj) {
      this.spawnCranialFragments(
        selectedHeadProj.exitPos,
        selectedHeadProj.exitNorm,
        selectedHeadProj.exitNorm,
        'firearm',
        DEFAULT_FIREARM_START_T
      );
      return;
    }

    if (selectedAbdomenProj) {
      this.spawnAbdominalGunshotExit(
        selectedAbdomenProj.exitPos,
        selectedAbdomenProj.exitNorm,
        selectedAbdomenProj.ratio
      );
    }
  }

  // ==========================================================================
  // Slow-Mo Scrubbing (`onScrub`) & Frame Update (`update`) — ZERO Allocations
  // ==========================================================================

  /**
   * Synchronizes the latest attack's pre-baked visceral timeline with Slow-Mo playback/scrubbing.
   * NEVER re-spawns or re-bakes meshes. Zero heap allocations per call.
   *
   * @param t Normalized timeline progress `[0..1]`
   * @param sourceMode Mode driving the scrubber (`firearm` | `stab` | `slash`)
   * @param isExplicitScrubOrPlaying True when user is actively scrubbing or replaying Slow-Mo
   */
  public onScrub(t: number, sourceMode: SimulatorMode, isExplicitScrubOrPlaying = true): void {
    if (this.disposed) return;
    const g = this.latestGroup;
    if (!g || g.disposed || g.committed || g.sourceMode !== sourceMode) return;

    const clampedT = clamp(Number.isFinite(t) ? t : 0, 0, 1);

    // Let live real-time spill/protrusion finish smoothly if the controller just emitted its idle t=1 snapshot
    if (g.autoPlay && clampedT >= 0.999 && !isExplicitScrubOrPlaying) {
      return;
    }

    // Any active scrub/replay/rewind cancels standalone auto-play and follows `t` deterministically
    g.autoPlay = false;

    if (clampedT < g.startT) {
      this.applyGroupAtU(g, 0, false);
      if (g.isTorsoBisection && !this.torsoBisectionCommitted) {
        // Restore internal abdominal organs when rewinding before torso bisection cut!
        this.organPhysics?.setAbdominalOrgansHidden(false);
      }
      return;
    }

    const denom = Math.max(0.01, 1 - g.startT);
    const u = clamp((clampedT - g.startT) / denom, 0, 1);
    this.applyGroupAtU(g, u, true);
    if (g.isTorsoBisection) {
      this.organPhysics?.setAbdominalOrgansHidden(true);
    }
  }

  /**
   * Advances standalone live animations (e.g., real-time spill, manual stab withdraw `0 -> 1` over `0.7s`)
   * and pulses revealed chest-slash lung lobes in sync with `organPhysics` respiration wave.
   * Once all animations rest at `u = 1.0` (and no chest lung lobe is active), idle CPU cost is 0%.
   */
  public update(dt: number): void {
    if (this.disposed) return;
    const clampedDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);

    // 1. Advance standalone live auto-play (if active on latest group)
    const g = this.latestGroup;
    if (g && !g.disposed && g.autoPlay) {
      if (g.autoPlayDelay > 0) {
        g.autoPlayDelay -= clampedDt;
      } else {
        g.autoPlayElapsed += clampedDt;
        const u = clamp(g.autoPlayElapsed / Math.max(0.05, g.autoPlayDuration), 0, 1);
        this.applyGroupAtU(g, u, true);
        if (g.isTorsoBisection) {
          this.organPhysics?.setAbdominalOrgansHidden(true);
        }
        if (u >= 1.0) {
          g.autoPlay = false;
        }
      }
    }

    // 2. Pulse revealed chest-slash lung lobe(s) with organPhysics respiration rate (zero alloc)
    const breathWave = this.organPhysics?.getRespirationWave() ?? 0;
    for (let gi = 0; gi < this.groups.length; gi++) {
      const grp = this.groups[gi];
      if (grp.disposed || !grp.visible) continue;
      for (let pi = 0; pi < grp.staticProps.length; pi++) {
        const prop = grp.staticProps[pi];
        if (prop.disposed || !prop.pulseWithLung || !prop.mesh.isVisible) continue;
        const expand = 1 + breathWave * 0.095;
        const expandZ = 1 + breathWave * 0.14;
        prop.mesh.scaling.set(
          prop.baseScaling.x * expand,
          prop.baseScaling.y * (1 + breathWave * 0.07),
          prop.baseScaling.z * expandZ
        );
      }
    }
  }

  // ==========================================================================
  // Pre-Baked Interpolation Applicator (ZERO Heap Allocations)
  // ==========================================================================

  private applyGroupAtU(group: VisceralGroup, u01: number, visible: boolean): void {
    const u = clamp(u01, 0, 1);
    group.currentU = u;
    group.visible = visible;

    const frameF = u * BAKE_STEPS;
    const k0 = Math.min(BAKE_STEPS, Math.floor(frameF));
    const k1 = Math.min(BAKE_STEPS, k0 + 1);
    const alpha = frameF - k0;

    // 1. Update Verlet chains in-place (constant path.length, updatable tube)
    for (let ci = 0; ci < group.verletChains.length; ci++) {
      const chain = group.verletChains[ci];
      if (chain.disposed || chain.mesh.isDisposed()) continue;
      chain.mesh.isVisible = visible;
      if (!visible) continue;
      if (Math.abs(u - chain.lastAppliedU) < 1e-5) continue;
      chain.lastAppliedU = u;

      const n = chain.nodeCount;
      const base0 = k0 * n * 3;
      const base1 = k1 * n * 3;
      const buf = chain.frames;

      for (let i = 0; i < n; i++) {
        const i0 = base0 + i * 3;
        const i1 = base1 + i * 3;
        chain.pathScratch[i].set(
          buf[i0] + (buf[i1] - buf[i0]) * alpha,
          buf[i0 + 1] + (buf[i1 + 1] - buf[i0 + 1]) * alpha,
          buf[i0 + 2] + (buf[i1 + 2] - buf[i0 + 2]) * alpha
        );
      }

      MeshBuilder.CreateTube(chain.mesh.name, chain.tubeUpdateOpts);
    }

    // 2. Update rigid-body organs / tissue chunks + floor stain timing
    for (let ri = 0; ri < group.rigidBodies.length; ri++) {
      const body = group.rigidBodies[ri];
      if (body.disposed || body.mesh.isDisposed()) continue;
      body.mesh.isVisible = visible;
      if (body.floorStain && !body.floorStain.isDisposed()) {
        body.floorStain.isVisible = visible && u >= body.impactProgress;
      }
      if (!visible) continue;
      if (Math.abs(u - body.lastAppliedU) < 1e-5) continue;
      body.lastAppliedU = u;

      const p0 = k0 * 3;
      const p1 = k1 * 3;
      const pb = body.posFrames;
      body.mesh.position.set(
        pb[p0] + (pb[p1] - pb[p0]) * alpha,
        pb[p0 + 1] + (pb[p1 + 1] - pb[p0 + 1]) * alpha,
        pb[p0 + 2] + (pb[p1 + 2] - pb[p0 + 2]) * alpha
      );

      const q0 = k0 * 4;
      const q1 = k1 * 4;
      const qb = body.quatFrames;
      this.scratchQuatA.set(qb[q0], qb[q0 + 1], qb[q0 + 2], qb[q0 + 3]);
      this.scratchQuatB.set(qb[q1], qb[q1 + 1], qb[q1 + 2], qb[q1 + 3]);
      Quaternion.SlerpToRef(this.scratchQuatA, this.scratchQuatB, alpha, this.scratchQuatOut);
      if (body.mesh.rotationQuaternion) {
        body.mesh.rotationQuaternion.copyFrom(this.scratchQuatOut);
      }
    }

    // 3. Update brief parabolic arterial spray arc(s) (Case 7 neck)
    for (let ai = 0; ai < group.arterialArcs.length; ai++) {
      const arc = group.arterialArcs[ai];
      if (arc.disposed || arc.mesh.isDisposed()) continue;
      const arcActive = visible && u > 0.01 && u < 0.94;
      arc.mesh.isVisible = arcActive;
      if (!arcActive) continue;

      // Smooth fade-in and fade-out envelope across u in (0.01..0.94)
      const fadeIn = clamp((u - 0.01) / 0.10, 0, 1);
      const fadeOut = clamp((0.94 - u) / 0.34, 0, 1);
      arc.mesh.visibility = fadeIn * fadeOut;

      if (Math.abs(u - arc.lastAppliedU) < 1e-5) continue;
      arc.lastAppliedU = u;

      const n = arc.nodeCount;
      const base0 = k0 * n * 3;
      const base1 = k1 * n * 3;
      const buf = arc.frames;
      for (let i = 0; i < n; i++) {
        const i0 = base0 + i * 3;
        const i1 = base1 + i * 3;
        arc.pathScratch[i].set(
          buf[i0] + (buf[i1] - buf[i0]) * alpha,
          buf[i0 + 1] + (buf[i1 + 1] - buf[i0 + 1]) * alpha,
          buf[i0 + 2] + (buf[i1 + 2] - buf[i0 + 2]) * alpha
        );
      }
      MeshBuilder.CreateTube(arc.mesh.name, arc.tubeUpdateOpts);
    }

    // 4. Update static/pulsing recessed anatomy props (ribs, lung lobe, bone stub, trachea, mucosal rim)
    for (let si = 0; si < group.staticProps.length; si++) {
      const prop = group.staticProps[si];
      if (prop.disposed || prop.mesh.isDisposed()) continue;
      prop.mesh.isVisible = visible && u >= prop.revealMinU;
    }
  }

  // ==========================================================================
  // Case Implementations (1 through 8)
  // ==========================================================================

  /** Case 1: Torso Bisection (`torso_waist` severed) */
  private spawnTorsoBisection(
    stumpPos: Vector3,
    stumpNormal: Vector3,
    stumpRadius: number,
    cutDir: Vector3
  ): void {
    // Clean up any earlier abdominal slash evisceration / stab omentum & upper-body props above severed waist
    this.disposePriorAbdominalEvisceration(stumpPos.y);
    this.pendingAbdominalStabs.clear();

    const scale = this.getHeightScale();
    buildOrthonormalBasis(stumpNormal, this.scratchRight, this.scratchForward);
    // Ensure forward biases toward front (+Z) or slash direction so viscera spill visibly forward
    if (this.scratchForward.z < 0) {
      this.scratchForward.scaleInPlace(-1);
      this.scratchRight.scaleInPlace(-1);
    }

    const group = this.createGroup('slash', DEFAULT_SEVER_SLASH_START_T, true, false, LIVE_SPILL_DURATION_SEC);
    const rimR = clamp(stumpRadius * 0.62, 0.045 * scale, 0.095 * scale);

    // 3 Verlet intestine chains (15 nodes each) anchored to standing waist stump edge -> spill & coil on floorY
    const chainAngles = [-0.45, 0.08, 0.55];
    const chainLengths = [0.54 * scale, 0.64 * scale, 0.50 * scale];
    for (let c = 0; c < chainAngles.length; c++) {
      const ang = chainAngles[c];
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);

      const dirX = this.scratchForward.x * cosA + this.scratchRight.x * sinA;
      const dirY = this.scratchForward.y * cosA + this.scratchRight.y * sinA;
      const dirZ = this.scratchForward.z * cosA + this.scratchRight.z * sinA;

      const anchor = new Vector3(
        stumpPos.x + dirX * rimR,
        stumpPos.y - stumpNormal.y * 0.012 + dirY * rimR,
        stumpPos.z + dirZ * rimR
      );

      const spillVel = new Vector3(
        dirX * (0.72 + c * 0.10) + cutDir.x * 0.22,
        0.18 + c * 0.05,
        dirZ * (0.72 + c * 0.10) + cutDir.z * 0.22
      );

      const tubeRadius = (0.0135 + (c === 1 ? 0.0022 : 0)) * scale;
      const chain = this.bakeVerletChain({
        category: 'bowel_omentum',
        nodeCount: BOWEL_NODES_BISECTION,
        startAnchor: anchor,
        endAnchor: null,
        totalLength: chainLengths[c],
        radius: tubeRadius,
        initialVelocity: spillVel,
        outwardNormal: new Vector3(dirX, 0.15, dirZ).normalize(),
        material: this.mats.matIntestine,
        haustraRidges: true,
        useTorsoCapsule: false,
        isAbdominalEvisceration: false,
        seed: 100 + c * 37,
      });
      group.verletChains.push(chain);
    }

    // 3 Rigid-body visceral organs (stomach, liver, spleen) tumbling from waist onto floorY
    const organSpecs: ReadonlyArray<{
      kind: 'stomach' | 'liver' | 'spleen';
      offsetRight: number;
      offsetFwd: number;
      velRight: number;
      velFwd: number;
      velUp: number;
      radius: number;
      stainRadius: number;
    }> = [
      {
        kind: 'liver',
        offsetRight: 0.048 * scale,
        offsetFwd: 0.035 * scale,
        velRight: 0.42,
        velFwd: 0.68,
        velUp: 0.35,
        radius: 0.044 * scale,
        stainRadius: 0.17 * scale,
      },
      {
        kind: 'stomach',
        offsetRight: -0.042 * scale,
        offsetFwd: 0.042 * scale,
        velRight: -0.34,
        velFwd: 0.82,
        velUp: 0.44,
        radius: 0.038 * scale,
        stainRadius: 0.15 * scale,
      },
      {
        kind: 'spleen',
        offsetRight: -0.068 * scale,
        offsetFwd: 0.015 * scale,
        velRight: -0.62,
        velFwd: 0.54,
        velUp: 0.28,
        radius: 0.028 * scale,
        stainRadius: 0.12 * scale,
      },
    ];

    for (let i = 0; i < organSpecs.length; i++) {
      const spec = organSpecs[i];
      const spawnPos = new Vector3(
        stumpPos.x + this.scratchRight.x * spec.offsetRight + this.scratchForward.x * spec.offsetFwd,
        stumpPos.y + stumpNormal.y * 0.018,
        stumpPos.z + this.scratchRight.z * spec.offsetRight + this.scratchForward.z * spec.offsetFwd
      );
      const vel = new Vector3(
        this.scratchRight.x * spec.velRight + this.scratchForward.x * spec.velFwd + cutDir.x * 0.28,
        spec.velUp,
        this.scratchRight.z * spec.velRight + this.scratchForward.z * spec.velFwd + cutDir.z * 0.28
      );
      const angVel = new Vector3(
        detSigned(210 + i * 19) * 5.2,
        detSigned(211 + i * 23) * 4.5,
        detSigned(212 + i * 29) * 5.6
      );
      const organMesh = this.createVisceralOrganMesh(spec.kind, scale);
      const rigid = this.bakeRigidBody({
        mesh: organMesh,
        startPos: spawnPos,
        initialVel: vel,
        initialAngVel: angVel,
        radius: spec.radius,
        stainRadius: spec.stainRadius,
        usePelvisPushOut: true,
      });
      group.rigidBodies.push(rigid);
    }

    // Hide duplicate static abdominal organs in organPhysics
    this.organPhysics?.setAbdominalOrgansHidden(true);
    this.forensicFindings.add(FINDING_TORSO_BISECTION_TH);
    this.activateNewLatestGroup(group);
  }

  /** Case 2: Deep Abdominal Slash (`> 4.5 cm`, non-severing) — Bowel Evisceration */
  private spawnAbdominalSlashEvisceration(
    pts: readonly Vector3[],
    norms: readonly Vector3[],
    midIdx: number
  ): void {
    const scale = this.getHeightScale();
    const group = this.createGroup('slash', DEFAULT_SEVER_SLASH_START_T, false, true, LIVE_SPILL_DURATION_SEC);

    const n = pts.length;
    const loopCount = n >= 5 ? 2 : 1;

    for (let l = 0; l < loopCount; l++) {
      const fracA = loopCount === 1 ? 0.28 : l === 0 ? 0.20 : 0.46;
      const fracB = loopCount === 1 ? 0.72 : l === 0 ? 0.56 : 0.82;
      const idxA = clamp(Math.floor((n - 1) * fracA), 0, n - 1);
      const idxB = clamp(Math.floor((n - 1) * fracB), 0, n - 1);

      const nA = (norms[idxA] ?? norms[midIdx] ?? new Vector3(0, 0, 1)).clone().normalize();
      const nB = (norms[idxB] ?? norms[midIdx] ?? new Vector3(0, 0, 1)).clone().normalize();
      const avgNorm = nA.add(nB).normalize();

      // Tuck both ends 6mm inside the slash wound margins so endpoints NEVER float outside the skin
      const startAnchor = pts[idxA].subtract(nA.scale(0.006 * scale));
      const endAnchor = pts[idxB].subtract(nB.scale(0.006 * scale));

      const spanDist = Vector3.Distance(startAnchor, endAnchor);
      const loopLength = Math.max(spanDist * 2.55, (0.24 + l * 0.05) * scale);

      const spillVel = new Vector3(
        avgNorm.x * (0.68 + l * 0.14),
        -0.12,
        avgNorm.z * (0.68 + l * 0.14)
      );

      const chain = this.bakeVerletChain({
        category: 'bowel_omentum',
        nodeCount: BOWEL_NODES_EVISCERATION,
        startAnchor,
        endAnchor,
        totalLength: loopLength,
        radius: (0.0128 + l * 0.0014) * scale,
        initialVelocity: spillVel,
        outwardNormal: avgNorm,
        material: this.mats.matIntestine,
        haustraRidges: true,
        useTorsoCapsule: true,
        isAbdominalEvisceration: true,
        seed: 310 + l * 41,
      });
      group.verletChains.push(chain);
    }

    this.forensicFindings.add(FINDING_ABDOMINAL_SLASH_EVISCERATION_TH);
    this.activateNewLatestGroup(group);
  }

  /** Case 3: Deep Abdominal Stab (On Withdrawal ONLY) — Pale-yellow bloody Omentum loop */
  private spawnStabOmentumLoop(
    entryPoint: Vector3,
    entryNormal: Vector3,
    startT: number,
    autoPlayDelay: number,
    autoPlayDuration: number
  ): void {
    const scale = this.getHeightScale();
    const outNorm = entryNormal.clone();
    if (outNorm.lengthSquared() < 1e-6) outNorm.set(0, 0, 1);
    else outNorm.normalize();

    buildOrthonormalBasis(outNorm, this.scratchRight, this.scratchForward);
    const halfMargin = 0.0085 * scale;
    const startAnchor = entryPoint
      .subtract(outNorm.scale(0.005 * scale))
      .subtract(this.scratchRight.scale(halfMargin));
    const endAnchor = entryPoint
      .subtract(outNorm.scale(0.005 * scale))
      .add(this.scratchRight.scale(halfMargin));

    const group = this.createGroup('stab', startT, false, true, autoPlayDuration);
    group.autoPlayDelay = autoPlayDelay;

    const chain = this.bakeVerletChain({
      category: 'bowel_omentum',
      nodeCount: OMENTUM_NODES,
      startAnchor,
      endAnchor,
      totalLength: 0.115 * scale,
      radius: 0.0085 * scale,
      initialVelocity: outNorm.scale(0.55).add(new Vector3(0, -0.15, 0)),
      outwardNormal: outNorm,
      material: this.mats.matOmentum,
      haustraRidges: false,
      useTorsoCapsule: true,
      isAbdominalEvisceration: true,
      seed: 420 + this.uidCounter,
    });
    group.verletChains.push(chain);

    this.forensicFindings.add(FINDING_STAB_OMENTUM_TH);
    this.activateNewLatestGroup(group);
  }

  /** Case 4: High-Velocity Abdominal Gunshot Exit — 3-5 tissue chunks + mucosal rim peek */
  private spawnAbdominalGunshotExit(
    exitPos: Vector3,
    exitNorm: Vector3,
    exitToEntryRatio: number
  ): void {
    const scale = this.getHeightScale();
    const group = this.createGroup('firearm', DEFAULT_FIREARM_START_T, false, false, 0);
    // Firearm Slow-Mo is driven directly by BallisticsEngine syncImpactProgress(u01)
    group.autoPlay = false;

    buildOrthonormalBasis(exitNorm, this.scratchRight, this.scratchForward);
    const chunkCount = exitToEntryRatio >= 2.1 ? 5 : exitToEntryRatio >= 1.7 ? 4 : 3;

    for (let i = 0; i < chunkCount; i++) {
      const spreadR = detSigned(500 + i * 17) * 0.016 * scale;
      const spreadF = detSigned(501 + i * 23) * 0.016 * scale;
      const spawnPos = new Vector3(
        exitPos.x + exitNorm.x * 0.012 + this.scratchRight.x * spreadR + this.scratchForward.x * spreadF,
        exitPos.y + exitNorm.y * 0.012 + this.scratchRight.y * spreadR + this.scratchForward.y * spreadF,
        exitPos.z + exitNorm.z * 0.012 + this.scratchRight.z * spreadR + this.scratchForward.z * spreadF
      );
      const speed = 1.65 + detHash(502 + i * 31) * 1.35;
      const vel = new Vector3(
        exitNorm.x * speed + this.scratchRight.x * detSigned(503 + i * 13) * 0.55,
        exitNorm.y * speed + 0.25 + detHash(504 + i * 11) * 0.45,
        exitNorm.z * speed + this.scratchForward.z * detSigned(505 + i * 19) * 0.55
      );
      const angVel = new Vector3(
        detSigned(510 + i * 7) * 10.5,
        detSigned(511 + i * 9) * 9.0,
        detSigned(512 + i * 13) * 11.2
      );
      const chunkRadius = (0.011 + detHash(515 + i * 5) * 0.008) * scale;
      const mesh = this.createTissueChunkMesh(
        i % 2 === 0 ? this.mats.matVisceralOrgan : this.mats.matIntestine,
        chunkRadius,
        520 + i
      );
      const rigid = this.bakeRigidBody({
        mesh,
        startPos: spawnPos,
        initialVel: vel,
        initialAngVel: angVel,
        radius: chunkRadius,
        stainRadius: 0.055 * scale + chunkRadius * 2.2,
        usePelvisPushOut: false,
      });
      group.rigidBodies.push(rigid);
    }

    // Subtle mucosal rim peek flush at exit wound (body-anchored)
    const rimMesh = MeshBuilder.CreateTorus(
      `visceral_mucosal_rim_${++this.uidCounter}`,
      {
        diameter: 0.022 * scale,
        thickness: 0.0065 * scale,
        tessellation: 14,
      },
      this.scene
    );
    rimMesh.material = this.mats.matIntestine;
    rimMesh.isPickable = false;
    rimMesh.isVisible = false;
    this.attachMeshToBodyAtWorldPose(
      rimMesh,
      exitPos.subtract(exitNorm.scale(0.002 * scale)),
      exitNorm,
      true
    );
    group.staticProps.push({
      mesh: rimMesh,
      baseScaling: rimMesh.scaling.clone(),
      pulseWithLung: false,
      revealMinU: 0.05,
      anchorWorldY: exitPos.y,
      disposed: false,
    });

    this.forensicFindings.add(FINDING_GUNSHOT_ABDOMEN_EXIT_TH);
    this.activateNewLatestGroup(group);
  }

  /** Case 5: Deep Chest Slash (`> 4.0 cm`, non-severing) — Broken rib tips + pulsing crimson lung lobe */
  private spawnDeepChestSlash(
    pts: readonly Vector3[],
    norms: readonly Vector3[],
    midIdx: number,
    midNorm: Vector3,
    maxDepthCm: number
  ): void {
    const scale = this.getHeightScale();
    const group = this.createGroup('slash', DEFAULT_SEVER_SLASH_START_T, false, false, 0.55);

    const n = pts.length;
    const ribCount = maxDepthCm >= 6.0 ? 3 : 2;

    // 2–3 pale broken rib-tip meshes recessed flush inside the slash wound margin
    for (let r = 0; r < ribCount; r++) {
      const frac = ribCount === 2 ? (r === 0 ? 0.34 : 0.66) : 0.25 + r * 0.25;
      const idx = clamp(Math.floor((n - 1) * frac), 0, n - 1);
      const pt = pts[idx];
      const norm = (norms[idx] ?? midNorm).clone().normalize();
      buildOrthonormalBasis(norm, this.scratchRight, this.scratchForward);

      const ribMesh = MeshBuilder.CreateCylinder(
        `visceral_rib_tip_${++this.uidCounter}`,
        {
          height: 0.028 * scale,
          diameterTop: 0.0045 * scale,
          diameterBottom: 0.0095 * scale,
          tessellation: 8,
        },
        this.scene
      );
      ribMesh.material = this.mats.matBoneCartilage;
      ribMesh.isPickable = false;
      ribMesh.isVisible = false;

      // Recess flush inside the wound depth (6–10mm inside skin surface) so ribs never float outside
      const sideDir = r % 2 === 0 ? 1 : -1;
      const ribWorldPos = pt
        .subtract(norm.scale(0.0085 * scale))
        .add(this.scratchRight.scale(sideDir * 0.004 * scale));
      const ribAxis = this.scratchRight
        .scale(sideDir * 0.85)
        .add(norm.scale(0.32))
        .add(new Vector3(0, -0.18, 0))
        .normalize();

      this.attachMeshToBodyAtWorldPose(ribMesh, ribWorldPos, ribAxis, false);
      ribMesh.scaling.set(1.3, 1.0, 0.65);
      group.staticProps.push({
        mesh: ribMesh,
        baseScaling: ribMesh.scaling.clone(),
        pulseWithLung: false,
        revealMinU: 0.08,
        anchorWorldY: ribWorldPos.y,
        disposed: false,
      });
    }

    // Glossy crimson lung lobe recessed behind the broken ribs, gently pulsing with organPhysics respiration
    const lungMesh = MeshBuilder.CreateSphere(
      `visceral_chest_lung_lobe_${++this.uidCounter}`,
      { diameter: 0.044 * scale, segments: 10 },
      this.scene
    );
    lungMesh.material = this.mats.matLungLobe;
    lungMesh.isPickable = false;
    lungMesh.isVisible = false;

    const lungWorldPos = pts[midIdx].subtract(midNorm.scale(0.020 * scale));
    this.attachMeshToBodyAtWorldPose(lungMesh, lungWorldPos, midNorm, false);
    lungMesh.scaling.set(1.25, 1.05, 0.58);

    group.staticProps.push({
      mesh: lungMesh,
      baseScaling: lungMesh.scaling.clone(),
      pulseWithLung: true,
      revealMinU: 0.12,
      anchorWorldY: lungWorldPos.y,
      disposed: false,
    });

    this.forensicFindings.add(FINDING_CHEST_SLASH_RIB_LUNG_TH);
    this.activateNewLatestGroup(group);
  }

  /** Case 6: Limb Severing (`left_arm`, `right_arm`, `left_leg`, `right_leg`) */
  private spawnLimbSever(
    zone: SeverableZoneId,
    stumpPos: Vector3,
    stumpNormal: Vector3,
    stumpRadius: number
  ): void {
    const scale = this.getHeightScale();
    const isLeg = zone === 'left_leg' || zone === 'right_leg';
    const group = this.createGroup('slash', DEFAULT_SEVER_SLASH_START_T, false, false, LIVE_SPILL_DURATION_SEC);

    buildOrthonormalBasis(stumpNormal, this.scratchRight, this.scratchForward);

    // Off-white bone cross-section stub centered on standing stump
    const boneRadius = clamp(stumpRadius * (isLeg ? 0.34 : 0.30), 0.011 * scale, 0.024 * scale);
    const boneLength = (isLeg ? 0.028 : 0.022) * scale;
    const boneStub = MeshBuilder.CreateCylinder(
      `visceral_limb_bone_stub_${++this.uidCounter}`,
      {
        height: boneLength,
        diameterTop: boneRadius * 1.92,
        diameterBottom: boneRadius * 2.05,
        tessellation: 12,
      },
      this.scene
    );
    boneStub.material = this.mats.matBoneCartilage;
    boneStub.isPickable = false;
    boneStub.isVisible = false;

    const stubWorldPos = stumpPos.add(stumpNormal.scale(boneLength * 0.22));
    this.attachMeshToBodyAtWorldPose(boneStub, stubWorldPos, stumpNormal, false);
    group.staticProps.push({
      mesh: boneStub,
      baseScaling: boneStub.scaling.clone(),
      pulseWithLung: false,
      revealMinU: 0.02,
      anchorWorldY: stubWorldPos.y,
      disposed: false,
    });

    // 2–3 short dark-crimson Verlet tendon/vessel strands (6 nodes) dangling from stump rim
    const strandCount = isLeg ? 3 : 2;
    const rimR = clamp(stumpRadius * 0.68, 0.018 * scale, 0.055 * scale);
    for (let s = 0; s < strandCount; s++) {
      const ang = (s / strandCount) * Math.PI * 2 + 0.45;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const anchor = new Vector3(
        stumpPos.x + (this.scratchRight.x * cosA + this.scratchForward.x * sinA) * rimR,
        stumpPos.y + (this.scratchRight.y * cosA + this.scratchForward.y * sinA) * rimR,
        stumpPos.z + (this.scratchRight.z * cosA + this.scratchForward.z * sinA) * rimR
      );
      const outDir = new Vector3(
        stumpNormal.x * 0.65 + (this.scratchRight.x * cosA + this.scratchForward.x * sinA) * 0.35,
        stumpNormal.y * 0.65 - 0.35,
        stumpNormal.z * 0.65 + (this.scratchRight.z * cosA + this.scratchForward.z * sinA) * 0.35
      ).normalize();

      const chain = this.bakeVerletChain({
        category: 'tendon',
        nodeCount: TENDON_NODES,
        startAnchor: anchor,
        endAnchor: null,
        totalLength: (isLeg ? 0.105 : 0.085) * scale + s * 0.012 * scale,
        radius: (isLeg ? 0.0042 : 0.0034) * scale,
        initialVelocity: outDir.scale(0.32),
        outwardNormal: outDir,
        material: this.mats.matTendonVessel,
        haustraRidges: false,
        useTorsoCapsule: false,
        isAbdominalEvisceration: false,
        seed: 600 + s * 31 + this.uidCounter,
      });
      group.verletChains.push(chain);
    }

    this.forensicFindings.add(FINDING_LIMB_SEVER_STUMP_TH);
    this.activateNewLatestGroup(group);
  }

  /** Case 7A: Neck Severing (`neck_head`) — Tracheal cartilage + esophagus + 2 strands + arterial spray arc (NO intestines!) */
  private spawnNeckSever(
    stumpPos: Vector3,
    stumpNormal: Vector3,
    stumpRadius: number,
    cutDir: Vector3
  ): void {
    const scale = this.getHeightScale();
    const group = this.createGroup('slash', DEFAULT_SEVER_SLASH_START_T, false, false, LIVE_SPILL_DURATION_SEC);

    buildOrthonormalBasis(stumpNormal, this.scratchRight, this.scratchForward);
    if (this.scratchForward.z < 0) {
      this.scratchForward.scaleInPlace(-1);
      this.scratchRight.scaleInPlace(-1);
    }

    // Pale ringed tracheal cartilage (3 stacked C-rings anterior on standing neck stump)
    const tracheaBase = stumpPos.add(this.scratchForward.scale(stumpRadius * 0.26));
    for (let r = 0; r < 3; r++) {
      const ring = MeshBuilder.CreateTorus(
        `visceral_trachea_ring_${++this.uidCounter}`,
        {
          diameter: 0.020 * scale,
          thickness: 0.0042 * scale,
          tessellation: 14,
        },
        this.scene
      );
      ring.material = this.mats.matBoneCartilage;
      ring.isPickable = false;
      ring.isVisible = false;
      const ringPos = tracheaBase.add(stumpNormal.scale((0.003 + r * 0.0052) * scale));
      this.attachMeshToBodyAtWorldPose(ring, ringPos, stumpNormal, true);
      group.staticProps.push({
        mesh: ring,
        baseScaling: ring.scaling.clone(),
        pulseWithLung: false,
        revealMinU: 0.02,
        anchorWorldY: ringPos.y,
        disposed: false,
      });
    }

    // Esophagus cross-section posterior to trachea
    const esophagus = MeshBuilder.CreateTorus(
      `visceral_esophagus_ring_${++this.uidCounter}`,
      {
        diameter: 0.015 * scale,
        thickness: 0.0038 * scale,
        tessellation: 12,
      },
      this.scene
    );
    esophagus.material = this.mats.matTendonVessel;
    esophagus.isPickable = false;
    esophagus.isVisible = false;
    const esoPos = stumpPos
      .add(this.scratchForward.scale(-stumpRadius * 0.08))
      .add(stumpNormal.scale(0.004 * scale));
    this.attachMeshToBodyAtWorldPose(esophagus, esoPos, stumpNormal, true);
    esophagus.scaling.set(1.15, 0.72, 1.0);
    group.staticProps.push({
      mesh: esophagus,
      baseScaling: esophagus.scaling.clone(),
      pulseWithLung: false,
      revealMinU: 0.02,
      anchorWorldY: esoPos.y,
      disposed: false,
    });

    // 2 short dangling dark-crimson vessel/tendon strands
    const rimR = clamp(stumpRadius * 0.58, 0.022 * scale, 0.044 * scale);
    for (let s = 0; s < 2; s++) {
      const side = s === 0 ? -1 : 1;
      const anchor = stumpPos
        .add(this.scratchRight.scale(side * rimR))
        .add(this.scratchForward.scale(rimR * 0.35));
      const outDir = this.scratchRight
        .scale(side * 0.65)
        .add(this.scratchForward.scale(0.55))
        .add(new Vector3(0, -0.35, 0))
        .normalize();

      const chain = this.bakeVerletChain({
        category: 'tendon',
        nodeCount: TENDON_NODES,
        startAnchor: anchor,
        endAnchor: null,
        totalLength: 0.075 * scale,
        radius: 0.0032 * scale,
        initialVelocity: outDir.scale(0.28),
        outwardNormal: outDir,
        material: this.mats.matTendonVessel,
        haustraRidges: false,
        useTorsoCapsule: false,
        isAbdominalEvisceration: false,
        seed: 710 + s * 29,
      });
      group.verletChains.push(chain);
    }

    // Brief parabolic carotid arterial spray arc
    const carotidOrigin = stumpPos
      .add(this.scratchRight.scale(rimR * 0.52))
      .add(stumpNormal.scale(0.006 * scale));
    const sprayVel = new Vector3(
      this.scratchForward.x * 0.95 + this.scratchRight.x * 0.48 + cutDir.x * 0.2,
      1.65,
      this.scratchForward.z * 0.95 + this.scratchRight.z * 0.48 + cutDir.z * 0.2
    );
    group.arterialArcs.push(this.bakeArterialSprayArc(carotidOrigin, sprayVel));

    this.forensicFindings.add(FINDING_NECK_TRACHEA_CAROTID_TH);
    this.activateNewLatestGroup(group);
  }

  /** Case 7B: Deep Neck Slash (non-severing) — Tracheal cartilage glimpse + 2 strands + arterial spray arc */
  private spawnDeepNeckSlash(
    midPt: Vector3,
    midNorm: Vector3,
    cutDir: Vector3
  ): void {
    const scale = this.getHeightScale();
    const group = this.createGroup('slash', DEFAULT_SEVER_SLASH_START_T, false, false, LIVE_SPILL_DURATION_SEC);
    buildOrthonormalBasis(midNorm, this.scratchRight, this.scratchForward);

    // Recessed tracheal cartilage rings visible inside deep neck incision
    for (let r = 0; r < 2; r++) {
      const ring = MeshBuilder.CreateTorus(
        `visceral_neck_slash_trachea_${++this.uidCounter}`,
        {
          diameter: 0.017 * scale,
          thickness: 0.0036 * scale,
          tessellation: 12,
        },
        this.scene
      );
      ring.material = this.mats.matBoneCartilage;
      ring.isPickable = false;
      ring.isVisible = false;
      const ringPos = midPt
        .subtract(midNorm.scale(0.006 * scale))
        .add(new Vector3(0, (r - 0.5) * 0.0065 * scale, 0));
      this.attachMeshToBodyAtWorldPose(ring, ringPos, new Vector3(0, 1, 0), true);
      group.staticProps.push({
        mesh: ring,
        baseScaling: ring.scaling.clone(),
        pulseWithLung: false,
        revealMinU: 0.08,
        anchorWorldY: ringPos.y,
        disposed: false,
      });
    }

    // 2 short dangling dark-crimson vessel strands
    for (let s = 0; s < 2; s++) {
      const side = s === 0 ? -1 : 1;
      const anchor = midPt
        .subtract(midNorm.scale(0.003 * scale))
        .add(this.scratchRight.scale(side * 0.012 * scale));
      const chain = this.bakeVerletChain({
        category: 'tendon',
        nodeCount: TENDON_NODES,
        startAnchor: anchor,
        endAnchor: null,
        totalLength: 0.062 * scale,
        radius: 0.0028 * scale,
        initialVelocity: midNorm.scale(0.32).add(new Vector3(0, -0.15, 0)),
        outwardNormal: midNorm,
        material: this.mats.matTendonVessel,
        haustraRidges: false,
        useTorsoCapsule: false,
        isAbdominalEvisceration: false,
        seed: 760 + s * 19,
      });
      group.verletChains.push(chain);
    }

    // Brief parabolic arterial spray arc outward from cut neck vessel
    const sprayVel = new Vector3(
      midNorm.x * 1.15 + cutDir.x * 0.25,
      1.15,
      midNorm.z * 1.15 + cutDir.z * 0.25
    );
    group.arterialArcs.push(this.bakeArterialSprayArc(midPt, sprayVel));

    this.forensicFindings.add(FINDING_NECK_TRACHEA_CAROTID_TH);
    this.activateNewLatestGroup(group);
  }

  /** Case 8: High-Velocity Headshot Exit or Deep Cranial Slash — 3–4 skull/brain fragments */
  private spawnCranialFragments(
    origin: Vector3,
    outNormal: Vector3,
    impulseDir: Vector3,
    sourceMode: SimulatorMode,
    startT: number
  ): void {
    const scale = this.getHeightScale();
    const group = this.createGroup(
      sourceMode,
      startT,
      false,
      false,
      sourceMode === 'firearm' ? 0 : LIVE_SPILL_DURATION_SEC
    );
    if (sourceMode === 'firearm') {
      group.autoPlay = false;
    }

    const dir = outNormal.clone();
    if (dir.lengthSquared() < 1e-6) dir.set(0, 0.2, -1);
    else dir.normalize();
    buildOrthonormalBasis(dir, this.scratchRight, this.scratchForward);

    const fragCount = 4;
    for (let i = 0; i < fragCount; i++) {
      const isSkull = i % 2 === 0;
      const fragRadius = (isSkull ? 0.011 : 0.0125) * scale * (0.85 + detHash(810 + i * 7) * 0.35);
      const spawnPos = new Vector3(
        origin.x + dir.x * 0.014 + this.scratchRight.x * detSigned(811 + i * 11) * 0.014 * scale,
        origin.y + dir.y * 0.014 + detSigned(812 + i * 13) * 0.012 * scale,
        origin.z + dir.z * 0.014 + this.scratchForward.z * detSigned(813 + i * 17) * 0.014 * scale
      );
      const speed = (sourceMode === 'firearm' ? 1.85 : 1.15) + detHash(815 + i * 19) * 1.05;
      const vel = new Vector3(
        dir.x * speed + impulseDir.x * 0.28 + this.scratchRight.x * detSigned(816 + i * 23) * 0.52,
        dir.y * speed + 0.42 + detHash(817 + i * 29) * 0.48,
        dir.z * speed + impulseDir.z * 0.28 + this.scratchForward.z * detSigned(818 + i * 31) * 0.52
      );
      const angVel = new Vector3(
        detSigned(820 + i * 7) * 12.0,
        detSigned(821 + i * 11) * 11.0,
        detSigned(822 + i * 13) * 10.5
      );
      const mesh = this.createTissueChunkMesh(
        isSkull ? this.mats.matBoneCartilage : this.mats.matBrainTissue,
        fragRadius,
        830 + i,
        isSkull
      );
      const rigid = this.bakeRigidBody({
        mesh,
        startPos: spawnPos,
        initialVel: vel,
        initialAngVel: angVel,
        radius: fragRadius,
        stainRadius: 0.048 * scale + fragRadius * 2.0,
        usePelvisPushOut: false,
      });
      group.rigidBodies.push(rigid);
    }

    this.forensicFindings.add(FINDING_CRANIAL_BRAIN_EJECTION_TH);
    this.activateNewLatestGroup(group);
  }

  // ==========================================================================
  // Pre-Baked Physics Solvers (Run ONCE at Spawn, < 1ms)
  // ==========================================================================

  private bakeVerletChain(opts: {
    category: VerletCategory;
    nodeCount: number;
    startAnchor: Vector3;
    endAnchor: Vector3 | null;
    totalLength: number;
    radius: number;
    initialVelocity: Vector3;
    outwardNormal: Vector3;
    material: PBRMaterial;
    haustraRidges: boolean;
    useTorsoCapsule: boolean;
    isAbdominalEvisceration: boolean;
    seed: number;
  }): BakedVerletChain {
    this.enforceVerletBudget(opts.category, 1);

    const n = opts.nodeCount;
    const pinEnd = opts.endAnchor !== null;
    const restLen = Math.max(0.006, opts.totalLength / (n - 1));
    const minSelfDist = opts.radius * 2.15;
    const minSelfDistSq = minSelfDist * minSelfDist;

    const pos = new Float32Array(n * 3);
    const prev = new Float32Array(n * 3);
    const frames = new Float32Array((BAKE_STEPS + 1) * n * 3);

    const outN = opts.outwardNormal;
    buildOrthonormalBasis(outN, this.scratchRight, this.scratchForward);

    // Initialize frame 0 tucked neatly inside wound/stump rim (never coincident consecutive nodes!)
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      const idx = i * 3;
      if (pinEnd && opts.endAnchor) {
        const arch = Math.sin(f * Math.PI) * 0.008;
        pos[idx] = opts.startAnchor.x + (opts.endAnchor.x - opts.startAnchor.x) * f + outN.x * arch;
        pos[idx + 1] = opts.startAnchor.y + (opts.endAnchor.y - opts.startAnchor.y) * f + outN.y * arch;
        pos[idx + 2] = opts.startAnchor.z + (opts.endAnchor.z - opts.startAnchor.z) * f + outN.z * arch;
      } else {
        const initSpacing = 0.0045;
        const curl = Math.sin(f * Math.PI * 2 + opts.seed) * 0.003;
        pos[idx] = opts.startAnchor.x + outN.x * (i * initSpacing) + this.scratchRight.x * curl;
        pos[idx + 1] = opts.startAnchor.y + outN.y * (i * initSpacing);
        pos[idx + 2] = opts.startAnchor.z + outN.z * (i * initSpacing) + this.scratchRight.z * curl;
      }
      // Initial velocity encoded into prev position (Verlet)
      const velScale = pinEnd ? Math.sin(f * Math.PI) : f;
      const lateralCurl = detSigned(opts.seed + i * 7.3) * 0.14;
      const vx = (opts.initialVelocity.x + this.scratchRight.x * lateralCurl) * velScale;
      const vy = opts.initialVelocity.y * velScale;
      const vz = (opts.initialVelocity.z + this.scratchRight.z * lateralCurl) * velScale;
      prev[idx] = pos[idx] - vx * BAKE_DT;
      prev[idx + 1] = pos[idx + 1] - vy * BAKE_DT;
      prev[idx + 2] = pos[idx + 2] - vz * BAKE_DT;
    }

    // Record frame 0
    frames.set(pos, 0);

    const damping = 0.965;
    const gravStep = GRAVITY_Y * BAKE_DT * BAKE_DT;
    const floorLimit = this.floorY + opts.radius;

    // Run BAKE_STEPS fixed Verlet substeps
    for (let step = 1; step <= BAKE_STEPS; step++) {
      // Smoothly expand target segment length over first 14 steps so viscera emerge smoothly out of the cut
      const deployFrac = clamp(step / 14, 0.22, 1.0);
      const curRestLen = restLen * deployFrac;

      // 1. Verlet integration
      for (let i = 0; i < n; i++) {
        if (i === 0 || (pinEnd && i === n - 1)) continue;
        const idx = i * 3;
        const x = pos[idx];
        const y = pos[idx + 1];
        const z = pos[idx + 2];

        const vx = (x - prev[idx]) * damping;
        const vy = (y - prev[idx + 1]) * damping;
        const vz = (z - prev[idx + 2]) * damping;

        prev[idx] = x;
        prev[idx + 1] = y;
        prev[idx + 2] = z;

        // Brief outward push during initial emergence so bowel loops spill clear of the abdominal wall
        const pushFactor = step <= 12 ? (1 - step / 13) * 0.0018 : 0;
        pos[idx] = x + vx + outN.x * pushFactor;
        pos[idx + 1] = y + vy + gravStep + outN.y * pushFactor;
        pos[idx + 2] = z + vz + outN.z * pushFactor;
      }

      // 2. Constraint solver iterations (distance + capsule push-out + floor + self-repulsion)
      for (let iter = 0; iter < VERLET_ITERATIONS; iter++) {
        // Distance constraints
        for (let i = 0; i < n - 1; i++) {
          const i0 = i * 3;
          const i1 = (i + 1) * 3;
          const dx = pos[i1] - pos[i0];
          const dy = pos[i1 + 1] - pos[i0 + 1];
          const dz = pos[i1 + 2] - pos[i0 + 2];
          const dist = Math.hypot(dx, dy, dz);
          if (dist < 1e-6) continue;

          const diff = (dist - curRestLen) / dist;
          const p0Pinned = i === 0;
          const p1Pinned = pinEnd && i + 1 === n - 1;

          if (!p0Pinned && !p1Pinned) {
            const half = diff * 0.5;
            pos[i0] += dx * half;
            pos[i0 + 1] += dy * half;
            pos[i0 + 2] += dz * half;
            pos[i1] -= dx * half;
            pos[i1 + 1] -= dy * half;
            pos[i1 + 2] -= dz * half;
          } else if (p0Pinned && !p1Pinned) {
            pos[i1] -= dx * diff;
            pos[i1 + 1] -= dy * diff;
            pos[i1 + 2] -= dz * diff;
          } else if (!p0Pinned && p1Pinned) {
            pos[i0] += dx * diff;
            pos[i0 + 1] += dy * diff;
            pos[i0 + 2] += dz * diff;
          }
        }

        // Gentle inter-node self-repulsion for natural organic floor coiling
        if (opts.category === 'bowel_omentum' && iter === 0) {
          for (let i = 1; i < n; i++) {
            const iPinned = pinEnd && i === n - 1;
            const i3 = i * 3;
            for (let j = i + 2; j < n; j++) {
              const jPinned = pinEnd && j === n - 1;
              if (iPinned && jPinned) continue;
              const j3 = j * 3;
              const dx = pos[j3] - pos[i3];
              const dy = pos[j3 + 1] - pos[i3 + 1];
              const dz = pos[j3 + 2] - pos[i3 + 2];
              const dSq = dx * dx + dy * dy + dz * dz;
              if (dSq > 1e-8 && dSq < minSelfDistSq) {
                const d = Math.sqrt(dSq);
                const push = ((minSelfDist - d) / d) * 0.32;
                if (!iPinned) {
                  pos[i3] -= dx * push;
                  pos[i3 + 1] -= dy * push * 0.4;
                  pos[i3 + 2] -= dz * push;
                }
                if (!jPinned) {
                  pos[j3] += dx * push;
                  pos[j3 + 1] += dy * push * 0.4;
                  pos[j3 + 2] += dz * push;
                }
              }
            }
          }
        }

        // Analytic pelvis/thigh/torso capsule push-out + floor collision with tangential friction
        for (let i = 1; i < n; i++) {
          if (pinEnd && i === n - 1) continue;
          const idx = i * 3;

          for (let c = 0; c < this.pelvisCapsules.length; c++) {
            pushPointOutOfCapsule(pos, idx, opts.radius, this.pelvisCapsules[c], outN.x, outN.z);
          }
          if (opts.useTorsoCapsule && this.torsoCapsule) {
            pushPointOutOfCapsule(pos, idx, opts.radius, this.torsoCapsule, outN.x, outN.z);
          }

          if (pos[idx + 1] < floorLimit) {
            pos[idx + 1] = floorLimit;
            // Tangential floor friction so coils settle cleanly without skating
            prev[idx] = prev[idx] + (pos[idx] - prev[idx]) * 0.78;
            prev[idx + 2] = prev[idx + 2] + (pos[idx + 2] - prev[idx + 2]) * 0.78;
            if (prev[idx + 1] > floorLimit) {
              prev[idx + 1] = floorLimit;
            }
          }
        }

        // Re-lock pinned anchors cleanly
        pos[0] = opts.startAnchor.x;
        pos[1] = opts.startAnchor.y;
        pos[2] = opts.startAnchor.z;
        if (pinEnd && opts.endAnchor) {
          const last = (n - 1) * 3;
          pos[last] = opts.endAnchor.x;
          pos[last + 1] = opts.endAnchor.y;
          pos[last + 2] = opts.endAnchor.z;
        }
      }

      frames.set(pos, step * n * 3);
    }

    // Build pre-allocated pathScratch & ONE updatable tube mesh
    const pathScratch: Vector3[] = [];
    for (let i = 0; i < n; i++) {
      pathScratch.push(new Vector3(frames[i * 3], frames[i * 3 + 1], frames[i * 3 + 2]));
    }

    const baseRadius = opts.radius;
    const radiusFn = opts.haustraRidges
      ? (index: number, _dist: number): number => {
          const tipTaper = index === 0 || index === n - 1 ? 0.76 : 1.0;
          return baseRadius * tipTaper * (0.88 + 0.16 * Math.sin(index * 2.15 + opts.seed));
        }
      : (index: number, _dist: number): number => {
          const taper = pinEnd
            ? 0.72 + 0.28 * Math.sin((index / Math.max(1, n - 1)) * Math.PI)
            : 1.0 - 0.42 * (index / Math.max(1, n - 1));
          return baseRadius * taper;
        };

    const id = `visceral_tube_${++this.uidCounter}`;
    const mesh = MeshBuilder.CreateTube(
      id,
      {
        path: pathScratch,
        radius: baseRadius,
        radiusFunction: radiusFn,
        tessellation: 8,
        cap: Mesh.CAP_ALL,
        updatable: true,
      },
      this.scene
    );
    mesh.material = opts.material;
    mesh.isPickable = false;
    mesh.isVisible = false;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.parent = this.worldRoot;

    const chain: BakedVerletChain = {
      id,
      category: opts.category,
      nodeCount: n,
      baseRadius,
      radiusFn,
      frames,
      pathScratch,
      mesh,
      tubeUpdateOpts: {
        path: pathScratch,
        radius: baseRadius,
        radiusFunction: radiusFn,
        instance: mesh,
      },
      anchorWorldY: opts.startAnchor.y,
      isAbdominalEvisceration: opts.isAbdominalEvisceration,
      lastAppliedU: -1,
      disposed: false,
    };

    if (opts.category === 'bowel_omentum') {
      this.activeBowelLoops.push(chain);
    } else {
      this.activeTendonStrands.push(chain);
    }
    return chain;
  }

  private bakeRigidBody(opts: {
    mesh: Mesh;
    startPos: Vector3;
    initialVel: Vector3;
    initialAngVel: Vector3;
    radius: number;
    stainRadius: number;
    usePelvisPushOut: boolean;
  }): BakedRigidBody {
    this.enforceRigidBudget(1);

    const posFrames = new Float32Array((BAKE_STEPS + 1) * 3);
    const quatFrames = new Float32Array((BAKE_STEPS + 1) * 4);

    let px = opts.startPos.x;
    let py = opts.startPos.y;
    let pz = opts.startPos.z;
    let vx = opts.initialVel.x;
    let vy = opts.initialVel.y;
    let vz = opts.initialVel.z;
    let wx = opts.initialAngVel.x;
    let wy = opts.initialAngVel.y;
    let wz = opts.initialAngVel.z;
    let qx = 0;
    let qy = 0;
    let qz = 0;
    let qw = 1;

    posFrames[0] = px;
    posFrames[1] = py;
    posFrames[2] = pz;
    quatFrames[0] = qx;
    quatFrames[1] = qy;
    quatFrames[2] = qz;
    quatFrames[3] = qw;

    let impactProgress = 1.01; // > 1 means never hit floor
    let floorImpactX = px;
    let floorImpactZ = pz;
    let hitFloor = false;

    const floorLimit = this.floorY + opts.radius;
    const tmpPos = new Float32Array(3);

    for (let step = 1; step <= BAKE_STEPS; step++) {
      vy += GRAVITY_Y * BAKE_DT;
      vx *= 0.992;
      vz *= 0.992;

      px += vx * BAKE_DT;
      py += vy * BAKE_DT;
      pz += vz * BAKE_DT;

      // Pelvis/thigh push-out so falling organs glance off legs naturally
      if (opts.usePelvisPushOut && step < 48) {
        tmpPos[0] = px;
        tmpPos[1] = py;
        tmpPos[2] = pz;
        for (let c = 0; c < this.pelvisCapsules.length; c++) {
          if (pushPointOutOfCapsule(tmpPos, 0, opts.radius, this.pelvisCapsules[c], vx, vz)) {
            const dx = tmpPos[0] - px;
            const dz = tmpPos[2] - pz;
            px = tmpPos[0];
            py = tmpPos[1];
            pz = tmpPos[2];
            vx += dx * 8.0;
            vz += dz * 8.0;
          }
        }
      }

      // Integrate quaternion spin
      const halfDt = 0.5 * BAKE_DT;
      const dqx = halfDt * (wx * qw + wy * qz - wz * qy);
      const dqy = halfDt * (wy * qw + wz * qx - wx * qz);
      const dqz = halfDt * (wz * qw + wx * qy - wy * qx);
      const dqw = halfDt * (-wx * qx - wy * qy - wz * qz);
      qx += dqx;
      qy += dqy;
      qz += dqz;
      qw += dqw;
      const qLen = Math.hypot(qx, qy, qz, qw) || 1;
      qx /= qLen;
      qy /= qLen;
      qz /= qLen;
      qw /= qLen;

      // Floor collision with restitution ~0.18 + tangential friction
      if (py < floorLimit) {
        py = floorLimit;
        if (!hitFloor) {
          hitFloor = true;
          impactProgress = step / BAKE_STEPS;
          floorImpactX = px;
          floorImpactZ = pz;
        }
        if (vy < 0) {
          vy = -vy * RIGID_RESTITUTION;
          if (Math.abs(vy) < 0.16) vy = 0;
        }
        vx *= 0.60;
        vz *= 0.60;
        wx *= 0.52;
        wy *= 0.52;
        wz *= 0.52;
      }

      const pIdx = step * 3;
      posFrames[pIdx] = px;
      posFrames[pIdx + 1] = py;
      posFrames[pIdx + 2] = pz;

      const qIdx = step * 4;
      quatFrames[qIdx] = qx;
      quatFrames[qIdx + 1] = qy;
      quatFrames[qIdx + 2] = qz;
      quatFrames[qIdx + 3] = qw;
    }

    opts.mesh.parent = this.worldRoot;
    opts.mesh.rotationQuaternion = new Quaternion(0, 0, 0, 1);
    opts.mesh.position.copyFrom(opts.startPos);
    opts.mesh.isPickable = false;
    opts.mesh.isVisible = false;

    let floorStain: Mesh | null = null;
    if (hitFloor) {
      this.scratchWorldVec.set(floorImpactX, this.floorY, floorImpactZ);
      floorStain = this.createFloorStainMesh(this.scratchWorldVec, opts.stainRadius);
    }

    const body: BakedRigidBody = {
      id: opts.mesh.name,
      mesh: opts.mesh,
      posFrames,
      quatFrames,
      impactProgress,
      floorStain,
      lastAppliedU: -1,
      disposed: false,
    };
    this.activeRigidBodies.push(body);
    return body;
  }

  private bakeArterialSprayArc(origin: Vector3, launchVel: Vector3): BakedArterialArc {
    const n = ARTERIAL_ARC_NODES;
    const frames = new Float32Array((BAKE_STEPS + 1) * n * 3);

    for (let step = 0; step <= BAKE_STEPS; step++) {
      const u = step / BAKE_STEPS;
      // Arc grows outward over u in [0..0.38] and drops slightly as arterial pressure falls
      const headTime = clamp(u * 0.42, 0.015, 0.34);
      const pressureDrop = 1 - clamp((u - 0.35) / 0.65, 0, 0.65);
      const base = step * n * 3;

      for (let i = 0; i < n; i++) {
        const segT = (i / (n - 1)) * headTime;
        const x = origin.x + launchVel.x * pressureDrop * segT;
        const y = Math.max(
          this.floorY + 0.008,
          origin.y + launchVel.y * pressureDrop * segT + 0.5 * GRAVITY_Y * segT * segT
        );
        const z = origin.z + launchVel.z * pressureDrop * segT;
        frames[base + i * 3] = x;
        frames[base + i * 3 + 1] = y;
        frames[base + i * 3 + 2] = z;
      }
    }

    const pathScratch: Vector3[] = [];
    for (let i = 0; i < n; i++) {
      pathScratch.push(new Vector3(frames[i * 3], frames[i * 3 + 1], frames[i * 3 + 2]));
    }

    const mesh = MeshBuilder.CreateTube(
      `visceral_arterial_arc_${++this.uidCounter}`,
      {
        path: pathScratch,
        radius: 0.0045,
        tessellation: 6,
        cap: Mesh.CAP_ALL,
        updatable: true,
      },
      this.scene
    );
    mesh.material = this.mats.matArterialArc;
    mesh.isPickable = false;
    mesh.isVisible = false;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.parent = this.worldRoot;

    return {
      nodeCount: n,
      frames,
      pathScratch,
      mesh,
      tubeUpdateOpts: {
        path: pathScratch,
        radius: 0.0045,
        instance: mesh,
      },
      lastAppliedU: -1,
      disposed: false,
    };
  }

  // ==========================================================================
  // Procedural Organic Geometry Builders (Zero External Assets, Cached Mats)
  // ==========================================================================

  private createVisceralOrganMesh(kind: 'stomach' | 'liver' | 'spleen', scale: number): Mesh {
    const id = `visceral_organ_${kind}_${++this.uidCounter}`;
    if (kind === 'liver') {
      // Wedged bilobed hepatic ellipsoid
      const m = MeshBuilder.CreateSphere(id, { diameter: 0.082 * scale, segments: 10 }, this.scene);
      m.scaling.set(1.38, 0.72, 0.88);
      m.bakeCurrentTransformIntoVertices();
      m.material = this.mats.matVisceralOrgan;
      return m;
    }
    if (kind === 'stomach') {
      // Curved J-shaped gastric pouch tube
      const pts = [
        new Vector3(-0.022 * scale, 0.026 * scale, 0),
        new Vector3(-0.032 * scale, 0.002 * scale, 0.008 * scale),
        new Vector3(-0.008 * scale, -0.024 * scale, 0.010 * scale),
        new Vector3(0.026 * scale, -0.018 * scale, 0.002 * scale),
        new Vector3(0.036 * scale, -0.004 * scale, -0.004 * scale),
      ];
      const radii = [0.016, 0.026, 0.024, 0.018, 0.011];
      const m = MeshBuilder.CreateTube(
        id,
        {
          path: pts,
          radius: 0.02 * scale,
          radiusFunction: (idx: number) => radii[Math.min(idx, radii.length - 1)] * scale,
          tessellation: 10,
          cap: Mesh.CAP_ALL,
        },
        this.scene
      );
      m.material = this.mats.matVisceralOrgan;
      return m;
    }
    // Spleen: compact oval bean
    const m = MeshBuilder.CreateSphere(id, { diameter: 0.056 * scale, segments: 9 }, this.scene);
    m.scaling.set(0.78, 1.22, 0.66);
    m.bakeCurrentTransformIntoVertices();
    m.material = this.mats.matVisceralOrgan;
    return m;
  }

  private createTissueChunkMesh(
    mat: PBRMaterial,
    radius: number,
    seed: number,
    flatShard = false
  ): Mesh {
    const id = `visceral_chunk_${++this.uidCounter}`;
    const m = MeshBuilder.CreateIcoSphere(
      id,
      { radius, subdivisions: 1, flat: flatShard },
      this.scene
    );
    if (flatShard) {
      m.scaling.set(
        1.35 + detHash(seed) * 0.45,
        0.34 + detHash(seed + 1) * 0.22,
        1.10 + detHash(seed + 2) * 0.40
      );
    } else {
      m.scaling.set(
        0.80 + detHash(seed) * 0.55,
        0.70 + detHash(seed + 1) * 0.50,
        0.75 + detHash(seed + 2) * 0.55
      );
    }
    m.bakeCurrentTransformIntoVertices();
    m.material = mat;
    return m;
  }

  private createFloorStainMesh(worldPos: Vector3, radius: number): Mesh {
    const idx = ++this.stainStaggerCounter;
    if (this.bloodSystem) {
      return this.bloodSystem.createOrganFloorStain(worldPos, radius, idx);
    }
    const stain = MeshBuilder.CreateDisc(
      `visceral_fallback_stain_${idx}`,
      { radius: clamp(radius, 0.035, 0.42), tessellation: 18 },
      this.scene
    );
    stain.rotation.x = Math.PI / 2;
    stain.position.set(worldPos.x, this.floorY + 0.0042 + (idx % 24) * 0.00022, worldPos.z);
    stain.material = this.mats.matFallbackStain;
    stain.isPickable = false;
    stain.isVisible = false;
    stain.parent = this.worldRoot;
    return stain;
  }

  // ==========================================================================
  // Body Attachment & Stump Measurement Helpers
  // ==========================================================================

  private measureStumpRadius(stumpCapMesh: Mesh | null | undefined, zone: SeverableZoneId): number {
    const scale = this.getHeightScale();
    if (stumpCapMesh && !stumpCapMesh.isDisposed()) {
      stumpCapMesh.computeWorldMatrix(true);
      const bb = stumpCapMesh.getBoundingInfo().boundingBox;
      const ext = bb.extendSizeWorld;
      const maxSpan = Math.max(ext.x, ext.z, ext.y);
      if (Number.isFinite(maxSpan) && maxSpan > 0.015 && maxSpan < 0.35) {
        return maxSpan;
      }
    }
    if (zone === 'torso_waist') return 0.12 * scale;
    if (zone === 'neck_head') return 0.052 * scale;
    if (zone === 'left_leg' || zone === 'right_leg') return 0.068 * scale;
    return 0.044 * scale;
  }

  /**
   * Attaches a body-fixed prop (`rib`, `lung`, `bone stub`, `trachea ring`, `mucosal rim`)
   * onto `bodyRoot` (parented to `subjectRig`) by transforming its world pose into `bodyRoot` local space.
   * `alignYToAxis = true` aligns mesh +Y (cylinder/torus axis) with `worldAxis`.
   */
  private attachMeshToBodyAtWorldPose(
    mesh: Mesh,
    worldPos: Vector3,
    worldAxis: Vector3,
    isTorus: boolean
  ): void {
    this.bodyRoot.computeWorldMatrix(true);
    this.bodyRoot.getWorldMatrix().invertToRef(this.scratchInvRigMat);

    Vector3.TransformCoordinatesToRef(worldPos, this.scratchInvRigMat, this.scratchLocalPos);
    Vector3.TransformNormalToRef(worldAxis, this.scratchInvRigMat, this.scratchLocalNormal);
    if (this.scratchLocalNormal.lengthSquared() < 1e-6) {
      this.scratchLocalNormal.set(0, 1, 0);
    } else {
      this.scratchLocalNormal.normalize();
    }

    buildOrthonormalBasis(
      this.scratchLocalNormal,
      this.scratchLocalRight,
      this.scratchLocalForward
    );

    // Babylon Cylinder & Torus both have their symmetry axis along local +Y
    // Map local X = right, local Y = normal, local Z = forward (ensure right-handed det > 0)
    const cx =
      this.scratchLocalRight.y * this.scratchLocalNormal.z -
      this.scratchLocalRight.z * this.scratchLocalNormal.y;
    const cy =
      this.scratchLocalRight.z * this.scratchLocalNormal.x -
      this.scratchLocalRight.x * this.scratchLocalNormal.z;
    const cz =
      this.scratchLocalRight.x * this.scratchLocalNormal.y -
      this.scratchLocalRight.y * this.scratchLocalNormal.x;
    if (
      cx * this.scratchLocalForward.x +
        cy * this.scratchLocalForward.y +
        cz * this.scratchLocalForward.z <
      0
    ) {
      this.scratchLocalForward.scaleInPlace(-1);
    }

    Matrix.FromXYZAxesToRef(
      this.scratchLocalRight,
      this.scratchLocalNormal,
      this.scratchLocalForward,
      this.scratchRotMat
    );
    const q = new Quaternion();
    Quaternion.FromRotationMatrixToRef(this.scratchRotMat, q);
    if (isTorus) {
      // Torus symmetry axis is already +Y; q aligns +Y directly with normal
      mesh.rotationQuaternion = q;
    } else {
      mesh.rotationQuaternion = q;
    }
    mesh.position.copyFrom(this.scratchLocalPos);
    mesh.parent = this.bodyRoot;
  }

  // ==========================================================================
  // Group Lifecycle, FIFO Mobile Cap Eviction, Cleanup & Disposal
  // ==========================================================================

  private createGroup(
    sourceMode: SimulatorMode,
    startT: number,
    isTorsoBisection: boolean,
    isAbdominalEvisceration: boolean,
    autoPlayDuration: number
  ): VisceralGroup {
    const group: VisceralGroup = {
      id: `visceral_grp_${++this.uidCounter}`,
      sourceMode,
      startT,
      isTorsoBisection,
      isAbdominalEvisceration,
      verletChains: [],
      rigidBodies: [],
      arterialArcs: [],
      staticProps: [],
      autoPlay: autoPlayDuration > 0,
      autoPlayElapsed: 0,
      autoPlayDuration,
      autoPlayDelay: 0,
      currentU: 0,
      visible: false,
      committed: false,
      disposed: false,
    };
    this.groups.push(group);
    return group;
  }

  private activateNewLatestGroup(group: VisceralGroup): void {
    this.latestGroup = group;
    if (group.autoPlay && group.autoPlayDelay <= 0) {
      this.applyGroupAtU(group, 0.001, true);
    } else {
      this.applyGroupAtU(group, 0, false);
    }
  }

  private enforceVerletBudget(category: VerletCategory, incomingCount: number): void {
    const list = category === 'bowel_omentum' ? this.activeBowelLoops : this.activeTendonStrands;
    const cap = category === 'bowel_omentum' ? MAX_BOWEL_OMENTUM_LOOPS : MAX_TENDON_STRANDS;
    while (list.length + incomingCount > cap && list.length > 0) {
      const oldest = list.shift();
      if (oldest) this.disposeVerletChain(oldest);
    }
  }

  private enforceRigidBudget(incomingCount: number): void {
    while (
      this.activeRigidBodies.length + incomingCount > MAX_RIGID_CHUNKS &&
      this.activeRigidBodies.length > 0
    ) {
      const oldest = this.activeRigidBodies.shift();
      if (oldest) this.disposeRigidBody(oldest);
    }
  }

  /**
   * Hides & disposes any earlier abdominal slash evisceration / stab omentum loops
   * and any prior upper-body anchored strands/props above `waistCutY` so nothing floats
   * in mid-air above a severed waist.
   */
  private disposePriorAbdominalEvisceration(waistCutY: number): void {
    const cutoffY = waistCutY - 0.015;

    for (let i = this.activeBowelLoops.length - 1; i >= 0; i--) {
      const chain = this.activeBowelLoops[i];
      if (chain.isAbdominalEvisceration || chain.anchorWorldY >= cutoffY) {
        this.disposeVerletChain(chain);
        this.activeBowelLoops.splice(i, 1);
      }
    }
    for (let i = this.activeTendonStrands.length - 1; i >= 0; i--) {
      const chain = this.activeTendonStrands[i];
      if (chain.anchorWorldY >= cutoffY) {
        this.disposeVerletChain(chain);
        this.activeTendonStrands.splice(i, 1);
      }
    }
    for (let i = this.groups.length - 1; i >= 0; i--) {
      const grp = this.groups[i];
      if (grp.isAbdominalEvisceration) {
        this.disposeGroup(grp);
        if (this.latestGroup === grp) this.latestGroup = null;
        this.groups.splice(i, 1);
        continue;
      }
      // Dispose any body-anchored upper-torso staticProps (e.g. chest slash broken ribs/lung, neck trachea, arm bone stub)
      for (let pi = grp.staticProps.length - 1; pi >= 0; pi--) {
        const prop = grp.staticProps[pi];
        if (!prop.disposed && prop.anchorWorldY >= cutoffY) {
          prop.disposed = true;
          if (!prop.mesh.isDisposed()) {
            prop.mesh.material = null;
            prop.mesh.dispose(false, false);
          }
          grp.staticProps.splice(pi, 1);
        }
      }
    }
  }

  private disposeVerletChain(chain: BakedVerletChain): void {
    if (chain.disposed) return;
    chain.disposed = true;
    if (!chain.mesh.isDisposed()) {
      chain.mesh.material = null;
      chain.mesh.dispose(false, false);
    }
  }

  private disposeRigidBody(body: BakedRigidBody): void {
    if (body.disposed) return;
    body.disposed = true;
    if (!body.mesh.isDisposed()) {
      body.mesh.material = null;
      body.mesh.dispose(false, false);
    }
    if (body.floorStain && !body.floorStain.isDisposed()) {
      body.floorStain.material = null;
      body.floorStain.dispose(false, false);
    }
  }

  private disposeGroup(group: VisceralGroup): void {
    if (group.disposed) return;
    group.disposed = true;
    group.autoPlay = false;

    for (let i = 0; i < group.verletChains.length; i++) {
      this.disposeVerletChain(group.verletChains[i]);
    }
    group.verletChains.length = 0;

    for (let i = 0; i < group.rigidBodies.length; i++) {
      this.disposeRigidBody(group.rigidBodies[i]);
    }
    group.rigidBodies.length = 0;

    for (let i = 0; i < group.arterialArcs.length; i++) {
      const arc = group.arterialArcs[i];
      if (!arc.disposed) {
        arc.disposed = true;
        if (!arc.mesh.isDisposed()) {
          arc.mesh.material = null;
          arc.mesh.dispose(false, false);
        }
      }
    }
    group.arterialArcs.length = 0;

    for (let i = 0; i < group.staticProps.length; i++) {
      const prop = group.staticProps[i];
      if (!prop.disposed) {
        prop.disposed = true;
        if (!prop.mesh.isDisposed()) {
          prop.mesh.material = null;
          prop.mesh.dispose(false, false);
        }
      }
    }
    group.staticProps.length = 0;
  }

  /** Completely disposes all spawned visceral meshes & floor stains and restores organPhysics abdominal organs. */
  public reset(): void {
    if (this.disposed) return;

    for (let i = 0; i < this.groups.length; i++) {
      this.disposeGroup(this.groups[i]);
    }
    this.groups.length = 0;
    this.latestGroup = null;
    this.activeBowelLoops.length = 0;
    this.activeTendonStrands.length = 0;
    this.activeRigidBodies.length = 0;
    this.pendingAbdominalStabs.clear();
    this.forensicFindings.clear();
    this.torsoBisectionCommitted = false;

    // Restore internal abdominal organs inside organPhysics
    this.organPhysics?.setAbdominalOrgansHidden(false);
  }

  /** Permanently disposes all spawned geometry, shared cached materials, textures, and roots. */
  public dispose(): void {
    if (this.disposed) return;
    this.reset();
    this.disposed = true;

    this.mats.matIntestine.dispose(false, false);
    this.mats.matVisceralOrgan.dispose(false, false);
    this.mats.matOmentum.dispose(false, false);
    this.mats.matBoneCartilage.dispose(false, false);
    this.mats.matTendonVessel.dispose(false, false);
    this.mats.matLungLobe.dispose(false, false);
    this.mats.matBrainTissue.dispose(false, false);
    this.mats.matArterialArc.dispose(false, false);
    this.mats.matFallbackStain.dispose(false, false);
    for (let i = 0; i < this.mats.textures.length; i++) {
      this.mats.textures[i].dispose();
    }

    this.bodyRoot.dispose(false, false);
    this.worldRoot.dispose(false, false);
  }
}
