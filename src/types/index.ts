export type OrganId =
  | 'esophagus'
  | 'stomach'
  | 'liver'
  | 'gallbladder'
  | 'pancreas'
  | 'duodenum'
  | 'smallIntestine'
  | 'largeIntestine';

export type MealPresetId = 'pork_leg_rice' | 'sticky_rice_sweet' | 'water';

export type CameraPreset = 'front' | 'right' | 'back' | 'iso';

export type BackgroundPreset = 'dark' | 'neutral' | 'light';

export interface Vec3Config {
  x: number;
  y: number;
  z: number;
}

export interface CalibrationConfig {
  version: number;
  notes?: string;
  spineReferenceBone: string | null;
  organRoot: {
    position: Vec3Config;
    rotation: Vec3Config; // radians
    scale: Vec3Config;
  };
  landmarksNormalizedY: {
    xiphoid: number;
    costalMargin: number;
    transpyloric: number;
    umbilicus: number;
  };
  perOrganOffsets: Record<OrganId, Vec3Config>;
  hiddenMeshesByDefault: string[];
}

export interface MealPreset {
  id: MealPresetId;
  nameTh: string;
  nameEn: string;
  subtitleTh: string;
  caloriesKcal: number;
  /** Percentages summing to 100 for display / physiological weighting */
  composition: {
    carbs: number;
    protein: number;
    fat: number;
    water: number;
  };
  /** Relative gastric emptying speed multiplier (>1 faster, <1 slower) */
  gastricEmptyingRate: number;
  /** Relative total transit duration in simulated minutes */
  totalDurationMin: number;
  /** Peak hormone responses (0..1) */
  hormoneProfile: {
    gastrinPeak: number;
    hclPeak: number;
    cckPeak: number;
    secretinPeak: number;
  };
  /** Base stomach luminal pH at peak acid secretion */
  peakAcidPh: number;
  /** Initial buffering effect of food on gastric pH */
  initialGastricPh: number;
  /** Bolus tint color (hex) */
  bolusColorHex: string;
  summaryTh: string;
}

export type GiSegmentId =
  | 'esophagus'
  | 'stomach'
  | 'duodenum'
  | 'smallIntestine'
  | 'largeIntestine';

export interface SegmentPhPoint {
  segment: GiSegmentId;
  labelTh: string;
  labelEn: string;
  normalizedPos: number; // 0..1 along chart
  ph: number;
}

export interface PhysiologyState {
  mealId: MealPresetId;
  /** Overall normalized timeline progress 0..1 */
  progress: number;
  /** Simulated elapsed time in minutes */
  elapsedMinutes: number;
  /** Total duration in minutes */
  totalMinutes: number;
  /** Current active segment where bolus/chyme front sits */
  activeSegment: GiSegmentId;
  /** Normalized position along the 3D GI spline (0..1) */
  bolusSplineT: number;
  /** Active organ ID matching the current phase */
  activeOrganId: OrganId;
  /** Current local luminal pH at the bolus front */
  currentPh: number;
  /** Full GI pH curve across segments at current time */
  phProfile: SegmentPhPoint[];
  /** Hormone & secretion levels (0..1) */
  hormones: {
    gastrin: number;
    hcl: number;
    cck: number;
    bileRelease: number;
    gallbladderContraction: number;
    secretin: number;
    bicarbonate: number;
  };
  /** Peristalsis intensity (0..1) */
  peristalsisIntensity: number;
  /** Stomach fill ratio (0..1) for cutaway chyme pool */
  stomachFillLevel: number;
  /** Macronutrient digestion & absorption percentages (0..100) */
  nutrients: {
    carbsDigested: number;
    carbsAbsorbed: number;
    proteinDigested: number;
    proteinAbsorbed: number;
    fatDigested: number;
    fatAbsorbed: number;
    waterAbsorbed: number;
  };
  /** Dynamic narrative in Thai + English medical terms */
  statusTitleTh: string;
  statusDetailTh: string;
}

export interface OrganInfo {
  id: OrganId;
  nameTh: string;
  nameEn: string;
  anatomicalZoneTh: string;
  anatomicalZoneEn: string;
  phRange: string;
  keySecretions: string[];
  hormones: string[];
  functionsTh: string[];
  clinicalPearlTh: string;
  accentColor: string;
}

export interface MeshLayerItem {
  id: string;
  meshName: string;
  materialName: string;
  labelTh: string;
  category: 'body' | 'hair' | 'clothing' | 'face';
  visible: boolean;
}

export interface OrganBoundEntry {
  organId: OrganId;
  min: [number, number, number];
  max: [number, number, number];
  center: [number, number, number];
  size: [number, number, number];
}

export interface GiDebugApi {
  setCameraPreset: (preset: CameraPreset) => void;
  setBackgroundPreset: (preset: BackgroundPreset) => void;
  setXRayMode: (enabled: boolean, opacity?: number) => void;
  setLandmarksVisible: (visible: boolean) => void;
  setStomachCutaway: (enabled: boolean) => void;
  setLiverTransparent: (enabled: boolean) => void;
  setMeal: (mealId: MealPresetId) => void;
  setProgress: (progress: number) => void;
  getOrganBoundsReport: () => {
    characterBounds: { min: number[]; max: number[]; size: number[] } | null;
    organRootTransform: CalibrationConfig['organRoot'];
    organs: OrganBoundEntry[];
  };
}

declare global {
  interface Window {
    __GI_DEBUG__?: GiDebugApi;
  }
}
