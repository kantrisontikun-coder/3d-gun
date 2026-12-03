import {
  Camera,
  Color3,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import type { WeaponId } from '../types';

interface BuiltWeaponModel {
  root: TransformNode;
  pivot: TransformNode;
  muzzleNode: TransformNode;
  ejectionPortNode: TransformNode;
  slideOrPumpNode: TransformNode | null;
  slideBaseZ: number;
  muzzleFlashRoot: TransformNode;
  isPumpAction: boolean;
}

interface ActiveShell {
  mesh: Mesh;
  vel: Vector3;
  rotVel: Vector3;
  age: number;
  maxAge: number;
}

/**
 * Procedural PBR 3D Weapon Rig supporting all 6 firearms with distinct silhouettes,
 * camera-relative aiming in Aim mode, muzzle flash, recoil, slide/pump animation,
 * and spinning 3D shell casing ejection. All meshes are strictly isPickable = false.
 */
export class WeaponRigController {
  private readonly scene: Scene;
  private readonly containerRoot: TransformNode;
  private readonly shellsRoot: TransformNode;

  // Shared PBR materials (never disposed when swapping weapons)
  private readonly matGunmetal: PBRMaterial;
  private readonly matPolymer: PBRMaterial;
  private readonly matSteelBrushed: PBRMaterial;
  private readonly matWood: PBRMaterial;
  private readonly matBrass: PBRMaterial;
  private readonly matShotgunHull: PBRMaterial;
  private readonly matLens: PBRMaterial;
  private readonly matRedDot: StandardMaterial;
  private readonly matWhiteSight: StandardMaterial;
  private readonly matMuzzleFlash: StandardMaterial;

  private currentWeaponId: WeaponId = 'glock19_fmj';
  private model: BuiltWeaponModel | null = null;
  private visible = false;

  // Recoil & slide/pump & flash animation state
  private recoilAmount = 0;
  private slideAmount = 0;
  private pumpTimer = -1;
  private flashTimer = 0;
  private aimWorldTarget: Vector3 | null = null;
  private aimHoldTimer = 0;
  private readonly shells: ActiveShell[] = [];

  constructor(scene: Scene) {
    this.scene = scene;
    this.containerRoot = new TransformNode('weapon_rig_container', scene);
    this.shellsRoot = new TransformNode('weapon_shells_root', scene);

    this.matGunmetal = new PBRMaterial('mat_wpn_gunmetal', scene);
    this.matGunmetal.albedoColor = new Color3(0.24, 0.27, 0.32);
    this.matGunmetal.metallic = 0.82;
    this.matGunmetal.roughness = 0.32;

    this.matPolymer = new PBRMaterial('mat_wpn_polymer', scene);
    this.matPolymer.albedoColor = new Color3(0.16, 0.18, 0.21);
    this.matPolymer.metallic = 0.1;
    this.matPolymer.roughness = 0.62;

    this.matSteelBrushed = new PBRMaterial('mat_wpn_steel_brushed', scene);
    this.matSteelBrushed.albedoColor = new Color3(0.56, 0.59, 0.63);
    this.matSteelBrushed.metallic = 0.92;
    this.matSteelBrushed.roughness = 0.26;

    this.matWood = new PBRMaterial('mat_wpn_wood', scene);
    this.matWood.albedoColor = new Color3(0.38, 0.21, 0.12);
    this.matWood.metallic = 0.04;
    this.matWood.roughness = 0.56;

    this.matBrass = new PBRMaterial('mat_wpn_brass', scene);
    this.matBrass.albedoColor = new Color3(0.92, 0.74, 0.28);
    this.matBrass.metallic = 0.92;
    this.matBrass.roughness = 0.22;

    this.matShotgunHull = new PBRMaterial('mat_wpn_shotgun_hull', scene);
    this.matShotgunHull.albedoColor = new Color3(0.76, 0.14, 0.16);
    this.matShotgunHull.metallic = 0.1;
    this.matShotgunHull.roughness = 0.42;

    this.matLens = new PBRMaterial('mat_wpn_lens', scene);
    this.matLens.albedoColor = new Color3(0.08, 0.22, 0.32);
    this.matLens.metallic = 0.2;
    this.matLens.roughness = 0.08;
    this.matLens.clearCoat.isEnabled = true;

    this.matRedDot = new StandardMaterial('mat_wpn_reddot', scene);
    this.matRedDot.emissiveColor = new Color3(1.0, 0.16, 0.18);
    this.matRedDot.disableLighting = true;

    this.matWhiteSight = new StandardMaterial('mat_wpn_sight', scene);
    this.matWhiteSight.emissiveColor = new Color3(0.92, 0.96, 1.0);
    this.matWhiteSight.disableLighting = true;

    this.matMuzzleFlash = new StandardMaterial('mat_wpn_muzzle_flash', scene);
    this.matMuzzleFlash.emissiveColor = new Color3(1.0, 0.78, 0.28);
    this.matMuzzleFlash.diffuseColor = new Color3(1.0, 0.85, 0.4);
    this.matMuzzleFlash.alpha = 0.88;
    this.matMuzzleFlash.backFaceCulling = false;
    this.matMuzzleFlash.disableLighting = true;

    this.setWeapon('glock19_fmj');
    this.setVisible(false);
  }

  private addBox(
    name: string,
    w: number,
    h: number,
    d: number,
    pos: Vector3,
    mat: PBRMaterial | StandardMaterial,
    parent: TransformNode,
    rot?: Vector3
  ): Mesh {
    const m = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, this.scene);
    m.position.copyFrom(pos);
    if (rot) m.rotation.copyFrom(rot);
    m.material = mat;
    m.parent = parent;
    m.isPickable = false;
    return m;
  }

  private addCyl(
    name: string,
    diam: number,
    len: number,
    pos: Vector3,
    mat: PBRMaterial | StandardMaterial,
    parent: TransformNode,
    rotX = Math.PI / 2
  ): Mesh {
    const m = MeshBuilder.CreateCylinder(
      name,
      { diameter: diam, height: len, tessellation: 14 },
      this.scene
    );
    m.position.copyFrom(pos);
    m.rotation.x = rotX;
    m.material = mat;
    m.parent = parent;
    m.isPickable = false;
    return m;
  }

  private buildMuzzleFlash(parent: TransformNode): TransformNode {
    const flashRoot = new TransformNode('wpn_muzzle_flash', this.scene);
    flashRoot.parent = parent;

    const core = MeshBuilder.CreateCylinder(
      'wpn_flash_core',
      { diameterTop: 0.004, diameterBottom: 0.036, height: 0.09, tessellation: 8 },
      this.scene
    );
    core.rotation.x = Math.PI / 2;
    core.position.z = 0.048;
    core.material = this.matMuzzleFlash;
    core.parent = flashRoot;
    core.isPickable = false;

    for (let i = 0; i < 3; i++) {
      const fin = MeshBuilder.CreateBox(
        `wpn_flash_fin_${i}`,
        { width: 0.075, height: 0.008, depth: 0.03 },
        this.scene
      );
      fin.rotation.z = (i * Math.PI) / 3;
      fin.position.z = 0.025;
      fin.material = this.matMuzzleFlash;
      fin.parent = flashRoot;
      fin.isPickable = false;
    }

    flashRoot.setEnabled(false);
    return flashRoot;
  }

  private buildWeaponGeometry(weaponId: WeaponId): BuiltWeaponModel {
    const root = new TransformNode(`wpn_root_${weaponId}`, this.scene);
    root.parent = this.containerRoot;

    const pivot = new TransformNode(`wpn_pivot_${weaponId}`, this.scene);
    pivot.parent = root;

    const muzzleNode = new TransformNode(`wpn_muzzle_${weaponId}`, this.scene);
    muzzleNode.parent = pivot;

    const ejectionPortNode = new TransformNode(`wpn_eject_${weaponId}`, this.scene);
    ejectionPortNode.parent = pivot;

    let slideOrPumpNode: TransformNode | null = null;
    let slideBaseZ = 0;
    let isPumpAction = false;

    if (weaponId === 'glock19_fmj' || weaponId === 'glock19_jhp') {
      // GLOCK 19: Boxy matte slide, polymer frame, trigger guard, 3-dot iron sights
      const isJhp = weaponId === 'glock19_jhp';
      const slide = new TransformNode('g19_slide', this.scene);
      slide.parent = pivot;
      this.addBox('g19_slide_body', 0.027, 0.024, 0.174, new Vector3(0, 0.024, 0.022), this.matGunmetal, slide);
      // Front & rear sights
      this.addBox('g19_sight_f', 0.005, 0.005, 0.006, new Vector3(0, 0.038, 0.102), this.matWhiteSight, slide);
      this.addBox('g19_sight_rl', 0.005, 0.005, 0.006, new Vector3(-0.007, 0.038, -0.056), this.matWhiteSight, slide);
      this.addBox('g19_sight_rr', 0.005, 0.005, 0.006, new Vector3(0.007, 0.038, -0.056), this.matWhiteSight, slide);
      slideOrPumpNode = slide;

      // Barrel peeking slightly
      this.addCyl('g19_barrel', 0.013, 0.095, new Vector3(0, 0.024, 0.068), this.matGunmetal, pivot);
      // Polymer lower frame & rail
      this.addBox('g19_frame', 0.025, 0.016, 0.158, new Vector3(0, 0.005, 0.016), this.matPolymer, pivot);
      // Angled ergonomic grip
      this.addBox('g19_grip', 0.026, 0.096, 0.044, new Vector3(0, -0.042, -0.034), this.matPolymer, pivot, new Vector3(0.28, 0, 0));
      // Magazine baseplate (brass accent for JHP vs matte black for FMJ)
      this.addBox(
        'g19_mag_base',
        0.025,
        0.010,
        0.042,
        new Vector3(0, -0.090, -0.047),
        isJhp ? this.matBrass : this.matGunmetal,
        pivot,
        new Vector3(0.28, 0, 0)
      );
      // Trigger guard & trigger
      this.addBox('g19_guard_b', 0.012, 0.005, 0.044, new Vector3(0, -0.022, 0.014), this.matPolymer, pivot);
      this.addBox('g19_guard_f', 0.012, 0.024, 0.005, new Vector3(0, -0.010, 0.036), this.matPolymer, pivot);
      this.addBox('g19_trigger', 0.005, 0.018, 0.006, new Vector3(0, -0.010, 0.012), this.matGunmetal, pivot, new Vector3(-0.35, 0, 0));

      muzzleNode.position.set(0, 0.024, 0.118);
      ejectionPortNode.position.set(0.016, 0.028, 0.015);
    } else if (weaponId === 'colt_m1911') {
      // COLT M1911 (.45 ACP): Rounded brushed steel slide, exposed hammer, walnut grip panels
      const slide = new TransformNode('m1911_slide', this.scene);
      slide.parent = pivot;
      this.addBox('m1911_slide_low', 0.026, 0.016, 0.198, new Vector3(0, 0.020, 0.030), this.matSteelBrushed, slide);
      this.addCyl('m1911_slide_top', 0.025, 0.198, new Vector3(0, 0.028, 0.030), this.matSteelBrushed, slide);
      this.addBox('m1911_sight_f', 0.004, 0.005, 0.007, new Vector3(0, 0.042, 0.122), this.matGunmetal, slide);
      slideOrPumpNode = slide;

      // Barrel & exposed hammer
      this.addCyl('m1911_barrel', 0.015, 0.11, new Vector3(0, 0.024, 0.080), this.matGunmetal, pivot);
      this.addBox('m1911_hammer', 0.007, 0.016, 0.014, new Vector3(0, 0.024, -0.075), this.matGunmetal, pivot, new Vector3(-0.5, 0, 0));
      // Frame & beavertail
      this.addBox('m1911_frame', 0.024, 0.015, 0.162, new Vector3(0, 0.005, 0.010), this.matSteelBrushed, pivot);
      this.addBox('m1911_beaver', 0.018, 0.008, 0.028, new Vector3(0, 0.010, -0.075), this.matSteelBrushed, pivot);
      // Grip core + left/right walnut wood panels
      this.addBox('m1911_grip_core', 0.022, 0.098, 0.042, new Vector3(0, -0.044, -0.038), this.matSteelBrushed, pivot, new Vector3(0.24, 0, 0));
      this.addBox('m1911_wood_l', 0.005, 0.082, 0.036, new Vector3(-0.012, -0.044, -0.038), this.matWood, pivot, new Vector3(0.24, 0, 0));
      this.addBox('m1911_wood_r', 0.005, 0.082, 0.036, new Vector3(0.012, -0.044, -0.038), this.matWood, pivot, new Vector3(0.24, 0, 0));
      // Trigger guard
      this.addBox('m1911_guard_b', 0.011, 0.004, 0.044, new Vector3(0, -0.020, 0.012), this.matSteelBrushed, pivot);
      this.addBox('m1911_guard_f', 0.011, 0.022, 0.005, new Vector3(0, -0.009, 0.034), this.matSteelBrushed, pivot);

      muzzleNode.position.set(0, 0.024, 0.138);
      ejectionPortNode.position.set(0.015, 0.028, 0.022);
    } else if (weaponId === 'm4a1_556') {
      // M4A1 (5.56 NATO): Quad-rail handguard, curved mag, telescoping stock, Red Dot sight
      // Upper & lower receiver
      this.addBox('m4_receiver', 0.034, 0.048, 0.170, new Vector3(0, 0.018, 0.005), this.matGunmetal, pivot);
      // Bolt carrier visual for blowback
      const bolt = new TransformNode('m4_bolt', this.scene);
      bolt.parent = pivot;
      this.addBox('m4_bolt_plate', 0.006, 0.016, 0.055, new Vector3(0.017, 0.026, 0.024), this.matSteelBrushed, bolt);
      slideOrPumpNode = bolt;

      // Quad-rail handguard + ribs
      this.addBox('m4_handguard', 0.036, 0.038, 0.175, new Vector3(0, 0.022, 0.178), this.matPolymer, pivot);
      this.addBox('m4_top_rail', 0.018, 0.006, 0.335, new Vector3(0, 0.044, 0.095), this.matGunmetal, pivot);
      // Barrel + Front Sight Post + A2 Flash Hider
      this.addCyl('m4_barrel', 0.014, 0.165, new Vector3(0, 0.022, 0.320), this.matGunmetal, pivot);
      this.addBox('m4_fsb', 0.010, 0.036, 0.020, new Vector3(0, 0.044, 0.285), this.matGunmetal, pivot);
      this.addCyl('m4_flash_hider', 0.018, 0.036, new Vector3(0, 0.022, 0.408), this.matGunmetal, pivot);
      // Curved STANAG magazine
      this.addBox('m4_mag_upper', 0.022, 0.068, 0.048, new Vector3(0, -0.038, 0.050), this.matGunmetal, pivot, new Vector3(-0.08, 0, 0));
      this.addBox('m4_mag_lower', 0.022, 0.068, 0.048, new Vector3(0, -0.098, 0.062), this.matGunmetal, pivot, new Vector3(-0.24, 0, 0));
      // Pistol grip
      this.addBox('m4_grip', 0.026, 0.088, 0.036, new Vector3(0, -0.044, -0.054), this.matPolymer, pivot, new Vector3(0.32, 0, 0));
      // Buffer tube & Telescoping stock
      this.addCyl('m4_buffer', 0.024, 0.145, new Vector3(0, 0.022, -0.150), this.matGunmetal, pivot);
      this.addBox('m4_stock', 0.034, 0.088, 0.118, new Vector3(0, -0.002, -0.205), this.matPolymer, pivot);
      // Red Dot Optic
      this.addBox('m4_optic_mount', 0.022, 0.016, 0.042, new Vector3(0, 0.055, 0.025), this.matGunmetal, pivot);
      this.addCyl('m4_optic_tube', 0.030, 0.082, new Vector3(0, 0.072, 0.025), this.matGunmetal, pivot);
      this.addCyl('m4_optic_lens', 0.022, 0.004, new Vector3(0, 0.072, -0.015), this.matLens, pivot);
      this.addBox('m4_reddot', 0.004, 0.004, 0.004, new Vector3(0, 0.072, -0.013), this.matRedDot, pivot);

      muzzleNode.position.set(0, 0.022, 0.432);
      ejectionPortNode.position.set(0.022, 0.026, 0.028);
    } else if (weaponId === 'm24_762') {
      // M24 SNIPER (7.62 NATO): Long heavy barrel, tactical rifle stock, scope, folded bipod
      this.addBox('m24_stock_fore', 0.036, 0.036, 0.290, new Vector3(0, 0.004, 0.120), this.matPolymer, pivot);
      this.addBox('m24_stock_butt', 0.034, 0.076, 0.215, new Vector3(0, -0.014, -0.155), this.matPolymer, pivot);
      this.addBox('m24_cheek', 0.036, 0.018, 0.105, new Vector3(0, 0.024, -0.145), this.matGunmetal, pivot);
      this.addBox('m24_grip_neck', 0.028, 0.055, 0.042, new Vector3(0, -0.026, -0.042), this.matPolymer, pivot, new Vector3(0.45, 0, 0));
      // Receiver & Long fluted barrel
      this.addCyl('m24_receiver', 0.028, 0.155, new Vector3(0, 0.028, 0.035), this.matGunmetal, pivot);
      this.addCyl('m24_barrel', 0.017, 0.410, new Vector3(0, 0.028, 0.315), this.matGunmetal, pivot);
      this.addCyl('m24_muzzle_brake', 0.022, 0.038, new Vector3(0, 0.028, 0.530), this.matGunmetal, pivot);
      // Bolt handle (slides back slightly on cycle)
      const bolt = new TransformNode('m24_bolt', this.scene);
      bolt.parent = pivot;
      this.addBox('m24_bolt_stem', 0.028, 0.007, 0.007, new Vector3(0.022, 0.026, -0.010), this.matSteelBrushed, bolt);
      const boltKnob = MeshBuilder.CreateSphere('m24_bolt_knob', { diameter: 0.016, segments: 10 }, this.scene);
      boltKnob.position.set(0.038, 0.024, -0.010);
      boltKnob.material = this.matGunmetal;
      boltKnob.parent = bolt;
      boltKnob.isPickable = false;
      slideOrPumpNode = bolt;

      // High-magnification Scope + rings
      this.addBox('m24_ring1', 0.022, 0.028, 0.014, new Vector3(0, 0.050, 0.005), this.matGunmetal, pivot);
      this.addBox('m24_ring2', 0.022, 0.028, 0.014, new Vector3(0, 0.050, 0.095), this.matGunmetal, pivot);
      this.addCyl('m24_scope_mid', 0.024, 0.165, new Vector3(0, 0.068, 0.052), this.matGunmetal, pivot);
      this.addCyl('m24_scope_obj', 0.038, 0.088, new Vector3(0, 0.068, 0.165), this.matGunmetal, pivot);
      this.addCyl('m24_scope_eye', 0.032, 0.058, new Vector3(0, 0.068, -0.055), this.matGunmetal, pivot);
      this.addCyl('m24_scope_lens', 0.026, 0.004, new Vector3(0, 0.068, -0.084), this.matLens, pivot);
      // Folded Bipod legs under forend
      this.addBox('m24_bipod_mount', 0.028, 0.016, 0.024, new Vector3(0, -0.018, 0.235), this.matGunmetal, pivot);
      this.addCyl('m24_bipod_l', 0.009, 0.145, new Vector3(-0.018, -0.024, 0.310), this.matGunmetal, pivot);
      this.addCyl('m24_bipod_r', 0.009, 0.145, new Vector3(0.018, -0.024, 0.310), this.matGunmetal, pivot);

      muzzleNode.position.set(0, 0.028, 0.556);
      ejectionPortNode.position.set(0.020, 0.030, 0.030);
    } else {
      // REMINGTON 870 (12-GAUGE): Shotgun barrel + under-barrel mag tube, ribbed pump forend, wood stock
      isPumpAction = true;
      this.addBox('r870_receiver', 0.034, 0.048, 0.165, new Vector3(0, 0.016, 0.008), this.matGunmetal, pivot);
      // Long 12-gauge barrel + under-barrel tubular magazine + bead sight
      this.addCyl('r870_barrel', 0.021, 0.405, new Vector3(0, 0.028, 0.290), this.matGunmetal, pivot);
      this.addCyl('r870_mag_tube', 0.019, 0.320, new Vector3(0, 0.004, 0.248), this.matGunmetal, pivot);
      const bead = MeshBuilder.CreateSphere('r870_bead', { diameter: 0.006, segments: 8 }, this.scene);
      bead.position.set(0, 0.041, 0.482);
      bead.material = this.matBrass;
      bead.parent = pivot;
      bead.isPickable = false;

      // Ribbed Pump Forend (animates pump cycle after firing!)
      const pump = new TransformNode('r870_pump', this.scene);
      pump.parent = pivot;
      this.addCyl('r870_forend', 0.034, 0.145, new Vector3(0, 0.004, 0.245), this.matWood, pump);
      slideOrPumpNode = pump;
      slideBaseZ = 0;

      // Classic wooden stock & grip neck
      this.addBox('r870_neck', 0.028, 0.038, 0.078, new Vector3(0, -0.006, -0.095), this.matWood, pivot, new Vector3(0.32, 0, 0));
      this.addBox('r870_buttstock', 0.034, 0.088, 0.185, new Vector3(0, -0.024, -0.205), this.matWood, pivot, new Vector3(0.08, 0, 0));
      this.addBox('r870_buttpad', 0.035, 0.090, 0.014, new Vector3(0, -0.030, -0.300), this.matPolymer, pivot, new Vector3(0.08, 0, 0));

      muzzleNode.position.set(0, 0.028, 0.498);
      ejectionPortNode.position.set(0.020, 0.024, 0.035);
    }

    const muzzleFlashRoot = this.buildMuzzleFlash(muzzleNode);

    // Slight scale adjustment so pistols & rifles look crisp and well-proportioned near camera
    const scale = weaponId === 'glock19_fmj' || weaponId === 'glock19_jhp' || weaponId === 'colt_m1911' ? 0.92 : 0.62;
    root.scaling.setAll(scale);

    return {
      root,
      pivot,
      muzzleNode,
      ejectionPortNode,
      slideOrPumpNode,
      slideBaseZ,
      muzzleFlashRoot,
      isPumpAction,
    };
  }

  setWeapon(weaponId: WeaponId): void {
    this.currentWeaponId = weaponId;
    if (this.model) {
      // Dispose meshes/nodes only (keep shared PBR materials intact!)
      this.model.root.dispose(false, false);
      this.model = null;
    }
    this.model = this.buildWeaponGeometry(weaponId);
    this.model.root.setEnabled(this.visible);
    this.recoilAmount = 0;
    this.slideAmount = 0;
    this.pumpTimer = -1;
    this.flashTimer = 0;
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    if (this.model) {
      this.model.root.setEnabled(visible);
    }
  }

  isVisible(): boolean {
    return this.visible;
  }

  /** Returns the world position of the active 3D weapon's barrel muzzle */
  getMuzzleWorldPosition(camera: Camera): Vector3 {
    if (this.model && this.visible) {
      this.model.root.computeWorldMatrix(true);
      this.model.muzzleNode.computeWorldMatrix(true);
      return this.model.muzzleNode.getAbsolutePosition().clone();
    }
    // Fallback slight foreground offset if fired while weapon hidden
    const fwd = camera.getForwardRay(1).direction.normalize();
    return camera.position.add(fwd.scale(0.5));
  }

  /** Trigger recoil, muzzle flash, slide/pump cycle, and 3D brass shell ejection */
  triggerFire(targetWorldPoint: Vector3, slowMoFactor = 1): void {
    this.aimWorldTarget = targetWorldPoint.clone();
    this.aimHoldTimer = 2.6;

    const isHeavy =
      this.currentWeaponId === 'm24_762' || this.currentWeaponId === 'remington_870';
    this.recoilAmount = isHeavy ? 1.0 : this.currentWeaponId === 'm4a1_556' ? 0.78 : 0.65;
    this.slideAmount = 1.0;
    this.flashTimer = 0.16 * Math.max(1, slowMoFactor * 0.45);
    if (this.model?.isPumpAction) {
      this.pumpTimer = 0;
    }

    if (this.model && this.visible) {
      this.model.muzzleFlashRoot.setEnabled(true);
      this.model.muzzleFlashRoot.rotation.z = Math.random() * Math.PI * 2;
      this.spawnEjectedShell();
    }
  }

  private spawnEjectedShell(): void {
    if (!this.model) return;
    this.model.ejectionPortNode.computeWorldMatrix(true);
    const origin = this.model.ejectionPortNode.getAbsolutePosition().clone();

    const isShotgun = this.currentWeaponId === 'remington_870';
    const isRifle = this.currentWeaponId === 'm4a1_556' || this.currentWeaponId === 'm24_762';

    const shell = MeshBuilder.CreateCylinder(
      `shell_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      {
        diameter: isShotgun ? 0.018 : isRifle ? 0.011 : 0.010,
        height: isShotgun ? 0.056 : isRifle ? 0.044 : 0.022,
        tessellation: 10,
      },
      this.scene
    );
    shell.material = isShotgun ? this.matShotgunHull : this.matBrass;
    shell.position.copyFrom(origin);
    shell.parent = this.shellsRoot;
    shell.isPickable = false;

    // Eject out the right-upward side of the weapon
    const worldMat = this.model.pivot.getWorldMatrix();
    const rightDir = Vector3.TransformNormal(Vector3.Right(), worldMat).normalize();
    const upDir = Vector3.TransformNormal(Vector3.Up(), worldMat).normalize();
    const backDir = Vector3.TransformNormal(Vector3.Backward(), worldMat).normalize();

    const vel = rightDir
      .scale(0.85 + Math.random() * 0.35)
      .add(upDir.scale(0.65 + Math.random() * 0.25))
      .add(backDir.scale(0.22 + Math.random() * 0.15));

    this.shells.push({
      mesh: shell,
      vel,
      rotVel: new Vector3(12 + Math.random() * 8, 8 + Math.random() * 6, 10 + Math.random() * 6),
      age: 0,
      maxAge: 1.5,
    });
  }

  clearShells(): void {
    for (const s of this.shells) {
      s.mesh.dispose(false, false);
    }
    this.shells.length = 0;
  }

  /**
   * Updates camera-relative floating placement, aim orientation, recoil recovery,
   * slide/pump animation, muzzle flash, and ejected shell trajectories.
   */
  update(camera: Camera, dt: number, fallbackTarget: Vector3): void {
    // Update ejected shells regardless of weapon visibility
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.age += dt;
      s.vel.y -= 4.2 * dt; // Gravity
      s.mesh.position.addInPlace(s.vel.scale(dt));
      s.mesh.rotation.addInPlace(s.rotVel.scale(dt));
      if (s.age >= s.maxAge || s.mesh.position.y < -0.1) {
        s.mesh.dispose(false, false);
        this.shells.splice(i, 1);
      }
    }

    if (!this.model || !this.visible) return;

    // Anchor gun in camera-relative lower-right foreground using exact frustum bounds
    // so every firearm frames cleanly inside both narrow portrait mobile & widescreen desktop!
    const fwd = camera.getForwardRay(1).direction.normalize();
    const right = Vector3.Cross(Vector3.Up(), fwd).normalize();
    const up = Vector3.Cross(fwd, right).normalize();

    const engine = this.scene.getEngine();
    const renderW = Math.max(1, engine.getRenderWidth());
    const renderH = Math.max(1, engine.getRenderHeight());
    const aspect = renderW / renderH;
    const isPortrait = aspect < 0.85;

    const isLongGun =
      this.currentWeaponId === 'm4a1_556' ||
      this.currentWeaponId === 'm24_762' ||
      this.currentWeaponId === 'remington_870';

    const distFwd = isLongGun ? (isPortrait ? 0.78 : 0.68) : isPortrait ? 0.56 : 0.52;
    const halfH = distFwd * Math.tan(camera.fov * 0.5);
    const halfW = halfH * aspect;

    const offsetRight = halfW * (isPortrait ? (isLongGun ? 0.42 : 0.48) : 0.52);
    const offsetDown = -halfH * (isPortrait ? 0.48 : 0.46);

    const anchorPos = camera.position
      .add(fwd.scale(distFwd))
      .add(right.scale(offsetRight))
      .add(up.scale(offsetDown));

    this.model.root.position.copyFrom(anchorPos);

    if (this.aimHoldTimer > 0) {
      this.aimHoldTimer = Math.max(0, this.aimHoldTimer - dt);
    } else {
      this.aimWorldTarget = null;
    }

    const lookTarget = this.aimWorldTarget ?? fallbackTarget;
    this.model.root.lookAt(lookTarget);

    // Recoil kickback + muzzle climb recovery
    if (this.recoilAmount > 0.001) {
      this.recoilAmount = Math.max(0, this.recoilAmount - dt * 4.8);
    } else {
      this.recoilAmount = 0;
    }
    this.model.pivot.position.z = -0.055 * this.recoilAmount;
    this.model.pivot.rotation.x = -0.22 * this.recoilAmount; // Pitch muzzle upward

    // Slide blowback or Shotgun pump cycle
    if (this.model.slideOrPumpNode) {
      if (this.model.isPumpAction) {
        if (this.pumpTimer >= 0) {
          this.pumpTimer += dt;
          if (this.pumpTimer < 0.35) {
            this.model.slideOrPumpNode.position.z = this.model.slideBaseZ;
          } else if (this.pumpTimer < 0.65) {
            const p = Math.sin(((this.pumpTimer - 0.35) / 0.3) * Math.PI);
            this.model.slideOrPumpNode.position.z = this.model.slideBaseZ - 0.085 * p;
          } else {
            this.model.slideOrPumpNode.position.z = this.model.slideBaseZ;
            this.pumpTimer = -1;
          }
        }
      } else {
        if (this.slideAmount > 0.001) {
          this.slideAmount = Math.max(0, this.slideAmount - dt * 6.5);
        } else {
          this.slideAmount = 0;
        }
        this.model.slideOrPumpNode.position.z = this.model.slideBaseZ - 0.042 * this.slideAmount;
      }
    }

    // Muzzle flash fade
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      const s = 0.6 + 0.65 * (this.flashTimer / 0.16);
      this.model.muzzleFlashRoot.scaling.setAll(s);
      if (this.flashTimer <= 0) {
        this.model.muzzleFlashRoot.setEnabled(false);
      }
    }
  }
}
