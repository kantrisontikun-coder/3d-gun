import {
  Color3,
  GlowLayer,
  Mesh,
  MeshBuilder,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import { MEAL_PRESETS } from '../physiology/meals';
import type { PhysiologyState } from '../types';
import type { BuiltOrgansRig } from './organBuilder';

interface BioParticle {
  mesh: Mesh;
  phase: number;
  speed: number;
  offset: Vector3;
}

/**
 * Renders animated physiological signals inside the GI tract:
 * 1. Glowing Bolus / Chyme cluster traveling along the 3D GI spline
 * 2. Peristalsis contractile wave rings pulsing around the active bolus position
 * 3. Hormone & Secretion glowing particles:
 *    - Gastrin / HCl (warm amber-gold shimmering in stomach)
 *    - CCK / Bile (emerald-green droplets flowing from gallbladder down bile duct into duodenum)
 *    - Secretin / HCO3- (sky-blue neutralizing mist flowing from pancreas into duodenum)
 */
export class GiSimulationVisuals {
  private readonly rig: BuiltOrgansRig;
  private readonly root: TransformNode;

  // Bolus + trailing chyme orbs
  private readonly bolusOrbs: Mesh[] = [];
  private readonly bolusMat: StandardMaterial;

  // Peristalsis wave rings
  private readonly waveRings: Mesh[] = [];
  private readonly waveMat: StandardMaterial;

  // Hormone & secretion particles
  private readonly hclParticles: BioParticle[] = [];
  private readonly hclMat: StandardMaterial;

  private readonly bileParticles: BioParticle[] = [];
  private readonly bileMat: StandardMaterial;

  private readonly secretinParticles: BioParticle[] = [];
  private readonly secretinMat: StandardMaterial;

  private animTime = 0;

  constructor(scene: Scene, rig: BuiltOrgansRig, glowLayer: GlowLayer) {
    this.rig = rig;
    this.root = new TransformNode('gi_sim_visuals_root', scene);
    this.root.parent = rig.organRoot;

    // 1. Bolus / Chyme Material & Orbs
    this.bolusMat = new StandardMaterial('mat_bolus_orb', scene);
    this.bolusMat.diffuseColor = new Color3(0.95, 0.72, 0.3);
    this.bolusMat.emissiveColor = new Color3(0.85, 0.55, 0.18);
    this.bolusMat.specularColor = new Color3(0.5, 0.5, 0.5);

    for (let i = 0; i < 4; i++) {
      const diam = i === 0 ? 0.0155 : 0.013 - i * 0.0018;
      const orb = MeshBuilder.CreateSphere(
        `gi_bolus_orb_${i}`,
        { diameter: diam, segments: 14 },
        scene
      );
      orb.material = this.bolusMat;
      orb.parent = this.root;
      orb.isPickable = false;
      glowLayer.addIncludedOnlyMesh(orb);
      this.bolusOrbs.push(orb);
    }

    // 2. Peristalsis wave rings
    this.waveMat = new StandardMaterial('mat_peristalsis_wave', scene);
    this.waveMat.emissiveColor = new Color3(0.22, 0.88, 0.96);
    this.waveMat.diffuseColor = new Color3(0.1, 0.5, 0.6);
    this.waveMat.alpha = 0.58;

    for (let i = 0; i < 3; i++) {
      const ring = MeshBuilder.CreateTorus(
        `gi_peristalsis_ring_${i}`,
        { diameter: 0.025, thickness: 0.0026, tessellation: 24 },
        scene
      );
      ring.material = this.waveMat;
      ring.parent = this.root;
      ring.isPickable = false;
      glowLayer.addIncludedOnlyMesh(ring);
      this.waveRings.push(ring);
    }

    // 3. Gastrin / HCl Particles (Amber-Gold in stomach)
    this.hclMat = new StandardMaterial('mat_particle_hcl', scene);
    this.hclMat.emissiveColor = new Color3(1.0, 0.62, 0.14);
    this.hclMat.diffuseColor = new Color3(1.0, 0.68, 0.2);

    for (let i = 0; i < 16; i++) {
      const m = MeshBuilder.CreateSphere(`p_hcl_${i}`, { diameter: 0.0052, segments: 8 }, scene);
      m.material = this.hclMat;
      m.parent = this.root;
      m.isPickable = false;
      glowLayer.addIncludedOnlyMesh(m);
      this.hclParticles.push({
        mesh: m,
        phase: i / 16,
        speed: 0.45 + (i % 4) * 0.12,
        offset: new Vector3(
          ((i * 37) % 11 - 5) * 0.0042,
          ((i * 53) % 11 - 5) * 0.0048,
          ((i * 23) % 7 - 3) * 0.0032
        ),
      });
    }

    // 4. CCK / Bile Particles (Emerald-Green along common bile duct -> duodenum)
    this.bileMat = new StandardMaterial('mat_particle_bile', scene);
    this.bileMat.emissiveColor = new Color3(0.12, 0.96, 0.48);
    this.bileMat.diffuseColor = new Color3(0.15, 0.85, 0.42);

    for (let i = 0; i < 14; i++) {
      const m = MeshBuilder.CreateSphere(`p_bile_${i}`, { diameter: 0.0054, segments: 8 }, scene);
      m.material = this.bileMat;
      m.parent = this.root;
      m.isPickable = false;
      glowLayer.addIncludedOnlyMesh(m);
      this.bileParticles.push({
        mesh: m,
        phase: i / 14,
        speed: 0.55 + (i % 3) * 0.14,
        offset: new Vector3(
          ((i * 19) % 5 - 2) * 0.0014,
          ((i * 31) % 5 - 2) * 0.0014,
          ((i * 41) % 5 - 2) * 0.0014
        ),
      });
    }

    // 5. Secretin / HCO3- Particles (Sky-Blue from pancreas -> duodenum)
    this.secretinMat = new StandardMaterial('mat_particle_secretin', scene);
    this.secretinMat.emissiveColor = new Color3(0.24, 0.78, 1.0);
    this.secretinMat.diffuseColor = new Color3(0.32, 0.82, 1.0);

    for (let i = 0; i < 14; i++) {
      const m = MeshBuilder.CreateSphere(`p_sec_${i}`, { diameter: 0.005, segments: 8 }, scene);
      m.material = this.secretinMat;
      m.parent = this.root;
      m.isPickable = false;
      glowLayer.addIncludedOnlyMesh(m);
      this.secretinParticles.push({
        mesh: m,
        phase: i / 14,
        speed: 0.52 + (i % 3) * 0.12,
        offset: new Vector3(
          ((i * 29) % 5 - 2) * 0.0016,
          ((i * 17) % 5 - 2) * 0.0016,
          ((i * 43) % 5 - 2) * 0.0016
        ),
      });
    }
  }

  private samplePath(points: Vector3[], t01: number): { pos: Vector3; tangent: Vector3 } {
    const t = Math.max(0, Math.min(1, t01));
    const idxF = t * (points.length - 1);
    const i0 = Math.floor(idxF);
    const i1 = Math.min(points.length - 1, i0 + 1);
    const frac = idxF - i0;
    const pos = Vector3.Lerp(points[i0], points[i1], frac);
    const prev = points[Math.max(0, i0 - 1)];
    const next = points[Math.min(points.length - 1, i1 + 1)];
    const tangent = next.subtract(prev).normalize();
    return { pos, tangent };
  }

  update(state: PhysiologyState, dt: number): void {
    this.animTime += dt;
    const meal = MEAL_PRESETS[state.mealId];

    // --- 1. Update Bolus/Chyme position & color ---
    const hex = meal.bolusColorHex.replace('#', '');
    const br = parseInt(hex.slice(0, 2), 16) / 255;
    const bg = parseInt(hex.slice(2, 4), 16) / 255;
    const bb = parseInt(hex.slice(4, 6), 16) / 255;

    // Shift bolus tint slightly toward green-amber after bile emulsification, darker in colon
    let cr = br, cg = bg, cb = bb;
    if (state.activeSegment === 'duodenum' || state.activeSegment === 'smallIntestine') {
      const bileMix = state.hormones.bileRelease * 0.45;
      cr = br * (1 - bileMix) + 0.35 * bileMix;
      cg = bg * (1 - bileMix) + 0.82 * bileMix;
      cb = bb * (1 - bileMix) + 0.32 * bileMix;
    } else if (state.activeSegment === 'largeIntestine') {
      cr = br * 0.65;
      cg = bg * 0.58;
      cb = bb * 0.42;
    }
    this.bolusMat.diffuseColor.set(cr, cg, cb);
    this.bolusMat.emissiveColor.set(cr * 0.85, cg * 0.85, cb * 0.85);

    const pts = this.rig.transitPoints;
    this.bolusOrbs.forEach((orb, idx) => {
      const t = Math.max(0, state.bolusSplineT - idx * 0.011);
      const { pos } = this.samplePath(pts, t);
      orb.position.copyFrom(pos);
      const pulse = 1 + 0.14 * Math.sin(this.animTime * 6 - idx * 1.1);
      orb.scaling.setAll(pulse);
    });

    // --- 2. Update Peristalsis Wave Rings ---
    const up = Vector3.Up();
    this.waveMat.alpha = 0.25 + 0.48 * state.peristalsisIntensity;
    this.waveRings.forEach((ring, idx) => {
      const waveCycle = ((this.animTime * 0.75 + idx / this.waveRings.length) % 1);
      const t = Math.max(0.01, Math.min(0.99, state.bolusSplineT - 0.045 + waveCycle * 0.07));
      const { pos, tangent } = this.samplePath(pts, t);
      ring.position.copyFrom(pos);

      // Align torus Y-axis with local spline tangent
      if (tangent.lengthSquared() > 1e-5) {
        const dot = Vector3.Dot(up, tangent);
        if (Math.abs(dot) < 0.999) {
          const axis = Vector3.Cross(up, tangent).normalize();
          const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
          ring.rotationQuaternion = null;
          ring.rotation.set(0, 0, 0);
          ring.rotate(axis, angle);
        }
      }
      // Contracting ring pulse
      const contract = 0.72 + 0.48 * Math.sin(waveCycle * Math.PI);
      ring.scaling.set(contract, 1, contract);
    });

    // --- 3. Update Gallbladder contraction & Stomach chyme ---
    this.rig.setGallbladderContraction(state.hormones.gallbladderContraction);
    this.rig.setStomachChymeLevel(state.stomachFillLevel, meal.bolusColorHex);

    // --- 4. Update Gastrin / HCl Particles ---
    const hclLevel = Math.max(state.hormones.gastrin, state.hormones.hcl);
    this.hclMat.alpha = hclLevel;
    const stomachCenter = this.rig.stomachCenterLocal;
    for (const p of this.hclParticles) {
      const active = hclLevel > 0.08;
      p.mesh.isVisible = active;
      if (!active) continue;
      const u = (p.phase + this.animTime * p.speed) % 1;
      const swirlAngle = u * Math.PI * 2;
      p.mesh.position.set(
        stomachCenter.x + p.offset.x + Math.cos(swirlAngle) * 0.012,
        stomachCenter.y + p.offset.y + Math.sin(u * Math.PI) * 0.016 - 0.008,
        stomachCenter.z + p.offset.z + Math.sin(swirlAngle) * 0.008
      );
      const sc = (0.55 + 0.75 * hclLevel) * Math.sin(u * Math.PI);
      p.mesh.scaling.setAll(Math.max(0.05, sc));
    }

    // --- 5. Update CCK / Bile Particles (Gallbladder -> Common Bile Duct -> Duodenum) ---
    const bileLevel = state.hormones.bileRelease;
    const bilePath = this.rig.bileDuctPath;
    for (const p of this.bileParticles) {
      const active = bileLevel > 0.06;
      p.mesh.isVisible = active;
      if (!active) continue;
      const u = (p.phase + this.animTime * p.speed) % 1;
      const { pos } = this.samplePath(bilePath, u);
      p.mesh.position.copyFrom(pos).addInPlace(p.offset);
      const sc = (0.6 + 0.85 * bileLevel) * (0.4 + 0.6 * Math.sin(u * Math.PI));
      p.mesh.scaling.setAll(Math.max(0.05, sc));
    }

    // --- 6. Update Secretin / HCO3- Particles (Pancreas -> Duodenum) ---
    const secLevel = state.hormones.bicarbonate;
    const pancPath = this.rig.pancreaticDuctPath;
    for (const p of this.secretinParticles) {
      const active = secLevel > 0.06;
      p.mesh.isVisible = active;
      if (!active) continue;
      const u = (p.phase + this.animTime * p.speed) % 1;
      const { pos } = this.samplePath(pancPath, u);
      p.mesh.position.copyFrom(pos).addInPlace(p.offset);
      const sc = (0.55 + 0.8 * secLevel) * (0.4 + 0.6 * Math.sin(u * Math.PI));
      p.mesh.scaling.setAll(Math.max(0.05, sc));
    }
  }
}
