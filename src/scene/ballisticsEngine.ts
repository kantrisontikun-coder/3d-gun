import {
  AbstractMesh,
  Camera,
  Color3,
  DynamicTexture,
  GlowLayer,
  Matrix,
  Mesh,
  MeshBuilder,
  PointLight,
  Ray,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import {
  buildShotReport,
  classifyBodyZone,
  ORGAN_MEDICAL_DATA,
} from '../data/medicalData';
import { computeBallisticsAtDistance } from '../data/weapons';
import type {
  OrganHitRecord,
  OrganId,
  ProjectileResult,
  ReplayScrubberState,
  ShotReport,
  SlowMoSpeed,
  Vec3Config,
  WeaponSpec,
} from '../types';
import type { BuiltOrgansRig } from './organBuilder';

const SPEED_DURATIONS_SEC: Record<SlowMoSpeed, number> = {
  normal: 0.4,
  slow: 2.0,
  ultra: 4.0,
};

interface SprayDroplet {
  mesh: Mesh;
  dir: Vector3;
  speed: number;
}

interface PinItem {
  el: HTMLDivElement;
  worldPos: Vector3;
  appearAtU: number;
}

interface AnimatedPelletVisual {
  muzzleOrigin: Vector3;
  entry: Vector3;
  end: Vector3;
  exitOut: Vector3;
  airDir: Vector3;
  tissueDir: Vector3;
  channelLength: number;
  isThroughAndThrough: boolean;
  isRetained: boolean;
  isRifle: boolean;
  isJhp: boolean;
  isShotgun: boolean;
  bulletRoot: TransformNode;
  bulletCore: Mesh;
  jhpPetals: Mesh[];
  airTracerMesh: Mesh;
  channelMesh: Mesh;
  postExitTailMesh: Mesh | null;
  entryMarker: TransformNode;
  exitMarker: TransformNode | null;
  retainedMarker: TransformNode | null;
  retainedBeacon: Mesh | null;
  tempCavityMesh: Mesh | null;
  tempCavityTargetRadius: number;
  tempCavityHalfLen: number;
  sprayDroplets: SprayDroplet[];
  organHits: OrganHitRecord[];
}

interface ShotVisualRecord {
  shotNumber: number;
  root: TransformNode;
  pellets: AnimatedPelletVisual[];
  pins: PinItem[];
  progress: number; // 0..1
  duration: number;
  playing: boolean;
}

function toVec3Config(v: Vector3): Vec3Config {
  return {
    x: Math.round(v.x * 10000) / 10000,
    y: Math.round(v.y * 10000) / 10000,
    z: Math.round(v.z * 10000) / 10000,
  };
}

function distancePointToAabb(p: Vector3, min: Vector3, max: Vector3): number {
  const dx = Math.max(min.x - p.x, 0, p.x - max.x);
  const dy = Math.max(min.y - p.y, 0, p.y - max.y);
  const dz = Math.max(min.z - p.z, 0, p.z - max.z);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/** Aligns a TransformNode's +Y axis along a unit vector direction */
function alignUpAxis(node: TransformNode, targetDir: Vector3): void {
  const dir = targetDir.clone().normalize();
  const up = Vector3.Up();
  const dot = Vector3.Dot(up, dir);
  if (dot > 0.9995) {
    node.rotationQuaternion = null;
    node.rotation.set(0, 0, 0);
    return;
  }
  if (dot < -0.9995) {
    node.rotationQuaternion = null;
    node.rotation.set(Math.PI, 0, 0);
    return;
  }
  const axis = Vector3.Cross(up, dir).normalize();
  const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
  node.rotationQuaternion = null;
  node.rotation.set(0, 0, 0);
  node.rotate(axis, angle);
}

/** Builds a procedural forensic Entry Wound texture (round defect + abrasion collar + optional soot/stellate gas tear) */
function createEntryWoundTexture(
  name: string,
  mode: 'clean' | 'close' | 'contact',
  scene: Scene
): DynamicTexture {
  const size = 256;
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
  tex.hasAlpha = true;
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const cx = size / 2;
  const cy = size / 2;
  ctx.clearRect(0, 0, size, size);

  // Soot & stippling halo for close / contact range
  if (mode === 'close' || mode === 'contact') {
    const sootGrad = ctx.createRadialGradient(cx, cy, 18, cx, cy, size * 0.48);
    sootGrad.addColorStop(0, mode === 'contact' ? 'rgba(14, 10, 10, 0.92)' : 'rgba(18, 14, 14, 0.72)');
    sootGrad.addColorStop(0.55, mode === 'contact' ? 'rgba(26, 18, 16, 0.55)' : 'rgba(30, 22, 20, 0.28)');
    sootGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = sootGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.48, 0, Math.PI * 2);
    ctx.fill();

    // Fine gunpowder stippling dots
    for (let i = 0; i < (mode === 'contact' ? 90 : 65); i++) {
      const ang = (i * 2.39996) % (Math.PI * 2);
      const rad = 28 + ((i * 37) % 86);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(10, 8, 8, 0.85)' : 'rgba(92, 22, 18, 0.55)';
      ctx.beginPath();
      ctx.arc(cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad, 1.2 + (i % 3) * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Contact-range gas-torn stellate tears radiating from entry
  if (mode === 'contact') {
    ctx.strokeStyle = 'rgba(120, 14, 20, 0.95)';
    ctx.lineCap = 'round';
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.25;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * 62, cy + Math.sin(a) * 62);
      ctx.stroke();
    }
  }

  // Abrasion Collar (dark crimson bruised margin snugly around the round hole)
  const collarGrad = ctx.createRadialGradient(cx, cy, 24, cx, cy, 56);
  collarGrad.addColorStop(0, 'rgba(130, 18, 26, 0.96)');
  collarGrad.addColorStop(0.55, 'rgba(176, 36, 36, 0.82)');
  collarGrad.addColorStop(0.85, 'rgba(210, 82, 46, 0.32)');
  collarGrad.addColorStop(1, 'rgba(210, 82, 46, 0)');
  ctx.fillStyle = collarGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 56, 0, Math.PI * 2);
  ctx.fill();

  // Smooth circular dark entrance defect + faint bullet wipe rim
  ctx.fillStyle = '#0c0506';
  ctx.beginPath();
  ctx.arc(cx, cy, 27, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 118, 56, 0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 31, 0, Math.PI * 2);
  ctx.stroke();

  tex.update();
  return tex;
}

/** Builds an unmistakable procedural forensic Exit Wound texture (irregular stellate everted laceration) */
function createExitWoundTexture(name: string, scene: Scene): DynamicTexture {
  const size = 256;
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
  tex.hasAlpha = true;
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const cx = size / 2;
  const cy = size / 2;
  ctx.clearRect(0, 0, size, size);

  // Outer tissue bruising & blood splatter halo
  const halo = ctx.createRadialGradient(cx, cy, 20, cx, cy, 120);
  halo.addColorStop(0, 'rgba(160, 12, 24, 0.92)');
  halo.addColorStop(0.5, 'rgba(195, 24, 38, 0.56)');
  halo.addColorStop(0.82, 'rgba(150, 18, 28, 0.22)');
  halo.addColorStop(1, 'rgba(140, 10, 20, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, 120, 0, Math.PI * 2);
  ctx.fill();

  // Jagged everted stellate tear polygon (7 asymmetric star spikes)
  const spikes = 7;
  ctx.beginPath();
  for (let i = 0; i <= spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2;
    const isOuter = i % 2 === 0;
    const jitter = ((i * 29) % 19) - 9;
    const r = isOuter ? 88 + jitter * 1.6 : 36 + jitter * 0.7;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(110, 8, 18, 0.96)';
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = 'rgba(248, 72, 88, 0.9)';
  ctx.stroke();

  // Deep irregular dark cavity core
  ctx.beginPath();
  for (let i = 0; i <= spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2 + 0.14;
    const isOuter = i % 2 === 0;
    const r = isOuter ? 48 : 22;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#140305';
  ctx.fill();

  // Outward blood splatter droplets
  for (let i = 0; i < 22; i++) {
    const ang = (i * 1.97) % (Math.PI * 2);
    const dist = 76 + ((i * 23) % 42);
    ctx.fillStyle = 'rgba(175, 16, 30, 0.78)';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, 2.2 + (i % 4), 0, Math.PI * 2);
    ctx.fill();
  }

  tex.update();
  return tex;
}

export interface BallisticsEngineHooks {
  onPenetrationAutoXRay?: (progress01: number) => void;
  onScrubberStateChanged?: (state: ReplayScrubberState) => void;
}

export class BallisticsEngine {
  private readonly scene: Scene;
  private readonly organsRig: BuiltOrgansRig;
  private readonly glowLayer: GlowLayer;
  private readonly hooks: BallisticsEngineHooks;
  private readonly shotsRoot: TransformNode;
  private readonly muzzleFlashLight: PointLight;
  private readonly pinsOverlayEl: HTMLDivElement;

  private readonly shotVisuals: ShotVisualRecord[] = [];
  private readonly shotHistory: ShotReport[] = [];
  private shotCounter = 0;
  private slowMoSpeed: SlowMoSpeed = 'slow'; // Default 2.0s Slow-Mo so users see every phase clearly
  private pinsVisible = true;
  private flashTimer = 0;
  private autoXRayTriggeredForLatest = false;

  // Shared materials (NEVER disposed on clearAllShots!)
  private readonly matBulletCopper: StandardMaterial;
  private readonly matBulletLead: StandardMaterial;
  private readonly matAirTracer: StandardMaterial;
  private readonly matChannel: StandardMaterial;
  private readonly matPostExitTail: StandardMaterial;
  private readonly matBloodSpray: StandardMaterial;
  private readonly matEntryClean: StandardMaterial;
  private readonly matEntryClose: StandardMaterial;
  private readonly matEntryContact: StandardMaterial;
  private readonly matExitStellate: StandardMaterial;
  private readonly matRetained: StandardMaterial;
  private readonly matRetainedBeacon: StandardMaterial;
  private readonly matTempCavity: StandardMaterial;

  constructor(
    scene: Scene,
    organsRig: BuiltOrgansRig,
    glowLayer: GlowLayer,
    hooks: BallisticsEngineHooks = {}
  ) {
    this.scene = scene;
    this.organsRig = organsRig;
    this.glowLayer = glowLayer;
    this.hooks = hooks;

    this.shotsRoot = new TransformNode('ballistics_shots_root', scene);

    // Retina HTML overlay container for [เข้า] / [ออก] / [ฝังใน] pins
    const existingOverlay = document.getElementById('ballistics-pins-overlay');
    if (existingOverlay) existingOverlay.remove();
    this.pinsOverlayEl = document.createElement('div');
    this.pinsOverlayEl.id = 'ballistics-pins-overlay';
    this.pinsOverlayEl.className = 'ballistics-pins-overlay';
    (document.getElementById('app') || document.body).appendChild(this.pinsOverlayEl);

    this.muzzleFlashLight = new PointLight('ballistics_muzzle_flash', new Vector3(0, 1.2, 1.5), scene);
    this.muzzleFlashLight.diffuse = new Color3(1.0, 0.78, 0.42);
    this.muzzleFlashLight.intensity = 0;
    this.muzzleFlashLight.range = 4.2;

    // 3D Bullet & FX materials
    this.matBulletCopper = new StandardMaterial('mat_ballistics_copper', scene);
    this.matBulletCopper.diffuseColor = new Color3(0.92, 0.62, 0.28);
    this.matBulletCopper.emissiveColor = new Color3(0.65, 0.36, 0.1);
    this.matBulletCopper.specularColor = new Color3(1, 0.88, 0.68);

    this.matBulletLead = new StandardMaterial('mat_ballistics_lead', scene);
    this.matBulletLead.diffuseColor = new Color3(0.68, 0.72, 0.78);
    this.matBulletLead.emissiveColor = new Color3(0.42, 0.48, 0.56);
    this.matBulletLead.specularColor = new Color3(0.95, 0.95, 1.0);

    this.matAirTracer = new StandardMaterial('mat_ballistics_air_tracer', scene);
    this.matAirTracer.emissiveColor = new Color3(1.0, 0.82, 0.42);
    this.matAirTracer.diffuseColor = new Color3(1.0, 0.82, 0.42);
    this.matAirTracer.alpha = 0.48;
    this.matAirTracer.disableLighting = true;

    // Crisp semi-translucent wound channel (NOT added to glowLayer so zero pink bloom wash!)
    this.matChannel = new StandardMaterial('mat_ballistics_channel', scene);
    this.matChannel.diffuseColor = new Color3(0.72, 0.08, 0.14);
    this.matChannel.emissiveColor = new Color3(0.32, 0.03, 0.06);
    this.matChannel.specularColor = new Color3(0.6, 0.25, 0.25);
    this.matChannel.alpha = 0.52;
    this.matChannel.backFaceCulling = false;

    this.matPostExitTail = new StandardMaterial('mat_ballistics_post_exit', scene);
    this.matPostExitTail.emissiveColor = new Color3(0.98, 0.26, 0.32);
    this.matPostExitTail.diffuseColor = new Color3(0.98, 0.26, 0.32);
    this.matPostExitTail.alpha = 0.62;
    this.matPostExitTail.disableLighting = true;

    this.matBloodSpray = new StandardMaterial('mat_ballistics_spray', scene);
    this.matBloodSpray.diffuseColor = new Color3(0.76, 0.04, 0.1);
    this.matBloodSpray.emissiveColor = new Color3(0.45, 0.02, 0.06);
    this.matBloodSpray.alpha = 0.85;

    // Forensic procedural decal materials
    const makeDecalMat = (name: string, tex: DynamicTexture): StandardMaterial => {
      const m = new StandardMaterial(name, scene);
      m.diffuseTexture = tex;
      m.emissiveTexture = tex;
      m.useAlphaFromDiffuseTexture = true;
      m.backFaceCulling = false;
      m.disableLighting = true;
      return m;
    };

    this.matEntryClean = makeDecalMat('mat_decal_entry_clean', createEntryWoundTexture('tex_entry_clean', 'clean', scene));
    this.matEntryClose = makeDecalMat('mat_decal_entry_close', createEntryWoundTexture('tex_entry_close', 'close', scene));
    this.matEntryContact = makeDecalMat('mat_decal_entry_contact', createEntryWoundTexture('tex_entry_contact', 'contact', scene));
    this.matExitStellate = makeDecalMat('mat_decal_exit_stellate', createExitWoundTexture('tex_exit_stellate', scene));

    this.matRetained = new StandardMaterial('mat_ballistics_retained', scene);
    this.matRetained.diffuseColor = new Color3(0.98, 0.72, 0.22);
    this.matRetained.emissiveColor = new Color3(0.68, 0.42, 0.08);
    this.matRetained.specularColor = new Color3(1, 0.9, 0.6);

    this.matRetainedBeacon = new StandardMaterial('mat_ballistics_retained_beacon', scene);
    this.matRetainedBeacon.emissiveColor = new Color3(1.0, 0.78, 0.18);
    this.matRetainedBeacon.diffuseColor = new Color3(1.0, 0.78, 0.18);
    this.matRetainedBeacon.alpha = 0.82;
    this.matRetainedBeacon.disableLighting = true;

    this.matTempCavity = new StandardMaterial('mat_ballistics_temp_cavity', scene);
    this.matTempCavity.diffuseColor = new Color3(0.98, 0.62, 0.18);
    this.matTempCavity.emissiveColor = new Color3(0.62, 0.34, 0.06);
    this.matTempCavity.alpha = 0.2;
    this.matTempCavity.backFaceCulling = false;
    this.matTempCavity.disableDepthWrite = true;
  }

  setSlowMoSpeed(speed: SlowMoSpeed): void {
    this.slowMoSpeed = speed;
    const last = this.getLatestVisual();
    if (last) {
      last.duration = SPEED_DURATIONS_SEC[speed];
    }
    this.emitScrubberState();
  }

  getSlowMoSpeed(): SlowMoSpeed {
    return this.slowMoSpeed;
  }

  setPinsVisible(visible: boolean): void {
    this.pinsVisible = visible;
    this.pinsOverlayEl.classList.toggle('hidden', !visible);
  }

  isPinsVisible(): boolean {
    return this.pinsVisible;
  }

  getShotCount(): number {
    return this.shotHistory.length;
  }

  getLatestReport(): ShotReport | null {
    return this.shotHistory.length > 0 ? this.shotHistory[this.shotHistory.length - 1] : null;
  }

  private getLatestVisual(): ShotVisualRecord | null {
    return this.shotVisuals.length > 0 ? this.shotVisuals[this.shotVisuals.length - 1] : null;
  }

  getScrubberState(): ReplayScrubberState {
    const last = this.getLatestVisual();
    if (!last) {
      return {
        hasShot: false,
        progress: 0,
        playing: false,
        speed: this.slowMoSpeed,
        phaseLabelTh: 'พร้อมจำลอง',
      };
    }
    const u = last.progress;
    const phaseLabelTh =
      u < 0.35
        ? '1/3 พุ่งผ่านอากาศ'
        : u < 0.85
          ? '2/3 เจาะทะลุอวัยวะ'
          : '3/3 ทะลุออก / หยุดฝังใน';
    return {
      hasShot: true,
      progress: u,
      playing: last.playing,
      speed: this.slowMoSpeed,
      phaseLabelTh,
    };
  }

  private emitScrubberState(): void {
    this.hooks.onScrubberStateChanged?.(this.getScrubberState());
  }

  /** Interactive frame-by-frame scrubbing (0..1) on the latest shot */
  setPlaybackProgress(u01: number): void {
    const last = this.getLatestVisual();
    if (!last) return;
    last.progress = Math.max(0, Math.min(1, u01));
    last.playing = false;
    this.applyShotAtProgress(last, last.progress, true);
    this.emitScrubberState();
  }

  setPlaybackPlaying(playing: boolean): void {
    const last = this.getLatestVisual();
    if (!last) return;
    if (playing && last.progress >= 0.995) {
      last.progress = 0;
    }
    last.duration = SPEED_DURATIONS_SEC[this.slowMoSpeed];
    last.playing = playing;
    this.emitScrubberState();
  }

  replayLastShot(): boolean {
    const last = this.getLatestVisual();
    if (!last) return false;
    last.progress = 0;
    last.duration = SPEED_DURATIONS_SEC[this.slowMoSpeed];
    last.playing = true;
    this.autoXRayTriggeredForLatest = false;
    this.applyShotAtProgress(last, 0, true);
    this.emitScrubberState();
    return true;
  }

  /**
   * Fires weapon along baseRay (or 8-pellet spread cone for 12-gauge buckshot).
   * Projectiles visually launch from `muzzleOrigin` (3D weapon barrel tip) to exact raycast hit points!
   */
  fireRay(
    baseRay: Ray,
    weapon: WeaponSpec,
    distanceMeters: number,
    muzzleOrigin?: Vector3
  ): ShotReport | null {
    const ballistics = computeBallisticsAtDistance(weapon, distanceMeters);
    const rays = this.buildPelletRays(baseRay, weapon, ballistics.effectiveSpreadDeg);

    // Ensure organ world bounds are fresh
    this.organsRig.organRoot.computeWorldMatrix(true);
    for (const m of this.organsRig.allOrganMeshes) {
      m.computeWorldMatrix(true);
      m.refreshBoundingInfo(false, false);
    }

    const projectileResults: ProjectileResult[] = [];
    let anyHit = false;

    for (let i = 0; i < rays.length; i++) {
      const res = this.traceSingleProjectile(rays[i], i, weapon, ballistics);
      projectileResults.push(res);
      if (res.hitCharacter) anyHit = true;
    }

    if (!anyHit) {
      return null;
    }

    // Freeze any previous shot at u=1 so its organs stay highlighted
    const prevLatest = this.getLatestVisual();
    if (prevLatest && prevLatest.progress < 1) {
      prevLatest.progress = 1;
      prevLatest.playing = false;
      this.applyShotAtProgress(prevLatest, 1, false);
    }

    this.shotCounter++;
    const report = buildShotReport(this.shotCounter, weapon, ballistics, projectileResults);
    this.shotHistory.push(report);

    this.autoXRayTriggeredForLatest = false;
    this.spawnShotVisuals(report, baseRay, muzzleOrigin);

    // Muzzle flash light pulse
    const flashPos = muzzleOrigin ? muzzleOrigin.clone() : baseRay.origin.add(baseRay.direction.scale(0.55));
    this.muzzleFlashLight.position.copyFrom(flashPos);
    this.muzzleFlashLight.intensity = weapon.category === 'pistol' ? 2.0 : 3.4;
    this.flashTimer = 0.14;

    this.emitScrubberState();
    return report;
  }

  private buildPelletRays(baseRay: Ray, weapon: WeaponSpec, spreadDeg: number): Ray[] {
    const baseDir = baseRay.direction.clone().normalize();
    if (weapon.pelletCount <= 1 || spreadDeg <= 0.01) {
      return [new Ray(baseRay.origin.clone(), baseDir, 12)];
    }

    const refUp = Math.abs(baseDir.y) > 0.9 ? new Vector3(1, 0, 0) : Vector3.Up();
    const right = Vector3.Cross(refUp, baseDir).normalize();
    const up = Vector3.Cross(baseDir, right).normalize();

    const maxTan = Math.tan((spreadDeg * Math.PI) / 180);
    const rays: Ray[] = [];

    for (let i = 0; i < weapon.pelletCount; i++) {
      let rFrac = 0;
      let theta = 0;
      if (i === 0) {
        rFrac = 0.06 + Math.random() * 0.10;
        theta = Math.random() * Math.PI * 2;
      } else {
        const ringSlot = (i - 1) / (weapon.pelletCount - 1);
        theta = ringSlot * Math.PI * 2 + (Math.random() - 0.5) * 0.42;
        rFrac = 0.36 + Math.random() * 0.64;
      }
      const offsetR = rFrac * maxTan;
      const d = baseDir
        .add(right.scale(Math.cos(theta) * offsetR))
        .add(up.scale(Math.sin(theta) * offsetR))
        .normalize();
      rays.push(new Ray(baseRay.origin.clone(), d, 12));
    }
    return rays;
  }

  private computeExitRatio(weapon: WeaponSpec, hitBone: boolean): number {
    if (weapon.category === 'rifle') {
      // High-velocity 5.56 / 7.62: 2.6x – 4.0x
      const base = weapon.id === 'm24_762' ? 3.2 : 2.7;
      return Number((hitBone ? Math.min(4.0, base + 0.75) : base).toFixed(1));
    }
    if (hitBone) {
      // Pistol or buckshot exiting after shattering bone: 2.5x – 3.1x
      return Number((weapon.expandsOnImpact || weapon.id === 'colt_m1911' ? 3.0 : 2.6).toFixed(1));
    }
    if (weapon.expandsOnImpact || weapon.id === 'colt_m1911') {
      // .45 ACP / expanded JHP soft-tissue exit: 2.0x – 2.5x
      return weapon.expandsOnImpact ? 2.4 : 2.2;
    }
    // 9mm FMJ / 00 Buckshot soft-tissue exit: 1.4x – 1.8x
    return weapon.category === 'shotgun' ? 1.8 : 1.6;
  }

  private traceSingleProjectile(
    ray: Ray,
    pelletIndex: number,
    weapon: WeaponSpec,
    ballistics: ReturnType<typeof computeBallisticsAtDistance>
  ): ProjectileResult {
    const maxLen = 12;
    const dir = ray.direction.clone().normalize();
    const fwdRay = new Ray(ray.origin.clone(), dir, maxLen);
    const revOrigin = ray.origin.add(dir.scale(maxLen));
    const revRay = new Ray(revOrigin, dir.scale(-1), maxLen);

    const bodyPredicate = (m: AbstractMesh): boolean =>
      Boolean(m.metadata?.isCharacterBody) && m.isVisible;
    const organPredicate = (m: AbstractMesh): boolean => Boolean(m.metadata?.isOrgan);

    const bodyFwdHits = (this.scene.multiPickWithRay(fwdRay, bodyPredicate) || [])
      .filter((h) => h.hit && h.pickedPoint)
      .sort((a, b) => a.distance - b.distance);

    const organFwdHitsRaw = (this.scene.multiPickWithRay(fwdRay, organPredicate) || [])
      .filter((h) => h.hit && h.pickedPoint)
      .sort((a, b) => a.distance - b.distance);

    if (bodyFwdHits.length === 0 && organFwdHitsRaw.length === 0) {
      return {
        pelletIndex,
        hitCharacter: false,
        entryPoint: null,
        entryNormal: null,
        exitPoint: null,
        exitNormal: null,
        endPoint: null,
        isThroughAndThrough: false,
        isRetained: false,
        penetrationUsedCm: 0,
        maxPenetrationCm: ballistics.effectivePenetrationCm,
        trackLengthCm: 0,
        exitToEntryRatio: 1,
        residualVelocityMs: 0,
        hitBone: false,
        organHits: [],
        fallbackZone: null,
        hitMeshNames: [],
      };
    }

    const hitMeshNames: string[] = [];
    const primaryEntryHit = bodyFwdHits.length > 0 ? bodyFwdHits[0] : organFwdHitsRaw[0];
    const entryPoint = primaryEntryHit.pickedPoint!.clone();
    const entryNormal = primaryEntryHit.getNormal(true)?.clone() || dir.scale(-1);
    const dEntry = primaryEntryHit.distance;
    if (primaryEntryHit.pickedMesh?.name) {
      hitMeshNames.push(primaryEntryHit.pickedMesh.name);
    }

    // Reverse ray for true exit surface on character body
    const bodyRevHits = (this.scene.multiPickWithRay(revRay, bodyPredicate) || [])
      .filter((h) => h.hit && h.pickedPoint)
      .sort((a, b) => a.distance - b.distance);

    let dExitRaw = dEntry + 0.14;
    let exitPointRaw = entryPoint.add(dir.scale(0.14));
    let exitNormalRaw = dir.clone();

    if (bodyRevHits.length > 0) {
      const farHit = bodyRevHits[0];
      const candidateD = maxLen - farHit.distance;
      if (candidateD > dEntry + 0.012) {
        dExitRaw = candidateD;
        exitPointRaw = farHit.pickedPoint!.clone();
        exitNormalRaw = farHit.getNormal(true)?.clone() || dir.clone();
      }
    }

    // Reverse ray against organs for organ thickness
    const organRevHitsRaw = (this.scene.multiPickWithRay(revRay, organPredicate) || []).filter(
      (h) => h.hit && h.pickedPoint
    );
    const organRevExitDist = new Map<AbstractMesh, number>();
    for (const h of organRevHitsRaw) {
      if (!h.pickedMesh) continue;
      const exitD = maxLen - h.distance;
      const existing = organRevExitDist.get(h.pickedMesh);
      if (existing === undefined || exitD > existing) {
        organRevExitDist.set(h.pickedMesh, exitD);
      }
    }

    interface OrganSpan {
      organId: OrganId;
      dStart: number;
      dEnd: number;
      entryPt: Vector3;
      meshName: string;
    }
    const organSpansMap = new Map<OrganId, OrganSpan>();
    for (const h of organFwdHitsRaw) {
      if (!h.pickedMesh || !h.pickedPoint) continue;
      const organId = h.pickedMesh.metadata?.organId as OrganId | undefined;
      if (!organId) continue;
      const dStart = h.distance;
      const revExit = organRevExitDist.get(h.pickedMesh) ?? dStart + 0.025;
      const dEnd = Math.max(dStart + 0.015, revExit);

      const prev = organSpansMap.get(organId);
      if (!prev) {
        organSpansMap.set(organId, {
          organId,
          dStart,
          dEnd,
          entryPt: h.pickedPoint.clone(),
          meshName: h.pickedMesh.name,
        });
      } else {
        prev.dStart = Math.min(prev.dStart, dStart);
        prev.dEnd = Math.max(prev.dEnd, dEnd);
      }
    }

    const sortedSpans = Array.from(organSpansMap.values()).sort((a, b) => a.dStart - b.dStart);

    // Penetration depth stepping
    const dragMult = weapon.expandsOnImpact ? 1.42 : 1.0;
    const maxPenCm = ballistics.effectivePenetrationCm;
    let penLeftCm = maxPenCm;
    let cursorD = dEntry;
    let stoppedD: number | null = null;
    let hitBone = false;
    const rawDirectHits: { organId: OrganId; entryPt: Vector3; depthM: number }[] = [];
    const directSet = new Set<OrganId>();

    for (const span of sortedSpans) {
      if (span.dStart > dExitRaw + 0.02) break;

      if (span.dStart > cursorD) {
        const gapCm = (span.dStart - cursorD) * 100;
        const gapCost = gapCm * 1.0 * dragMult;
        if (penLeftCm <= gapCost) {
          const frac = gapCost > 1e-6 ? Math.max(0, Math.min(1, penLeftCm / gapCost)) : 0;
          stoppedD = cursorD + (span.dStart - cursorD) * frac;
          penLeftCm = 0;
          break;
        }
        penLeftCm -= gapCost;
        cursorD = span.dStart;
      }

      directSet.add(span.organId);
      if (span.organId === 'ribcage' || span.organId === 'spine') hitBone = true;
      hitMeshNames.push(span.meshName);
      rawDirectHits.push({
        organId: span.organId,
        entryPt: span.entryPt,
        depthM: Math.max(0.005, span.dStart - dEntry),
      });

      const effectiveEnd = Math.max(cursorD + 0.012, Math.min(span.dEnd, dExitRaw));
      const thicknessCm = (effectiveEnd - cursorD) * 100;
      const resistance = ORGAN_MEDICAL_DATA[span.organId].tissueResistance;
      const organCost = thicknessCm * resistance * dragMult;

      if (penLeftCm <= organCost) {
        const frac = organCost > 1e-6 ? Math.max(0.15, Math.min(1, penLeftCm / organCost)) : 0.15;
        stoppedD = Math.min(dExitRaw - 0.004, cursorD + (effectiveEnd - cursorD) * frac);
        penLeftCm = 0;
        break;
      }

      penLeftCm -= organCost;
      cursorD = effectiveEnd;
    }

    if (stoppedD === null && cursorD < dExitRaw) {
      const remCm = (dExitRaw - cursorD) * 100;
      const remCost = remCm * 1.0 * dragMult;
      if (penLeftCm <= remCost) {
        const frac = remCost > 1e-6 ? Math.max(0.05, Math.min(1, penLeftCm / remCost)) : 0.05;
        stoppedD = Math.min(dExitRaw - 0.004, cursorD + (dExitRaw - cursorD) * frac);
        penLeftCm = 0;
      } else {
        penLeftCm -= remCost;
      }
    }

    const isRetained = stoppedD !== null;
    const isThroughAndThrough = !isRetained;
    const finalD = isRetained ? Math.max(dEntry + 0.006, stoppedD!) : dExitRaw;
    const endPoint = isRetained ? ray.origin.add(dir.scale(finalD)) : exitPointRaw.clone();
    const trackLenM = Math.max(0.012, Vector3.Distance(entryPoint, endPoint));
    const trackLengthCm = Number((trackLenM * 100).toFixed(1));

    const directHits: OrganHitRecord[] = rawDirectHits.map((dh) => ({
      organId: dh.organId,
      hitType: 'direct',
      entryPoint: toVec3Config(dh.entryPt),
      distanceFromRayCm: 0,
      depthFromEntryCm: Number((dh.depthM * 100).toFixed(1)),
      normalizedTrackT: Math.max(0.05, Math.min(0.95, dh.depthM / trackLenM)),
    }));

    // Temporary Cavity / Shockwave check for high-velocity rifles
    const allOrganHits: OrganHitRecord[] = [...directHits];
    if (ballistics.effectiveTempCavityCm >= 2.0) {
      const radiusM = ballistics.effectiveTempCavityCm / 100;
      const sampleCount = 12;
      const samples: { pt: Vector3; t: number }[] = [];
      for (let s = 1; s < sampleCount; s++) {
        const t = s / sampleCount;
        samples.push({ pt: Vector3.Lerp(entryPoint, endPoint, t), t });
      }

      for (const [organKey, meshes] of Object.entries(this.organsRig.organMeshes)) {
        const organId = organKey as OrganId;
        if (directSet.has(organId)) continue;

        let minDistM = Infinity;
        let closestSample = samples[Math.floor(samples.length / 2)];

        for (const m of meshes) {
          const bb = m.getBoundingInfo().boundingBox;
          const bbMin = bb.minimumWorld;
          const bbMax = bb.maximumWorld;
          for (const sp of samples) {
            const d = distancePointToAabb(sp.pt, bbMin, bbMax);
            if (d < minDistM) {
              minDistM = d;
              closestSample = sp;
            }
          }
        }

        if (minDistM <= radiusM) {
          allOrganHits.push({
            organId,
            hitType: 'shockwave',
            entryPoint: toVec3Config(closestSample.pt),
            distanceFromRayCm: Number((minDistM * 100).toFixed(1)),
            depthFromEntryCm: Number((closestSample.t * trackLenM * 100).toFixed(1)),
            normalizedTrackT: closestSample.t,
          });
        }
      }
    }

    const exitToEntryRatio = isThroughAndThrough ? this.computeExitRatio(weapon, hitBone) : 1.0;
    const residualVelocityMs = isThroughAndThrough
      ? Math.round(ballistics.impactVelocityMs * Math.sqrt(Math.max(0.08, penLeftCm / Math.max(1, maxPenCm))))
      : 0;

    const fallbackZone = allOrganHits.length === 0 ? classifyBodyZone(toVec3Config(entryPoint)) : null;

    return {
      pelletIndex,
      hitCharacter: true,
      entryPoint: toVec3Config(entryPoint),
      entryNormal: toVec3Config(entryNormal),
      exitPoint: isThroughAndThrough ? toVec3Config(exitPointRaw) : null,
      exitNormal: isThroughAndThrough ? toVec3Config(exitNormalRaw) : null,
      endPoint: toVec3Config(endPoint),
      isThroughAndThrough,
      isRetained,
      penetrationUsedCm: Number((maxPenCm - penLeftCm).toFixed(1)),
      maxPenetrationCm: maxPenCm,
      trackLengthCm,
      exitToEntryRatio,
      residualVelocityMs,
      hitBone,
      organHits: allOrganHits,
      fallbackZone,
      hitMeshNames,
    };
  }

  /** Builds a weapon-accurate 3D bullet model (Round Nose, expanding JHP with petals, pointed Spitzer rifle, or spherical buckshot) */
  private buildBulletModel(
    weapon: WeaponSpec,
    namePrefix: string,
    parent: TransformNode
  ): { root: TransformNode; core: Mesh; jhpPetals: Mesh[] } {
    const root = new TransformNode(`${namePrefix}_root`, this.scene);
    root.parent = parent;
    const jhpPetals: Mesh[] = [];

    if (weapon.category === 'shotgun') {
      // Spherical 00 Buckshot lead pellet (scaled cleanly to be clearly visible on mobile!)
      const sphere = MeshBuilder.CreateSphere(
        `${namePrefix}_pellet`,
        { diameter: 0.017, segments: 12 },
        this.scene
      );
      sphere.material = this.matBulletLead;
      sphere.parent = root;
      sphere.isPickable = false;
      this.glowLayer.addIncludedOnlyMesh(sphere);
      return { root, core: sphere, jhpPetals };
    }

    if (weapon.category === 'rifle') {
      // Pointed elongated Spitzer rifle projectile (spins around local Y axis!)
      const diam = weapon.id === 'm24_762' ? 0.018 : 0.014;
      const bodyLen = weapon.id === 'm24_762' ? 0.036 : 0.030;
      const tipLen = weapon.id === 'm24_762' ? 0.026 : 0.022;

      const body = MeshBuilder.CreateCylinder(
        `${namePrefix}_body`,
        { diameterTop: diam, diameterBottom: diam * 0.88, height: bodyLen, tessellation: 12 },
        this.scene
      );
      body.position.y = -tipLen * 0.35;
      body.material = this.matBulletCopper;
      body.parent = root;
      body.isPickable = false;

      const tip = MeshBuilder.CreateCylinder(
        `${namePrefix}_tip`,
        { diameterTop: 0.0015, diameterBottom: diam, height: tipLen, tessellation: 12 },
        this.scene
      );
      tip.position.y = bodyLen * 0.5 + tipLen * 0.15;
      tip.material = this.matBulletCopper;
      tip.parent = root;
      tip.isPickable = false;

      this.glowLayer.addIncludedOnlyMesh(body);
      this.glowLayer.addIncludedOnlyMesh(tip);
      return { root, core: body, jhpPetals };
    }

    if (weapon.expandsOnImpact) {
      // 9mm JHP: Copper hollow-point core + 6 articulated expansion petals that mushroom open in tissue!
      const core = MeshBuilder.CreateCylinder(
        `${namePrefix}_jhp_core`,
        { diameterTop: 0.015, diameterBottom: 0.016, height: 0.022, tessellation: 14 },
        this.scene
      );
      core.material = this.matBulletCopper;
      core.parent = root;
      core.isPickable = false;
      this.glowLayer.addIncludedOnlyMesh(core);

      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const petal = MeshBuilder.CreateBox(
          `${namePrefix}_petal_${i}`,
          { width: 0.0055, height: 0.012, depth: 0.0028 },
          this.scene
        );
        petal.position.set(Math.cos(ang) * 0.006, 0.009, Math.sin(ang) * 0.006);
        petal.rotation.y = -ang + Math.PI / 2;
        petal.material = this.matBulletCopper;
        petal.parent = root;
        petal.isPickable = false;
        jhpPetals.push(petal);
      }
      return { root, core, jhpPetals };
    }

    // 9mm FMJ / .45 ACP Round Nose copper bullet
    const diam = weapon.id === 'colt_m1911' ? 0.021 : 0.016;
    const h = weapon.id === 'colt_m1911' ? 0.026 : 0.024;
    const core = MeshBuilder.CreateCylinder(
      `${namePrefix}_rn_body`,
      { diameterTop: diam * 0.94, diameterBottom: diam, height: h * 0.65, tessellation: 14 },
      this.scene
    );
    core.material = this.matBulletCopper;
    core.parent = root;
    core.isPickable = false;

    const nose = MeshBuilder.CreateSphere(
      `${namePrefix}_rn_nose`,
      { diameter: diam * 0.94, segments: 12 },
      this.scene
    );
    nose.position.y = h * 0.32;
    nose.material = this.matBulletCopper;
    nose.parent = root;
    nose.isPickable = false;

    this.glowLayer.addIncludedOnlyMesh(core);
    this.glowLayer.addIncludedOnlyMesh(nose);
    return { root, core, jhpPetals };
  }

  /** Builds a tapered semi-translucent wound channel ribbon (narrow entry -> cavity profile -> wider exit or tapered stop) */
  private buildTaperedChannelMesh(
    name: string,
    weapon: WeaponSpec,
    isThroughAndThrough: boolean,
    exitRatio: number,
    parent: TransformNode
  ): Mesh {
    const entryR = Math.max(0.0038, (weapon.permanentCavityMm / 1000) * 0.42);
    const rings = 14;
    const radial = 12;
    const pathArray: Vector3[][] = [];

    for (let i = 0; i <= rings; i++) {
      const t = i / rings; // 0 = entry (local y=0), 1 = end (local y=1)
      let radiusFactor = 1.0;
      if (isThroughAndThrough) {
        const belly = weapon.highVelocityYaw ? 0.75 * Math.sin(t * Math.PI) : 0.25 * Math.sin(t * Math.PI);
        const exitFlare = Math.pow(t, 1.45) * (Math.min(2.6, exitRatio) - 1.0);
        radiusFactor = 1.0 + belly + exitFlare;
      } else {
        // Retained bullet (e.g. JHP): widens as bullet expands then tapers cleanly at stop
        const expand = weapon.expandsOnImpact ? 0.72 * Math.sin(Math.pow(t, 0.75) * Math.PI) : 0.28 * Math.sin(t * Math.PI);
        const stopTaper = t > 0.88 ? Math.max(0.35, 1 - (t - 0.88) * 5) : 1.0;
        radiusFactor = (1.0 + expand) * stopTaper;
      }

      const r = entryR * radiusFactor;
      const ring: Vector3[] = [];
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * Math.PI * 2;
        ring.push(new Vector3(Math.cos(a) * r, t, Math.sin(a) * r));
      }
      pathArray.push(ring);
    }

    const mesh = MeshBuilder.CreateRibbon(
      name,
      {
        pathArray,
        closeArray: false,
        closePath: false,
        sideOrientation: Mesh.DOUBLESIDE,
      },
      this.scene
    );
    mesh.material = this.matChannel;
    mesh.parent = parent;
    mesh.isPickable = false;
    return mesh;
  }

  private createPinElement(text: string, variant: 'entry' | 'exit' | 'retained'): HTMLDivElement {
    const el = document.createElement('div');
    el.className = `ballistic-pin pin-${variant}`;
    el.textContent = text;
    el.style.opacity = '0';
    this.pinsOverlayEl.appendChild(el);
    return el;
  }

  private spawnShotVisuals(
    report: ShotReport,
    baseRay: Ray,
    muzzleOrigin?: Vector3
  ): void {
    const shotRoot = new TransformNode(`shot_visual_${report.shotNumber}`, this.scene);
    shotRoot.parent = this.shotsRoot;

    const pellets: AnimatedPelletVisual[] = [];
    const pins: PinItem[] = [];
    const weapon = report.weapon;
    const baseDir = baseRay.direction.clone().normalize();
    const isContact = report.forensic.isContactRange;
    const hasSoot = report.forensic.hasSootOrBurns;

    const hitProjectiles = report.projectiles.filter((p) => p.hitCharacter && p.entryPoint && p.endPoint);

    hitProjectiles.forEach((proj, idx) => {
      const entry = new Vector3(proj.entryPoint!.x, proj.entryPoint!.y, proj.entryPoint!.z);
      const end = new Vector3(proj.endPoint!.x, proj.endPoint!.y, proj.endPoint!.z);
      const span = end.subtract(entry);
      const channelLength = Math.max(0.015, span.length());
      const tissueDir = span.lengthSquared() > 1e-6 ? span.normalize() : baseDir.clone();

      // Launch from actual 3D weapon muzzle (bundled together for shotgun so cone spread is super clear!)
      const startMuzzle = muzzleOrigin
        ? muzzleOrigin.clone()
        : entry.subtract(tissueDir.scale(0.85));
      const airVec = entry.subtract(startMuzzle);
      const airDir = airVec.lengthSquared() > 1e-6 ? airVec.normalize() : tissueDir.clone();
      const exitOut = end.add(tissueDir.scale(0.36));

      // 1. Weapon-specific 3D Bullet
      const { root: bulletRoot, core: bulletCore, jhpPetals } = this.buildBulletModel(
        weapon,
        `bullet_${report.shotNumber}_${proj.pelletIndex}`,
        shotRoot
      );
      bulletRoot.position.copyFrom(startMuzzle);
      alignUpAxis(bulletRoot, airDir);

      // 2. Crisp Air Flight Tracer Wake (shows trajectory from muzzle -> entry, especially shotgun cone!)
      const airTracerMesh = MeshBuilder.CreateCylinder(
        `air_tracer_${report.shotNumber}_${proj.pelletIndex}`,
        { height: 1, diameterTop: 0.0028, diameterBottom: 0.0012, tessellation: 8 },
        this.scene
      );
      airTracerMesh.material = this.matAirTracer;
      airTracerMesh.parent = shotRoot;
      airTracerMesh.isPickable = false;
      airTracerMesh.isVisible = false;
      alignUpAxis(airTracerMesh, airDir);

      // 3. Tapered Semi-Translucent Permanent Wound Channel (pivot at local y=0 -> entry!)
      const channelMesh = this.buildTaperedChannelMesh(
        `channel_${report.shotNumber}_${proj.pelletIndex}`,
        weapon,
        proj.isThroughAndThrough,
        proj.exitToEntryRatio,
        shotRoot
      );
      channelMesh.position.copyFrom(entry);
      alignUpAxis(channelMesh, tissueDir);
      channelMesh.scaling.set(1, 0.001, 1);
      channelMesh.isVisible = false;

      // 4. Procedural Forensic Entry Wound Decal (aligned flush to entry surface normal)
      const entryMarker = new TransformNode(`entry_mk_${report.shotNumber}_${proj.pelletIndex}`, this.scene);
      entryMarker.parent = shotRoot;
      const eNorm = proj.entryNormal
        ? new Vector3(proj.entryNormal.x, proj.entryNormal.y, proj.entryNormal.z).normalize()
        : tissueDir.scale(-1);
      entryMarker.position.copyFrom(entry).addInPlace(eNorm.scale(0.0032));
      alignUpAxis(entryMarker, eNorm);

      const entryBaseDiam = Math.max(0.022, (weapon.permanentCavityMm / 1000) * 2.4);
      const entryDecalSize = isContact ? entryBaseDiam * 1.9 : hasSoot ? entryBaseDiam * 1.65 : entryBaseDiam;
      const entryDisc = MeshBuilder.CreateDisc(
        `entry_decal_${report.shotNumber}_${proj.pelletIndex}`,
        { radius: entryDecalSize * 0.5, tessellation: 24 },
        this.scene
      );
      entryDisc.rotation.x = Math.PI / 2;
      entryDisc.material = isContact
        ? this.matEntryContact
        : hasSoot
          ? this.matEntryClose
          : this.matEntryClean;
      entryDisc.parent = entryMarker;
      entryDisc.isPickable = false;
      entryMarker.setEnabled(false);

      // 5. Exit Wound Decal + Post-Exit Tail + Blood Spray OR Deformed Retained Bullet
      let exitMarker: TransformNode | null = null;
      let postExitTailMesh: Mesh | null = null;
      let retainedMarker: TransformNode | null = null;
      let retainedBeacon: Mesh | null = null;
      const sprayDroplets: SprayDroplet[] = [];

      if (proj.isThroughAndThrough && proj.exitPoint) {
        exitMarker = new TransformNode(`exit_mk_${report.shotNumber}_${proj.pelletIndex}`, this.scene);
        exitMarker.parent = shotRoot;
        const xNorm = proj.exitNormal
          ? new Vector3(proj.exitNormal.x, proj.exitNormal.y, proj.exitNormal.z).normalize()
          : tissueDir.clone();
        exitMarker.position.copyFrom(end).addInPlace(xNorm.scale(0.0038));
        alignUpAxis(exitMarker, xNorm);

        // Scaled clearly larger than entry wound according to ballistic physics!
        const exitDiam = Math.min(0.11, entryBaseDiam * proj.exitToEntryRatio * 1.15);
        const exitDisc = MeshBuilder.CreateDisc(
          `exit_decal_${report.shotNumber}_${proj.pelletIndex}`,
          { radius: exitDiam * 0.5, tessellation: 24 },
          this.scene
        );
        exitDisc.rotation.x = Math.PI / 2;
        exitDisc.material = this.matExitStellate;
        exitDisc.parent = exitMarker;
        exitDisc.isPickable = false;
        exitMarker.setEnabled(false);

        // Post-Exit Trajectory Tail (~32 cm flying into air behind exit skin!)
        postExitTailMesh = MeshBuilder.CreateCylinder(
          `post_exit_tail_${report.shotNumber}_${proj.pelletIndex}`,
          { height: 1, diameterTop: 0.0018, diameterBottom: 0.0052, tessellation: 10 },
          this.scene
        );
        postExitTailMesh.material = this.matPostExitTail;
        postExitTailMesh.parent = shotRoot;
        postExitTailMesh.isPickable = false;
        postExitTailMesh.position.copyFrom(end);
        alignUpAxis(postExitTailMesh, tissueDir);
        postExitTailMesh.isVisible = false;

        // Post-exit outward blood/tissue mist spray droplets (for primary or every 2nd shotgun pellet)
        if (idx < 3) {
          const refUp = Math.abs(tissueDir.y) > 0.9 ? new Vector3(1, 0, 0) : Vector3.Up();
          const spRight = Vector3.Cross(refUp, tissueDir).normalize();
          const spUp = Vector3.Cross(tissueDir, spRight).normalize();
          const dropletCount = weapon.category === 'rifle' ? 10 : 6;
          for (let d = 0; d < dropletCount; d++) {
            const ang = (d / dropletCount) * Math.PI * 2 + d * 0.4;
            const spread = 0.14 + (d % 4) * 0.11;
            const dDir = tissueDir
              .add(spRight.scale(Math.cos(ang) * spread))
              .add(spUp.scale(Math.sin(ang) * spread))
              .normalize();
            const drop = MeshBuilder.CreateSphere(
              `spray_${report.shotNumber}_${proj.pelletIndex}_${d}`,
              { diameter: 0.0055 + (d % 3) * 0.002, segments: 6 },
              this.scene
            );
            drop.material = this.matBloodSpray;
            drop.parent = shotRoot;
            drop.isPickable = false;
            drop.isVisible = false;
            sprayDroplets.push({ mesh: drop, dir: dDir, speed: 0.18 + (d % 5) * 0.055 });
          }
        }
      } else if (proj.isRetained) {
        // Deformed / Mushroomed Retained Bullet embedded at exact stopping point + subtle beacon ring
        retainedMarker = new TransformNode(`retained_mk_${report.shotNumber}_${proj.pelletIndex}`, this.scene);
        retainedMarker.parent = shotRoot;
        retainedMarker.position.copyFrom(end);
        alignUpAxis(retainedMarker, tissueDir);

        const deformedHead = MeshBuilder.CreateCylinder(
          `retained_slug_${report.shotNumber}_${proj.pelletIndex}`,
          {
            height: weapon.expandsOnImpact ? 0.015 : 0.020,
            diameterTop: weapon.expandsOnImpact ? 0.024 : 0.016,
            diameterBottom: 0.013,
            tessellation: 14,
          },
          this.scene
        );
        deformedHead.material = this.matRetained;
        deformedHead.parent = retainedMarker;
        deformedHead.isPickable = false;
        this.glowLayer.addIncludedOnlyMesh(deformedHead);

        retainedBeacon = MeshBuilder.CreateTorus(
          `retained_beacon_${report.shotNumber}_${proj.pelletIndex}`,
          { diameter: 0.036, thickness: 0.0028, tessellation: 24 },
          this.scene
        );
        retainedBeacon.material = this.matRetainedBeacon;
        retainedBeacon.parent = retainedMarker;
        retainedBeacon.isPickable = false;
        retainedMarker.setEnabled(false);
      }

      // 6. Real-Time Rifle Temporary Cavity Shockwave Mesh
      let tempCavityMesh: Mesh | null = null;
      const tempCavityTargetRadius = report.ballistics.effectiveTempCavityCm / 100;
      const tempCavityHalfLen = Math.max(0.032, channelLength * 0.48);

      if (report.ballistics.effectiveTempCavityCm >= 2.0) {
        tempCavityMesh = MeshBuilder.CreateSphere(
          `temp_cavity_${report.shotNumber}_${proj.pelletIndex}`,
          { diameter: 2, segments: 18 },
          this.scene
        );
        tempCavityMesh.material = this.matTempCavity;
        tempCavityMesh.parent = shotRoot;
        tempCavityMesh.isPickable = false;
        tempCavityMesh.position.copyFrom(Vector3.Lerp(entry, end, 0.5));
        alignUpAxis(tempCavityMesh, tissueDir);
        tempCavityMesh.scaling.set(0.001, 0.001, 0.001);
        tempCavityMesh.isVisible = false;
      }

      // 7. Crisp Retina HTML Pins (attach to primary projectile so mobile screen stays uncluttered!)
      if (idx === 0) {
        pins.push({
          el: this.createPinElement(
            hitProjectiles.length > 1 ? `เข้า (×${hitProjectiles.length})` : 'เข้า',
            'entry'
          ),
          worldPos: entry.clone(),
          appearAtU: 0.35,
        });
        if (proj.isThroughAndThrough && proj.exitPoint) {
          pins.push({
            el: this.createPinElement(`ออก • ใหญ่กว่าเข้า ${proj.exitToEntryRatio.toFixed(1)}×`, 'exit'),
            worldPos: end.clone(),
            appearAtU: 0.85,
          });
        } else if (proj.isRetained) {
          pins.push({
            el: this.createPinElement(`ฝังใน • ลึก ${proj.trackLengthCm.toFixed(1)} ซม.`, 'retained'),
            worldPos: end.clone(),
            appearAtU: 0.85,
          });
        }
      }

      pellets.push({
        muzzleOrigin: startMuzzle,
        entry,
        end,
        exitOut,
        airDir,
        tissueDir,
        channelLength,
        isThroughAndThrough: proj.isThroughAndThrough,
        isRetained: proj.isRetained,
        isRifle: weapon.category === 'rifle',
        isJhp: weapon.expandsOnImpact,
        isShotgun: weapon.category === 'shotgun',
        bulletRoot,
        bulletCore,
        jhpPetals,
        airTracerMesh,
        channelMesh,
        postExitTailMesh,
        entryMarker,
        exitMarker,
        retainedMarker,
        retainedBeacon,
        tempCavityMesh,
        tempCavityTargetRadius,
        tempCavityHalfLen,
        sprayDroplets,
        organHits: proj.organHits,
      });
    });

    const record: ShotVisualRecord = {
      shotNumber: report.shotNumber,
      root: shotRoot,
      pellets,
      pins,
      progress: 0,
      duration: SPEED_DURATIONS_SEC[this.slowMoSpeed],
      playing: true,
    };

    this.shotVisuals.push(record);
    this.applyShotAtProgress(record, 0, true);
  }

  /**
   * Deterministically renders a shot at normalized timeline progress u ∈ [0, 1]:
   *   0.00 – 0.35 : Air Flight from 3D weapon muzzle -> entry wound (shotgun cone spreads visibly!)
   *   0.35 – 0.85 : Tissue Penetration -> auto X-Ray, tapered channel grows, JHP mushrooms, Rifle cavitation wave blooms, organs highlight progressively!
   *   0.85 – 1.00 : Terminal Exit (Exit Decal + Post-Exit Tail + Blood Spray) OR Retained Deformed Bullet!
   */
  private applyShotAtProgress(
    sv: ShotVisualRecord,
    u: number,
    isLatestShot: boolean
  ): void {
    // Re-sync progressive organ highlights for the latest shot (preserving earlier shots' damage!)
    if (isLatestShot) {
      this.organsRig.clearAllDamageHighlights();
      // Re-apply all previous completed shots
      for (const prevSv of this.shotVisuals) {
        if (prevSv === sv) continue;
        for (const p of prevSv.pellets) {
          for (const oh of p.organHits) {
            this.organsRig.setOrganDamageState(oh.organId, oh.hitType);
          }
        }
      }
      // Progressively highlight organs in the current shot as bullet crosses their depth!
      if (u >= 0.35) {
        const tissueT = Math.min(1, (u - 0.35) / 0.50);
        for (const p of sv.pellets) {
          for (const oh of p.organHits) {
            if (tissueT >= oh.normalizedTrackT * 0.92) {
              this.organsRig.setOrganDamageState(oh.organId, oh.hitType);
            }
          }
        }
        // Trigger automatic X-Ray transition right as projectile pierces skin
        if (!this.autoXRayTriggeredForLatest) {
          this.autoXRayTriggeredForLatest = true;
          this.hooks.onPenetrationAutoXRay?.(tissueT);
        }
      }
    }

    for (const p of sv.pellets) {
      if (u < 0.35) {
        // PHASE 1: Air flight from 3D weapon muzzle -> skin entry
        const t = u / 0.35;
        const curPos = Vector3.Lerp(p.muzzleOrigin, p.entry, t);
        p.bulletRoot.setEnabled(true);
        p.bulletRoot.position.copyFrom(curPos);
        alignUpAxis(p.bulletRoot, p.airDir);
        if (p.isRifle) {
          p.bulletRoot.rotate(p.airDir, u * 45); // Rapid rifling spin!
        }
        this.applyJhpExpansion(p, 0);

        // Air tracer ribbon trailing from muzzle -> bullet
        const airLen = Math.max(0.005, Vector3.Distance(p.muzzleOrigin, curPos));
        p.airTracerMesh.isVisible = airLen > 0.015;
        p.airTracerMesh.scaling.set(1, airLen, 1);
        p.airTracerMesh.position.copyFrom(Vector3.Lerp(p.muzzleOrigin, curPos, 0.5));

        p.entryMarker.setEnabled(false);
        p.channelMesh.isVisible = false;
        p.exitMarker?.setEnabled(false);
        p.retainedMarker?.setEnabled(false);
        if (p.postExitTailMesh) p.postExitTailMesh.isVisible = false;
        if (p.tempCavityMesh) p.tempCavityMesh.isVisible = false;
        for (const dr of p.sprayDroplets) dr.mesh.isVisible = false;
      } else if (u < 0.85) {
        // PHASE 2: Tissue penetration
        const t = (u - 0.35) / 0.50;
        // Deceleration curve for retained JHP bullets
        const easedT = p.isRetained ? 1 - Math.pow(1 - t, 1.55) : t;
        const curPos = Vector3.Lerp(p.entry, p.end, easedT);

        // Keep faint air tracer behind entry during penetration (especially nice for shotgun cone!)
        const fullAirLen = Vector3.Distance(p.muzzleOrigin, p.entry);
        p.airTracerMesh.isVisible = p.isShotgun && fullAirLen > 0.02;
        if (p.airTracerMesh.isVisible) {
          p.airTracerMesh.scaling.set(0.65, fullAirLen, 0.65);
          p.airTracerMesh.position.copyFrom(Vector3.Lerp(p.muzzleOrigin, p.entry, 0.5));
        }

        p.entryMarker.setEnabled(true);
        p.bulletRoot.setEnabled(true);
        p.bulletRoot.position.copyFrom(curPos);
        alignUpAxis(p.bulletRoot, p.tissueDir);
        if (p.isRifle) {
          p.bulletRoot.rotate(p.tissueDir, u * 45);
        }
        if (p.isJhp) {
          this.applyJhpExpansion(p, Math.min(1, easedT * 1.15));
        }

        // Grow tapered permanent wound channel along entry -> curPos
        p.channelMesh.isVisible = true;
        p.channelMesh.scaling.set(1, Math.max(0.004, p.channelLength * easedT), 1);

        // Real-time traveling Temporary Cavity shockwave wave behind rifle bullet!
        if (p.tempCavityMesh) {
          p.tempCavityMesh.isVisible = true;
          const wavePulse = Math.sin(t * Math.PI) * 0.55 + t * 0.72;
          const r = Math.max(0.004, p.tempCavityTargetRadius * wavePulse);
          const halfLen = Math.max(0.012, p.channelLength * easedT * 0.48);
          p.tempCavityMesh.position.copyFrom(Vector3.Lerp(p.entry, curPos, 0.54));
          p.tempCavityMesh.scaling.set(r, halfLen, r);
        }

        p.exitMarker?.setEnabled(false);
        p.retainedMarker?.setEnabled(false);
        if (p.postExitTailMesh) p.postExitTailMesh.isVisible = false;
        for (const dr of p.sprayDroplets) dr.mesh.isVisible = false;
      } else {
        // PHASE 3: Terminal Exit (Through-and-Through) OR Embedded Retained Bullet
        const t = (u - 0.85) / 0.15;
        p.entryMarker.setEnabled(true);
        p.channelMesh.isVisible = true;
        p.channelMesh.scaling.set(1, p.channelLength, 1);

        // Fade out air tracer cleanly (keep faint shotgun lines briefly)
        p.airTracerMesh.isVisible = false;

        if (p.isThroughAndThrough) {
          p.exitMarker?.setEnabled(true);
          const curBulletPos = Vector3.Lerp(p.end, p.exitOut, t);
          p.bulletRoot.setEnabled(true);
          p.bulletRoot.position.copyFrom(curBulletPos);
          alignUpAxis(p.bulletRoot, p.tissueDir);
          if (p.isRifle) {
            p.bulletRoot.rotate(p.tissueDir, u * 45);
          }

          // Grow Post-Exit Trajectory Tail (~32cm extending cleanly out the back!)
          if (p.postExitTailMesh) {
            const tailLen = Math.max(0.02, 0.32 * Math.min(1, 0.25 + t * 0.85));
            p.postExitTailMesh.isVisible = true;
            p.postExitTailMesh.scaling.set(1, tailLen, 1);
            p.postExitTailMesh.position.copyFrom(p.end.add(p.tissueDir.scale(tailLen * 0.5)));
          }

          // Outward blood/tissue mist spray bursting from exit wound
          for (const dr of p.sprayDroplets) {
            dr.mesh.isVisible = t > 0.02;
            const travel = dr.speed * Math.pow(t, 0.72);
            dr.mesh.position.copyFrom(p.end).addInPlace(dr.dir.scale(travel));
            dr.mesh.position.y -= 0.045 * t * t; // slight gravity drop
            const sc = Math.max(0.25, 1.15 - t * 0.75);
            dr.mesh.scaling.setAll(sc);
          }
        } else {
          // Retained bullet settled inside!
          p.bulletRoot.setEnabled(false);
          p.retainedMarker?.setEnabled(true);
        }

        // Collapse Temporary Cavity gently into a translucent forensic reference envelope
        if (p.tempCavityMesh) {
          p.tempCavityMesh.isVisible = true;
          const settle = 1.05 - 0.35 * t;
          const r = p.tempCavityTargetRadius * settle;
          p.tempCavityMesh.position.copyFrom(Vector3.Lerp(p.entry, p.end, 0.52));
          p.tempCavityMesh.scaling.set(r, p.tempCavityHalfLen, r);
        }
      }
    }
  }

  /** Animates 9mm JHP mushroom expansion petals flaring outward inside tissue */
  private applyJhpExpansion(p: AnimatedPelletVisual, amount01: number): void {
    if (!p.isJhp || p.jhpPetals.length === 0) return;
    const expand = Math.max(0, Math.min(1, amount01));
    p.bulletCore.scaling.set(1 + 0.55 * expand, 1 - 0.28 * expand, 1 + 0.55 * expand);
    p.jhpPetals.forEach((petal, i) => {
      const ang = (i / p.jhpPetals.length) * Math.PI * 2;
      const rad = 0.006 + 0.0065 * expand;
      petal.position.set(Math.cos(ang) * rad, 0.009 - 0.003 * expand, Math.sin(ang) * rad);
      petal.rotation.x = 1.25 * expand;
    });
  }

  clearAllShots(): void {
    for (const sv of this.shotVisuals) {
      for (const childMesh of sv.root.getChildMeshes(false)) {
        if (childMesh instanceof Mesh) {
          this.glowLayer.removeIncludedOnlyMesh(childMesh);
        }
      }
      for (const pin of sv.pins) {
        pin.el.remove();
      }
      // Dispose shot geometries/nodes ONLY (shared materials remain intact!)
      sv.root.dispose(false, false);
    }
    this.shotVisuals.length = 0;
    this.shotHistory.length = 0;
    this.shotCounter = 0;
    this.autoXRayTriggeredForLatest = false;
    this.organsRig.clearAllDamageHighlights();
    this.emitScrubberState();
  }

  /** Projects crisp Retina HTML pins ([เข้า], [ออก], [ฝังใน]) cleanly inside screen bounds */
  updateScreenPins(camera: Camera, canvas: HTMLCanvasElement): void {
    if (!this.pinsVisible || this.shotVisuals.length === 0) return;

    const vw = canvas.clientWidth;
    const vh = canvas.clientHeight;
    if (vw <= 0 || vh <= 0) return;

    const viewport = camera.viewport.toGlobal(vw, vh);
    const transformMat = this.scene.getTransformMatrix();
    const identity = Matrix.Identity();

    const marginX = 8;
    const topSafe = 60;
    const bottomSafe = 112;

    const visiblePins: { el: HTMLDivElement; x: number; y: number; h: number }[] = [];

    for (const sv of this.shotVisuals) {
      for (const pin of sv.pins) {
        if (sv.progress < pin.appearAtU) {
          pin.el.style.opacity = '0';
          continue;
        }
        const proj = Vector3.Project(pin.worldPos, identity, transformMat, viewport);
        if (proj.z < 0 || proj.z > 1) {
          pin.el.style.opacity = '0';
          continue;
        }

        const w = pin.el.offsetWidth || 96;
        const h = pin.el.offsetHeight || 22;
        // Offset Entry pins slightly left, Exit/Retained slightly right for clear visual separation
        const isEntry = pin.el.classList.contains('pin-entry');
        const rawX = isEntry ? proj.x - w - 10 : proj.x + 10;
        const rawY = proj.y - h * 0.5;

        const x = Math.max(marginX, Math.min(vw - w - marginX, rawX));
        const y = Math.max(topSafe, Math.min(vh - bottomSafe - h, rawY));
        visiblePins.push({ el: pin.el, x, y, h });
      }
    }

    // Gentle de-overlap among active pins
    visiblePins.sort((a, b) => a.y - b.y);
    for (let i = 1; i < visiblePins.length; i++) {
      const prev = visiblePins[i - 1];
      const cur = visiblePins[i];
      if (Math.abs(cur.x - prev.x) < 110 && cur.y - prev.y < prev.h + 4) {
        cur.y = Math.min(vh - bottomSafe - cur.h, prev.y + prev.h + 4);
      }
    }

    for (const vp of visiblePins) {
      vp.el.style.opacity = '1';
      vp.el.style.transform = `translate3d(${vp.x.toFixed(1)}px, ${vp.y.toFixed(1)}px, 0)`;
    }
  }

  update(dt: number, totalTimeSec: number): void {
    // Muzzle flash light decay
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      this.muzzleFlashLight.intensity = (this.flashTimer / 0.14) * 2.6;
    }

    // Pulse damaged organs
    this.organsRig.updateDamagePulse(totalTimeSec);

    // Subtle idle pulse on retained bullet beacon rings & temporary cavity envelopes
    const beaconPulse = 0.85 + 0.25 * Math.sin(totalTimeSec * 5.2);
    const cavityBreathe = 0.68 + 0.06 * Math.sin(totalTimeSec * 2.4);

    let latestUpdated = false;
    const latest = this.getLatestVisual();

    for (const sv of this.shotVisuals) {
      const isLatest = sv === latest;

      if (sv.playing) {
        sv.progress = Math.min(1, sv.progress + dt / Math.max(0.1, sv.duration));
        this.applyShotAtProgress(sv, sv.progress, isLatest);
        if (sv.progress >= 1) {
          sv.playing = false;
        }
        if (isLatest) latestUpdated = true;
      } else if (sv.progress >= 0.99) {
        // Idle animations once settled
        for (const p of sv.pellets) {
          if (p.retainedBeacon && p.retainedMarker?.isEnabled()) {
            p.retainedBeacon.scaling.setAll(beaconPulse);
          }
          if (p.tempCavityMesh && p.tempCavityMesh.isVisible) {
            p.tempCavityMesh.scaling.set(
              p.tempCavityTargetRadius * cavityBreathe,
              p.tempCavityHalfLen,
              p.tempCavityTargetRadius * cavityBreathe
            );
          }
        }
      }
    }

    if (latestUpdated) {
      this.emitScrubberState();
    }
  }
}
