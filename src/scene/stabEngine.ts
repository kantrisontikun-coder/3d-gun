import { AbstractMesh, PickingInfo, Ray, Scene, Vector3 } from '@babylonjs/core';
import { ORGAN_MEDICAL_DATA } from '../data/medicalData';
import type { OrganId, TriageLevel, Vec3Config } from '../types';
import type { BladeEdgeType, BladePreset, BladePresetId } from './bladePresets';
import type { BuiltOrgansRig } from './organBuilder';

/** World scale from characterLoader.ts (targetHeight = 1.623 m -> 1 scene unit = 100 cm) */
export const CM_TO_WORLD = 0.01;
export const WORLD_TO_CM = 100;

/** Start rays 0.5 cm outside skin so entry skin triangles are never skipped */
const SURFACE_EPSILON_CM = 0.5;
const SURFACE_EPSILON_WORLD = SURFACE_EPSILON_CM * CM_TO_WORLD;

/** Reverse ray cast distance beyond the body (100 cm) so deep/retained tips still pair backfaces */
const MAX_BODY_SPAN_CM = 100;
const MAX_BODY_SPAN_WORLD = MAX_BODY_SPAN_CM * CM_TO_WORLD;

/** Maximum lateral spacing between anti-tunneling multi-rays across blade width (cm) */
const MAX_RAY_SPACING_CM = 0.5;

/** Intervening subcutaneous fat & skeletal muscle drag per cm */
const SOFT_TISSUE_RESISTANCE_PER_CM = 1.15;

export type TissueClass =
  | 'skin'
  | 'muscle'
  | 'viscera'
  | 'vessel'
  | 'lung'
  | 'cartilage'
  | 'bone';

export type StabWoundType = 'Stab' | 'Puncture' | 'Perforating';

export type HemorrhageSeverity =
  | 'Minimal'
  | 'Moderate'
  | 'Severe'
  | 'Massive / Catastrophic';

export interface BladeBasis {
  /** Unit vector along blade thrust axis (+Z in blade local frame) */
  readonly forward: Vector3;
  /** Unit vector across blade width (+X in blade local frame, cutting edge side) */
  readonly widthAxis: Vector3;
  /** Unit vector across blade flat thickness (+Y in blade local frame) */
  readonly thicknessAxis: Vector3;
}

export interface PenetratedStructure {
  readonly organId: OrganId | null;
  readonly meshName: string;
  readonly name: string;
  readonly nameTh: string;
  readonly tissueClass: TissueClass;
  readonly entryDepthCm: number;
  readonly exitDepthCm: number;
  readonly thicknessCm: number;
  readonly isBoneStopImpact: boolean;
}

export interface StabTraumaReport {
  readonly stabNumber: number;
  readonly timestampIso: string;
  readonly woundType: StabWoundType;
  readonly weaponId: BladePresetId;
  readonly weaponName: string;
  readonly weaponNameTh: string;
  readonly edgeType: BladeEdgeType;
  readonly thrustForceN: number;
  readonly rollAngleDeg: number;
  readonly actualDepthCm: number;
  readonly bladeLengthCm: number;
  readonly tissueCompressionCm: number;
  readonly entrySlitWidthCm: number;
  readonly exitSlitWidthCm: number | null;
  readonly hiltBruise: boolean;
  readonly boneStop: boolean;
  readonly boneImpactMesh: string | null;
  readonly boneImpactName: string | null;
  readonly penetratedStructures: readonly PenetratedStructure[];
  readonly hemorrhageSeverity: HemorrhageSeverity;
  readonly hemorrhageNotes: readonly string[];
  readonly triageLevel: TriageLevel;
  readonly triageLabelTh: string;
  readonly survivalWindowTh: string;
  readonly firstAidAtlsTh: readonly string[];
  readonly entryPoint: Vec3Config;
  readonly exitPoint: Vec3Config | null;
}

export interface StabSimulationInput {
  readonly scene: Scene;
  readonly organsRig: BuiltOrgansRig | null;
  readonly entryPoint: Vector3;
  readonly entryNormal: Vector3;
  readonly entryMesh: AbstractMesh;
  readonly direction: Vector3;
  readonly rollAngleRad: number;
  readonly thrustForceN: number;
  readonly preset: BladePreset;
  readonly stabNumber: number;
}

export interface StabSimulationResult {
  readonly report: StabTraumaReport;
  readonly preset: BladePreset;
  readonly basis: BladeBasis;
  readonly rollAngleRad: number;
  readonly entryPoint: Vector3;
  readonly entryNormal: Vector3;
  readonly entryMesh: AbstractMesh;
  readonly exitPoint: Vector3 | null;
  readonly exitNormal: Vector3 | null;
  readonly exitMesh: AbstractMesh | null;
  readonly actualDepthCm: number;
  readonly channelLengthCm: number;
  readonly bodyThicknessCm: number | null;
  readonly boneStop: boolean;
  readonly isPerforating: boolean;
  readonly hiltBruise: boolean;
}

interface TissueClassification {
  readonly organId: OrganId | null;
  readonly name: string;
  readonly nameTh: string;
  readonly tissueClass: TissueClass;
  readonly resistancePerCm: number;
  readonly boneStopThreshold: number;
}

