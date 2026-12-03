import {
  AbstractMesh,
  Color3,
  GlowLayer,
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
  ShotReport,
  Vec3Config,
  WeaponSpec,
} from '../types';
import type { BuiltOrgansRig } from './organBuilder';

interface AnimatedPelletVisual {
  startApproach: Vector3;
  entry: Vector3;
  end: Vector3;
  exitOut: Vector3;
  dir: Vector3;
  isThroughAndThrough: boolean;
  isRetained: boolean;
  bulletMesh: Mesh;
  channelMesh: Mesh;
  channelLength: number;
  entryMarker: TransformNode;
  exitMarker: TransformNode | null;
  retainedMarker: TransformNode | null;
  tempCavityMesh: Mesh | null;
  tempCavityTargetRadius: number;
  tempCavityHalfLen: number;
}

interface ShotVisualRecord {
  root: TransformNode;
  pellets: AnimatedPelletVisual[];
  elapsed: number;
  duration: number;
  finished: boolean;
}

function toVec3Config(v: Vector3): Vec3Config {
  return {
    x: Math.round(v.x * 10000) / 10000,
    y: Math.round(v.y * 10000) / 10000,
    z: Math.round(v.z * 10000) / 10000,
  };
}

/** Distance from point p to an axis-aligned bounding box [min, max] */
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

export class BallisticsEngine {
  private readonly scene: Scene;
  private readonly organsRig: BuiltOrgansRig;
  private readonly glowLayer: GlowLayer;
  private readonly shotsRoot: TransformNode;
  private readonly muzzleFlashLight: PointLight;

  private readonly shotVisuals: ShotVisualRecord[] = [];
  private readonly shotHistory: ShotReport[] = [];
  private shotCounter = 0;
  private slowMoEnabled = true;
  private flashTimer = 0;

  // Shared materials for ballistic FX
  private readonly matBullet: StandardMaterial;
  private readonly matChannel: StandardMaterial;
  private readonly matEntry: StandardMaterial;
  private readonly matSoot: StandardMaterial;
  private readonly matExit: StandardMaterial;
  private readonly matRetained: StandardMaterial;
  private readonly matTempCavity: StandardMaterial;

  constructor(scene: Scene, organsRig: BuiltOrgansRig, glowLayer: GlowLayer) {
    this.scene = scene;
    this.organsRig = organsRig;
    this.glowLayer = glowLayer;

    this.shotsRoot = new TransformNode('ballistics_shots_root', scene);

    this.muzzleFlashLight = new PointLight('ballistics_muzzle_flash', new Vector3(0, 1.2, 1.5), scene);
    this.muzzleFlashLight.diffuse = new Color3(1.0, 0.78, 0.42);
    this.muzzleFlashLight.intensity = 0;
    this.muzzleFlashLight.range = 4;

    this.matBullet = new StandardMaterial('mat_ballistics_bullet', scene);
    this.matBullet.diffuseColor = new Color3(0.98, 0.76, 0.34);
    this.matBullet.emissiveColor = new Color3(1.0, 0.65, 0.16);
    this.matBullet.specularColor = new Color3(1, 0.9, 0.7);

    this.matChannel = new StandardMaterial('mat_ballistics_channel', scene);
    this.matChannel.diffuseColor = new Color3(0.95, 0.16, 0.22);
    this.matChannel.emissiveColor = new Color3(0.92, 0.14, 0.2);
    this.matChannel.alpha = 0.86;

    this.matEntry = new StandardMaterial('mat_ballistics_entry', scene);
    this.matEntry.diffuseColor = new Color3(1.0, 0.38, 0.14);
    this.matEntry.emissiveColor = new Color3(1.0, 0.32, 0.08);
    this.matEntry.backFaceCulling = false;

    this.matSoot = new StandardMaterial('mat_ballistics_soot', scene);
    this.matSoot.diffuseColor = new Color3(0.06, 0.06, 0.07);
    this.matSoot.emissiveColor = new Color3(0.03, 0.02, 0.02);
    this.matSoot.alpha = 0.68;
    this.matSoot.backFaceCulling = false;

    this.matExit = new StandardMaterial('mat_ballistics_exit', scene);
    this.matExit.diffuseColor = new Color3(0.88, 0.08, 0.16);
    this.matExit.emissiveColor = new Color3(0.82, 0.06, 0.14);
    this.matExit.backFaceCulling = false;

    this.matRetained = new StandardMaterial('mat_ballistics_retained', scene);
    this.matRetained.diffuseColor = new Color3(1.0, 0.78, 0.24);
    this.matRetained.emissiveColor = new Color3(0.95, 0.56, 0.08);

    this.matTempCavity = new StandardMaterial('mat_ballistics_temp_cavity', scene);
    this.matTempCavity.diffuseColor = new Color3(0.98, 0.58, 0.16);
    this.matTempCavity.emissiveColor = new Color3(0.92, 0.44, 0.1);
    this.matTempCavity.alpha = 0.22;
    this.matTempCavity.backFaceCulling = false;
    this.matTempCavity.disableDepthWrite = true;
  }

