import {
  Color3,
  DynamicTexture,
  Mesh,
  MeshBuilder,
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
  shotNumber: number;
  appearAtU: number; // 0.35 for entry impact, 0.85 for exit rupture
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
  const tex = new DynamicTexture('tex_ground_blood_pool', { width: 512, height: 512 }, scene, true);
  tex.hasAlpha = true;
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, 512, 512);

  // Organic multi-lobe glossy blood puddle
  const cx = 256;
  const cy = 256;
  ctx.save();
  ctx.beginPath();
  const pts = 48;
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const r =
      188 +
      24 * Math.sin(a * 3 + 0.6) +
      16 * Math.cos(a * 5 - 0.9) +
      10 * Math.sin(a * 7 + 1.4);
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();

  const g = ctx.createRadialGradient(cx - 18, cy - 14, 18, cx, cy, 232);
  g.addColorStop(0.0, 'rgba(58, 3, 7, 0.98)');
  g.addColorStop(0.52, 'rgba(98, 6, 12, 0.96)');
  g.addColorStop(0.84, 'rgba(128, 10, 17, 0.90)');
  g.addColorStop(0.95, 'rgba(110, 8, 14, 0.55)');
  g.addColorStop(1.0, 'rgba(95, 6, 11, 0.0)');
  ctx.fillStyle = g;
  ctx.fill();

  // Satellite droplets around main pool
  const splatters = [
    [452, 224, 10],
    [468, 246, 6],
    [68, 312, 9],
    [118, 434, 8],
    [392, 404, 11],
    [164, 66, 7],
    [354, 78, 8],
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

  // Shared materials (created once, never disposed on shot clear)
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

  private timeLapseMinutes = 0;
  private graphicsMode: GraphicsQualityMode = 'high';
  private heartPulseAccum = 0;
  private latestShotNumber = 0;

  constructor(
    scene: Scene,
    subjectRig: TransformNode,
    getSurfaceType: (meshName: string) => SurfaceType
  ) {
    this.scene = scene;
    this.getSurfaceType = getSurfaceType;

    // Body-attached blood (skin drips, cloth wicking, hematomas) moves with subjectRig recoil!
    this.bodyBloodRoot = new TransformNode('blood_body_attached_root', scene);
    this.bodyBloodRoot.parent = subjectRig;

    // World-space blood (spatter droplets, arterial jets, ground pool) stays anchored in world space!
    this.worldBloodRoot = new TransformNode('blood_world_root', scene);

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
   * Synchronizes the latest shot's blood decals, bruises, back-spatter (u >= 0.35),
   * and exit wounds / forward-spatter (u >= 0.85) strictly to the Slow-Mo / Scrubber progress!
   * Works identically during live slow-motion playback AND manual forward/backward scrubbing.
   */
  syncLatestShotProgress(u01: number): void {
    const u = Math.max(0, Math.min(1, u01));
    let anyEnabled = false;

    for (const site of this.woundSites) {
      if (site.shotNumber < this.latestShotNumber) {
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

    // Ensure all previous shots remain visible before registering the new shot starting at u = 0
    for (const prevSite of this.woundSites) {
      prevSite.root.setEnabled(true);
      if (prevSite.pendingSpatter) prevSite.pendingSpatter.fired = true;
    }
    this.latestShotNumber = report.shotNumber;

    // Bias ground pool slightly toward wound X/Z while staying underneath body
    const primaryEntry = hitProjectiles[0].entryPoint!;
    this.poolCenterX = Math.max(-0.22, Math.min(0.22, primaryEntry.x * 0.45));
    this.poolCenterZ = Math.max(-0.18, Math.min(0.18, primaryEntry.z * 0.4));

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

    for (let i = 0; i < selected.length; i++) {
      const proj = selected[i];
      const entryPos = new Vector3(proj.entryPoint!.x, proj.entryPoint!.y, proj.entryPoint!.z);
      const entryNorm = proj.entryNormal
        ? new Vector3(proj.entryNormal.x, proj.entryNormal.y, proj.entryNormal.z).normalize()
        : new Vector3(0, 0, 1);
      const hitMeshName = proj.hitMeshNames[0] || report.hitMeshNames[0] || '';
      const surfaceType = this.getSurfaceType(hitMeshName);

      // Deferred Back-spatter burst: fires ONLY when bullet reaches entry skin (u >= 0.35)!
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

      // 1. Entry wound blood site (hidden until u >= 0.35!)
      this.createWoundSite(
        report.shotNumber,
        0.35,
        entryPos,
        entryNorm,
        isArterial,
        false,
        surfaceType,
        momentumFactor,
        report.weapon.isSlug || proj.hitBone || report.weapon.expandsOnImpact,
        entrySpatter
      );

      // 2. Exit wound blood site + Deferred Forward-spatter cone (hidden until u >= 0.85!)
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

        this.createWoundSite(
          report.shotNumber,
          0.85,
          exitPos,
          exitNorm,
          isArterial,
          true,
          exitSurface,
          Math.min(2.4, momentumFactor * (0.85 + proj.exitToEntryRatio * 0.3)),
          true,
          exitSpatter
        );
      }
    }

    // Enforce mobile wound site cap (prune oldest cleanly without touching shared materials)
    const maxWoundSites = this.graphicsMode === 'smooth' ? 10 : 18;
    while (this.woundSites.length > maxWoundSites) {
      const oldest = this.woundSites.shift();
      if (oldest) {
        for (const m of oldest.meshes) m.dispose(false, false);
        oldest.root.dispose(true, false);
      }
    }

    this.applyTimeLapseToWoundSites();
    this.syncLatestShotProgress(0);
  }

  private createWoundSite(
    shotNumber: number,
    appearAtU: number,
    worldPos: Vector3,
    normal: Vector3,
    isArterial: boolean,
    isExit: boolean,
    surfaceType: SurfaceType,
    momentumFactor: number,
    heavyBruising: boolean,
    pendingSpatter: PendingSpatterBurst | null
  ): void {
    const siteId = `blood_site_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const root = new TransformNode(siteId, this.scene);
    root.parent = this.bodyBloodRoot;
    const meshes: Mesh[] = [];

    const n = normal.clone().normalize();
    const pos = worldPos.add(n.scale(0.0028));

    // Align tangent plane facing outward along normal with local -Y pointing downward (gravity!)
    const down = new Vector3(0, -1, 0);
    let downTangent = down.subtract(n.scale(Vector3.Dot(down, n)));
    if (downTangent.lengthSquared() < 0.001) {
      downTangent = new Vector3(0, 0, -1);
    } else {
      downTangent.normalize();
    }
    const upTangent = downTangent.scale(-1);
    const rightTangent = Vector3.Cross(upTangent, n).normalize();

    const makeAlignedQuat = (): Quaternion => {
      const q = Quaternion.FromLookDirectionRH(n, upTangent);
      return q;
    };

    let skinRivuletMesh: Mesh | null = null;
    let skinRivuletMaxLen = 0.14;
    let clothStainMesh: Mesh | null = null;
    let clothBaseScale = 0.032;
    let clothMaxScale = 0.135;
    let hematomaMesh: Mesh | null = null;
    let hematomaMaxScale = 0.085;
    let hematomaIntensity = heavyBruising ? 0.85 : 0.42;

    if (surfaceType === 'cloth') {
      // Cloth Wicking Stain: expanding dark matte fabric soak disc
      const stain = MeshBuilder.CreatePlane(`${siteId}_cloth_stain`, { size: 1 }, this.scene);
      stain.material = this.matClothStain;
      stain.isPickable = false;
      stain.parent = root;
      stain.position.copyFrom(pos.add(n.scale(0.0012)));
      stain.rotationQuaternion = makeAlignedQuat();
      clothBaseScale = (isExit ? 0.044 : 0.028) * (0.85 + momentumFactor * 0.2);
      clothMaxScale = (isExit ? 0.175 : 0.125) * (0.85 + momentumFactor * 0.25);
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
      skinRivuletMaxLen = (isExit ? 0.22 : 0.15) * (0.85 + (isArterial ? 0.35 : 0.05));
      const width = isExit ? 0.032 : 0.02;
      riv.scaling.set(width, 0.02, 1);
      // Anchor top edge near wound so growing downward shifts center along downTangent
      riv.position.copyFrom(pos.add(downTangent.scale(0.01)));
      riv.metadata = {
        anchorPos: pos.clone(),
        downTangent: downTangent.clone(),
        baseWidth: width,
      };
      skinRivuletMesh = riv;
      meshes.push(riv);

      // Subcutaneous Hematoma (bluish-purple contusion halo around skin wound)
      const bru = MeshBuilder.CreatePlane(`${siteId}_hematoma`, { size: 1 }, this.scene);
      bru.material = this.matHematoma;
      bru.isPickable = false;
      bru.parent = root;
      bru.position.copyFrom(worldPos.add(n.scale(0.0016)));
      bru.rotationQuaternion = makeAlignedQuat();
      hematomaMaxScale = (isExit ? 0.105 : 0.072) * Math.min(1.65, 0.8 + momentumFactor * 0.45);
      hematomaIntensity = Math.min(1, (heavyBruising ? 0.92 : 0.48) * (0.8 + momentumFactor * 0.22));
      bru.scaling.set(hematomaMaxScale * 0.35, hematomaMaxScale * 0.35, 1);
      bru.visibility = 0.22 * hematomaIntensity;
      hematomaMesh = bru;
      meshes.push(bru);
    }

    void rightTangent;

    // Start hidden until bullet timeline reaches appearAtU (0.35 entry / 0.85 exit)
    root.setEnabled(false);

    this.woundSites.push({
      shotNumber,
      appearAtU,
      root,
      meshes,
      worldOriginLocal: pos.clone(),
      normalLocal: n.clone(),
      isArterial,
      isExit,
      surfaceType,
      skinRivuletMesh,
      skinRivuletMaxLen,
      clothStainMesh,
      clothBaseScale,
      clothMaxScale,
      hematomaMesh,
      hematomaMaxScale,
      hematomaIntensity,
      pendingSpatter,
      spurtTimer: 0,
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

  private applyTimeLapseToWoundSites(): void {
    // Normalized time 0..1 across 0..30 minutes (non-linear ease-out: fast in first 10 min)
    const t01 = Math.pow(Math.min(1, this.timeLapseMinutes / 30), 0.62);

    for (const site of this.woundSites) {
      if (site.skinRivuletMesh) {
        const meta = site.skinRivuletMesh.metadata as {
          anchorPos: Vector3;
          downTangent: Vector3;
          baseWidth: number;
        };
        const minLen = site.isExit ? 0.032 : 0.022;
        const curLen = minLen + (site.skinRivuletMaxLen - minLen) * t01;
        const curWidth = meta.baseWidth * (0.72 + 0.55 * t01);
        site.skinRivuletMesh.scaling.set(curWidth, curLen, 1);
        site.skinRivuletMesh.position.copyFrom(
          meta.anchorPos.add(meta.downTangent.scale(curLen * 0.46))
        );
      }

      if (site.clothStainMesh) {
        const curSize = site.clothBaseScale + (site.clothMaxScale - site.clothBaseScale) * t01;
        site.clothStainMesh.scaling.set(curSize, curSize * 1.08, 1);
      }

      if (site.hematomaMesh) {
        // Bruising blooms gradually from 0 -> 30 minutes
        const curSize = site.hematomaMaxScale * (0.34 + 0.66 * t01);
        site.hematomaMesh.scaling.set(curSize, curSize, 1);
        site.hematomaMesh.visibility = (0.18 + 0.72 * t01) * site.hematomaIntensity;
      }
    }
  }

  update(dt: number, currentVitals: VitalsSnapshot): void {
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

    const hasVisibleWound = this.woundSites.some((s) => s.root.isEnabled());

    // 2. Rhythmic Arterial Spurting synced to live HR (ONLY from visible/impacted wounds!)
    if (hasVisibleWound && currentVitals.hrBpm > 10) {
      const beatsPerSec = currentVitals.hrBpm / 60;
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
          const worldMat = this.bodyBloodRoot.getWorldMatrix();
          const worldOrigin = Vector3.TransformCoordinates(site.worldOriginLocal, worldMat);
          const worldNorm = Vector3.TransformNormal(site.normalLocal, worldMat).normalize();

          const jetCount = this.graphicsMode === 'smooth' ? 1 : 2;
          this.spawnSpatterBurst(
            worldOrigin.add(worldNorm.scale(0.008)),
            worldNorm.add(new Vector3(0, 0.25, 0)).normalize(),
            jetCount,
            0.16,
            0.75 + 0.95 * bpFactor,
            true,
            0.0042
          );
          emitted++;
        }
      }
    }

    // 3. Smooth Ground Blood Pool growth linked directly to ATLS bloodLossMl (ONLY after impact!)
    const lossMl = hasVisibleWound ? currentVitals.bloodLossMl : 0;
    const targetScale =
      lossMl <= 15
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