interface MeshIntervalAggregate {
  readonly mesh: AbstractMesh;
  readonly classification: TissueClassification;
  entryDepthCm: number;
  rawExitDepthCm: number;
  boneNormal: Vector3 | null;
  hitCount: number;
}

interface MeshMetaLike {
  organId?: OrganId;
  isOrgan?: boolean;
  isSkeleton?: boolean;
  isCharacterBody?: boolean;
  isStabVisual?: boolean;
}

function readMeshMeta(mesh: AbstractMesh): MeshMetaLike {
  if (mesh.metadata && typeof mesh.metadata === 'object') {
    return mesh.metadata as MeshMetaLike;
  }
  return {};
}

export function isFiniteVector3(v: Vector3 | null | undefined): v is Vector3 {
  return (
    v !== null &&
    v !== undefined &&
    Number.isFinite(v.x) &&
    Number.isFinite(v.y) &&
    Number.isFinite(v.z)
  );
}

/**
 * Gimbal-safe orthonormal basis for the blade.
 * Falls back to Vector3.Right() when direction is near-parallel to Vector3.Up()
 * to prevent NaN cross-products on vertical stabs.
 */
export function buildBladeBasis(direction: Vector3, rollAngleRad: number): BladeBasis | null {
  if (!isFiniteVector3(direction) || !Number.isFinite(rollAngleRad)) {
    return null;
  }
  const lenSq = direction.lengthSquared();
  if (lenSq < 1e-8) {
    return null;
  }

  const forward = direction.scale(1 / Math.sqrt(lenSq));
  const refUp =
    Math.abs(Vector3.Dot(forward, Vector3.Up())) > 0.99 ? Vector3.Right() : Vector3.Up();

  const baseRightRaw = Vector3.Cross(refUp, forward);
  if (baseRightRaw.lengthSquared() < 1e-8) {
    return null;
  }
  const baseRight = baseRightRaw.normalize();
  const baseUp = Vector3.Cross(forward, baseRight).normalize();

  const cosR = Math.cos(rollAngleRad);
  const sinR = Math.sin(rollAngleRad);

  const widthAxis = baseRight.scale(cosR).add(baseUp.scale(sinR)).normalize();
  const thicknessAxis = baseUp.scale(cosR).subtract(baseRight.scale(sinR)).normalize();

  if (!isFiniteVector3(widthAxis) || !isFiniteVector3(thicknessAxis)) {
    return null;
  }

  return { forward, widthAxis, thicknessAxis };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function toVec3Config(v: Vector3): Vec3Config {
  return {
    x: Math.round(v.x * 10000) / 10000,
    y: Math.round(v.y * 10000) / 10000,
    z: Math.round(v.z * 10000) / 10000,
  };
}

/**
 * Resolves anatomical tissue classification from `organBuilder.ts` metadata (`organId`, `isSkeleton`)
 * with a clean mesh-name fallback mapper when metadata tags are absent.
 */
function classifyTissue(mesh: AbstractMesh): TissueClassification {
  const meta = readMeshMeta(mesh);
  const lowName = mesh.name.toLowerCase();

  if (meta.organId && ORGAN_MEDICAL_DATA[meta.organId]) {
    const id = meta.organId;
    const spec = ORGAN_MEDICAL_DATA[id];

    if (id === 'ribcage') {
      const isSternum = lowName.includes('sternum');
      return {
        organId: id,
        name: isSternum ? 'Sternum' : 'Ribcage / Costal Bone',
        nameTh: isSternum ? 'กระดูกอก (Sternum)' : spec.nameTh,
        tissueClass: 'bone',
        resistancePerCm: 14.5,
        boneStopThreshold: 44,
      };
    }
    if (id === 'spine') {
      return {
        organId: id,
        name: 'Vertebral Column (Spine)',
        nameTh: spec.nameTh,
        tissueClass: 'bone',
        resistancePerCm: 18.5,
        boneStopThreshold: 76,
      };
    }
    if (id === 'aorta') {
      return {
        organId: id,
        name: 'Aorta (Major Vessel)',
        nameTh: spec.nameTh,
        tissueClass: 'vessel',
        resistancePerCm: 1.55,
        boneStopThreshold: 0,
      };
    }
    if (id === 'lungs') {
      const side = lowName.includes('left') ? 'Left Lung' : lowName.includes('right') ? 'Right Lung' : 'Lung';
      return {
        organId: id,
        name: side,
        nameTh: lowName.includes('left') ? 'ปอดซ้าย' : lowName.includes('right') ? 'ปอดขวา' : spec.nameTh,
        tissueClass: 'lung',
        resistancePerCm: 0.72,
        boneStopThreshold: 0,
      };
    }
    if (id === 'heart') {
      return {
        organId: id,
        name: 'Heart (Myocardium)',
        nameTh: spec.nameTh,
        tissueClass: 'viscera',
        resistancePerCm: 1.95,
        boneStopThreshold: 0,
      };
    }
    if (id === 'brain') {
      return {
        organId: id,
        name: 'Brain / Cranium',
        nameTh: spec.nameTh,
        tissueClass: 'viscera',
        resistancePerCm: 2.4,
        boneStopThreshold: 0,
      };
    }
    return {
      organId: id,
      name: spec.nameEn,
      nameTh: spec.nameTh,
      tissueClass: 'viscera',
      resistancePerCm: Math.max(0.85, spec.tissueResistance * 1.35),
      boneStopThreshold: 0,
    };
  }

  // Fallback mapper by mesh name if tissue metadata is absent
  if (meta.isSkeleton || /rib|sternum|clavicle|spine|vertebra|bone|skull|pelvis/.test(lowName)) {
    const isSpine = /spine|vertebra/.test(lowName);
    return {
      organId: isSpine ? 'spine' : 'ribcage',
      name: isSpine ? 'Vertebral Column' : 'Cortical Bone / Rib',
      nameTh: isSpine ? 'กระดูกสันหลัง' : 'กระดูกซี่โครง/กระดูกอก',
      tissueClass: 'bone',
      resistancePerCm: isSpine ? 18.5 : 14.5,
      boneStopThreshold: isSpine ? 76 : 44,
    };
  }
  if (/cartilage|costal/.test(lowName)) {
    return {
      organId: 'ribcage',
      name: 'Costal Cartilage',
      nameTh: 'กระดูกอ่อนซี่โครง',
      tissueClass: 'cartilage',
      resistancePerCm: 4.5,
      boneStopThreshold: 18,
    };
  }
  if (/aorta|artery|vein|vena|vessel/.test(lowName)) {
    return {
      organId: 'aorta',
      name: 'Major Blood Vessel',
      nameTh: 'หลอดเลือดใหญ่',
      tissueClass: 'vessel',
      resistancePerCm: 1.55,
      boneStopThreshold: 0,
    };
  }
  if (/lung|pleura/.test(lowName)) {
    return {
      organId: 'lungs',
      name: 'Lung',
      nameTh: 'ปอด',
      tissueClass: 'lung',
      resistancePerCm: 0.72,
      boneStopThreshold: 0,
    };
  }
  if (/heart|cardiac/.test(lowName)) {
    return {
      organId: 'heart',
      name: 'Heart',
      nameTh: 'หัวใจ',
      tissueClass: 'viscera',
      resistancePerCm: 1.95,
      boneStopThreshold: 0,
    };
  }
  if (/liver|hepat/.test(lowName)) {
    return {
      organId: 'liver',
      name: 'Liver',
      nameTh: 'ตับ',
      tissueClass: 'viscera',
      resistancePerCm: 1.8,
      boneStopThreshold: 0,
    };
  }
  if (/spleen/.test(lowName)) {
    return {
      organId: 'spleen',
      name: 'Spleen',
      nameTh: 'ม้าม',
      tissueClass: 'viscera',
      resistancePerCm: 1.65,
      boneStopThreshold: 0,
    };
  }

  return {
    organId: null,
    name: mesh.name || 'Deep Soft Tissue',
    nameTh: 'ชั้นกล้ามเนื้อและเนื้อเยื่ออ่อน',
    tissueClass: 'muscle',
    resistancePerCm: SOFT_TISSUE_RESISTANCE_PER_CM,
    boneStopThreshold: 0,
  };
}

/**
 * Dynamic anti-tunneling lateral offsets (cm) across blade width at spacing <= 0.5 cm.
 * Always includes center ray (0) and uses 1 ray for cylindrical/round blades.
 */
function computeBladeRayOffsetsCm(preset: BladePreset): number[] {
  if (preset.edgeType === 'round' || preset.maxWidthCm <= MAX_RAY_SPACING_CM) {
    return [0];
  }

  const intervals = Math.max(4, Math.ceil(preset.maxWidthCm / MAX_RAY_SPACING_CM));
  const evenIntervals = intervals % 2 === 0 ? intervals : intervals + 1;
  const rayCount = Math.min(11, evenIntervals + 1); // odd count: 5, 7, 9, or 11
  const halfWidth = preset.maxWidthCm * 0.5;
  const offsets: number[] = [];

  for (let i = 0; i < rayCount; i++) {
    const t = rayCount === 1 ? 0 : (i / (rayCount - 1)) * 2 - 1; // -1 .. +1
    offsets.push(t * halfWidth);
  }
  return offsets;
}

/** Compute dynamic entry/exit slit width from depth ratio and blade taper ratio */
function computeSlitWidthCm(preset: BladePreset, depthCm: number): number {
  if (preset.edgeType === 'round') {
    return round2(Math.max(0.25, preset.maxWidthCm));
  }
  const depthRatio = Math.max(0, Math.min(1, depthCm / Math.max(0.1, preset.bladeLengthCm)));
  const taperSpan = Math.max(0.15, Math.min(1, preset.taperRatio));
  const normalizedReach = Math.min(1, depthRatio / taperSpan);
  const widthFactor = 0.22 + 0.78 * Math.pow(normalizedReach, 0.72);
  // Subtle ~8% elastic skin retraction along Langer's lines
  return round2(Math.max(0.25, preset.maxWidthCm * widthFactor * 0.92));
}

/**
 * Evaluates hemorrhage severity, clinical notes, triage level, and ATLS guidance
 * tailored specifically to sharp-force stab/puncture trauma (no temporary cavitation).
 */
function assessStabTrauma(
  structures: readonly PenetratedStructure[],
  woundType: StabWoundType,
  actualDepthCm: number,
  boneStop: boolean,
  boneImpactName: string | null,
  preset: BladePreset
): {
  hemorrhageSeverity: HemorrhageSeverity;
  hemorrhageNotes: string[];
  triageLevel: TriageLevel;
  triageLabelTh: string;
  survivalWindowTh: string;
  firstAidAtlsTh: string[];
} {
  const organIds = new Set<OrganId>();
  for (const s of structures) {
    if (s.organId && !s.isBoneStopImpact) {
      organIds.add(s.organId);
    }
  }

  const notes: string[] = [];
  const firstAid: string[] = [];
  let severity: HemorrhageSeverity = 'Minimal';
  let triageLevel: TriageLevel = 'green';
  let survivalWindowTh = 'ไม่วิกฤตเฉียบพลัน: ประเมินแผลและฉีดวัคซีนบาดทะยักภายใน 2–6 ชม.';

  const rank: Record<HemorrhageSeverity, number> = {
    Minimal: 0,
    Moderate: 1,
    Severe: 2,
    'Massive / Catastrophic': 3,
  };
  const triageRank: Record<TriageLevel, number> = {
    green: 0,
    yellow: 1,
    red: 2,
    black: 3,
  };
  const escalateSeverity = (next: HemorrhageSeverity) => {
    if (rank[next] > rank[severity]) severity = next;
  };
  const escalateTriage = (next: TriageLevel, windowTh: string) => {
    if (triageRank[next] > triageRank[triageLevel]) {
      triageLevel = next;
      survivalWindowTh = windowTh;
    }
  };

  if (organIds.has('heart')) {
    escalateSeverity('Massive / Catastrophic');
    escalateTriage('black', 'วิกฤตสูงสุด: 1 – 5 นาที (Cardiac Tamponade / Exsanguination)');
    notes.push('Myocardial laceration — acute cardiac tamponade & rapid exsanguinating hemorrhage.');
  }
  if (organIds.has('aorta')) {
    escalateSeverity('Massive / Catastrophic');
    escalateTriage('black', 'วิกฤตสูงสุด: 30 วินาที – 3 นาที (Major Vessel Transection)');
    notes.push('Major arterial laceration (Aorta) — catastrophic high-pressure internal bleeding.');
  }
  if (organIds.has('brain')) {
    escalateSeverity('Severe');
    escalateTriage('black', 'วิกฤตสูงสุด: เสี่ยงเลือดออกในกะโหลกศีรษะและหยุดหายใจเฉียบพลัน');
    notes.push('Penetrating intracranial stab injury — high risk of intracranial hemorrhage & herniation.');
  }
  if (organIds.has('lungs')) {
    escalateSeverity('Severe');
    escalateTriage('red', 'วิกฤต: 5 – 20 นาที หากเกิด Tension Pneumothorax / Massive Hemothorax');
    notes.push('Pleural & pulmonary parenchymal laceration — open/tension pneumothorax & hemothorax risk.');
  }
  if (organIds.has('liver') || organIds.has('spleen')) {
    escalateSeverity('Severe');
    escalateTriage('red', 'วิกฤต: 10 – 40 นาที (Massive Hemoperitoneum)');
    notes.push(
      `Solid vascular organ laceration (${organIds.has('liver') && organIds.has('spleen') ? 'Liver & Spleen' : organIds.has('liver') ? 'Liver' : 'Spleen'}) — major intra-abdominal hemorrhage.`
    );
  }
  if (organIds.has('kidneys')) {
    escalateSeverity('Severe');
    escalateTriage('red', 'เร่งด่วนมาก: 20 – 60 นาที (Retroperitoneal Hemorrhage)');
    notes.push('Renal parenchymal/pedicle stab laceration — retroperitoneal hemorrhage & hematuria.');
  }
  if (organIds.has('spine')) {
    escalateSeverity('Moderate');
    escalateTriage('red', 'วิกฤตระบบประสาท: เสี่ยงไขสันหลังบาดเจ็บ/อัมพาต (Brown-Séquard / Transection)');
    notes.push('Spinal column impact/impingement — acute spinal cord injury risk.');
  }
  if (
    organIds.has('stomach') ||
    organIds.has('smallIntestine') ||
    organIds.has('largeIntestine') ||
    organIds.has('duodenum') ||
    organIds.has('pancreas') ||
    organIds.has('esophagus') ||
    organIds.has('gallbladder')
  ) {
    escalateSeverity('Moderate');
    escalateTriage('red', 'เร่งด่วน: 1 – 4 ชั่วโมง (เสี่ยงเยื่อบุช่องท้องอักเสบและติดเชื้อ)');
    notes.push('Hollow viscus / GI tract perforation — peritoneal contamination & mesenteric bleeding.');
  }

  if (preset.edgeType === 'round' && actualDepthCm >= 6 && notes.length > 0) {
    notes.push('Ice-pick puncture profile: minimal external bleeding masks severe occult internal hemorrhage.');
  }
  if (woundType === 'Perforating') {
    escalateSeverity('Severe');
    notes.push('Full perforating (through-and-through) wound with both entry and exit defects.');
  }
  if (boneStop && boneImpactName) {
    notes.push(`Blade arrested by cortical bone (${boneImpactName}), limiting deeper visceral penetration.`);
  }
  if (notes.length === 0) {
    if (actualDepthCm >= 5) {
      escalateSeverity('Moderate');
      escalateTriage('yellow', 'เร่งด่วนปานกลาง: 30 – 120 นาที ตรวจประเมินหลอดเลือดส่วนปลายและกล้ามเนื้อ');
      notes.push('Deep muscular & subcutaneous tract without direct major organ penetration.');
    } else {
      notes.push('Superficial soft-tissue laceration; minimal external hemorrhage.');
    }
  }

  // Sharp-force ATLS / TCCC protocol (critical rule: NEVER remove an impaled blade in the field)
  firstAid.push(
    'ATLS (Impaled Object Rule): ห้ามดึงมีดหรือวัตถุที่ปักคาอยู่ออกนอกโรงพยาบาล เพราะตัวใบมีดอาจอุดหลอดเลือดไว้ (Tamponade Effect) — ให้ตรึงวัตถุให้อยู่นิ่งแล้วนำส่งห้องผ่าตัดทันที'
  );
  if (organIds.has('lungs') || organIds.has('heart')) {
    firstAid.push(
      'Thoracic Trauma: ปิดปากแผลทรวงอกด้วย Vented Chest Seal หากไม่มีใบมีดปักคา และเฝ้าระวัง Tension Pneumothorax / Cardiac Tamponade'
    );
  }
  if (rank[severity] >= rank.Severe) {
    firstAid.push(
      'Hemorrhage Control: เปิดหลอดเลือดดำขนาดใหญ่ 2 เส้น ให้ Tranexamic Acid (TXA) และเตรียม Massive Transfusion Protocol + Emergency Surgery'
    );
  } else {
    firstAid.push(
      'Wound Care: กดห้ามเลือดโดยตรงด้วยผ้าก๊อซสะอาด (หากไม่มีใบมีดปักคา) ประเมินความลึกแผลและหลอดเลือด/เส้นประสาทส่วนปลาย'
    );
  }

  const triageLabelMap: Record<TriageLevel, string> = {
    green: 'Triage เขียว — บาดเจ็บเนื้อเยื่ออ่อน (Minor)',
    yellow: 'Triage เหลือง — เร่งด่วน (Delayed / Urgent)',
    red: 'Triage แดง — วิกฤตฉุกเฉิน (Immediate)',
    black: 'Triage ดำ — วิกฤตสูงสุดถึงชีวิต (Expectant / Critical)',
  };

  return {
    hemorrhageSeverity: severity,
    hemorrhageNotes: notes,
    triageLevel,
    triageLabelTh: triageLabelMap[triageLevel],
    survivalWindowTh,
    firstAidAtlsTh: firstAid,
  };
}

/**
 * Runs deterministic forensic stab physics using anti-tunneling multi-rays and
 * visibility-safe bidirectional pairing for exact organ thicknesses.
 */
export function simulateStab(input: StabSimulationInput): StabSimulationResult | null {
  const {
    scene,
    organsRig,
    entryPoint,
    entryNormal,
    entryMesh,
    direction,
    rollAngleRad,
    thrustForceN,
    preset,
    stabNumber,
  } = input;

  if (!isFiniteVector3(entryPoint) || !isFiniteVector3(direction) || !entryMesh) {
    return null;
  }

  const basis = buildBladeBasis(direction, rollAngleRad);
  if (!basis) {
    return null;
  }

  const safeNormal =
    isFiniteVector3(entryNormal) && entryNormal.lengthSquared() > 1e-6
      ? entryNormal.clone().normalize()
      : basis.forward.scale(-1);

  const clampedForceN = Math.max(30, Math.min(800, Number.isFinite(thrustForceN) ? thrustForceN : 220));

  // Refresh anatomical organ world matrices so raycasting matches current calibration/pose
  const organMeshSet = new Set<AbstractMesh>();
  if (organsRig) {
    organsRig.organRoot.computeWorldMatrix(true);
    for (const m of organsRig.allOrganMeshes) {
      m.computeWorldMatrix(true);
      m.refreshBoundingInfo(false, false);
      organMeshSet.add(m);
    }
  }

  // Custom predicate includes anatomical organ meshes EVEN WHEN isVisible === false (X-Ray OFF)
  const organPredicate = (mesh: AbstractMesh): boolean => {
    if (mesh.getTotalVertices() <= 0) return false;
    const meta = readMeshMeta(mesh);
    if (meta.isStabVisual) return false;
    return Boolean(meta.isOrgan) || organMeshSet.has(mesh);
  };

  const bodyPredicate = (mesh: AbstractMesh): boolean => {
    if (mesh.getTotalVertices() <= 0 || !mesh.isVisible) return false;
    const meta = readMeshMeta(mesh);
    if (meta.isStabVisual) return false;
    return Boolean(meta.isCharacterBody);
  };

  // Maximum physical reach including up to 15% soft tissue compression
  const maxReachCm = preset.bladeLengthCm * 1.15;
  const maxReachWorld = (maxReachCm + SURFACE_EPSILON_CM) * CM_TO_WORLD;
  const reverseSpanWorld = MAX_BODY_SPAN_WORLD + SURFACE_EPSILON_WORLD;

  const offsetsCm = computeBladeRayOffsetsCm(preset);
  const intervalsByMesh = new Map<AbstractMesh, MeshIntervalAggregate>();

  let bodyThicknessCm: number | null = null;
  let bodyExitPoint: Vector3 | null = null;
  let bodyExitNormal: Vector3 | null = null;
  let bodyExitMesh: AbstractMesh | null = null;

  for (let rIdx = 0; rIdx < offsetsCm.length; rIdx++) {
    const offsetWorld = offsetsCm[rIdx] * CM_TO_WORLD;
    const isCenterRay = Math.abs(offsetsCm[rIdx]) < 1e-4;

    // Start ray slightly outside skin (-direction * epsilon) so skin/shallow organs are never skipped
    const rayOrigin = entryPoint
      .subtract(basis.forward.scale(SURFACE_EPSILON_WORLD))
      .add(basis.widthAxis.scale(offsetWorld));

    const fwdOrganRay = new Ray(rayOrigin, basis.forward, maxReachWorld);

    // Reverse ray starts far beyond the body (100 cm ahead) and travels back to rayOrigin
    // so organs remain accurately paired even when the blade tip halts inside an organ.
    const revOrigin = rayOrigin.add(basis.forward.scale(reverseSpanWorld));
    const revDir = basis.forward.scale(-1);
    const revOrganRay = new Ray(revOrigin, revDir, reverseSpanWorld);

    const fwdHits = (scene.multiPickWithRay(fwdOrganRay, organPredicate) ?? []).filter(
      (h): h is PickingInfo => Boolean(h && h.hit && h.pickedMesh && isFiniteVector3(h.pickedPoint))
    );
    const revHits = (scene.multiPickWithRay(revOrganRay, organPredicate) ?? []).filter(
      (h): h is PickingInfo => Boolean(h && h.hit && h.pickedMesh && isFiniteVector3(h.pickedPoint))
    );

    const revByMesh = new Map<AbstractMesh, PickingInfo>();
    for (const rh of revHits) {
      if (!rh.pickedMesh) continue;
      const existing = revByMesh.get(rh.pickedMesh);
      if (!existing || rh.distance < existing.distance) {
        revByMesh.set(rh.pickedMesh, rh);
      }
    }

    for (const fh of fwdHits) {
      const mesh = fh.pickedMesh;
      if (!mesh) continue;

      const entryDistCm = Math.max(0, fh.distance * WORLD_TO_CM - SURFACE_EPSILON_CM);
      if (entryDistCm > maxReachCm) continue;

      const rh = revByMesh.get(mesh);
      let exitDistCm: number;
      if (rh) {
        const revDistFromEntryCm = (reverseSpanWorld - rh.distance) * WORLD_TO_CM - SURFACE_EPSILON_CM;
        exitDistCm = revDistFromEntryCm > entryDistCm + 0.08 ? revDistFromEntryCm : entryDistCm + 0.6;
      } else {
        exitDistCm = entryDistCm + 0.6;
      }

      const existing = intervalsByMesh.get(mesh);
      const hitNorm = fh.getNormal(true);
      const validHitNorm =
        isFiniteVector3(hitNorm) && hitNorm.lengthSquared() > 1e-6 ? hitNorm.normalize() : null;

      if (!existing) {
        intervalsByMesh.set(mesh, {
          mesh,
          classification: classifyTissue(mesh),
          entryDepthCm: entryDistCm,
          rawExitDepthCm: exitDistCm,
          boneNormal: validHitNorm,
          hitCount: 1,
        });
      } else {
        existing.hitCount += 1;
        if (entryDistCm < existing.entryDepthCm) {
          existing.entryDepthCm = entryDistCm;
          if (validHitNorm) existing.boneNormal = validHitNorm;
        }
        if (exitDistCm > existing.rawExitDepthCm) {
          existing.rawExitDepthCm = exitDistCm;
        }
      }
    }

    // Center ray measures total body thickness & potential exit point via reverse body pick
    if (isCenterRay) {
      const revBodyRay = new Ray(revOrigin, revDir, reverseSpanWorld);
      const revBodyHits = (scene.multiPickWithRay(revBodyRay, bodyPredicate) ?? [])
        .filter(
          (h): h is PickingInfo =>
            Boolean(h && h.hit && h.pickedMesh && isFiniteVector3(h.pickedPoint))
        )
        .sort((a, b) => a.distance - b.distance);

      // Furthest body surface along forward direction = closest hit on reverse ray
      for (const bh of revBodyHits) {
        const exitCm = (reverseSpanWorld - bh.distance) * WORLD_TO_CM - SURFACE_EPSILON_CM;
        if (exitCm > 1.5 && exitCm < MAX_BODY_SPAN_CM - 1) {
          bodyThicknessCm = exitCm;
          bodyExitPoint = bh.pickedPoint!.clone();
          const bNorm = bh.getNormal(true);
          bodyExitNormal =
            isFiniteVector3(bNorm) && bNorm.lengthSquared() > 1e-6
              ? bNorm.normalize()
              : basis.forward.clone();
          bodyExitMesh = bh.pickedMesh;
          break;
        }
      }
    }
  }

  // Sort intersected anatomical structures sequentially by entry depth
  const sortedIntervals = Array.from(intervalsByMesh.values()).sort(
    (a, b) => a.entryDepthCm - b.entryDepthCm
  );

  // Penetration energy budget derived from thrustForceN, sharpness, tipFactor, massKg, and geometry
  const edgeFrictionFactor =
    preset.edgeType === 'round'
      ? 1.25
      : preset.edgeType === 'double'
        ? 1.18
        : preset.edgeType === 'serrated'
          ? 0.96
          : 1.0;
  const widthDragFactor = 1 / (1 + Math.max(0, preset.maxWidthCm - 1.2) * 0.14);
  const massMomentumBonus = 1 + Math.min(0.65, preset.massKg * 0.45);

  const initialEnergy =
    (clampedForceN / 5.5) *
    preset.sharpness *
    preset.tipFactor *
    edgeFrictionFactor *
    widthDragFactor *
    massMomentumBonus;

  // Skin resistance barrier
  const skinBarrierCost = 3.2 / Math.max(0.35, preset.sharpness * preset.tipFactor);
  let remainingEnergy = initialEnergy - skinBarrierCost;

  let actualDepthCm = 0;
  let boneStop = false;
  let boneImpactMesh: string | null = null;
  let boneImpactName: string | null = null;

  if (remainingEnergy <= 0) {
    // Insufficient force to fully breach dermis — superficial nick only
    actualDepthCm = Math.max(0.3, Math.min(1.2, (initialEnergy / skinBarrierCost) * 1.1));
  } else {
    let cursorCm = 0;
    let halted = false;
    const hardLimitCm =
      bodyThicknessCm !== null ? Math.min(maxReachCm, bodyThicknessCm + 8) : maxReachCm;

    for (const seg of sortedIntervals) {
      if (seg.entryDepthCm >= hardLimitCm) break;
      if (bodyThicknessCm !== null && seg.entryDepthCm >= bodyThicknessCm) break;

      // 1. Traverse intervening soft tissue (fat/muscle) before reaching this structure
      if (seg.entryDepthCm > cursorCm) {
        const gapCm = seg.entryDepthCm - cursorCm;
        const gapCost = gapCm * SOFT_TISSUE_RESISTANCE_PER_CM;
        if (remainingEnergy < gapCost) {
          actualDepthCm = cursorCm + remainingEnergy / SOFT_TISSUE_RESISTANCE_PER_CM;
          remainingEnergy = 0;
          halted = true;
          break;
        }
        remainingEnergy -= gapCost;
        cursorCm = seg.entryDepthCm;
      }

      // 2. Bone Stop Rule: cortical bone/rib halts immediately on insufficient energy or oblique impact
      if (seg.classification.tissueClass === 'bone') {
        const cosIncidence = seg.boneNormal
          ? Math.abs(Vector3.Dot(basis.forward, seg.boneNormal))
          : 0.7;
        const isOblique = cosIncidence < 0.58; // > ~54 deg off surface normal
        // Thinner/lighter blades (e.g. pocket knife) have a higher effective bone-stop threshold
        const bladeRigidityFactor = Math.min(1.35, 0.58 + preset.thicknessCm * 0.9 + preset.massKg * 0.55);
        const effectiveBoneThreshold = seg.classification.boneStopThreshold / bladeRigidityFactor;

        if (isOblique || remainingEnergy < effectiveBoneThreshold) {
          boneStop = true;
          boneImpactMesh = seg.mesh.name;
          boneImpactName = seg.classification.name;
          actualDepthCm = Math.max(0.4, Math.min(preset.bladeLengthCm, seg.entryDepthCm));
          remainingEnergy = 0;
          halted = true;
          break;
        }

        // Direct high-force strike (e.g., katana or heavy combat knife): high bone drag deduction
        const boneSegEnd = Math.min(seg.rawExitDepthCm, hardLimitCm);
        const boneThickness = Math.max(0.3, Math.min(2.4, boneSegEnd - cursorCm));
        const boneCost = boneThickness * seg.classification.resistancePerCm;
        if (remainingEnergy < boneCost) {
          boneStop = true;
          boneImpactMesh = seg.mesh.name;
          boneImpactName = seg.classification.name;
          actualDepthCm = Math.min(
            preset.bladeLengthCm,
            cursorCm + Math.min(0.6, remainingEnergy / seg.classification.resistancePerCm)
          );
          remainingEnergy = 0;
          halted = true;
          break;
        }
        remainingEnergy -= boneCost;
        cursorCm = Math.max(cursorCm, boneSegEnd);
        continue;
      }

      // 3. Viscera / Vessels / Lung / Cartilage sequential deduction
      const segStart = Math.max(cursorCm, seg.entryDepthCm);
      const segEnd = Math.min(
        seg.rawExitDepthCm,
        bodyThicknessCm !== null ? Math.min(hardLimitCm, bodyThicknessCm) : hardLimitCm
      );
      const segThick = Math.max(0, segEnd - segStart);
      if (segThick <= 0) continue;

      const segCost = segThick * seg.classification.resistancePerCm;
      if (remainingEnergy < segCost) {
        actualDepthCm = segStart + remainingEnergy / seg.classification.resistancePerCm;
        remainingEnergy = 0;
        halted = true;
        break;
      }
      remainingEnergy -= segCost;
      cursorCm = Math.max(cursorCm, segEnd);
    }

    // 4. Spend remaining energy through trailing soft tissue up to blade reach
    if (!halted) {
      const trailingCm = remainingEnergy / SOFT_TISSUE_RESISTANCE_PER_CM;
      const rawPotentialDepthCm = cursorCm + trailingCm;
      actualDepthCm = Math.min(maxReachCm, rawPotentialDepthCm);
    }
  }

  // Tissue Compression (10–15%) & Hilt Bruise when full blade embeds in soft tissue with surplus force
  let tissueCompressionCm = 0;
  let hiltBruise = false;

  if (!boneStop && actualDepthCm >= preset.bladeLengthCm) {
    const surplusRatio = Math.max(0, Math.min(1, remainingEnergy / 28));
    // Soft tissue depression allows 10–15% effective depth beyond nominal blade length
    const allowedCompressionRatio = 0.10 + 0.05 * surplusRatio;
    const maxCompressedDepth = preset.bladeLengthCm * (1 + allowedCompressionRatio);
    actualDepthCm = Math.min(actualDepthCm, maxCompressedDepth);

    // If not already exiting a thinner body part, record tissue compression
    const effectiveTissueDepth =
      bodyThicknessCm !== null ? Math.min(actualDepthCm, bodyThicknessCm) : actualDepthCm;
    tissueCompressionCm = Math.max(0, effectiveTissueDepth - preset.bladeLengthCm);
    hiltBruise = preset.hasGuard && actualDepthCm >= preset.bladeLengthCm * 0.99;
  } else {
    actualDepthCm = Math.min(actualDepthCm, preset.bladeLengthCm);
  }

  actualDepthCm = round2(Math.max(0.3, actualDepthCm));
  tissueCompressionCm = round2(tissueCompressionCm);

  // Exit wound generated ONLY if actualDepthCm strictly exceeds total body thickness along the ray
  const isPerforating =
    !boneStop &&
    bodyThicknessCm !== null &&
    bodyExitPoint !== null &&
    bodyThicknessCm > 1.5 &&
    actualDepthCm > bodyThicknessCm + 0.35;

  const channelLengthCm = round2(
    isPerforating && bodyThicknessCm !== null ? bodyThicknessCm : actualDepthCm
  );

  // Build ordered penetrated structures list with clamped organ exit distances
  const penetratedStructures: PenetratedStructure[] = [];
  for (const seg of sortedIntervals) {
    const isStoppedBone = boneStop && seg.mesh.name === boneImpactMesh;
    if (!isStoppedBone && seg.entryDepthCm >= channelLengthCm) {
      continue;
    }
    const clampedExitCm = isStoppedBone
      ? Math.min(seg.rawExitDepthCm, seg.entryDepthCm + 0.25)
      : Math.min(seg.rawExitDepthCm, channelLengthCm);
    const thicknessCm = round2(Math.max(0.1, clampedExitCm - seg.entryDepthCm));

    penetratedStructures.push({
      organId: seg.classification.organId,
      meshName: seg.mesh.name,
      name: seg.classification.name,
      nameTh: seg.classification.nameTh,
      tissueClass: seg.classification.tissueClass,
      entryDepthCm: round2(seg.entryDepthCm),
      exitDepthCm: round2(clampedExitCm),
      thicknessCm,
      isBoneStopImpact: isStoppedBone,
    });
  }

  const woundType: StabWoundType = isPerforating
    ? 'Perforating'
    : preset.edgeType === 'round'
      ? 'Puncture'
      : 'Stab';

  const entrySlitWidthCm = computeSlitWidthCm(preset, actualDepthCm);
  const exitSlitWidthCm =
    isPerforating && bodyThicknessCm !== null
      ? computeSlitWidthCm(preset, Math.max(0.5, actualDepthCm - bodyThicknessCm))
      : null;

  const trauma = assessStabTrauma(
    penetratedStructures,
    woundType,
    actualDepthCm,
    boneStop,
    boneImpactName,
    preset
  );

  const report: StabTraumaReport = {
    stabNumber,
    timestampIso: new Date().toISOString(),
    woundType,
    weaponId: preset.id,
    weaponName: preset.name,
    weaponNameTh: preset.nameTh,
    edgeType: preset.edgeType,
    thrustForceN: Math.round(clampedForceN),
    rollAngleDeg: Math.round((rollAngleRad * 180) / Math.PI),
    actualDepthCm,
    bladeLengthCm: preset.bladeLengthCm,
    tissueCompressionCm,
    entrySlitWidthCm,
    exitSlitWidthCm,
    hiltBruise,
    boneStop,
    boneImpactMesh,
    boneImpactName,
    penetratedStructures,
    hemorrhageSeverity: trauma.hemorrhageSeverity,
    hemorrhageNotes: trauma.hemorrhageNotes,
    triageLevel: trauma.triageLevel,
    triageLabelTh: trauma.triageLabelTh,
    survivalWindowTh: trauma.survivalWindowTh,
    firstAidAtlsTh: trauma.firstAidAtlsTh,
    entryPoint: toVec3Config(entryPoint),
    exitPoint: isPerforating && bodyExitPoint ? toVec3Config(bodyExitPoint) : null,
  };

  return {
    report,
    preset,
    basis,
    rollAngleRad,
    entryPoint: entryPoint.clone(),
    entryNormal: safeNormal,
    entryMesh,
    exitPoint: isPerforating ? bodyExitPoint : null,
    exitNormal: isPerforating ? bodyExitNormal : null,
    exitMesh: isPerforating ? bodyExitMesh : null,
    actualDepthCm,
    channelLengthCm,
    bodyThicknessCm,
    boneStop,
    isPerforating,
    hiltBruise,
  };
}
