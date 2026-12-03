import {
  Color3,
  Color4,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  ParticleSystem,
  PBRMaterial,
  Quaternion,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import type {
  AnatomicalZoneId,
  GraphicsQualityMode,
  OrganId,
  ShotReport,
  SurfaceType,
  VitalsSnapshot,
} from '../types';

const ARTERIAL_ORGANS = new Set<OrganId>(['heart', 'aorta']);
const ARTERIAL_ZONES = new Set<AnatomicalZoneId>([
  'neck',
  'thigh_left',
  'thigh_right',
  'upper_arm_left',
  'upper_arm_right',
  'pelvis_hip',
]);

/** Mobile WebGL caps for active bleeding ParticleSystems across all modes */
export const MAX_ACTIVE_BLEEDING_PARTICLE_SYSTEMS = 6;
export const MAX_TOTAL_BLEEDING_PARTICLES = 750;
const STAB_TAMPONADE_RATE_MULT = 0.25;
const STAB_WITHDRAWAL_SURGE_DURATION_SEC = 2.5;

export interface StabBloodInput {
  readonly woundId: string;
  readonly entryPoint: Vector3;
  readonly entryNormal: Vector3;
  readonly entryMeshName: string;
  readonly exitPoint?: Vector3 | null;
  readonly exitNormal?: Vector3 | null;
  readonly exitMeshName?: string | null;
  readonly isArterial: boolean;
  readonly isEmbedded: boolean;
  readonly depthCm: number;
  readonly hiltBruise: boolean;
  readonly zOffsetSlot: number;
}

export interface SlashBloodInput {
  readonly woundId: string;
  readonly arcPoints: readonly Vector3[];
  readonly arcNormals: readonly Vector3[];
  readonly isArterial: boolean;
  readonly maxDepthCm: number;
  readonly zOffsetSlot: number;
}

export interface StabExitBloodInput {
  readonly woundId: string;
  readonly exitPoint: Vector3;
  readonly exitNormal: Vector3;
  readonly exitMeshName: string | null;
  readonly isArterial: boolean;
  readonly isEmbedded: boolean;
  readonly depthCm: number;
  readonly zOffsetSlot: number;
}

interface AnimatedBloodDroplet {
  mesh: Mesh;
  velocity: Vector3;
  age: number;
  lifetime: number;
  gravity: number;
  baseScale: number;
}

interface PendingSpatterBurst {
  origin: Vector3;
  dir: Vector3;
  count: number;
  spreadRad: number;
  speedBase: number;
  isArterial: boolean;
  radiusBase: number;
  fired: boolean;
}

interface WoundBloodSite {
  woundId: string;
  sourceMode: 'firearm' | 'stab' | 'slash';
  shotNumber: number;
  appearAtU: number; // 0.35 for firearm entry impact, 0.85 for firearm exit rupture, 0 for stab/slash
  root: TransformNode;
  meshes: Mesh[];
  worldOriginLocal: Vector3; // local to subjectRig
  normalLocal: Vector3;
  isArterial: boolean;
  isExit: boolean;
  surfaceType: SurfaceType;
  skinRivuletMesh: Mesh | null;
  skinRivuletMaxLen: number;
  clothStainMesh: Mesh | null;
  clothBaseScale: number;
  clothMaxScale: number;
  hematomaMesh: Mesh | null;
  hematomaMaxScale: number;
  hematomaIntensity: number;
  pendingSpatter: PendingSpatterBurst | null;
  spurtTimer: number;
  /** Stab Tamponade state: 0.25 while embedded, 1.0 when withdrawn */
  isEmbedded: boolean;
  /** Remaining 2.5s bleeding surge after blade withdrawal */
  withdrawalSurgeRemainingSec: number;
  /** Local dynamic skin drip elongation progress (0..1) driven by live bleeding & surge */
  liveDripProgress: number;
}

interface ManagedParticleEntry {
  readonly ps: ParticleSystem;
  readonly capacity: number;
  readonly woundId: string;
  readonly role: 'stab_drip' | 'stab_arterial' | 'slash_drip' | 'slash_arterial' | 'transient';
  isEmbedded: boolean;
  withdrawalSurgeRemainingSec: number;
  baseEmitRate: number;
  isArterial: boolean;
}

function createBloodDropletTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('tex_blood_droplet_shared', { width: 64, height: 64 }, scene, true);
  tex.hasAlpha = true;
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, 64, 64);
  const g = ctx.createRadialGradient(26, 24, 3, 32, 32, 29);
  g.addColorStop(0.0, 'rgba(255, 76, 80, 1.0)');
  g.addColorStop(0.35, 'rgba(196, 12, 20, 0.98)');
  g.addColorStop(0.76, 'rgba(104, 4, 10, 0.86)');
  g.addColorStop(1.0, 'rgba(58, 0, 4, 0.0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(32, 32, 29, 0, Math.PI * 2);
  ctx.fill();
  tex.update();
  return tex;
}

function createSkinRivuletTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('tex_blood_rivulet', { width: 128, height: 256 }, scene, true);
  tex.hasAlpha = true;
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, 128, 256);

  // Thick pooling source crown at top of wound + rich sinuous primary dark-crimson gravity stream
  const crownGrad = ctx.createRadialGradient(64, 16, 4, 64, 22, 36);
  crownGrad.addColorStop(0.0, 'rgba(62, 3, 8, 0.98)');
  crownGrad.addColorStop(0.65, 'rgba(116, 7, 14, 0.88)');
  crownGrad.addColorStop(1.0, 'rgba(116, 7, 14, 0.0)');
  ctx.fillStyle = crownGrad;
  ctx.beginPath();
  ctx.ellipse(64, 18, 36, 20, 0, 0, Math.PI * 2);
  ctx.fill();

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, 'rgba(72, 3, 9, 0.98)');
  grad.addColorStop(0.42, 'rgba(118, 7, 14, 0.96)');
  grad.addColorStop(0.84, 'rgba(148, 10, 18, 0.96)');
  grad.addColorStop(1.0, 'rgba(98, 6, 12, 0.0)');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(46, 6);
  ctx.bezierCurveTo(38, 66, 52, 128, 44, 192);
  ctx.bezierCurveTo(40, 228, 50, 250, 64, 250);
  ctx.bezierCurveTo(78, 250, 88, 228, 82, 192);
  ctx.bezierCurveTo(74, 128, 86, 66, 80, 6);
  ctx.closePath();
  ctx.fill();

  // Branching right satellite trickle with glossy bead head
  ctx.fillStyle = 'rgba(108, 6, 13, 0.88)';
  ctx.beginPath();
  ctx.moveTo(82, 14);
  ctx.bezierCurveTo(96, 60, 88, 114, 96, 174);
  ctx.bezierCurveTo(99, 192, 92, 202, 87, 194);
  ctx.bezierCurveTo(81, 182, 83, 126, 76, 30);
  ctx.closePath();
  ctx.fill();

  // Branching left finer trickle
  ctx.fillStyle = 'rgba(98, 5, 11, 0.82)';
  ctx.beginPath();
  ctx.moveTo(45, 18);
  ctx.bezierCurveTo(32, 62, 39, 106, 33, 152);
  ctx.arc(36, 156, 5.5, 0, Math.PI * 2);
  ctx.fill();

  // Glossy wet specular ridge highlight down main stream
  ctx.strokeStyle = 'rgba(255, 195, 200, 0.36)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(58, 16);
  ctx.bezierCurveTo(53, 82, 62, 152, 58, 230);
  ctx.stroke();

  tex.update();
  return tex;
}

function createClothWickingTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('tex_cloth_wicking', { width: 256, height: 256 }, scene, true);
  tex.hasAlpha = true;
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, 256, 256);

  // Irregular organic wicking lobes soaked into fabric weave
  const cx = 128;
  const cy = 128;
  const lobes = [
    { dx: 0, dy: 0, rx: 98, ry: 92, a: 0.96 },
    { dx: 18, dy: 12, rx: 82, ry: 70, a: 0.82 },
    { dx: -22, dy: 16, rx: 78, ry: 74, a: 0.80 },
    { dx: 6, dy: -22, rx: 72, ry: 64, a: 0.76 },
    { dx: -10, dy: 28, rx: 68, ry: 78, a: 0.82 },
  ];

  for (const l of lobes) {
    const g = ctx.createRadialGradient(cx + l.dx, cy + l.dy, 10, cx + l.dx, cy + l.dy, l.rx);
    g.addColorStop(0.0, `rgba(58, 3, 8, ${l.a})`);
    g.addColorStop(0.58, `rgba(92, 6, 13, ${l.a * 0.9})`);
    g.addColorStop(0.84, `rgba(122, 12, 20, ${l.a * 0.52})`);
    g.addColorStop(1.0, 'rgba(122, 12, 20, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx + l.dx, cy + l.dy, l.rx, l.ry, 0.35, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle fabric weave fiber grain
  ctx.strokeStyle = 'rgba(28, 2, 5, 0.24)';
  ctx.lineWidth = 1;
  for (let i = 28; i < 228; i += 6) {
    ctx.beginPath();
    ctx.moveTo(28, i);
    ctx.lineTo(228, i);
    ctx.stroke();
  }

  tex.update();
  return tex;
}

function createHematomaTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('tex_subcut_hematoma', { width: 256, height: 256 }, scene, true);
  tex.hasAlpha = true;
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, 256, 256);

  const g = ctx.createRadialGradient(128, 128, 16, 128, 128, 118);
  g.addColorStop(0.0, 'rgba(42, 10, 34, 0.72)');
  g.addColorStop(0.45, 'rgba(66, 18, 52, 0.56)');
  g.addColorStop(0.75, 'rgba(84, 32, 62, 0.26)');
  g.addColorStop(1.0, 'rgba(84, 32, 62, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle mottled ecchymosis blotches
  for (let i = 0; i < 14; i++) {
    const ang = (i / 14) * Math.PI * 2 + (i % 3) * 0.25;
    const r = 34 + (i % 4) * 16;
    const bx = 128 + Math.cos(ang) * r;
    const by = 128 + Math.sin(ang) * r;
    const bg = ctx.createRadialGradient(bx, by, 2, bx, by, 26);
    bg.addColorStop(0, 'rgba(52, 12, 46, 0.36)');
    bg.addColorStop(1, 'rgba(52, 12, 46, 0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(bx, by, 26, 0, Math.PI * 2);
    ctx.fill();
  }

  tex.update();
  return tex;
}

function createBloodPoolTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('tex_ground_blood_pool', { width: 256, height: 256 }, scene, true);
  tex.hasAlpha = true;
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, 256, 256);

  // Thick organic multi-lobe glossy blood puddle (256x256 mobile-safe resolution)
  const cx = 128;
  const cy = 128;
  ctx.save();
  ctx.beginPath();
  const pts = 48;
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const r =
      98 +
      13 * Math.sin(a * 3 + 0.6) +
      9 * Math.cos(a * 5 - 0.9) +
      5 * Math.sin(a * 7 + 1.4);
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();

  const g = ctx.createRadialGradient(cx - 10, cy - 8, 8, cx, cy, 120);
  g.addColorStop(0.0, 'rgba(42, 2, 5, 1.0)');
  g.addColorStop(0.45, 'rgba(84, 4, 10, 0.99)');
  g.addColorStop(0.78, 'rgba(126, 8, 15, 0.96)');
  g.addColorStop(0.93, 'rgba(116, 7, 14, 0.72)');
  g.addColorStop(1.0, 'rgba(92, 5, 10, 0.0)');
  ctx.fillStyle = g;
  ctx.fill();

  // Subtle wet specular sheen crescent across pool surface
  const sheen = ctx.createRadialGradient(cx - 28, cy - 26, 4, cx - 22, cy - 22, 62);
  sheen.addColorStop(0.0, 'rgba(255, 165, 175, 0.22)');
  sheen.addColorStop(0.6, 'rgba(215, 65, 78, 0.08)');
  sheen.addColorStop(1.0, 'rgba(200, 40, 50, 0.0)');
  ctx.fillStyle = sheen;
  ctx.beginPath();
  ctx.ellipse(cx - 24, cy - 22, 54, 34, -0.45, 0, Math.PI * 2);
  ctx.fill();

  // Dense satellite spatter droplets around main pool
  const splatters = [
    [228, 110, 5.5],
    [236, 124, 3.6],
    [30, 158, 5.0],
    [54, 218, 4.8],
    [198, 206, 6.2],
    [78, 30, 4.2],
    [180, 36, 4.6],
    [214, 176, 3.8],
    [40, 88, 4.2],
    [146, 232, 4.0],
  ];
  ctx.fillStyle = 'rgba(104, 6, 13, 0.92)';
  for (const [sx, sy, sr] of splatters) {
    ctx.beginPath();
    ctx.ellipse(sx, sy, sr, sr * 0.76, sx * 0.02, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  tex.update();
  return tex;
}

/**
 * Forensic 3D Blood Simulation System:
 * - Back-spatter (entry mist) & Forward-spatter (exit cone)
 * - Arterial HR-pulsed Spurting (bright oxygenated red) vs Venous thick dark glossy Oozing
 * - Entry & Exit perforation blood spray + gravity streaks for long blades
 * - Stab Tamponade (25% bleed while embedded) + 2.5s bleeding surge on withdrawal
 * - Skin gravity drips vs Cloth radial wicking (via character surfaceTypes)
 * - World-anchored glossy Ground Blood Pool (y = 0.002) driven by live ATLS bloodLossMl
 *
 * Mobile GPU Safety:
 * - All meshes have isPickable = false
 * - Max 6 active bleeding ParticleSystems & <= 750 total particles across all modes
 * - All cached procedural textures <= 256x256 and NEVER disposed on clearAll()
 */
export class BloodSimulationSystem {
  private readonly scene: Scene;
  private readonly bodyBloodRoot: TransformNode;
  private readonly worldBloodRoot: TransformNode;
  private readonly getSurfaceType: (meshName: string) => SurfaceType;
  private readonly onSurgeBloodLossMl?: (deltaMl: number) => void;

  // Shared materials & textures (created once, <= 256x256, NEVER disposed on shot clear)
  private readonly dropletTex: DynamicTexture;
  private readonly matArterialDrop: PBRMaterial;
  private readonly matVenousDrop: PBRMaterial;
  private readonly matSkinRivulet: PBRMaterial;
  private readonly matClothStain: StandardMaterial;
  private readonly matHematoma: StandardMaterial;
  private readonly matBloodPool: PBRMaterial;

  // Ground Blood Pool (outside subjectRig at y = 0.002)
  private readonly groundPoolMesh: Mesh;
  private poolCenterX = 0;
  private poolCenterZ = 0.02;
  private poolCurrentScale = 0;

  private readonly woundSites: WoundBloodSite[] = [];
  private readonly droplets: AnimatedBloodDroplet[] = [];
  private readonly activeParticleSystems: ManagedParticleEntry[] = [];

  private timeLapseMinutes = 0;
  private graphicsMode: GraphicsQualityMode = 'high';
  private heartPulseAccum = 0;
  private pulseClockSec = 0;
  private latestShotNumber = 0;

  constructor(
    scene: Scene,
    subjectRig: TransformNode,
    getSurfaceType: (meshName: string) => SurfaceType,
    onSurgeBloodLossMl?: (deltaMl: number) => void
  ) {
    this.scene = scene;
    this.getSurfaceType = getSurfaceType;
    this.onSurgeBloodLossMl = onSurgeBloodLossMl;

    // Body-attached blood (skin drips, cloth wicking, hematomas) moves with subjectRig recoil
    this.bodyBloodRoot = new TransformNode('blood_body_attached_root', scene);
    this.bodyBloodRoot.parent = subjectRig;

    // World-space blood (spatter droplets, arterial jets, ground pool) stays anchored in world space
    this.worldBloodRoot = new TransformNode('blood_world_root', scene);

    this.dropletTex = createBloodDropletTexture(scene);

    // 1. Bright oxygenated arterial blood droplet material (glossy wet scarlet)
    this.matArterialDrop = new PBRMaterial('mat_blood_arterial', scene);
    this.matArterialDrop.albedoColor = new Color3(0.84, 0.025, 0.045);
    this.matArterialDrop.emissiveColor = new Color3(0.20, 0.012, 0.016);
    this.matArterialDrop.metallic = 0.05;
    this.matArterialDrop.roughness = 0.08;
    this.matArterialDrop.clearCoat.isEnabled = true;
    this.matArterialDrop.clearCoat.intensity = 1.0;
    this.matArterialDrop.clearCoat.roughness = 0.04;

    // 2. Dark deoxygenated venous blood droplet material (thick glossy dark crimson)
    this.matVenousDrop = new PBRMaterial('mat_blood_venous', scene);
    this.matVenousDrop.albedoColor = new Color3(0.28, 0.008, 0.018);
    this.matVenousDrop.emissiveColor = new Color3(0.05, 0.002, 0.005);
    this.matVenousDrop.metallic = 0.04;
    this.matVenousDrop.roughness = 0.10;
    this.matVenousDrop.clearCoat.isEnabled = true;
    this.matVenousDrop.clearCoat.intensity = 0.95;
    this.matVenousDrop.clearCoat.roughness = 0.05;

    // 3. Thick glossy skin gravity blood rivulet material
    const rivuletTex = createSkinRivuletTexture(scene);
    this.matSkinRivulet = new PBRMaterial('mat_blood_skin_rivulet', scene);
    this.matSkinRivulet.albedoTexture = rivuletTex;
    this.matSkinRivulet.useAlphaFromAlbedoTexture = true;
    this.matSkinRivulet.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.matSkinRivulet.albedoColor = new Color3(0.85, 0.05, 0.08);
    this.matSkinRivulet.emissiveColor = new Color3(0.08, 0.004, 0.008);
    this.matSkinRivulet.metallic = 0.05;
    this.matSkinRivulet.roughness = 0.07;
    this.matSkinRivulet.clearCoat.isEnabled = true;
    this.matSkinRivulet.clearCoat.intensity = 1.0;
    this.matSkinRivulet.clearCoat.roughness = 0.04;
    this.matSkinRivulet.backFaceCulling = false;
    this.matSkinRivulet.twoSidedLighting = true;
    this.matSkinRivulet.zOffset = -4.2;

    // 4. Matte fabric cloth-wicking stain material
    const clothTex = createClothWickingTexture(scene);
    this.matClothStain = new StandardMaterial('mat_blood_cloth_wicking', scene);
    this.matClothStain.diffuseTexture = clothTex;
    this.matClothStain.diffuseTexture.hasAlpha = true;
    this.matClothStain.useAlphaFromDiffuseTexture = true;
    this.matClothStain.specularColor = new Color3(0.06, 0.01, 0.01);
    this.matClothStain.backFaceCulling = false;
    this.matClothStain.zOffset = -3.8;

    // 5. Translucent subcutaneous hematoma (bruising) material
    const hematomaTex = createHematomaTexture(scene);
    this.matHematoma = new StandardMaterial('mat_blood_hematoma', scene);
    this.matHematoma.diffuseTexture = hematomaTex;
    this.matHematoma.diffuseTexture.hasAlpha = true;
    this.matHematoma.useAlphaFromDiffuseTexture = true;
    this.matHematoma.specularColor = new Color3(0.02, 0.01, 0.02);
    this.matHematoma.backFaceCulling = false;
    this.matHematoma.zOffset = -2.4;

    // 6. Thick glossy Ground Blood Pool material (y = 0.002)
    const poolTex = createBloodPoolTexture(scene);
    this.matBloodPool = new PBRMaterial('mat_ground_blood_pool', scene);
    this.matBloodPool.albedoTexture = poolTex;
    this.matBloodPool.useAlphaFromAlbedoTexture = true;
    this.matBloodPool.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.matBloodPool.albedoColor = new Color3(0.82, 0.04, 0.07);
    this.matBloodPool.emissiveColor = new Color3(0.06, 0.004, 0.008);
    this.matBloodPool.metallic = 0.06;
    this.matBloodPool.roughness = 0.06;
    this.matBloodPool.clearCoat.isEnabled = true;
    this.matBloodPool.clearCoat.intensity = 1.0;
    this.matBloodPool.clearCoat.roughness = 0.04;
    this.matBloodPool.zOffset = -1.5;

    this.groundPoolMesh = MeshBuilder.CreateDisc(
      'ground_blood_pool_disc',
      { radius: 0.82, tessellation: 44 },
      scene
    );
    this.groundPoolMesh.rotation.x = Math.PI / 2;
    this.groundPoolMesh.position.set(0, 0.002, 0.02);
    this.groundPoolMesh.material = this.matBloodPool;
    this.groundPoolMesh.isPickable = false;
    this.groundPoolMesh.setEnabled(false);
    this.groundPoolMesh.parent = this.worldBloodRoot;
  }

  /** Returns shared 64x64 cached blood droplet texture (<= 256x256) */
  getDropletTexture(): DynamicTexture {
    return this.dropletTex;
  }

  /**
   * Registers an active bleeding ParticleSystem under strict mobile WebGL caps:
   * max 6 active bleeding particle systems and <= 750 total particles across all modes.
   * Oldest particle systems are cleanly evicted FIFO without touching wound meshes or cached textures.
   */
  registerBleedingParticleSystem(
    ps: ParticleSystem,
    capacity: number,
    woundId: string,
    role: ManagedParticleEntry['role'],
    opts?: { isEmbedded?: boolean; baseEmitRate?: number; isArterial?: boolean }
  ): void {
    const safeCap = Math.max(10, Math.min(180, Math.round(capacity)));
    const getTotalParticles = (): number =>
      this.activeParticleSystems.reduce((sum, item) => sum + item.capacity, 0);

    while (
      this.activeParticleSystems.length >= MAX_ACTIVE_BLEEDING_PARTICLE_SYSTEMS ||
      (this.activeParticleSystems.length > 0 &&
        getTotalParticles() + safeCap > MAX_TOTAL_BLEEDING_PARTICLES)
    ) {
      const oldest = this.activeParticleSystems.shift();
      if (oldest) {
        this.disposeParticleSystemSafely(oldest.ps);
      }
    }

    this.activeParticleSystems.push({
      ps,
      capacity: safeCap,
      woundId,
      role,
      isEmbedded: opts?.isEmbedded ?? false,
      withdrawalSurgeRemainingSec: 0,
      baseEmitRate: opts?.baseEmitRate ?? ps.emitRate,
      isArterial: opts?.isArterial ?? false,
    });
  }

  /** Unregisters and safely disposes a specific ParticleSystem (e.g. transient cast-off after cut) */
  unregisterBleedingParticleSystem(ps: ParticleSystem): void {
    const idx = this.activeParticleSystems.findIndex((entry) => entry.ps === ps);
    if (idx >= 0) {
      this.activeParticleSystems.splice(idx, 1);
    }
    this.disposeParticleSystemSafely(ps);
  }

  private disposeParticleSystemSafely(ps: ParticleSystem): void {
    ps.emitRate = 0;
    ps.particleTexture = null;
    ps.stop();
    ps.dispose(false);
  }

  setGraphicsMode(mode: GraphicsQualityMode): void {
    this.graphicsMode = mode;
  }

  setTimeLapseMinutes(minutes: number): void {
    this.timeLapseMinutes = Math.max(0, Math.min(30, minutes));
    this.applyTimeLapseToWoundSites();
  }

  getTimeLapseMinutes(): number {
    return this.timeLapseMinutes;
  }

  /**
   * Synchronizes the latest firearm shot's blood decals, bruises, back-spatter (u >= 0.35),
   * and exit wounds / forward-spatter (u >= 0.85) strictly to the Slow-Mo / Scrubber progress.
   * Committed Stab & Slash blood sites ALWAYS remain visible.
   */
  syncLatestShotProgress(u01: number): void {
    const u = Math.max(0, Math.min(1, u01));
    let anyEnabled = false;

    for (const site of this.woundSites) {
      if (site.sourceMode !== 'firearm' || site.shotNumber < this.latestShotNumber) {
        site.root.setEnabled(true);
        anyEnabled = true;
        continue;
      }

      const shouldShow = u >= site.appearAtU;
      site.root.setEnabled(shouldShow);
      if (shouldShow) {
        anyEnabled = true;
        if (site.pendingSpatter && !site.pendingSpatter.fired) {
          site.pendingSpatter.fired = true;
          const sp = site.pendingSpatter;
          this.spawnSpatterBurst(
            sp.origin,
            sp.dir,
            sp.count,
            sp.spreadRad,
            sp.speedBase,
            sp.isArterial,
            sp.radiusBase
          );
        }
      } else if (site.pendingSpatter) {
        // Re-arm spatter burst when scrubbing backward before impact/exit so replay fires crisply again
        site.pendingSpatter.fired = false;
      }
    }

    if (!anyEnabled) {
      this.poolCurrentScale = 0;
      this.groundPoolMesh.setEnabled(false);
    }
  }

  recordShotBlood(report: ShotReport): void {
    const isArterial =
      report.directOrgans.some((id) => ARTERIAL_ORGANS.has(id)) ||
      report.fragmentOrgans.some((id) => ARTERIAL_ORGANS.has(id)) ||
      report.zonesHit.some((z) => ARTERIAL_ZONES.has(z));

    const hitProjectiles = report.projectiles.filter((p) => p.hitCharacter && p.entryPoint);
    if (hitProjectiles.length === 0) return;

    // Ensure all previous wounds remain visible before registering the new shot starting at u = 0
    for (const prevSite of this.woundSites) {
      prevSite.root.setEnabled(true);
      if (prevSite.pendingSpatter) prevSite.pendingSpatter.fired = true;
    }
    this.latestShotNumber = report.shotNumber;

    const primaryEntry = hitProjectiles[0].entryPoint!;
    this.biasPoolCenter(primaryEntry.x, primaryEntry.z);

    const maxSitesThisShot =
      report.weapon.pelletCount > 8
        ? this.graphicsMode === 'smooth'
          ? 3
          : 5
        : report.weapon.pelletCount > 1
          ? this.graphicsMode === 'smooth'
            ? 3
            : 4
          : 1;

    const selected = hitProjectiles.slice(0, maxSitesThisShot);
    const momentumFactor = Math.min(
      2.2,
      Math.max(
        0.55,
        (report.weapon.projectileMassGrams * report.ballistics.impactVelocityMs) / 4800
      )
    );

    const woundId = `firearm_${report.shotNumber}`;

    for (let i = 0; i < selected.length; i++) {
      const proj = selected[i];
      const entryPos = new Vector3(proj.entryPoint!.x, proj.entryPoint!.y, proj.entryPoint!.z);
      const entryNorm = proj.entryNormal
        ? new Vector3(proj.entryNormal.x, proj.entryNormal.y, proj.entryNormal.z).normalize()
        : new Vector3(0, 0, 1);
      const hitMeshName = proj.hitMeshNames[0] || report.hitMeshNames[0] || '';
      const surfaceType = this.getSurfaceType(hitMeshName);

      // Deferred Back-spatter burst: fires ONLY when bullet reaches entry skin (u >= 0.35)
      let entrySpatter: PendingSpatterBurst | null = null;
      if (i < 2) {
        const backCount =
          this.graphicsMode === 'smooth'
            ? 3
            : report.forensic.isContactRange || report.weapon.category === 'shotgun'
              ? 8
              : 5;
        entrySpatter = {
          origin: entryPos.add(entryNorm.scale(0.01)),
          dir: entryNorm.clone(),
          count: backCount,
          spreadRad: 0.55,
          speedBase: 0.9 + momentumFactor * 0.4,
          isArterial,
          radiusBase: 0.0042,
          fired: false,
        };
      }

      // 1. Entry wound blood site (hidden until u >= 0.35)
      this.createWoundSite({
        woundId,
        sourceMode: 'firearm',
        shotNumber: report.shotNumber,
        appearAtU: 0.35,
        worldPos: entryPos,
        normal: entryNorm,
        isArterial,
        isExit: false,
        surfaceType,
        momentumFactor,
        heavyBruising: report.weapon.isSlug || proj.hitBone || report.weapon.expandsOnImpact,
        pendingSpatter: entrySpatter,
        isEmbedded: false,
        startEnabled: false,
        liftSlot: report.shotNumber % 15,
      });

      // 2. Exit wound blood site + Deferred Forward-spatter cone (hidden until u >= 0.85)
      if (proj.isThroughAndThrough && proj.exitPoint) {
        const exitPos = new Vector3(proj.exitPoint.x, proj.exitPoint.y, proj.exitPoint.z);
        const exitNorm = proj.exitNormal
          ? new Vector3(proj.exitNormal.x, proj.exitNormal.y, proj.exitNormal.z).normalize()
          : entryNorm.scale(-1);
        const exitMeshName = proj.hitMeshNames[proj.hitMeshNames.length - 1] || hitMeshName;
        const exitSurface = this.getSurfaceType(exitMeshName);

        let exitSpatter: PendingSpatterBurst | null = null;
        if (i < 2) {
          const fwdCount =
            this.graphicsMode === 'smooth'
              ? 6
              : Math.min(18, Math.round(9 + proj.exitToEntryRatio * 2.4));
          exitSpatter = {
            origin: exitPos.add(exitNorm.scale(0.014)),
            dir: exitNorm.clone(),
            count: fwdCount,
            spreadRad: 0.38,
            speedBase: 1.45 + Math.min(1.6, proj.residualVelocityMs / 360),
            isArterial,
            radiusBase: 0.0058,
            fired: false,
          };
        }

        this.createWoundSite({
          woundId,
          sourceMode: 'firearm',
          shotNumber: report.shotNumber,
          appearAtU: 0.85,
          worldPos: exitPos,
          normal: exitNorm,
          isArterial,
          isExit: true,
          surfaceType: exitSurface,
          momentumFactor: Math.min(2.4, momentumFactor * (0.85 + proj.exitToEntryRatio * 0.3)),
          heavyBruising: true,
          pendingSpatter: exitSpatter,
          isEmbedded: false,
          startEnabled: false,
          liftSlot: report.shotNumber % 15,
        });
      }
    }

    this.pruneExcessWoundSites();
    this.applyTimeLapseToWoundSites();
    this.syncLatestShotProgress(0);
  }

  /**
   * Stab Mode Blood Integration:
   * - Heavy entry blood spray/drips on puncture (plus exit spray/drips via recordStabExitBlood on perforation)
   * - Vivid oxygenated pulsatile arterial spurts when hitting heart or major vessels
   * - Dark glossy venous oozing/drips for soft tissue & venous organs
   * - Tamponade effect (25% bleed rate while blade stays embedded, followed by 2.5s surge on withdrawal)
   * - Thick glossy skin gravity drip streaks (or cloth wicking) + cumulative floor blood pool contribution
   */
  recordStabBlood(input: StabBloodInput): void {
    const entryNorm = input.entryNormal.clone().normalize();
    const surfaceType = this.getSurfaceType(input.entryMeshName);
    const depthFactor = Math.max(0.65, Math.min(2.1, input.depthCm / 9));

    this.biasPoolCenter(input.entryPoint.x, input.entryPoint.z);

    // 1. Immediate rich entry puncture blood spray burst
    const sprayCount = this.graphicsMode === 'smooth' ? 7 : input.isArterial ? 14 : 10;
    this.spawnSpatterBurst(
      input.entryPoint.add(entryNorm.scale(0.01)),
      entryNorm.clone(),
      sprayCount,
      0.56,
      (input.isArterial ? 1.32 : 0.86) * (input.isEmbedded ? 0.72 : 1.0),
      input.isArterial,
      0.0052
    );

    // 2. Entry glossy skin drip streak / cloth stain + optional hilt bruise hematoma
    this.createWoundSite({
      woundId: input.woundId,
      sourceMode: 'stab',
      shotNumber: 0,
      appearAtU: 0,
      worldPos: input.entryPoint,
      normal: entryNorm,
      isArterial: input.isArterial,
      isExit: false,
      surfaceType,
      momentumFactor: depthFactor,
      heavyBruising: input.hiltBruise || input.depthCm >= 12,
      pendingSpatter: null,
      isEmbedded: input.isEmbedded,
      startEnabled: true,
      liftSlot: input.zOffsetSlot,
    });

    // 3. Continuous stab wound drip ParticleSystem (Tamponade-modulated: 25% while embedded)
    const dripCap = this.graphicsMode === 'smooth' ? 65 : 105;
    const baseDripRate = 26 + Math.min(34, input.depthCm * 1.8);
    const dripPs = new ParticleSystem(`stab_blood_drips_${input.woundId}`, dripCap, this.scene);
    dripPs.particleTexture = this.dropletTex;
    dripPs.emitter = input.entryPoint.add(entryNorm.scale(0.005));
    dripPs.minEmitBox = new Vector3(-0.005, -0.005, -0.005);
    dripPs.maxEmitBox = new Vector3(0.005, 0.005, 0.005);
    dripPs.minSize = 0.006;
    dripPs.maxSize = 0.0145;
    dripPs.minLifeTime = 0.7;
    dripPs.maxLifeTime = 1.55;
    dripPs.direction1 = entryNorm.scale(0.18).add(new Vector3(-0.07, -0.22, -0.07));
    dripPs.direction2 = entryNorm.scale(0.36).add(new Vector3(0.07, -0.03, 0.07));
    dripPs.minEmitPower = 0.06;
    dripPs.maxEmitPower = 0.28;
    dripPs.gravity = new Vector3(0, -2.35, 0);
    dripPs.color1 = input.isArterial
      ? new Color4(0.92, 0.035, 0.055, 0.98)
      : new Color4(0.46, 0.012, 0.024, 0.98);
    dripPs.color2 = input.isArterial
      ? new Color4(0.66, 0.018, 0.032, 0.94)
      : new Color4(0.22, 0.004, 0.012, 0.92);
    dripPs.colorDead = new Color4(0.14, 0.0, 0.008, 0);
    dripPs.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    dripPs.emitRate = Math.round(
      baseDripRate * (input.isEmbedded ? STAB_TAMPONADE_RATE_MULT : 1.0)
    );
    dripPs.start();

    this.registerBleedingParticleSystem(dripPs, dripCap, input.woundId, 'stab_drip', {
      isEmbedded: input.isEmbedded,
      baseEmitRate: baseDripRate,
      isArterial: input.isArterial,
    });

    // 4. Vivid oxygenated pulsatile arterial spurt ParticleSystem when heart or major vessel is punctured
    if (input.isArterial) {
      const artCap = this.graphicsMode === 'smooth' ? 75 : 110;
      const artPs = new ParticleSystem(`stab_blood_arterial_${input.woundId}`, artCap, this.scene);
      artPs.particleTexture = this.dropletTex;
      artPs.emitter = input.entryPoint.add(entryNorm.scale(0.006));
      artPs.minSize = 0.0055;
      artPs.maxSize = 0.014;
      artPs.minLifeTime = 0.36;
      artPs.maxLifeTime = 0.78;
      artPs.direction1 = entryNorm.scale(0.9).add(new Vector3(-0.18, 0.16, -0.18));
      artPs.direction2 = entryNorm.scale(1.38).add(new Vector3(0.18, 0.46, 0.18));
      artPs.minEmitPower = 0.78;
      artPs.maxEmitPower = 1.65;
      artPs.gravity = new Vector3(0, -3.5, 0);
      artPs.color1 = new Color4(0.98, 0.045, 0.06, 1.0);
      artPs.color2 = new Color4(0.76, 0.02, 0.035, 0.95);
      artPs.colorDead = new Color4(0.32, 0.008, 0.018, 0);
      artPs.blendMode = ParticleSystem.BLENDMODE_STANDARD;
      artPs.emitRate = 0;
      artPs.start();

      this.registerBleedingParticleSystem(artPs, artCap, input.woundId, 'stab_arterial', {
        isEmbedded: input.isEmbedded,
        baseEmitRate: 155,
        isArterial: true,
      });
    }

    // Optional immediate exit wound if caller passed exitPoint synchronously
    if (input.exitPoint && input.exitNormal) {
      this.recordStabExitBlood({
        woundId: input.woundId,
        exitPoint: input.exitPoint,
        exitNormal: input.exitNormal,
        exitMeshName: input.exitMeshName ?? input.entryMeshName,
        isArterial: input.isArterial,
        isEmbedded: input.isEmbedded,
        depthCm: input.depthCm,
        zOffsetSlot: input.zOffsetSlot,
      });
      return;
    }

    this.pruneExcessWoundSites();
    this.applyTimeLapseToWoundSites();
  }

  /**
   * Perforating Exit Wound Blood (e.g., Katana bursting out the back of the torso):
   * - Outward exit blood spray cone on skin breach
   * - Thick glossy dark-crimson gravity blood rivulet streaming down the back
   * - Continuous Tamponade-modulated exit blood drips (managed inside global 6-emitter / 750-particle cap)
   */
  recordStabExitBlood(input: StabExitBloodInput): void {
    const exitNorm = input.exitNormal.clone().normalize();
    const exitSurface = this.getSurfaceType(input.exitMeshName ?? '');
    const depthFactor = Math.max(0.75, Math.min(2.2, input.depthCm / 9));

    // 1. Outward perforating back-exit spray cone
    const exitSprayCount = this.graphicsMode === 'smooth' ? 8 : input.isArterial ? 16 : 12;
    this.spawnSpatterBurst(
      input.exitPoint.add(exitNorm.scale(0.012)),
      exitNorm.clone(),
      exitSprayCount,
      0.46,
      input.isArterial ? 1.48 : 1.08,
      input.isArterial,
      0.0056
    );

    // 2. Thick glossy gravity blood streak trickling down back exit wound
    this.createWoundSite({
      woundId: input.woundId,
      sourceMode: 'stab',
      shotNumber: 0,
      appearAtU: 0,
      worldPos: input.exitPoint,
      normal: exitNorm,
      isArterial: input.isArterial,
      isExit: true,
      surfaceType: exitSurface,
      momentumFactor: depthFactor * 1.25,
      heavyBruising: true,
      pendingSpatter: null,
      isEmbedded: input.isEmbedded,
      startEnabled: true,
      liftSlot: input.zOffsetSlot,
    });

    // 3. Continuous exit wound drip emitter (Tamponade-modulated, surges strongly upon blade withdrawal)
    const exitCap = this.graphicsMode === 'smooth' ? 60 : 95;
    const baseExitDripRate = 28 + Math.min(32, input.depthCm * 1.5);
    const exitPs = new ParticleSystem(`stab_exit_drips_${input.woundId}`, exitCap, this.scene);
    exitPs.particleTexture = this.dropletTex;
    exitPs.emitter = input.exitPoint.add(exitNorm.scale(0.006));
    exitPs.minEmitBox = new Vector3(-0.005, -0.005, -0.005);
    exitPs.maxEmitBox = new Vector3(0.005, 0.005, 0.005);
    exitPs.minSize = 0.006;
    exitPs.maxSize = 0.015;
    exitPs.minLifeTime = 0.72;
    exitPs.maxLifeTime = 1.6;
    exitPs.direction1 = exitNorm.scale(0.22).add(new Vector3(-0.08, -0.22, -0.08));
    exitPs.direction2 = exitNorm.scale(0.42).add(new Vector3(0.08, -0.02, 0.08));
    exitPs.minEmitPower = 0.08;
    exitPs.maxEmitPower = 0.32;
    exitPs.gravity = new Vector3(0, -2.4, 0);
    exitPs.color1 = input.isArterial
      ? new Color4(0.94, 0.04, 0.058, 0.98)
      : new Color4(0.44, 0.01, 0.022, 0.98);
    exitPs.color2 = new Color4(0.24, 0.005, 0.014, 0.92);
    exitPs.colorDead = new Color4(0.14, 0.0, 0.008, 0);
    exitPs.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    exitPs.emitRate = Math.round(
      baseExitDripRate * (input.isEmbedded ? STAB_TAMPONADE_RATE_MULT : 1.0)
    );
    exitPs.start();

    this.registerBleedingParticleSystem(exitPs, exitCap, input.woundId, 'stab_drip', {
      isEmbedded: input.isEmbedded,
      baseEmitRate: baseExitDripRate,
      isArterial: input.isArterial,
    });

    this.pruneExcessWoundSites();
    this.applyTimeLapseToWoundSites();
  }

  /**
   * Updates Tamponade state for a committed stab wound.
   * When blade transitions embedded -> withdrawn, triggers an immediate heavy blood gush
   * from BOTH entry and exit wounds followed by a 2.5s bleeding surge across drips, arterial spurts, skin streaks & floor pool.
   */
  setStabEmbedded(woundId: string, isEmbedded: boolean): void {
    for (const site of this.woundSites) {
      if (site.woundId !== woundId) continue;
      const wasEmbedded = site.isEmbedded;
      site.isEmbedded = isEmbedded;

      if (wasEmbedded && !isEmbedded) {
        site.withdrawalSurgeRemainingSec = STAB_WITHDRAWAL_SURGE_DURATION_SEC;

        // Dramatic outward blood gush upon releasing blade Tamponade
        const worldMat = this.bodyBloodRoot.getWorldMatrix();
        const worldOrigin = Vector3.TransformCoordinates(site.worldOriginLocal, worldMat);
        const worldNorm = Vector3.TransformNormal(site.normalLocal, worldMat).normalize();
        const gushCount = this.graphicsMode === 'smooth' ? 9 : site.isArterial ? 18 : 13;
        this.spawnSpatterBurst(
          worldOrigin.add(worldNorm.scale(0.01)),
          worldNorm.add(new Vector3(0, 0.16, 0)).normalize(),
          gushCount,
          0.42,
          site.isArterial ? 1.75 : 1.15,
          site.isArterial,
          0.0058
        );
      } else if (isEmbedded) {
        site.withdrawalSurgeRemainingSec = 0;
      }
    }

    for (const psEntry of this.activeParticleSystems) {
      if (psEntry.woundId !== woundId) continue;
      const wasEmbedded = psEntry.isEmbedded;
      psEntry.isEmbedded = isEmbedded;
      if (wasEmbedded && !isEmbedded) {
        psEntry.withdrawalSurgeRemainingSec = STAB_WITHDRAWAL_SURGE_DURATION_SEC;
      } else if (isEmbedded) {
        psEntry.withdrawalSurgeRemainingSec = 0;
      }
    }
  }

  /**
   * Slash Mode Blood Integration:
   * Creates spatter bursts and thick glossy persistent skin drip streaks along the slash arc,
   * driving cumulative floor blood pool growth.
   */
  recordSlashBlood(input: SlashBloodInput): void {
    const n = input.arcPoints.length;
    if (n < 2) return;

    const midIdx = Math.floor(n * 0.45);
    const midPt = input.arcPoints[midIdx];
    this.biasPoolCenter(midPt.x, midPt.z);

    // Place 2–3 thick gravity drip streaks along the deepest span of the cut
    const sampleIndices =
      n >= 10
        ? [Math.floor(n * 0.25), Math.floor(n * 0.5), Math.floor(n * 0.75)]
        : n >= 5
          ? [Math.floor(n * 0.35), Math.floor(n * 0.65)]
          : [midIdx];
    const momentum = Math.max(0.75, Math.min(2.1, input.maxDepthCm / 5.5));

    // Immediate slash spray spatter along center of incision
    const midNorm = input.arcNormals[midIdx].clone().normalize();
    this.spawnSpatterBurst(
      midPt.add(midNorm.scale(0.008)),
      midNorm.add(new Vector3(0, 0.15, 0)).normalize(),
      this.graphicsMode === 'smooth' ? 6 : input.isArterial ? 14 : 9,
      0.58,
      input.isArterial ? 1.45 : 0.95,
      input.isArterial,
      0.0052
    );

    for (const idx of sampleIndices) {
      this.createWoundSite({
        woundId: input.woundId,
        sourceMode: 'slash',
        shotNumber: 0,
        appearAtU: 0,
        worldPos: input.arcPoints[idx],
        normal: input.arcNormals[idx],
        isArterial: input.isArterial,
        isExit: false,
        surfaceType: 'skin',
        momentumFactor: momentum,
        heavyBruising: false,
        pendingSpatter: null,
        isEmbedded: false,
        startEnabled: true,
        liftSlot: input.zOffsetSlot,
      });
    }

    this.pruneExcessWoundSites();
    this.applyTimeLapseToWoundSites();
  }

  /** Disposes blood sites & particle systems belonging to a single FIFO-evicted wound */
  removeWoundBlood(woundId: string): void {
    for (let i = this.woundSites.length - 1; i >= 0; i--) {
      const site = this.woundSites[i];
      if (site.woundId !== woundId) continue;
      for (const m of site.meshes) m.dispose(false, false);
      site.root.dispose(true, false);
      this.woundSites.splice(i, 1);
    }
    for (let i = this.activeParticleSystems.length - 1; i >= 0; i--) {
      if (this.activeParticleSystems[i].woundId !== woundId) continue;
      this.disposeParticleSystemSafely(this.activeParticleSystems[i].ps);
      this.activeParticleSystems.splice(i, 1);
    }
  }

  private biasPoolCenter(x: number, z: number): void {
    this.poolCenterX = Math.max(-0.22, Math.min(0.22, x * 0.45));
    this.poolCenterZ = Math.max(-0.18, Math.min(0.18, z * 0.4));
  }

  private pruneExcessWoundSites(): void {
    // Allow up to 36 blood sites (matching 30-wound registry including entry+exit pairs)
    const maxWoundSites = this.graphicsMode === 'smooth' ? 24 : 36;
    while (this.woundSites.length > maxWoundSites) {
      const oldest = this.woundSites.shift();
      if (oldest) {
        for (const m of oldest.meshes) m.dispose(false, false);
        oldest.root.dispose(true, false);
      }
    }
  }

  private createWoundSite(opts: {
    woundId: string;
    sourceMode: 'firearm' | 'stab' | 'slash';
    shotNumber: number;
    appearAtU: number;
    worldPos: Vector3;
    normal: Vector3;
    isArterial: boolean;
    isExit: boolean;
    surfaceType: SurfaceType;
    momentumFactor: number;
    heavyBruising: boolean;
    pendingSpatter: PendingSpatterBurst | null;
    isEmbedded: boolean;
    startEnabled: boolean;
    liftSlot: number;
  }): void {
    const siteId = `blood_site_${opts.woundId}_${Math.floor(Math.random() * 10000)}`;
    const root = new TransformNode(siteId, this.scene);
    root.parent = this.bodyBloodRoot;
    const meshes: Mesh[] = [];

    const n = opts.normal.clone().normalize();
    const liftExtra = (opts.liftSlot % 15) * 0.00014;
    const pos = opts.worldPos.add(n.scale(0.0028 + liftExtra));

    // Align tangent plane facing outward along normal with local -Y pointing downward (gravity)
    const down = new Vector3(0, -1, 0);
    let downTangent = down.subtract(n.scale(Vector3.Dot(down, n)));
    if (downTangent.lengthSquared() < 0.001) {
      downTangent = new Vector3(0, 0, -1);
    } else {
      downTangent.normalize();
    }
    const upTangent = downTangent.scale(-1);
    const makeAlignedQuat = (): Quaternion => Quaternion.FromLookDirectionRH(n, upTangent);

    let skinRivuletMesh: Mesh | null = null;
    let skinRivuletMaxLen = 0.14;
    let clothStainMesh: Mesh | null = null;
    let clothBaseScale = 0.032;
    let clothMaxScale = 0.135;
    let hematomaMesh: Mesh | null = null;
    let hematomaMaxScale = 0.085;
    let hematomaIntensity = opts.heavyBruising ? 0.85 : 0.42;

    if (opts.surfaceType === 'cloth') {
      // Cloth Wicking Stain: expanding dark matte fabric soak disc
      const stain = MeshBuilder.CreatePlane(`${siteId}_cloth_stain`, { size: 1 }, this.scene);
      stain.material = this.matClothStain;
      stain.isPickable = false;
      stain.parent = root;
      stain.position.copyFrom(pos.add(n.scale(0.0012)));
      stain.rotationQuaternion = makeAlignedQuat();
      clothBaseScale = (opts.isExit ? 0.044 : 0.028) * (0.85 + opts.momentumFactor * 0.2);
      clothMaxScale = (opts.isExit ? 0.175 : 0.125) * (0.85 + opts.momentumFactor * 0.25);
      stain.scaling.set(clothBaseScale, clothBaseScale, 1);
      clothStainMesh = stain;
      meshes.push(stain);
    } else {
      // Skin Gravity Blood Rivulet: thick glossy vertical blood trickle elongating downward with time
      const riv = MeshBuilder.CreatePlane(`${siteId}_skin_rivulet`, { width: 1, height: 1 }, this.scene);
      riv.material = this.matSkinRivulet;
      riv.isPickable = false;
      riv.parent = root;
      riv.rotationQuaternion = makeAlignedQuat();
      skinRivuletMaxLen =
        (opts.isExit ? 0.30 : 0.22) * (0.9 + (opts.isArterial ? 0.38 : 0.12));
      const width = opts.isExit ? 0.044 : opts.sourceMode === 'slash' ? 0.032 : 0.029;
      riv.scaling.set(width, 0.034, 1);
      riv.position.copyFrom(pos.add(downTangent.scale(0.017)));
      riv.metadata = {
        anchorPos: pos.clone(),
        downTangent: downTangent.clone(),
        baseWidth: width,
      };
      skinRivuletMesh = riv;
      meshes.push(riv);

      // Subcutaneous Hematoma (bluish-purple contusion halo around skin wound)
      if (opts.sourceMode !== 'slash') {
        const bru = MeshBuilder.CreatePlane(`${siteId}_hematoma`, { size: 1 }, this.scene);
        bru.material = this.matHematoma;
        bru.isPickable = false;
        bru.parent = root;
        bru.position.copyFrom(opts.worldPos.add(n.scale(0.0016 + liftExtra)));
        bru.rotationQuaternion = makeAlignedQuat();
        hematomaMaxScale =
          (opts.isExit ? 0.115 : 0.078) * Math.min(1.65, 0.8 + opts.momentumFactor * 0.45);
        hematomaIntensity = Math.min(
          1,
          (opts.heavyBruising ? 0.92 : 0.5) * (0.8 + opts.momentumFactor * 0.22)
        );
        bru.scaling.set(hematomaMaxScale * 0.38, hematomaMaxScale * 0.38, 1);
        bru.visibility = 0.24 * hematomaIntensity;
        hematomaMesh = bru;
        meshes.push(bru);
      }
    }

    root.setEnabled(opts.startEnabled);

    this.woundSites.push({
      woundId: opts.woundId,
      sourceMode: opts.sourceMode,
      shotNumber: opts.shotNumber,
      appearAtU: opts.appearAtU,
      root,
      meshes,
      worldOriginLocal: pos.clone(),
      normalLocal: n.clone(),
      isArterial: opts.isArterial,
      isExit: opts.isExit,
      surfaceType: opts.surfaceType,
      skinRivuletMesh,
      skinRivuletMaxLen,
      clothStainMesh,
      clothBaseScale,
      clothMaxScale,
      hematomaMesh,
      hematomaMaxScale,
      hematomaIntensity,
      pendingSpatter: opts.pendingSpatter,
      spurtTimer: 0,
      isEmbedded: opts.isEmbedded,
      withdrawalSurgeRemainingSec: 0,
      liveDripProgress: opts.sourceMode === 'firearm' ? 0.12 : opts.isEmbedded ? 0.18 : 0.34,
    });
  }

  private spawnSpatterBurst(
    origin: Vector3,
    dir: Vector3,
    count: number,
    spreadRad: number,
    speedBase: number,
    isArterial: boolean,
    radiusBase: number
  ): void {
    const maxDroplets = this.graphicsMode === 'smooth' ? 32 : 72;
    const mat = isArterial ? this.matArterialDrop : this.matVenousDrop;
    const dNorm = dir.clone().normalize();
    const ref = Math.abs(dNorm.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
    const u = Vector3.Cross(dNorm, ref).normalize();
    const v = Vector3.Cross(dNorm, u).normalize();

    for (let i = 0; i < count; i++) {
      if (this.droplets.length >= maxDroplets) {
        const oldest = this.droplets.shift();
        oldest?.mesh.dispose(false, false);
      }

      const ang = Math.random() * Math.PI * 2;
      const cone = (0.15 + Math.random() * 0.85) * spreadRad;
      const velDir = dNorm
        .add(u.scale(Math.cos(ang) * Math.sin(cone)))
        .add(v.scale(Math.sin(ang) * Math.sin(cone)))
        .normalize();

      const speed = speedBase * (0.45 + Math.random() * 0.85);
      const r = radiusBase * (0.68 + Math.random() * 0.9);

      const drop = MeshBuilder.CreateSphere(
        `blood_drop_${Date.now()}_${i}`,
        { diameter: r * 2, segments: 5 },
        this.scene
      );
      drop.position.copyFrom(origin);
      drop.material = mat;
      drop.isPickable = false;
      drop.parent = this.worldBloodRoot;

      this.droplets.push({
        mesh: drop,
        velocity: velDir.scale(speed),
        age: 0,
        lifetime: 0.48 + Math.random() * 0.55,
        gravity: 4.4,
        baseScale: 1,
      });
    }
  }

  private applyWoundSiteScale(site: WoundBloodSite, timeLapseT01: number): void {
    const effectiveT01 = Math.max(timeLapseT01, site.liveDripProgress);

    if (site.skinRivuletMesh) {
      const meta = site.skinRivuletMesh.metadata as {
        anchorPos: Vector3;
        downTangent: Vector3;
        baseWidth: number;
      };
      const minLen = site.isExit ? 0.044 : 0.03;
      const curLen = minLen + (site.skinRivuletMaxLen - minLen) * effectiveT01;
      const curWidth = meta.baseWidth * (0.76 + 0.6 * effectiveT01);
      site.skinRivuletMesh.scaling.set(curWidth, curLen, 1);
      site.skinRivuletMesh.position.copyFrom(
        meta.anchorPos.add(meta.downTangent.scale(curLen * 0.46))
      );
    }

    if (site.clothStainMesh) {
      const curSize = site.clothBaseScale + (site.clothMaxScale - site.clothBaseScale) * effectiveT01;
      site.clothStainMesh.scaling.set(curSize, curSize * 1.08, 1);
    }

    if (site.hematomaMesh) {
      const curSize = site.hematomaMaxScale * (0.34 + 0.66 * timeLapseT01);
      site.hematomaMesh.scaling.set(curSize, curSize, 1);
      site.hematomaMesh.visibility = (0.18 + 0.72 * timeLapseT01) * site.hematomaIntensity;
    }
  }

  private applyTimeLapseToWoundSites(): void {
    const t01 = Math.pow(Math.min(1, this.timeLapseMinutes / 30), 0.62);
    for (const site of this.woundSites) {
      this.applyWoundSiteScale(site, t01);
    }
  }

  update(dt: number, currentVitals: VitalsSnapshot): void {
    this.pulseClockSec += dt;

    // 1. Update airborne spatter & arterial jet droplets
    for (let i = this.droplets.length - 1; i >= 0; i--) {
      const d = this.droplets[i];
      d.age += dt;
      if (d.age >= d.lifetime || d.mesh.position.y <= 0.004) {
        d.mesh.dispose(false, false);
        this.droplets.splice(i, 1);
        continue;
      }
      d.velocity.y -= d.gravity * dt;
      d.mesh.position.addInPlace(d.velocity.scale(dt));
      const fade = Math.max(0.18, 1 - d.age / d.lifetime);
      d.mesh.scaling.set(fade * 0.78, fade * 1.5, fade * 0.78);
    }

    // 2. Update Stab Tamponade / 2.5s Withdrawal Surge on managed ParticleSystems & skin drip streaks
    const timeLapseT01 = Math.pow(Math.min(1, this.timeLapseMinutes / 30), 0.62);
    const beatsPerSec = Math.max(0.5, currentVitals.hrBpm / 60);
    const beatPhase = (this.pulseClockSec * beatsPerSec) % 1;
    const systolicPulse = beatPhase < 0.25 ? Math.sin((beatPhase / 0.25) * Math.PI) : 0.08;

    for (const psEntry of this.activeParticleSystems) {
      if (psEntry.role === 'stab_drip' || psEntry.role === 'stab_arterial') {
        if (psEntry.withdrawalSurgeRemainingSec > 0) {
          psEntry.withdrawalSurgeRemainingSec = Math.max(0, psEntry.withdrawalSurgeRemainingSec - dt);
        }
        const tamponadeMult = psEntry.isEmbedded ? STAB_TAMPONADE_RATE_MULT : 1.0;
        const surgeMult =
          psEntry.withdrawalSurgeRemainingSec > 0
            ? 1.0 + 2.6 * (psEntry.withdrawalSurgeRemainingSec / STAB_WITHDRAWAL_SURGE_DURATION_SEC)
            : 1.0;

        if (psEntry.role === 'stab_drip') {
          psEntry.ps.emitRate = Math.round(psEntry.baseEmitRate * tamponadeMult * surgeMult);
        } else {
          // Pulsatile arterial spurt synced to live HR + Tamponade/Surge modulation
          const bpScale = Math.max(0.28, Math.min(1.3, currentVitals.bpSys / 115));
          psEntry.ps.emitRate =
            currentVitals.hrBpm > 10
              ? Math.round(psEntry.baseEmitRate * systolicPulse * bpScale * tamponadeMult * surgeMult)
              : 0;
        }
      }
    }

    for (const site of this.woundSites) {
      if (!site.root.isEnabled()) continue;
      if (site.sourceMode === 'stab' || site.sourceMode === 'slash' || site.sourceMode === 'firearm') {
        const tamponadeMult = site.isEmbedded ? STAB_TAMPONADE_RATE_MULT : 1.0;
        let surgeBoost = 1.0;
        if (site.withdrawalSurgeRemainingSec > 0) {
          site.withdrawalSurgeRemainingSec = Math.max(0, site.withdrawalSurgeRemainingSec - dt);
          surgeBoost = 4.2;
          // Feed accelerated real-time surge blood loss into cumulative vitals & floor blood pool during 2.5s window
          const surgeMlPerSec = site.isArterial ? 65 : 28;
          this.onSurgeBloodLossMl?.(surgeMlPerSec * dt);
        }
        const maxLive = site.isEmbedded ? 0.45 : 0.94;
        if (site.liveDripProgress < maxLive) {
          const baseGrowth = site.sourceMode === 'firearm' ? 0.045 : 0.085;
          site.liveDripProgress = Math.min(
            maxLive,
            site.liveDripProgress + dt * baseGrowth * tamponadeMult * surgeBoost
          );
          this.applyWoundSiteScale(site, timeLapseT01);
        }
      }
    }

    const hasVisibleWound =
      this.woundSites.some((s) => s.root.isEnabled()) || this.activeParticleSystems.length > 0;

    // 3. Rhythmic Arterial Spurting droplets synced to live HR (ONLY from visible/impacted wounds)
    if (hasVisibleWound && currentVitals.hrBpm > 10) {
      this.heartPulseAccum += dt * beatsPerSec;
      const shouldPulse = this.heartPulseAccum >= 1.0;
      if (shouldPulse) {
        this.heartPulseAccum %= 1.0;
        const bpFactor = Math.max(0.28, Math.min(1.25, currentVitals.bpSys / 115));
        const maxArterialEmitters = this.graphicsMode === 'smooth' ? 1 : 3;
        let emitted = 0;

        for (let i = this.woundSites.length - 1; i >= 0 && emitted < maxArterialEmitters; i--) {
          const site = this.woundSites[i];
          if (!site.isArterial || !site.root.isEnabled()) continue;
          const tamponadeMult = site.isEmbedded ? STAB_TAMPONADE_RATE_MULT : 1.0;
          if (site.isEmbedded && Math.random() > 0.35) continue;

          const worldMat = this.bodyBloodRoot.getWorldMatrix();
          const worldOrigin = Vector3.TransformCoordinates(site.worldOriginLocal, worldMat);
          const worldNorm = Vector3.TransformNormal(site.normalLocal, worldMat).normalize();

          const surgeScale = site.withdrawalSurgeRemainingSec > 0 ? 1.65 : 1.0;
          const jetCount = this.graphicsMode === 'smooth' ? 2 : site.withdrawalSurgeRemainingSec > 0 ? 5 : 3;
          this.spawnSpatterBurst(
            worldOrigin.add(worldNorm.scale(0.008)),
            worldNorm.add(new Vector3(0, 0.25, 0)).normalize(),
            jetCount,
            0.18,
            (0.85 + 1.05 * bpFactor) * Math.max(0.45, tamponadeMult) * surgeScale,
            true,
            0.0048
          );
          emitted++;
        }
      }
    }

    // 4. Smooth thick Ground Blood Pool growth linked directly to cumulative ATLS bloodLossMl
    const lossMl = hasVisibleWound ? currentVitals.bloodLossMl : 0;
    const targetScale =
      lossMl <= 5
        ? 0
        : Math.min(1.0, 0.24 + Math.sqrt(Math.min(2200, lossMl) / 2200) * 0.76);

    const lerpK = Math.min(1, dt * 7.0);
    this.poolCurrentScale += (targetScale - this.poolCurrentScale) * lerpK;

    if (this.poolCurrentScale <= 0.015) {
      this.groundPoolMesh.setEnabled(false);
    } else {
      this.groundPoolMesh.setEnabled(true);
      this.groundPoolMesh.position.set(this.poolCenterX, 0.002, this.poolCenterZ);
      this.groundPoolMesh.scaling.set(this.poolCurrentScale, this.poolCurrentScale, 1);
    }
  }

  clearAll(): void {
    for (const d of this.droplets) {
      d.mesh.dispose(false, false);
    }
    this.droplets.length = 0;

    for (const entry of this.activeParticleSystems) {
      this.disposeParticleSystemSafely(entry.ps);
    }
    this.activeParticleSystems.length = 0;

    for (const site of this.woundSites) {
      for (const m of site.meshes) {
        m.dispose(false, false);
      }
      site.root.dispose(true, false);
    }
    this.woundSites.length = 0;

    this.latestShotNumber = 0;
    this.timeLapseMinutes = 0;
    this.poolCurrentScale = 0;
    this.heartPulseAccum = 0;
    this.groundPoolMesh.setEnabled(false);
  }
}