  setSlowMoEnabled(enabled: boolean): void {
    this.slowMoEnabled = enabled;
  }

  isSlowMoEnabled(): boolean {
    return this.slowMoEnabled;
  }

  getShotCount(): number {
    return this.shotHistory.length;
  }

  getLatestReport(): ShotReport | null {
    return this.shotHistory.length > 0 ? this.shotHistory[this.shotHistory.length - 1] : null;
  }

  /**
   * Fires the currently selected weapon along the picking ray (or multiple rays for 00 Buckshot).
   * Returns a complete ShotReport if at least one projectile strikes the character, or null on miss.
   */
  fireRay(baseRay: Ray, weapon: WeaponSpec, distanceMeters: number): ShotReport | null {
    const ballistics = computeBallisticsAtDistance(weapon, distanceMeters);
    const rays = this.buildPelletRays(baseRay, weapon, ballistics.effectiveSpreadDeg);

    // Ensure all organ world matrices & bounds are fresh before picking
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

    this.shotCounter++;
    const report = buildShotReport(this.shotCounter, weapon, ballistics, projectileResults);
    this.shotHistory.push(report);

    // Highlight damaged organs (accumulates across multiple shots)
    for (const id of report.directOrgans) {
      this.organsRig.setOrganDamageState(id, 'direct');
    }
    for (const id of report.shockwaveOrgans) {
      this.organsRig.setOrganDamageState(id, 'shockwave');
    }

    // Spawn 3D trajectory, wound markers, retained bullet, and shockwave visuals
    this.spawnShotVisuals(report, baseRay);

    // Brief muzzle flash pulse at shooter side
    const flashPos = baseRay.origin.add(baseRay.direction.scale(0.6));
    this.muzzleFlashLight.position.copyFrom(flashPos);
    this.muzzleFlashLight.intensity = weapon.category === 'pistol' ? 1.8 : 3.2;
    this.flashTimer = 0.09;

    return report;
  }

