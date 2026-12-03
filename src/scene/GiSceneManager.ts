import {
  ArcRotateCamera,
  Color3,
  Color4,
  DirectionalLight,
  Engine,
  GlowLayer,
  HemisphericLight,
  ImageProcessingConfiguration,
  MeshBuilder,
  PBRMaterial,
  PointLight,
  PointerEventTypes,
  Scene,
  Vector3,
} from '@babylonjs/core';
import defaultCalibrationJson from '../config/calibration.json';
import type {
  BackgroundPreset,
  CalibrationConfig,
  CameraPreset,
  MeshLayerItem,
  OrganBoundEntry,
  OrganId,
  PhysiologyState,
} from '../types';
import { loadCharacterModel, type LoadedCharacter } from './characterLoader';
import { AnatomicalLandmarksRig } from './landmarks';
import { buildGiOrgansRig, type BuiltOrgansRig } from './organBuilder';
import { GiSimulationVisuals } from './simulationVisuals';

const CALIBRATION_STORAGE_KEY = 'gi_physio_calibration_v1';

export function getDefaultCalibration(): CalibrationConfig {
  return JSON.parse(JSON.stringify(defaultCalibrationJson)) as CalibrationConfig;
}

export function loadStoredCalibration(): CalibrationConfig {
  const defaults = getDefaultCalibration();
  try {
    const raw = localStorage.getItem(CALIBRATION_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<CalibrationConfig>;
    if (parsed.version !== defaults.version) return defaults;
    return {
      ...defaults,
      ...parsed,
      organRoot: {
        position: { ...defaults.organRoot.position, ...(parsed.organRoot?.position || {}) },
        rotation: { ...defaults.organRoot.rotation, ...(parsed.organRoot?.rotation || {}) },
        scale: { ...defaults.organRoot.scale, ...(parsed.organRoot?.scale || {}) },
      },
      perOrganOffsets: {
        ...defaults.perOrganOffsets,
        ...(parsed.perOrganOffsets || {}),
      },
    };
  } catch {
    return defaults;
  }
}

export function saveCalibration(config: CalibrationConfig): void {
  try {
    localStorage.setItem(CALIBRATION_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

export function clearStoredCalibration(): void {
  try {
    localStorage.removeItem(CALIBRATION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export interface GiSceneCallbacks {
  onOrganSelect: (organId: OrganId) => void;
  onLoadProgress?: (pct: number) => void;
  onXRayChanged?: (enabled: boolean, opacity: number) => void;
  onLandmarksChanged?: (visible: boolean) => void;
  onBackgroundChanged?: (preset: BackgroundPreset) => void;
}

export class GiSceneManager {
  public readonly engine: Engine;
  public readonly scene: Scene;
  public readonly camera: ArcRotateCamera;
  public readonly glowLayer: GlowLayer;

  private character: LoadedCharacter | null = null;
  private organsRig: BuiltOrgansRig | null = null;
  private simVisuals: GiSimulationVisuals | null = null;
  private landmarksRig: AnatomicalLandmarksRig | null = null;
  private floorMat: PBRMaterial;
  private ringMat: PBRMaterial;

  private calibration: CalibrationConfig;
  private spineInitialPos: Vector3 | null = null;
  private bindToSpine = true;
  private animationPaused = false;
  private stomachCutaway = false;
  private liverTransparent = false;
  private selectedOrgan: OrganId | null = null;
  private backgroundPreset: BackgroundPreset = 'dark';

  // Smooth camera transition target
  private camLerpTarget: { alpha: number; beta: number; radius: number; target: Vector3 } | null = null;
  private readonly callbacks: GiSceneCallbacks;

  constructor(canvas: HTMLCanvasElement, callbacks: GiSceneCallbacks) {
    this.callbacks = callbacks;
    this.calibration = loadStoredCalibration();

    this.engine = new Engine(canvas, true, {
      preserveDrawingBuffer: true,
      stencil: true,
      antialias: true,
      powerPreference: 'high-performance',
    });

    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0.043, 0.067, 0.086, 1.0);
    this.scene.imageProcessingConfiguration.toneMappingEnabled = true;
    this.scene.imageProcessingConfiguration.toneMappingType =
      ImageProcessingConfiguration.TONEMAPPING_ACES;
    this.scene.imageProcessingConfiguration.exposure = 1.12;
    this.scene.imageProcessingConfiguration.contrast = 1.2;

    // Studio camera framed nicely on the torso + full silhouette
    this.camera = new ArcRotateCamera(
      'gi_camera',
      Math.PI * 0.36, // Slightly angled front-3/4 iso
      Math.PI * 0.47,
      1.28,
      new Vector3(0, 1.06, 0),
      this.scene
    );
    this.camera.attachControl(canvas, true);
    this.camera.minZ = 0.04;
    this.camera.maxZ = 30;
    this.camera.lowerRadiusLimit = 0.35;
    this.camera.upperRadiusLimit = 3.2;
    this.camera.wheelPrecision = 65;
    this.camera.pinchPrecision = 80;
    this.camera.panningSensibility = 1200;
    this.camera.inertia = 0.78;

    // Studio Lighting calibrated for rich PBR tissue pigments, moist clearcoat sheen, and crevice depth
    const hemi = new HemisphericLight('light_hemi', new Vector3(0, 1, 0.25), this.scene);
    hemi.intensity = 0.46;
    hemi.diffuse = new Color3(0.98, 0.98, 1.0);
    hemi.groundColor = new Color3(0.14, 0.16, 0.2);

    const keyLight = new DirectionalLight('light_key', new Vector3(-0.38, -0.48, -0.78), this.scene);
    keyLight.position = new Vector3(1.8, 2.4, 2.2);
    keyLight.intensity = 1.18;
    keyLight.diffuse = new Color3(1.0, 0.97, 0.93);

    const rimLight = new DirectionalLight('light_rim', new Vector3(0.52, -0.22, 0.82), this.scene);
    rimLight.position = new Vector3(-1.8, 1.8, -2.0);
    rimLight.intensity = 0.72;
    rimLight.diffuse = new Color3(0.86, 0.94, 1.0);

    const fillLight = new DirectionalLight('light_fill', new Vector3(0.68, -0.22, -0.52), this.scene);
    fillLight.position = new Vector3(-2.0, 1.4, 1.6);
    fillLight.intensity = 0.48;
    fillLight.diffuse = new Color3(0.95, 0.96, 1.0);

    // Local surgical studio accent light near anterior abdomen to sculpt coil crevices & clearcoat highlights
    const organFrontLight = new PointLight('light_organ_front', new Vector3(0.14, 1.18, 0.44), this.scene);
    organFrontLight.intensity = 0.34;
    organFrontLight.range = 1.6;
    organFrontLight.diffuse = new Color3(1.0, 0.95, 0.9);

    const organBackLight = new PointLight('light_organ_back', new Vector3(-0.12, 1.14, -0.44), this.scene);
    organBackLight.intensity = 0.3;
    organBackLight.range = 1.6;
    organBackLight.diffuse = new Color3(0.96, 0.97, 1.0);

    // Subtle clinical pedestal disc at y = 0 for spatial grounding
    const floor = MeshBuilder.CreateDisc('studio_floor', { radius: 1.15, tessellation: 64 }, this.scene);
    floor.rotation.x = Math.PI / 2;
    floor.position.y = -0.001;
    floor.isPickable = false;
    this.floorMat = new PBRMaterial('mat_studio_floor', this.scene);
    this.floorMat.albedoColor = new Color3(0.08, 0.12, 0.16);
    this.floorMat.metallic = 0.15;
    this.floorMat.roughness = 0.62;
    this.floorMat.alpha = 0.85;
    floor.material = this.floorMat;

    // Subtle pedestal rim ring
    const floorRing = MeshBuilder.CreateTorus(
      'studio_floor_ring',
      { diameter: 1.05, thickness: 0.005, tessellation: 64 },
      this.scene
    );
    floorRing.position.y = 0.002;
    floorRing.isPickable = false;
    this.ringMat = new PBRMaterial('mat_floor_ring', this.scene);
    this.ringMat.albedoColor = new Color3(0.16, 0.72, 0.76);
    this.ringMat.emissiveColor = new Color3(0.08, 0.36, 0.4);
    this.ringMat.roughness = 0.3;
    floorRing.material = this.ringMat;

    // GlowLayer for physiological hormone signals & bolus
    this.glowLayer = new GlowLayer('gi_glow_layer', this.scene, {
      blurKernelSize: 28,
      mainTextureFixedSize: 256,
    });
    this.glowLayer.intensity = 0.85;

    // Organ tap/click picking
    this.scene.onPointerObservable.add((pointerInfo) => {
      if (pointerInfo.type === PointerEventTypes.POINTERTAP) {
        const pick = pointerInfo.pickInfo;
        const organId = pick?.pickedMesh?.metadata?.organId as OrganId | undefined;
        if (organId) {
          this.selectOrgan(organId);
        }
      }
    });

    // Cancel camera lerp if user starts manually dragging
    this.scene.onPointerObservable.add((pointerInfo) => {
      if (pointerInfo.type === PointerEventTypes.POINTERDOWN) {
        this.camLerpTarget = null;
      }
    });

    window.addEventListener('resize', () => {
      this.engine.resize();
    });
  }

  async initialize(): Promise<void> {
    this.character = await loadCharacterModel(
      this.scene,
      this.calibration.spineReferenceBone,
      this.calibration.hiddenMeshesByDefault,
      this.callbacks.onLoadProgress
    );

    if (this.character.spineNode) {
      this.character.spineNode.computeWorldMatrix(true);
      this.spineInitialPos = this.character.spineNode.getAbsolutePosition().clone();
    }

    this.organsRig = buildGiOrgansRig(this.scene);
    this.simVisuals = new GiSimulationVisuals(this.scene, this.organsRig, this.glowLayer);
    this.landmarksRig = new AnatomicalLandmarksRig(
      this.scene,
      this.calibration.landmarksNormalizedY,
      this.calibration.organRoot.position.z
    );

    this.applyCalibration(this.calibration, false);
  }

  startRenderLoop(onTick: (dt: number) => PhysiologyState): void {
    this.engine.runRenderLoop(() => {
      const dt = Math.min(this.engine.getDeltaTime() / 1000, 0.1);

      // Smooth camera transition if active
      if (this.camLerpTarget) {
        const k = Math.min(1, dt * 8.5);
        this.camera.alpha += (this.camLerpTarget.alpha - this.camera.alpha) * k;
        this.camera.beta += (this.camLerpTarget.beta - this.camera.beta) * k;
        this.camera.radius += (this.camLerpTarget.radius - this.camera.radius) * k;
        Vector3.LerpToRef(this.camera.target, this.camLerpTarget.target, k, this.camera.target);

        if (
          Math.abs(this.camLerpTarget.alpha - this.camera.alpha) < 0.002 &&
          Math.abs(this.camLerpTarget.beta - this.camera.beta) < 0.002 &&
          Math.abs(this.camLerpTarget.radius - this.camera.radius) < 0.002
        ) {
          this.camLerpTarget = null;
        }
      }

      // Optional spine follow when character has idle animations
      if (
        this.bindToSpine &&
        !this.animationPaused &&
        this.character?.spineNode &&
        this.spineInitialPos &&
        this.organsRig
      ) {
        this.character.spineNode.computeWorldMatrix(true);
        const curPos = this.character.spineNode.getAbsolutePosition();
        const dx = curPos.x - this.spineInitialPos.x;
        const dy = curPos.y - this.spineInitialPos.y;
        const dz = curPos.z - this.spineInitialPos.z;
        const base = this.calibration.organRoot.position;
        this.organsRig.organRoot.position.set(base.x + dx, base.y + dy, base.z + dz);
      }

      const physState = onTick(dt);
      if (this.simVisuals) {
        this.simVisuals.update(physState, dt);
      }

      this.scene.render();
    });
  }

  // --- Camera Presets ---
  setCameraPreset(preset: CameraPreset, instant = false): void {
    const torsoTarget = new Vector3(0, 1.07, 0);
    let alpha = Math.PI / 2;
    let beta = Math.PI * 0.48;
    let radius = 0.96;

    switch (preset) {
      case 'front':
        alpha = Math.PI / 2; // +Z looking toward front of character
        beta = Math.PI * 0.48;
        radius = 0.96;
        break;
      case 'right':
        alpha = 0; // +X looking at right lateral profile
        beta = Math.PI * 0.48;
        radius = 0.94;
        break;
      case 'back':
        alpha = -Math.PI / 2; // -Z looking at back/spine
        beta = Math.PI * 0.48;
        radius = 0.96;
        break;
      case 'iso':
        alpha = Math.PI * 0.34;
        beta = Math.PI * 0.45;
        radius = 1.26;
        break;
    }

    if (instant) {
      this.camLerpTarget = null;
      this.camera.alpha = alpha;
      this.camera.beta = beta;
      this.camera.radius = radius;
      this.camera.target.copyFrom(torsoTarget);
    } else {
      this.camLerpTarget = { alpha, beta, radius, target: torsoTarget };
    }
  }

  // --- View Modes ---
  setXRayMode(enabled: boolean, opacity?: number): void {
    this.character?.setXRayMode(enabled, opacity);
    const st = this.getXRayState();
    this.callbacks.onXRayChanged?.(st.enabled, st.opacity);
  }

  getXRayState(): { enabled: boolean; opacity: number } {
    return this.character?.getXRayState() ?? { enabled: true, opacity: 0.28 };
  }

  setBackgroundPreset(preset: BackgroundPreset): void {
    this.backgroundPreset = preset;
    if (preset === 'light') {
      this.scene.clearColor = new Color4(0.935, 0.948, 0.96, 1.0);
      this.floorMat.albedoColor = new Color3(0.84, 0.87, 0.9);
      this.floorMat.alpha = 0.75;
      this.ringMat.albedoColor = new Color3(0.24, 0.38, 0.5);
      this.ringMat.emissiveColor = new Color3(0.04, 0.08, 0.12);
    } else if (preset === 'neutral') {
      this.scene.clearColor = new Color4(0.24, 0.27, 0.305, 1.0);
      this.floorMat.albedoColor = new Color3(0.18, 0.21, 0.25);
      this.floorMat.alpha = 0.85;
      this.ringMat.albedoColor = new Color3(0.2, 0.68, 0.74);
      this.ringMat.emissiveColor = new Color3(0.06, 0.26, 0.3);
    } else {
      this.scene.clearColor = new Color4(0.043, 0.067, 0.086, 1.0);
      this.floorMat.albedoColor = new Color3(0.08, 0.12, 0.16);
      this.floorMat.alpha = 0.85;
      this.ringMat.albedoColor = new Color3(0.16, 0.72, 0.76);
      this.ringMat.emissiveColor = new Color3(0.08, 0.36, 0.4);
    }
    this.character?.setXRayTheme(preset);
    this.callbacks.onBackgroundChanged?.(preset);
  }

  getBackgroundPreset(): BackgroundPreset {
    return this.backgroundPreset;
  }

  getMeshLayers(): MeshLayerItem[] {
    return this.character?.layers ?? [];
  }

  setMeshLayerVisible(layerId: string, visible: boolean): void {
    this.character?.setLayerVisible(layerId, visible);
  }

  hasAnimations(): boolean {
    return (this.character?.animationGroups.length ?? 0) > 0;
  }

  setAnimationPaused(paused: boolean): void {
    this.animationPaused = paused;
    this.character?.setAnimationPaused(paused);
  }

  setStomachCutaway(enabled: boolean): void {
    this.stomachCutaway = enabled;
    this.organsRig?.setStomachCutaway(enabled);
  }

  getStomachCutaway(): boolean {
    return this.stomachCutaway;
  }

  setLiverTransparent(enabled: boolean): void {
    this.liverTransparent = enabled;
    this.organsRig?.setLiverTransparent(enabled);
  }

  getLiverTransparent(): boolean {
    return this.liverTransparent;
  }

  setLandmarksVisible(visible: boolean): void {
    this.landmarksRig?.setVisible(visible);
    this.callbacks.onLandmarksChanged?.(visible);
  }

  getLandmarksVisible(): boolean {
    return this.landmarksRig?.isVisible() ?? false;
  }

  selectOrgan(organId: OrganId | null): void {
    this.selectedOrgan = organId;
    this.organsRig?.highlightOrgan(organId);
    if (organId) {
      this.callbacks.onOrganSelect(organId);
    }
  }

  getSelectedOrgan(): OrganId | null {
    return this.selectedOrgan;
  }

  // --- Calibration ---
  getCalibration(): CalibrationConfig {
    return JSON.parse(JSON.stringify(this.calibration)) as CalibrationConfig;
  }

  applyCalibration(config: CalibrationConfig, persist = true): void {
    this.calibration = JSON.parse(JSON.stringify(config)) as CalibrationConfig;
    if (persist) {
      saveCalibration(this.calibration);
    }
    if (!this.organsRig) return;

    const { position, rotation, scale } = this.calibration.organRoot;
    this.organsRig.organRoot.position.set(position.x, position.y, position.z);
    this.organsRig.organRoot.rotation.set(rotation.x, rotation.y, rotation.z);
    this.organsRig.organRoot.scaling.set(scale.x, scale.y, scale.z);

    for (const [id, offset] of Object.entries(this.calibration.perOrganOffsets)) {
      const grp = this.organsRig.organGroups[id as OrganId];
      if (grp) {
        grp.position.set(offset.x, offset.y, offset.z);
      }
    }

    this.landmarksRig?.updatePositions(
      this.calibration.landmarksNormalizedY,
      this.calibration.organRoot.position.z
    );
  }

  resetCalibration(): CalibrationConfig {
    clearStoredCalibration();
    const defaults = getDefaultCalibration();
    this.applyCalibration(defaults, false);
    return defaults;
  }

  // --- Debug / Verification Report ---
  getOrganBoundsReport(): {
    characterBounds: { min: number[]; max: number[]; size: number[] } | null;
    organRootTransform: CalibrationConfig['organRoot'];
    organs: OrganBoundEntry[];
  } {
    const round = (n: number) => Math.round(n * 10000) / 10000;
    const organs: OrganBoundEntry[] = [];

    if (this.organsRig) {
      this.organsRig.organRoot.computeWorldMatrix(true);
      for (const [id, meshes] of Object.entries(this.organsRig.organMeshes)) {
        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        for (const m of meshes) {
          if (!m.isVisible) continue;
          m.computeWorldMatrix(true);
          m.refreshBoundingInfo(true, true);
          const bb = m.getBoundingInfo().boundingBox;
          minX = Math.min(minX, bb.minimumWorld.x);
          minY = Math.min(minY, bb.minimumWorld.y);
          minZ = Math.min(minZ, bb.minimumWorld.z);
          maxX = Math.max(maxX, bb.maximumWorld.x);
          maxY = Math.max(maxY, bb.maximumWorld.y);
          maxZ = Math.max(maxZ, bb.maximumWorld.z);
        }
        if (Number.isFinite(minX)) {
          organs.push({
            organId: id as OrganId,
            min: [round(minX), round(minY), round(minZ)],
            max: [round(maxX), round(maxY), round(maxZ)],
            center: [
              round((minX + maxX) * 0.5),
              round((minY + maxY) * 0.5),
              round((minZ + maxZ) * 0.5),
            ],
            size: [round(maxX - minX), round(maxY - minY), round(maxZ - minZ)],
          });
        }
      }
    }

    const cb = this.character?.worldBounds;
    return {
      characterBounds: cb
        ? {
            min: [round(cb.min.x), round(cb.min.y), round(cb.min.z)],
            max: [round(cb.max.x), round(cb.max.y), round(cb.max.z)],
            size: [round(cb.size.x), round(cb.size.y), round(cb.size.z)],
          }
        : null,
      organRootTransform: this.calibration.organRoot,
      organs,
    };
  }
}
