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
  const g = ctx.createRadialGradient(28, 26, 3, 32, 32, 28);
  g.addColorStop(0.0, 'rgba(255, 68, 72, 1.0)');
  g.addColorStop(0.38, 'rgba(182, 14, 22, 0.96)');
  g.addColorStop(0.78, 'rgba(98, 4, 10, 0.78)');
  g.addColorStop(1.0, 'rgba(58, 0, 4, 0.0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(32, 32, 28, 0, Math.PI * 2);
  ctx.fill();
  tex.update();
  return tex;
}

function createSkinRivuletTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('tex_blood_rivulet', { width: 128, height: 256 }, scene, true);
  tex.hasAlpha = true;
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, 128, 256);

  // Main sinuous gravity blood drip tapering down to a glossy droplet head
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, 'rgba(95, 6, 12, 0.92)');
  grad.addColorStop(0.45, 'rgba(130, 10, 18, 0.88)');
  grad.addColorStop(0.82, 'rgba(155, 14, 22, 0.92)');
  grad.addColorStop(1.0, 'rgba(110, 8, 15, 0.0)');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(52, 4);
  ctx.bezierCurveTo(44, 62, 56, 122, 48, 188);
  ctx.bezierCurveTo(44, 222, 52, 246, 64, 246);
  ctx.bezierCurveTo(76, 246, 84, 222, 79, 188);
  ctx.bezierCurveTo(72, 122, 82, 62, 76, 4);
  ctx.closePath();
  ctx.fill();

  // Secondary thinner satellite trickle
  ctx.fillStyle = 'rgba(125, 10, 16, 0.72)';
  ctx.beginPath();
  ctx.moveTo(84, 16);
  ctx.bezierCurveTo(92, 58, 86, 104, 91, 148);
  ctx.arc(88, 152, 5, 0, Math.PI * 2);
  ctx.fill();

  // Specular wet highlight down the ridge
  ctx.strokeStyle = 'rgba(255, 185, 190, 0.28)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(60, 18);
  ctx.bezierCurveTo(56, 82, 64, 150, 61, 224);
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
    { dx: 0, dy: 0, rx: 94, ry: 88, a: 0.92 },
    { dx: 18, dy: 12, rx: 78, ry: 66, a: 0.75 },
    { dx: -22, dy: 16, rx: 74, ry: 70, a: 0.72 },
    { dx: 6, dy: -22, rx: 68, ry: 60, a: 0.68 },
    { dx: -10, dy: 28, rx: 64, ry: 72, a: 0.74 },
  ];

  for (const l of lobes) {
    const g = ctx.createRadialGradient(cx + l.dx, cy + l.dy, 10, cx + l.dx, cy + l.dy, l.rx);
    g.addColorStop(0.0, `rgba(68, 5, 10, ${l.a})`);
    g.addColorStop(0.58, `rgba(98, 8, 15, ${l.a * 0.85})`);
    g.addColorStop(0.84, `rgba(124, 16, 24, ${l.a * 0.45})`);
    g.addColorStop(1.0, 'rgba(124, 16, 24, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx + l.dx, cy + l.dy, l.rx, l.ry, 0.35, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle fabric weave fiber grain
  ctx.strokeStyle = 'rgba(32, 2, 5, 0.22)';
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

  // Organic multi-lobe glossy blood puddle (256x256 mobile-safe resolution)
  const cx = 128;
  const cy = 128;
  ctx.save();
  ctx.beginPath();
  const pts = 44;
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const r =
      94 +
      12 * Math.sin(a * 3 + 0.6) +
      8 * Math.cos(a * 5 - 0.9) +
      5 * Math.sin(a * 7 + 1.4);
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();

  const g = ctx.createRadialGradient(cx - 9, cy - 7, 9, cx, cy, 116);
  g.addColorStop(0.0, 'rgba(58, 3, 7, 0.98)');
  g.addColorStop(0.52, 'rgba(98, 6, 12, 0.96)');
  g.addColorStop(0.84, 'rgba(128, 10, 17, 0.90)');
  g.addColorStop(0.95, 'rgba(110, 8, 14, 0.55)');
  g.addColorStop(1.0, 'rgba(95, 6, 11, 0.0)');
  ctx.fillStyle = g;
  ctx.fill();

  // Satellite droplets around main pool
  const splatters = [
    [226, 112, 5],
    [234, 123, 3],
    [34, 156, 4.5],
    [59, 217, 4],
    [196, 202, 5.5],
    [82, 33, 3.5],
    [177, 39, 4],
  ];
  ctx.fillStyle = 'rgba(112, 8, 15, 0.86)';
  for (const [sx, sy, sr] of splatters) {
    ctx.beginPath();
    ctx.ellipse(sx, sy, sr, sr * 0.78, sx * 0.02, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  tex.update();
  return tex;
}

/**
 * Forensic 3D Blood Simulation System (Phase 3):
 * - Back-spatter (entry mist) & Forward-spatter (exit cone)
 * - Arterial HR-pulsed Spurting vs Venous dark Oozing
 * - Skin gravity drips vs Cloth radial wicking (via character surfaceTypes)
 * - Subcutaneous Hematoma bruising
 * - World-anchored Ground Blood Pool (y = 0.002) driven by live ATLS bloodLossMl
 *
 * Mobile GPU Safety:
 * - All meshes have isPickable = false
 * - Shared PBR/Standard materials are NEVER disposed on clearAll()
 * - Hard caps on active wound sites & airborne droplets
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

    // 1. Bright oxygenated arterial blood droplet material
    this.matArterialDrop = new PBRMaterial('mat_blood_arterial', scene);
    this.matArterialDrop.albedoColor = new Color3(0.76, 0.03, 0.06);
    this.matArterialDrop.emissiveColor = new Color3(0.14, 0.01, 0.015);
    this.matArterialDrop.metallic = 0.04;
    this.matArterialDrop.roughness = 0.14;

    // 2. Dark deoxygenated venous blood droplet material
    this.matVenousDrop = new PBRMaterial('mat_blood_venous', scene);
    this.matVenousDrop.albedoColor = new Color3(0.32, 0.015, 0.028);
    this.matVenousDrop.metallic = 0.02;
    this.matVenousDrop.roughness = 0.2;

    // 3. Glossy skin gravity blood rivulet material
    const rivuletTex = createSkinRivuletTexture(scene);
    this.matSkinRivulet = new PBRMaterial('mat_blood_skin_rivulet', scene);
    this.matSkinRivulet.albedoTexture = rivuletTex;
    this.matSkinRivulet.useAlphaFromAlbedoTexture = true;
    this.matSkinRivulet.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.matSkinRivulet.metallic = 0.04;
    this.matSkinRivulet.roughness = 0.15;
    this.matSkinRivulet.backFaceCulling = false;
    this.matSkinRivulet.zOffset = -4.2;

    // 4. Matte fabric cloth-wicking stain material
    const clothTex = createClothWickingTexture(scene);
    this.matClothStain = new StandardMaterial('mat_blood_cloth_wicking', scene);
    this.matClothStain.diffuseTexture = clothTex;
    this.matClothStain.diffuseTexture.hasAlpha = true;
    this.matClothStain.useAlphaFromDiffuseTexture = true;
    this.matClothStain.specularColor = new Color3(0.05, 0.01, 0.01);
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

    // 6. Glossy Ground Blood Pool material (y = 0.002)
    const poolTex = createBloodPoolTexture(scene);
    this.matBloodPool = new PBRMaterial('mat_ground_blood_pool', scene);
    this.matBloodPool.albedoTexture = poolTex;
    this.matBloodPool.useAlphaFromAlbedoTexture = true;
    this.matBloodPool.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.matBloodPool.metallic = 0.06;
    this.matBloodPool.roughness = 0.12;
    this.matBloodPool.emissiveColor = new Color3(0.035, 0.003, 0.005);
    this.matBloodPool.zOffset = -1.5;

    this.groundPoolMesh = MeshBuilder.CreateDisc(
      'ground_blood_pool_disc',
      { radius: 0.62, tessellation: 40 },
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
   * - Entry blood spray/drips on puncture (plus exit spray/drips on perforating stabs)
   * - Pulsatile arterial spurts when hitting heart or major vessels
   * - Tamponade effect (25% bleed rate while blade stays embedded)
   * - Skin gravity drip streaks (or cloth wicking) + cumulative floor blood pool contribution
   */
  recordStabBlood(input: StabBloodInput): void {
    const entryNorm = input.entryNormal.clone().normalize();
    const surfaceType = this.getSurfaceType(input.entryMeshName);
    const depthFactor = Math.max(0.55, Math.min(2.0, input.depthCm / 10));

    this.biasPoolCenter(input.entryPoint.x, input.entryPoint.z);

    // 1. Immediate entry puncture blood spray burst
    const sprayCount = this.graphicsMode === 'smooth' ? 4 : input.isArterial ? 9 : 6;
    this.spawnSpatterBurst(
      input.entryPoint.add(entryNorm.scale(0.01)),
      entryNorm.clone(),
      sprayCount,
      0.58,
      (input.isArterial ? 1.15 : 0.72) * (input.isEmbedded ? 0.65 : 1.0),
      input.isArterial,
      0.0044
    );

    // 2. Entry skin drip streak / cloth stain + optional hilt bruise hematoma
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
    const dripCap = this.graphicsMode === 'smooth' ? 55 : 85;
    const baseDripRate = 18 + Math.min(24, input.depthCm * 1.4);
    const dripPs = new ParticleSystem(`stab_blood_drips_${input.woundId}`, dripCap, this.scene);
    dripPs.particleTexture = this.dropletTex;
    dripPs.emitter = input.entryPoint.add(entryNorm.scale(0.005));
    dripPs.minEmitBox = new Vector3(-0.004, -0.004, -0.004);
    dripPs.maxEmitBox = new Vector3(0.004, 0.004, 0.004);
    dripPs.minSize = 0.0045;
    dripPs.maxSize = 0.011;
    dripPs.minLifeTime = 0.65;
    dripPs.maxLifeTime = 1.45;
    dripPs.direction1 = entryNorm.scale(0.18).add(new Vector3(-0.06, -0.2, -0.06));
    dripPs.direction2 = entryNorm.scale(0.32).add(new Vector3(0.06, -0.04, 0.06));
    dripPs.minEmitPower = 0.05;
    dripPs.maxEmitPower = 0.22;
    dripPs.gravity = new Vector3(0, -2.2, 0);
    dripPs.color1 = input.isArterial
      ? new Color4(0.84, 0.04, 0.06, 0.96)
      : new Color4(0.56, 0.02, 0.035, 0.94);
    dripPs.color2 = new Color4(0.38, 0.012, 0.022, 0.88);
    dripPs.colorDead = new Color4(0.2, 0.0, 0.01, 0);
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

    // 4. Pulsatile arterial spurt ParticleSystem when heart or major vessel is punctured
    if (input.isArterial) {
      const artCap = this.graphicsMode === 'smooth' ? 60 : 90;
      const artPs = new ParticleSystem(`stab_blood_arterial_${input.woundId}`, artCap, this.scene);
      artPs.particleTexture = this.dropletTex;
      artPs.emitter = input.entryPoint.add(entryNorm.scale(0.006));
      artPs.minSize = 0.0045;
      artPs.maxSize = 0.0115;
      artPs.minLifeTime = 0.34;
      artPs.maxLifeTime = 0.72;
      artPs.direction1 = entryNorm.scale(0.85).add(new Vector3(-0.16, 0.14, -0.16));
      artPs.direction2 = entryNorm.scale(1.25).add(new Vector3(0.16, 0.42, 0.16));
      artPs.minEmitPower = 0.65;
      artPs.maxEmitPower = 1.4;
      artPs.gravity = new Vector3(0, -3.5, 0);
      artPs.color1 = new Color4(0.95, 0.05, 0.07, 0.98);
      artPs.color2 = new Color4(0.72, 0.025, 0.045, 0.92);
      artPs.colorDead = new Color4(0.34, 0.01, 0.02, 0);
      artPs.blendMode = ParticleSystem.BLENDMODE_STANDARD;
      artPs.emitRate = 0;
      artPs.start();

      this.registerBleedingParticleSystem(artPs, artCap, input.woundId, 'stab_arterial', {
        isEmbedded: input.isEmbedded,
        baseEmitRate: 120,
        isArterial: true,
      });
    }

    // 5. Perforating exit wound blood site & spray
    if (input.exitPoint && input.exitNormal) {
      const exitNorm = input.exitNormal.clone().normalize();
      const exitSurface = this.getSurfaceType(input.exitMeshName ?? input.entryMeshName);
      this.spawnSpatterBurst(
        input.exitPoint.add(exitNorm.scale(0.012)),
        exitNorm.clone(),
        this.graphicsMode === 'smooth' ? 4 : 7,
        0.48,
        0.95,
        input.isArterial,
        0.0046
      );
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
        momentumFactor: depthFactor * 1.1,
        heavyBruising: false,
        pendingSpatter: null,
        isEmbedded: input.isEmbedded,
        startEnabled: true,
        liftSlot: input.zOffsetSlot,
      });
    }

    this.pruneExcessWoundSites();
    this.applyTimeLapseToWoundSites();
  }

  /**
   * Updates Tamponade state for a committed stab wound.
   * When blade transitions embedded -> withdrawn, triggers an immediate blood gush
   * followed by a 2.5s bleeding surge across drips, arterial spurts, skin streaks & floor pool.
   */
  setStabEmbedded(woundId: string, isEmbedded: boolean): void {
    for (const site of this.woundSites) {
      if (site.woundId !== woundId) continue;
      const wasEmbedded = site.isEmbedded;
      site.isEmbedded = isEmbedded;

      if (wasEmbedded && !isEmbedded) {
        site.withdrawalSurgeRemainingSec = STAB_WITHDRAWAL_SURGE_DURATION_SEC;

        // Immediate outward blood gush upon releasing blade Tamponade
        const worldMat = this.bodyBloodRoot.getWorldMatrix();
        const worldOrigin = Vector3.TransformCoordinates(site.worldOriginLocal, worldMat);
        const worldNorm = Vector3.TransformNormal(site.normalLocal, worldMat).normalize();
        const gushCount = this.graphicsMode === 'smooth' ? 6 : site.isArterial ? 14 : 10;
        this.spawnSpatterBurst(
          worldOrigin.add(worldNorm.scale(0.01)),
          worldNorm.add(new Vector3(0, 0.14, 0)).normalize(),
          gushCount,
          0.44,
          site.isArterial ? 1.55 : 0.98,
          site.isArterial,
          0.0052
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
   * Creates persistent skin drip streaks along the slash arc and enables floor blood pool growth.
   */
  recordSlashBlood(input: SlashBloodInput): void {
    const n = input.arcPoints.length;
    if (n < 2) return;

    const midIdx = Math.floor(n * 0.45);
    const midPt = input.arcPoints[midIdx];
    this.biasPoolCenter(midPt.x, midPt.z);

    // Place 1–2 gravity drip streaks along the deepest portion of the slash
    const sampleIndices = n >= 6 ? [Math.floor(n * 0.35), Math.floor(n * 0.65)] : [midIdx];
    const momentum = Math.max(0.6, Math.min(1.9, input.maxDepthCm / 6.5));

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
      // Skin Gravity Blood Rivulet: glossy vertical blood trickle elongating downward with time
      const riv = MeshBuilder.CreatePlane(`${siteId}_skin_rivulet`, { width: 1, height: 1 }, this.scene);
      riv.material = this.matSkinRivulet;
      riv.isPickable = false;
      riv.parent = root;
      riv.rotationQuaternion = makeAlignedQuat();
      skinRivuletMaxLen =
        (opts.isExit ? 0.22 : 0.16) * (0.85 + (opts.isArterial ? 0.35 : 0.08));
      const width = opts.isExit ? 0.032 : opts.sourceMode === 'slash' ? 0.024 : 0.021;
      riv.scaling.set(width, 0.024, 1);
      riv.position.copyFrom(pos.add(downTangent.scale(0.012)));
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
          (opts.isExit ? 0.105 : 0.072) * Math.min(1.65, 0.8 + opts.momentumFactor * 0.45);
        hematomaIntensity = Math.min(
          1,
          (opts.heavyBruising ? 0.92 : 0.48) * (0.8 + opts.momentumFactor * 0.22)
        );
        bru.scaling.set(hematomaMaxScale * 0.35, hematomaMaxScale * 0.35, 1);
        bru.visibility = 0.22 * hematomaIntensity;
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
      liveDripProgress: opts.sourceMode === 'firearm' ? 0 : opts.isEmbedded ? 0.14 : 0.28,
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
    const maxDroplets = this.graphicsMode === 'smooth' ? 28 : 64;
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
      const r = radiusBase * (0.65 + Math.random() * 0.85);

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
        lifetime: 0.45 + Math.random() * 0.5,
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
      const minLen = site.isExit ? 0.032 : 0.022;
      const curLen = minLen + (site.skinRivuletMaxLen - minLen) * effectiveT01;
      const curWidth = meta.baseWidth * (0.72 + 0.55 * effectiveT01);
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
      const fade = Math.max(0.15, 1 - d.age / d.lifetime);
      d.mesh.scaling.set(fade * 0.75, fade * 1.45, fade * 0.75);
    }

    // 2. Update Stab Tamponade / 2.5s Withdrawal Surge on managed ParticleSystems & skin drip streaks
    const timeLapseT01 = Math.pow(Math.min(1, this.timeLapseMinutes / 30), 0.62);
    const beatsPerSec = Math.max(0.5, currentVitals.hrBpm / 60);
    const beatPhase = (this.pulseClockSec * beatsPerSec) % 1;
    const systolicPulse = beatPhase < 0.25 ? Math.sin((beatPhase / 0.25) * Math.PI) : 0.06;

    for (const psEntry of this.activeParticleSystems) {
      if (psEntry.role === 'stab_drip' || psEntry.role === 'stab_arterial') {
        if (psEntry.withdrawalSurgeRemainingSec > 0) {
          psEntry.withdrawalSurgeRemainingSec = Math.max(0, psEntry.withdrawalSurgeRemainingSec - dt);
        }
        const tamponadeMult = psEntry.isEmbedded ? STAB_TAMPONADE_RATE_MULT : 1.0;
        const surgeMult =
          psEntry.withdrawalSurgeRemainingSec > 0
            ? 1.0 + 1.65 * (psEntry.withdrawalSurgeRemainingSec / STAB_WITHDRAWAL_SURGE_DURATION_SEC)
            : 1.0;

        if (psEntry.role === 'stab_drip') {
          psEntry.ps.emitRate = Math.round(psEntry.baseEmitRate * tamponadeMult * surgeMult);
        } else {
          // Pulsatile arterial spurt synced to live HR + Tamponade/Surge modulation
          const bpScale = Math.max(0.25, Math.min(1.25, currentVitals.bpSys / 115));
          psEntry.ps.emitRate =
            currentVitals.hrBpm > 10
              ? Math.round(psEntry.baseEmitRate * systolicPulse * bpScale * tamponadeMult * surgeMult)
              : 0;
        }
      }
    }

    for (const site of this.woundSites) {
      if (!site.root.isEnabled()) continue;
      if (site.sourceMode === 'stab' || site.sourceMode === 'slash') {
        const tamponadeMult = site.isEmbedded ? STAB_TAMPONADE_RATE_MULT : 1.0;
        let surgeBoost = 1.0;
        if (site.withdrawalSurgeRemainingSec > 0) {
          site.withdrawalSurgeRemainingSec = Math.max(0, site.withdrawalSurgeRemainingSec - dt);
          surgeBoost = 3.2;
          // Feed real-time surge blood loss into cumulative vitals & floor blood pool during 2.5s window
          const surgeMlPerSec = site.isArterial ? 42 : 16;
          this.onSurgeBloodLossMl?.(surgeMlPerSec * dt);
        }
        const maxLive = site.isEmbedded ? 0.42 : 0.88;
        if (site.liveDripProgress < maxLive) {
          site.liveDripProgress = Math.min(
            maxLive,
            site.liveDripProgress + dt * 0.065 * tamponadeMult * surgeBoost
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
        const bpFactor = Math.max(0.25, Math.min(1.2, currentVitals.bpSys / 115));
        const maxArterialEmitters = this.graphicsMode === 'smooth' ? 1 : 2;
        let emitted = 0;

        for (let i = this.woundSites.length - 1; i >= 0 && emitted < maxArterialEmitters; i--) {
          const site = this.woundSites[i];
          if (!site.isArterial || !site.root.isEnabled()) continue;
          const tamponadeMult = site.isEmbedded ? STAB_TAMPONADE_RATE_MULT : 1.0;
          if (site.isEmbedded && Math.random() > 0.35) continue;

          const worldMat = this.bodyBloodRoot.getWorldMatrix();
          const worldOrigin = Vector3.TransformCoordinates(site.worldOriginLocal, worldMat);
          const worldNorm = Vector3.TransformNormal(site.normalLocal, worldMat).normalize();

          const surgeScale = site.withdrawalSurgeRemainingSec > 0 ? 1.45 : 1.0;
          const jetCount = this.graphicsMode === 'smooth' ? 1 : site.withdrawalSurgeRemainingSec > 0 ? 3 : 2;
          this.spawnSpatterBurst(
            worldOrigin.add(worldNorm.scale(0.008)),
            worldNorm.add(new Vector3(0, 0.25, 0)).normalize(),
            jetCount,
            0.16,
            (0.75 + 0.95 * bpFactor) * Math.max(0.45, tamponadeMult) * surgeScale,
            true,
            0.0042
          );
          emitted++;
        }
      }
    }

    // 4. Smooth Ground Blood Pool growth linked directly to cumulative ATLS bloodLossMl
    const lossMl = hasVisibleWound ? currentVitals.bloodLossMl : 0;
    const targetScale =
      lossMl <= 12
        ? 0
        : Math.min(1.0, 0.18 + Math.sqrt(Math.min(2800, lossMl) / 2800) * 0.82);

    const lerpK = Math.min(1, dt * 6.5);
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