  private buildPelletRays(baseRay: Ray, weapon: WeaponSpec, spreadDeg: number): Ray[] {
    const baseDir = baseRay.direction.clone().normalize();
    if (weapon.pelletCount <= 1 || spreadDeg <= 0.01) {
      return [new Ray(baseRay.origin.clone(), baseDir, 12)];
    }

    // Construct orthonormal basis around baseDir
    const refUp = Math.abs(baseDir.y) > 0.9 ? new Vector3(1, 0, 0) : Vector3.Up();
    const right = Vector3.Cross(refUp, baseDir).normalize();
    const up = Vector3.Cross(baseDir, right).normalize();

    const maxTan = Math.tan((spreadDeg * Math.PI) / 180);
    const rays: Ray[] = [];

    for (let i = 0; i < weapon.pelletCount; i++) {
      let rFrac = 0;
      let theta = 0;
      if (i === 0) {
        // Center pellet with tiny natural jitter
        rFrac = 0.08 + Math.random() * 0.12;
        theta = Math.random() * Math.PI * 2;
      } else {
        // Remaining 7 pellets distributed around spread ring with organic randomness
        const ringSlot = (i - 1) / (weapon.pelletCount - 1);
        theta = ringSlot * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
        rFrac = 0.35 + Math.random() * 0.65;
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
    const organPredicate = (m: AbstractMesh): boolean =>
      Boolean(m.metadata?.isOrgan);

    // 1. Entry & Exit on character body surface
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

    // Reverse ray for far-side exit surface on body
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

    // Reverse ray against organs so we know exit distance (actual thickness) per organ mesh
    const organRevHitsRaw = (this.scene.multiPickWithRay(revRay, organPredicate) || [])
      .filter((h) => h.hit && h.pickedPoint);
    const organRevExitDist = new Map<AbstractMesh, number>();
    for (const h of organRevHitsRaw) {
      if (!h.pickedMesh) continue;
      const exitD = maxLen - h.distance;
      const existing = organRevExitDist.get(h.pickedMesh);
      if (existing === undefined || exitD > existing) {
        organRevExitDist.set(h.pickedMesh, exitD);
      }
    }

    // Group intersected organ intervals along the ray (deduplicating multiple sub-meshes of same organ)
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

    // 2. Penetration depth stepping along the ray from dEntry -> dExitRaw
    // JHP mushrooms on impact -> ~1.42x drag multiplier (stops sooner, wider permanent cavity)
    const dragMult = weapon.expandsOnImpact ? 1.42 : 1.0;
    const maxPenCm = ballistics.effectivePenetrationCm;
    let penLeftCm = maxPenCm;
    let cursorD = dEntry;
    let stoppedD: number | null = null;
    const directHits: OrganHitRecord[] = [];
    const directSet = new Set<OrganId>();

    for (const span of sortedSpans) {
      if (span.dStart > dExitRaw + 0.02) break;

      // Soft tissue before this organ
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

      // Bullet enters this organ!
      directSet.add(span.organId);
      hitMeshNames.push(span.meshName);
      directHits.push({
        organId: span.organId,
        hitType: 'direct',
        entryPoint: toVec3Config(span.entryPt),
        distanceFromRayCm: 0,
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

    // Remaining soft tissue from last organ to exit skin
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
    const finalD = isRetained ? Math.max(dEntry + 0.004, stoppedD!) : dExitRaw;
    const endPoint = isRetained ? ray.origin.add(dir.scale(finalD)) : exitPointRaw.clone();

    // 3. Temporary Cavity / Shockwave injury check for high-velocity rifles (5.56 / 7.62)
    const allOrganHits: OrganHitRecord[] = [...directHits];
    if (ballistics.effectiveTempCavityCm >= 2.0) {
      const radiusM = ballistics.effectiveTempCavityCm / 100;
      const sampleCount = 12;
      const samples: Vector3[] = [];
      for (let s = 1; s < sampleCount; s++) {
        const t = s / sampleCount;
        samples.push(Vector3.Lerp(entryPoint, endPoint, t));
      }

      for (const [organKey, meshes] of Object.entries(this.organsRig.organMeshes)) {
        const organId = organKey as OrganId;
        if (directSet.has(organId)) continue;

        let minDistM = Infinity;
        let closestPt = samples[Math.floor(samples.length / 2)] || entryPoint;

        for (const m of meshes) {
          const bb = m.getBoundingInfo().boundingBox;
          const bbMin = bb.minimumWorld;
          const bbMax = bb.maximumWorld;
          for (const sp of samples) {
            const d = distancePointToAabb(sp, bbMin, bbMax);
            if (d < minDistM) {
              minDistM = d;
              closestPt = sp;
            }
          }
        }

        if (minDistM <= radiusM) {
          allOrganHits.push({
            organId,
            hitType: 'shockwave',
            entryPoint: toVec3Config(closestPt),
            distanceFromRayCm: Number((minDistM * 100).toFixed(1)),
          });
        }
      }
    }

    // 4. Fallback anatomical zone classification whenever no internal organ was hit directly/shockwave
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
      organHits: allOrganHits,
      fallbackZone,
      hitMeshNames,
    };
  }

  private spawnShotVisuals(report: ShotReport, baseRay: Ray): void {
    const shotRoot = new TransformNode(`shot_visual_${report.shotNumber}`, this.scene);
    shotRoot.parent = this.shotsRoot;

    const pellets: AnimatedPelletVisual[] = [];
    const weapon = report.weapon;
    const baseDir = baseRay.direction.clone().normalize();
    const hasSoot = report.forensic.hasSootOrBurns;

    for (const proj of report.projectiles) {
      if (!proj.hitCharacter || !proj.entryPoint || !proj.endPoint) continue;

      const entry = new Vector3(proj.entryPoint.x, proj.entryPoint.y, proj.entryPoint.z);
      const end = new Vector3(proj.endPoint.x, proj.endPoint.y, proj.endPoint.z);
      const span = end.subtract(entry);
      const channelLength = Math.max(0.015, span.length());
      const dir = span.lengthSquared() > 1e-6 ? span.normalize() : baseDir.clone();

      const startApproach = entry.subtract(dir.scale(0.42));
      const exitOut = end.add(dir.scale(0.38));

      // 1. Animated Projectile Bullet Mesh
      const bulletDiam = Math.max(0.008, (weapon.permanentCavityMm / 1000) * 0.85);
      const bulletLen = weapon.category === 'rifle' ? 0.032 : weapon.category === 'shotgun' ? 0.011 : 0.018;
      const bulletMesh = MeshBuilder.CreateCylinder(
        `bullet_${report.shotNumber}_${proj.pelletIndex}`,
        {
          height: bulletLen,
          diameterTop: weapon.category === 'shotgun' ? bulletDiam : bulletDiam * 0.25,
          diameterBottom: bulletDiam,
          tessellation: 10,
        },
        this.scene
      );
      bulletMesh.material = this.matBullet;
      bulletMesh.parent = shotRoot;
      bulletMesh.isPickable = false;
      bulletMesh.position.copyFrom(startApproach);
      alignUpAxis(bulletMesh, dir);
      this.glowLayer.addIncludedOnlyMesh(bulletMesh);

      // 2. Permanent Wound Channel Tube (grows dynamically along trajectory)
      const channelDiam = Math.max(0.0045, (weapon.permanentCavityMm / 1000) * 0.62);
      const channelMesh = MeshBuilder.CreateCylinder(
        `channel_${report.shotNumber}_${proj.pelletIndex}`,
        { height: 1, diameter: channelDiam, tessellation: 12 },
        this.scene
      );
      channelMesh.material = this.matChannel;
      channelMesh.parent = shotRoot;
      channelMesh.isPickable = false;
      channelMesh.scaling.set(1, 0.001, 1);
      channelMesh.position.copyFrom(entry);
      alignUpAxis(channelMesh, dir);
      this.glowLayer.addIncludedOnlyMesh(channelMesh);

      // 3. Entry Wound Marker (ring + dark soot halo if close range <= 1.5m)
      const entryMarker = new TransformNode(`entry_mk_${report.shotNumber}_${proj.pelletIndex}`, this.scene);
      entryMarker.parent = shotRoot;
      const eNorm = proj.entryNormal
        ? new Vector3(proj.entryNormal.x, proj.entryNormal.y, proj.entryNormal.z).normalize()
        : dir.scale(-1);
      entryMarker.position.copyFrom(entry).addInPlace(eNorm.scale(0.003));
      alignUpAxis(entryMarker, eNorm);

      const entryRing = MeshBuilder.CreateTorus(
        `entry_ring_${report.shotNumber}_${proj.pelletIndex}`,
        { diameter: Math.max(0.012, channelDiam * 2.2), thickness: 0.0032, tessellation: 20 },
        this.scene
      );
      entryRing.material = this.matEntry;
      entryRing.parent = entryMarker;
      entryRing.isPickable = false;
      this.glowLayer.addIncludedOnlyMesh(entryRing);

      if (hasSoot) {
        const sootDisc = MeshBuilder.CreateDisc(
          `entry_soot_${report.shotNumber}_${proj.pelletIndex}`,
          { radius: Math.max(0.022, channelDiam * 3.8), tessellation: 20 },
          this.scene
        );
        sootDisc.rotation.x = Math.PI / 2;
        sootDisc.position.y = -0.001;
        sootDisc.material = this.matSoot;
        sootDisc.parent = entryMarker;
        sootDisc.isPickable = false;
      }
      entryMarker.setEnabled(false);

      // 4. Exit Wound Marker OR Retained Bullet Marker
      let exitMarker: TransformNode | null = null;
      let retainedMarker: TransformNode | null = null;

      if (proj.isThroughAndThrough && proj.exitPoint) {
        exitMarker = new TransformNode(`exit_mk_${report.shotNumber}_${proj.pelletIndex}`, this.scene);
        exitMarker.parent = shotRoot;
        const xNorm = proj.exitNormal
          ? new Vector3(proj.exitNormal.x, proj.exitNormal.y, proj.exitNormal.z).normalize()
          : dir.clone();
        exitMarker.position.copyFrom(end).addInPlace(xNorm.scale(0.0035));
        alignUpAxis(exitMarker, xNorm);

        const exitScale = weapon.category === 'rifle' ? 3.5 : 2.5;
        const exitRing = MeshBuilder.CreateTorus(
          `exit_ring_${report.shotNumber}_${proj.pelletIndex}`,
          { diameter: Math.max(0.018, channelDiam * exitScale), thickness: 0.0042, tessellation: 20 },
          this.scene
        );
        exitRing.material = this.matExit;
        exitRing.parent = exitMarker;
        exitRing.isPickable = false;
        this.glowLayer.addIncludedOnlyMesh(exitRing);
        exitMarker.setEnabled(false);
      } else if (proj.isRetained) {
        retainedMarker = new TransformNode(`retained_mk_${report.shotNumber}_${proj.pelletIndex}`, this.scene);
        retainedMarker.parent = shotRoot;
        retainedMarker.position.copyFrom(end);
        alignUpAxis(retainedMarker, dir);

        // Mushroomed JHP or intact embedded slug
        const slug = MeshBuilder.CreateCylinder(
          `retained_slug_${report.shotNumber}_${proj.pelletIndex}`,
          {
            height: weapon.expandsOnImpact ? 0.014 : 0.018,
            diameterTop: weapon.expandsOnImpact ? 0.017 : 0.009,
            diameterBottom: 0.010,
            tessellation: 14,
          },
          this.scene
        );
        slug.material = this.matRetained;
        slug.parent = retainedMarker;
        slug.isPickable = false;
        this.glowLayer.addIncludedOnlyMesh(slug);

        const beaconRing = MeshBuilder.CreateTorus(
          `retained_ring_${report.shotNumber}_${proj.pelletIndex}`,
          { diameter: 0.028, thickness: 0.0024, tessellation: 20 },
          this.scene
        );
        beaconRing.material = this.matRetained;
        beaconRing.parent = retainedMarker;
        beaconRing.isPickable = false;
        retainedMarker.setEnabled(false);
      }

      // 5. Temporary Cavity Shockwave Mesh (for high-velocity rifles)
      let tempCavityMesh: Mesh | null = null;
      const tempCavityTargetRadius = report.ballistics.effectiveTempCavityCm / 100;
      const tempCavityHalfLen = Math.max(0.03, channelLength * 0.48);

      if (report.ballistics.effectiveTempCavityCm >= 2.0) {
        tempCavityMesh = MeshBuilder.CreateSphere(
          `temp_cavity_${report.shotNumber}_${proj.pelletIndex}`,
          { diameter: 2, segments: 18 },
          this.scene
        );
        tempCavityMesh.material = this.matTempCavity;
        tempCavityMesh.parent = shotRoot;
        tempCavityMesh.isPickable = false;
        tempCavityMesh.position.copyFrom(Vector3.Lerp(entry, end, 0.52));
        alignUpAxis(tempCavityMesh, dir);
        tempCavityMesh.scaling.set(0.001, 0.001, 0.001);
        tempCavityMesh.isVisible = false;
      }

      pellets.push({
        startApproach,
        entry,
        end,
        exitOut,
        dir,
        isThroughAndThrough: proj.isThroughAndThrough,
        isRetained: proj.isRetained,
        bulletMesh,
        channelMesh,
        channelLength,
        entryMarker,
        exitMarker,
        retainedMarker,
        tempCavityMesh,
        tempCavityTargetRadius,
        tempCavityHalfLen,
      });
    }

    this.shotVisuals.push({
      root: shotRoot,
      pellets,
      elapsed: 0,
      duration: this.slowMoEnabled ? 1.35 : 0.18,
      finished: false,
    });
  }

  replayLastShot(): boolean {
    if (this.shotVisuals.length === 0) return false;
    const last = this.shotVisuals[this.shotVisuals.length - 1];
    last.elapsed = 0;
    last.duration = this.slowMoEnabled ? 1.45 : 0.25;
    last.finished = false;
    for (const p of last.pellets) {
      p.bulletMesh.isVisible = true;
      p.entryMarker.setEnabled(false);
      p.exitMarker?.setEnabled(false);
      p.retainedMarker?.setEnabled(false);
      p.channelMesh.scaling.set(1, 0.001, 1);
      if (p.tempCavityMesh) {
        p.tempCavityMesh.isVisible = false;
        p.tempCavityMesh.scaling.set(0.001, 0.001, 0.001);
      }
    }
    return true;
  }

  clearAllShots(): void {
    for (const sv of this.shotVisuals) {
      for (const childMesh of sv.root.getChildMeshes(false)) {
        if (childMesh instanceof Mesh) {
          this.glowLayer.removeIncludedOnlyMesh(childMesh);
        }
      }
      // Dispose shot geometries/nodes ONLY (do NOT dispose shared ballistic materials!)
      sv.root.dispose(false, false);
    }
    this.shotVisuals.length = 0;
    this.shotHistory.length = 0;
    this.shotCounter = 0;
    this.organsRig.clearAllDamageHighlights();
  }

  update(dt: number, totalTimeSec: number): void {
    // Muzzle flash decay
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      this.muzzleFlashLight.intensity = (this.flashTimer / 0.09) * 2.4;
    }

    // Pulse damaged organs
    this.organsRig.updateDamagePulse(totalTimeSec);

    // Advance slow-motion bullet animations
    for (const sv of this.shotVisuals) {
      if (sv.finished) {
        // Subtle idle breathe on temporary cavity envelopes after shot finishes
        const breathe = 0.86 + 0.08 * Math.sin(totalTimeSec * 2.8);
        for (const p of sv.pellets) {
          if (p.tempCavityMesh && p.tempCavityMesh.isVisible) {
            p.tempCavityMesh.scaling.set(
              p.tempCavityTargetRadius * breathe,
              p.tempCavityHalfLen,
              p.tempCavityTargetRadius * breathe
            );
          }
        }
        continue;
      }

      sv.elapsed += dt;
      const u = Math.min(1, sv.elapsed / Math.max(0.05, sv.duration));

      // Timeline phases:
      // 0.00..0.24 = Bullet approaches skin
      // 0.24..0.76 = Bullet penetrates body, expands channel & temporary cavity shockwave
      // 0.76..1.00 = Exit flight (if through-and-through) or settle embedded slug (if retained)
      for (const p of sv.pellets) {
        if (u < 0.24) {
          const t = u / 0.24;
          p.bulletMesh.isVisible = true;
          p.bulletMesh.position.copyFrom(Vector3.Lerp(p.startApproach, p.entry, t));
        } else if (u < 0.76) {
          const t = (u - 0.24) / 0.52;
          p.entryMarker.setEnabled(true);
          p.bulletMesh.isVisible = true;
          const curPos = Vector3.Lerp(p.entry, p.end, t);
          p.bulletMesh.position.copyFrom(curPos);

          // Grow permanent wound channel from entry -> curPos
          const curLen = Math.max(0.004, p.channelLength * t);
          p.channelMesh.scaling.set(1, curLen, 1);
          p.channelMesh.position.copyFrom(Vector3.Lerp(p.entry, curPos, 0.5));

          // Dramatic transient shockwave balloon for high-velocity rifles
          if (p.tempCavityMesh) {
            p.tempCavityMesh.isVisible = true;
            const shockEnvelope = Math.sin(t * Math.PI) * 0.42 + t * 0.88;
            const r = Math.max(0.004, p.tempCavityTargetRadius * shockEnvelope);
            p.tempCavityMesh.scaling.set(r, Math.max(0.01, p.tempCavityHalfLen * Math.min(1, t * 1.2)), r);
          }
        } else {
          const t = (u - 0.76) / 0.24;
          p.entryMarker.setEnabled(true);
          p.channelMesh.scaling.set(1, p.channelLength, 1);
          p.channelMesh.position.copyFrom(Vector3.Lerp(p.entry, p.end, 0.5));

          if (p.isThroughAndThrough) {
            p.exitMarker?.setEnabled(true);
            p.bulletMesh.position.copyFrom(Vector3.Lerp(p.end, p.exitOut, t));
            p.bulletMesh.isVisible = t < 0.95;
          } else {
            p.retainedMarker?.setEnabled(true);
            p.bulletMesh.isVisible = false;
          }

          if (p.tempCavityMesh) {
            p.tempCavityMesh.isVisible = true;
            const settle = 1.15 - 0.29 * t;
            const r = p.tempCavityTargetRadius * settle;
            p.tempCavityMesh.scaling.set(r, p.tempCavityHalfLen, r);
          }
        }
      }

      if (u >= 1) {
        sv.finished = true;
      }
    }
  }
}
