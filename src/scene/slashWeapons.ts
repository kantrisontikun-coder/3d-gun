import {
  Color3, DynamicTexture, Mesh, MeshBuilder, PBRMaterial, Scene, StandardMaterial, TransformNode, Vector3,
} from '@babylonjs/core';

export type SlashWeaponId = 'box_cutter' | 'chef_knife' | 'machete' | 'meat_cleaver' | 'katana' | 'hatchet';
export type SlashWoundClass = 'incised' | 'mixed' | 'chop';

export interface SlashWeaponPreset {
  readonly id: SlashWeaponId;
  readonly name: string;
  readonly shortName: string;
  readonly nameTh: string;
  readonly shortNameTh: string;
  readonly summaryTh: string;
  readonly woundClass: SlashWoundClass;
  readonly bladeLengthCm: number;
  readonly bladeWidthCm: number;
  readonly spineThicknessCm: number;
  readonly sharpness: number;
  readonly massKg: number;
  readonly tipWeightFactor: number;
  readonly maxBaseCutDepthCm: number;
  readonly maxContactLengthCm: number;
  readonly marginAbrasion: number;
  readonly curveAmount: number;
  readonly isAxeHead: boolean;
  readonly hasGuard: boolean;
  readonly handleLengthCm: number;
}

export const SLASH_WEAPONS: Record<SlashWeaponId, SlashWeaponPreset> = {
  box_cutter: {
    id: 'box_cutter', name: 'Utility Box Cutter', shortName: 'Box Cutter',
    nameTh: 'มีดคัตเตอร์ (Box Cutter)', shortNameTh: 'คัตเตอร์',
    summaryTh: 'ใบมีดบางคมจัด สร้างแผลเฉือนผิวหนังขอบเรียบความลึกตื้น (≤2.2 ซม.)',
    woundClass: 'incised',
    bladeLengthCm: 5.5, bladeWidthCm: 1.6, spineThicknessCm: 0.06, sharpness: 1.0, massKg: 0.08,
    tipWeightFactor: 0.8, maxBaseCutDepthCm: 1.5, maxContactLengthCm: 22, marginAbrasion: 0.05,
    curveAmount: 0, isAxeHead: false, hasGuard: false, handleLengthCm: 8.5,
  },
  chef_knife: {
    id: 'chef_knife', name: "8\" Chef's Knife", shortName: 'Chef Knife',
    nameTh: 'มีดทำครัว 8 นิ้ว (Chef Knife)', shortNameTh: 'มีดทำครัว',
    summaryTh: 'ใบมีดคมยาว สร้างแผลฟันเฉือนขอบเรียบความลึกปานกลางถึงลึก',
    woundClass: 'incised',
    bladeLengthCm: 20.0, bladeWidthCm: 4.5, spineThicknessCm: 0.25, sharpness: 0.94, massKg: 0.25,
    tipWeightFactor: 1.0, maxBaseCutDepthCm: 4.5, maxContactLengthCm: 25, marginAbrasion: 0.12,
    curveAmount: 0.08, isAxeHead: false, hasGuard: false, handleLengthCm: 12.0,
  },
  machete: {
    id: 'machete', name: 'Heavy Bush Machete', shortName: 'Machete',
    nameTh: 'มีดพร้า / มาเชเต้ (Machete)', shortNameTh: 'มีดพร้า',
    summaryTh: 'ใบมีดยาวน้ำหนักปลายสูง สร้างแผลผสมฟัน-สับลึกและสามารถบากกระดูกได้',
    woundClass: 'mixed',
    bladeLengthCm: 44.0, bladeWidthCm: 5.6, spineThicknessCm: 0.32, sharpness: 0.82, massKg: 0.75,
    tipWeightFactor: 1.45, maxBaseCutDepthCm: 8.5, maxContactLengthCm: 28, marginAbrasion: 0.35,
    curveAmount: 0.14, isAxeHead: false, hasGuard: true, handleLengthCm: 14.0,
  },
  meat_cleaver: {
    id: 'meat_cleaver', name: 'Heavy Meat Cleaver', shortName: 'Cleaver',
    nameTh: 'มีดปังตอ (Meat Cleaver)', shortNameTh: 'ปังตอ',
    summaryTh: 'ใบมีดสั้นหนักมาก สร้างแผลสับขอบช้ำถลอกพร้อมแรงกระแทกทำให้กระดูกแตกร้าว',
    woundClass: 'chop',
    bladeLengthCm: 19.0, bladeWidthCm: 9.0, spineThicknessCm: 0.55, sharpness: 0.78, massKg: 0.95,
    tipWeightFactor: 1.55, maxBaseCutDepthCm: 7.0, maxContactLengthCm: 14, marginAbrasion: 0.65,
    curveAmount: 0.02, isAxeHead: false, hasGuard: false, handleLengthCm: 13.5,
  },
  katana: {
    id: 'katana', name: 'Curved Katana', shortName: 'Katana',
    nameTh: 'ดาบคาตานะ (Katana)', shortNameTh: 'คาตานะ',
    summaryTh: 'ดาบโค้งคมจัดและน้ำหนักสูง ฟันลากได้ยาวและลึกมากถึงอวัยวะภายในและกระดูก',
    woundClass: 'mixed',
    bladeLengthCm: 65.0, bladeWidthCm: 3.2, spineThicknessCm: 0.72, sharpness: 0.98, massKg: 1.1,
    tipWeightFactor: 1.35, maxBaseCutDepthCm: 12.0, maxContactLengthCm: 35, marginAbrasion: 0.18,
    curveAmount: 0.24, isAxeHead: false, hasGuard: true, handleLengthCm: 29.0,
  },
  hatchet: {
    id: 'hatchet', name: 'Camp Hatchet / Axe', shortName: 'Hatchet',
    nameTh: 'ขวานมือ (Camp Hatchet)', shortNameTh: 'ขวานมือ',
    summaryTh: 'หัวขวานรูปลิ่มน้ำหนักมาก สร้างแผลสับรุนแรง ขอบแผลช้ำถลอก และกระดูกแตกร้าวแบบลิ่ม',
    woundClass: 'chop',
    bladeLengthCm: 36.0, bladeWidthCm: 10.2, spineThicknessCm: 2.0, sharpness: 0.66, massKg: 1.35,
    tipWeightFactor: 1.8, maxBaseCutDepthCm: 9.0, maxContactLengthCm: 11, marginAbrasion: 0.92,
    curveAmount: 0.1, isAxeHead: true, hasGuard: false, handleLengthCm: 34.0,
  },
};

export const SLASH_WEAPON_LIST: readonly SlashWeaponPreset[] = [
  SLASH_WEAPONS.box_cutter, SLASH_WEAPONS.chef_knife, SLASH_WEAPONS.machete,
  SLASH_WEAPONS.meat_cleaver, SLASH_WEAPONS.katana, SLASH_WEAPONS.hatchet,
];

export function getSlashWeaponPreset(id: SlashWeaponId): SlashWeaponPreset {
  return SLASH_WEAPONS[id];
}

export interface BuiltSlashWeapon {
  readonly root: TransformNode;
  readonly bladeMesh: Mesh;
  readonly meshes: Mesh[];
  readonly applyBloodStain: (intensity01: number, contactRatio01?: number) => void;
  readonly dispose: () => void;
}

const bladeStainTexCache = new WeakMap<Scene, DynamicTexture>();

function getCachedBladeStainTexture(scene: Scene): DynamicTexture {
  const existing = bladeStainTexCache.get(scene);
  if (existing) return existing;
  const tex = new DynamicTexture('slash_blade_blood_tex', { width: 128, height: 128 }, scene, true);
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, 128, 128);
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0.0, 'rgba(92, 4, 10, 0.98)');
  grad.addColorStop(0.32, 'rgba(140, 8, 16, 0.94)');
  grad.addColorStop(0.65, 'rgba(116, 6, 14, 0.62)');
  grad.addColorStop(0.88, 'rgba(84, 4, 10, 0.22)');
  grad.addColorStop(1.0, 'rgba(60, 2, 8, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = 'rgba(168, 10, 18, 0.72)';
  for (let i = 0; i < 16; i++) {
    const x = 6 + ((i * 21) % 116);
    const h = 34 + ((i * 19) % 66);
    const rx = 3 + (i % 4);
    ctx.save();
    ctx.translate(x, h * 0.5);
    ctx.scale(1, (h * 0.5) / rx);
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  tex.hasAlpha = true;
  tex.update();
  bladeStainTexCache.set(scene, tex);
  scene.onDisposeObservable.addOnce(() => bladeStainTexCache.delete(scene));
  return tex;
}

function markVisual(mesh: Mesh, parent: TransformNode): void {
  mesh.parent = parent;
  mesh.isPickable = false;
  mesh.metadata = { isSlashVisual: true };
}

/**
 * Parametric 3D builder for all 6 archetypes.
 * LOCKED LOCAL AXES (Babylon LH): Origin (0,0,0) = hilt/guard base, +Z = bladeLength to tip, -Y = sharp cutting edge, ±X = thickness.
 * Ghost previews use crisp semi-transparent real PBR materials (alpha 0.80–0.85) + a thin crimson-red cutting-edge highlight.
 */
export function buildSlashWeapon(
  preset: SlashWeaponPreset,
  scene: Scene,
  unitScale = 0.01,
  options?: { ghost?: boolean; namePrefix?: string }
): BuiltSlashWeapon {
  const ghost = options?.ghost ?? false;
  const prefix = options?.namePrefix ?? `slash_wpn_${preset.id}`;
  const root = new TransformNode(`${prefix}_root`, scene);
  const meshes: Mesh[] = [];

  const bladeLen = preset.bladeLengthCm * unitScale;
  const bladeW = preset.bladeWidthCm * unitScale;
  const halfThick = Math.max(0.0004, preset.spineThicknessCm * 0.5 * unitScale);
  const handleLen = preset.handleLengthCm * unitScale;

  const baseSteelAlbedo =
    preset.id === 'katana'
      ? new Color3(0.92, 0.94, 0.98)
      : preset.id === 'hatchet'
        ? new Color3(0.56, 0.59, 0.65)
        : new Color3(0.86, 0.90, 0.94);
  const baseSteelMetallic =
    preset.id === 'hatchet' ? 0.74 : preset.id === 'katana' ? 0.85 : 0.80;
  const baseSteelRoughness =
    preset.id === 'hatchet' ? 0.26 : preset.id === 'katana' ? 0.18 : 0.22;

  const bladeMat = new PBRMaterial(`${prefix}_blade_mat`, scene);
  bladeMat.albedoColor = baseSteelAlbedo.clone();
  bladeMat.metallic = baseSteelMetallic;
  bladeMat.roughness = baseSteelRoughness;
  bladeMat.environmentIntensity = ghost ? 1.45 : 1.35;
  bladeMat.directIntensity = ghost ? 1.30 : 1.25;
  bladeMat.specularIntensity = 1.22;
  bladeMat.backFaceCulling = false;
  bladeMat.twoSidedLighting = true;
  if (ghost) {
    bladeMat.alpha = 0.80;
    bladeMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    bladeMat.needDepthPrePass = true;
  }

  const handleMat = new PBRMaterial(`${prefix}_handle_mat`, scene);
  handleMat.albedoColor =
    preset.id === 'box_cutter' ? new Color3(0.88, 0.56, 0.08)
      : preset.id === 'hatchet' || preset.id === 'meat_cleaver' ? new Color3(0.42, 0.25, 0.13)
        : preset.id === 'katana' ? new Color3(0.14, 0.15, 0.20)
          : new Color3(0.16, 0.17, 0.20);
  handleMat.roughness = preset.id === 'box_cutter' ? 0.48 : 0.74;
  handleMat.metallic = 0.05;
  handleMat.environmentIntensity = 0.85;
  if (ghost) {
    handleMat.alpha = 0.85;
    handleMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    handleMat.needDepthPrePass = true;
  }

  const guardMat = new PBRMaterial(`${prefix}_guard_mat`, scene);
  guardMat.albedoColor = preset.id === 'katana' ? new Color3(0.84, 0.68, 0.30) : new Color3(0.48, 0.52, 0.58);
  guardMat.metallic = 0.78;
  guardMat.roughness = 0.25;
  guardMat.environmentIntensity = 1.25;
  guardMat.twoSidedLighting = true;
  if (ghost) {
    guardMat.alpha = 0.84;
    guardMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    guardMat.needDepthPrePass = true;
  }

  let edgeHighlightMat: StandardMaterial | null = null;
  const edgeHighlightPts: Vector3[] = [];

  let bladeMesh: Mesh;
  let stainOverlayMesh: Mesh | null = null;
  let stainOverlayMat: PBRMaterial | null = null;

  if (preset.isAxeHead) {
    const headLen = Math.min(bladeLen * 0.34, 0.11);
    const headZStart = bladeLen - headLen;
    const haftY = bladeW * 0.56;
    const haftPaths: Vector3[][] = [];
    for (let i = 0; i <= 10; i++) {
      const u = i / 10;
      // Haft strictly spans [0, bladeLen - headLen * 0.22] so total hatchet length is strictly 36cm
      const z = u * (bladeLen - headLen * 0.22);
      const yCenter = haftY * (0.38 + 0.62 * Math.pow(u, 0.85)) - Math.sin(u * Math.PI) * 0.007;
      const rx = 0.011 + 0.0028 * Math.sin(u * Math.PI);
      const ry = 0.016 + 0.004 * (1 - u);
      const ring: Vector3[] = [];
      for (let j = 0; j <= 8; j++) {
        const a = (j / 8) * Math.PI * 2;
        ring.push(new Vector3(Math.cos(a) * rx, yCenter + Math.sin(a) * ry, z));
      }
      haftPaths.push(ring);
    }
    const haft = MeshBuilder.CreateRibbon(`${prefix}_haft`, { pathArray: haftPaths, closePath: true, sideOrientation: Mesh.DOUBLESIDE }, scene);
    haft.material = handleMat;
    markVisual(haft, root);
    meshes.push(haft);

    const headPaths: Vector3[][] = [];
    for (let i = 0; i <= 8; i++) {
      const u = i / 8;
      const z = headZStart + u * headLen;
      const edgeY = 0.006 - Math.sin(u * Math.PI) * 0.012;
      const cheekY = bladeW * 0.42;
      const pollY = bladeW * 0.90;
      const cheekX = halfThick * (0.65 + 0.35 * Math.sin(u * Math.PI));
      const pollX = halfThick * 0.85;
      headPaths.push([
        new Vector3(0, edgeY, z), new Vector3(0.0005, edgeY + 0.004, z),
        new Vector3(cheekX, cheekY, z), new Vector3(pollX, pollY, z),
        new Vector3(-pollX, pollY, z), new Vector3(-cheekX, cheekY, z),
        new Vector3(-0.0005, edgeY + 0.004, z), new Vector3(0, edgeY, z),
      ]);
      if (ghost) {
        edgeHighlightPts.push(new Vector3(0, edgeY - 0.001, z));
      }
    }
    bladeMesh = MeshBuilder.CreateRibbon(`${prefix}_axe_head`, { pathArray: headPaths, sideOrientation: Mesh.DOUBLESIDE }, scene);
    bladeMesh.createNormals(false);
    bladeMesh.material = bladeMat;
    markVisual(bladeMesh, root);
    meshes.push(bladeMesh);

    if (!ghost) {
      const stainPaths = headPaths.map((ring) =>
        [ring[6], ring[0], ring[1], ring[2]].map((p) => new Vector3(p.x * 1.08, p.y - 0.0004, p.z))
      );
      stainOverlayMesh = MeshBuilder.CreateRibbon(`${prefix}_blood_overlay`, { pathArray: stainPaths, sideOrientation: Mesh.DOUBLESIDE }, scene);
    }
  } else {
    const slices = preset.id === 'katana' ? 18 : 12;
    const bladePaths: Vector3[][] = [];
    const stainPaths: Vector3[][] = [];

    for (let i = 0; i <= slices; i++) {
      const u = i / slices;
      const z = u * bladeLen;
      const curveY = preset.curveAmount * bladeLen * 0.22 * u * u;
      let widthFactor = 1.0;
      if (preset.id === 'box_cutter') {
        widthFactor = u > 0.82 ? Math.max(0.06, 1 - (u - 0.82) / 0.18) : 1.0;
      } else if (preset.id === 'chef_knife') {
        widthFactor = Math.max(0.04, 1 - Math.pow(u, 1.35) * 0.96);
      } else if (preset.id === 'machete') {
        const belly = 0.72 + 0.36 * Math.sin(Math.pow(u, 0.85) * Math.PI * 0.82);
        widthFactor = u > 0.88 ? belly * Math.max(0.06, 1 - (u - 0.88) / 0.12) : belly;
      } else if (preset.id === 'meat_cleaver') {
        widthFactor = u > 0.95 ? 0.92 : 1.0;
      } else {
        widthFactor = u > 0.86 ? Math.max(0.05, 1 - Math.pow((u - 0.86) / 0.14, 1.3) * 0.95) : 1.0 - 0.12 * u;
      }

      const localW = Math.max(0.001, bladeW * widthFactor);
      const localHalfT = halfThick * (1 - 0.45 * u);
      const edgeY = curveY;
      const bevelY = curveY + localW * 0.28;
      const spineY = curveY + localW;

      bladePaths.push([
        new Vector3(0, edgeY, z), new Vector3(localHalfT * 0.88, bevelY, z),
        new Vector3(localHalfT, spineY, z), new Vector3(-localHalfT, spineY, z),
        new Vector3(-localHalfT * 0.88, bevelY, z), new Vector3(0, edgeY, z),
      ]);
      if (ghost) {
        edgeHighlightPts.push(new Vector3(0, edgeY - 0.0009, z));
      } else {
        const offX = localHalfT * 0.96 + 0.00045;
        stainPaths.push([
          new Vector3(-offX, bevelY + localW * 0.18, z),
          new Vector3(0, edgeY - 0.0004, z),
          new Vector3(offX, bevelY + localW * 0.18, z),
        ]);
      }
    }

    bladeMesh = MeshBuilder.CreateRibbon(`${prefix}_blade`, { pathArray: bladePaths, sideOrientation: Mesh.DOUBLESIDE }, scene);
    bladeMesh.createNormals(false);
    bladeMesh.material = bladeMat;
    markVisual(bladeMesh, root);
    meshes.push(bladeMesh);

    if (!ghost && stainPaths.length >= 2) {
      stainOverlayMesh = MeshBuilder.CreateRibbon(`${prefix}_blood_overlay`, { pathArray: stainPaths, sideOrientation: Mesh.DOUBLESIDE }, scene);
    }

    const handleH = preset.id === 'box_cutter' ? bladeW * 1.45 : preset.id === 'meat_cleaver' ? 0.030 : Math.min(0.032, Math.max(0.020, bladeW * 0.65));
    const handleW = preset.id === 'box_cutter' ? 0.013 : 0.021;
    const handleCenterY = preset.id === 'meat_cleaver' ? bladeW * 0.72 : bladeW * 0.52;
    const handle = MeshBuilder.CreateBox(`${prefix}_handle`, { width: handleW, height: handleH, depth: handleLen }, scene);
    handle.position.set(0, handleCenterY, -handleLen * 0.5);
    handle.material = handleMat;
    markVisual(handle, root);
    meshes.push(handle);

    if (preset.id === 'box_cutter') {
      const slider = MeshBuilder.CreateBox(`${prefix}_slider`, { width: handleW * 1.18, height: handleH * 0.34, depth: handleLen * 0.24 }, scene);
      slider.position.set(0, handleCenterY + handleH * 0.45, -handleLen * 0.24);
      slider.material = guardMat;
      markVisual(slider, root);
      meshes.push(slider);
    }
    if (preset.hasGuard) {
      const guard = preset.id === 'katana'
        ? MeshBuilder.CreateCylinder(`${prefix}_tsuba`, { diameter: 0.076, height: 0.0055, tessellation: 18 }, scene)
        : MeshBuilder.CreateBox(`${prefix}_guard`, { width: handleW * 1.35, height: bladeW * 1.24, depth: 0.008 }, scene);
      if (preset.id === 'katana') guard.rotation.x = Math.PI / 2;
      guard.position.set(0, handleCenterY, 0.002);
      guard.material = guardMat;
      markVisual(guard, root);
      meshes.push(guard);
    }
  }

  // Crisp crimson-red highlight strictly along the -Y cutting edge & tip for ghost aim previews
  if (ghost && edgeHighlightPts.length >= 2) {
    edgeHighlightMat = new StandardMaterial(`${prefix}_edge_highlight_mat`, scene);
    edgeHighlightMat.emissiveColor = new Color3(0.96, 0.10, 0.16);
    edgeHighlightMat.diffuseColor = new Color3(1.0, 0.16, 0.20);
    edgeHighlightMat.disableLighting = true;
    edgeHighlightMat.alpha = 0.96;

    const edgeTube = MeshBuilder.CreateTube(
      `${prefix}_edge_highlight`,
      { path: edgeHighlightPts, radius: 0.0012, tessellation: 6 },
      scene
    );
    edgeTube.material = edgeHighlightMat;
    markVisual(edgeTube, root);
    meshes.push(edgeTube);

    const tipPt = edgeHighlightPts[edgeHighlightPts.length - 1];
    const tipDot = MeshBuilder.CreateSphere(
      `${prefix}_tip_highlight`,
      { diameter: 0.0045, segments: 8 },
      scene
    );
    tipDot.position.copyFrom(tipPt);
    tipDot.material = edgeHighlightMat;
    markVisual(tipDot, root);
    meshes.push(tipDot);
  }

  if (stainOverlayMesh) {
    stainOverlayMat = new PBRMaterial(`${prefix}_blood_overlay_mat`, scene);
    stainOverlayMat.albedoTexture = getCachedBladeStainTexture(scene);
    stainOverlayMat.useAlphaFromAlbedoTexture = true;
    stainOverlayMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    stainOverlayMat.albedoColor = new Color3(0.88, 0.05, 0.08);
    stainOverlayMat.emissiveColor = new Color3(0.14, 0.008, 0.014);
    stainOverlayMat.metallic = 0.05;
    stainOverlayMat.roughness = 0.08;
    stainOverlayMat.clearCoat.isEnabled = true;
    stainOverlayMat.clearCoat.intensity = 1.0;
    stainOverlayMat.clearCoat.roughness = 0.04;
    stainOverlayMat.alpha = 0;
    stainOverlayMat.backFaceCulling = false;
    stainOverlayMat.twoSidedLighting = true;
    stainOverlayMat.zOffset = -1.5;
    stainOverlayMesh.material = stainOverlayMat;
    stainOverlayMesh.isVisible = false;
    markVisual(stainOverlayMesh, root);
    meshes.push(stainOverlayMesh);
  }

  let disposed = false;
  const bloodTintColor = new Color3(0.46, 0.025, 0.038);
  const applyBloodStain = (intensity01: number, contactRatio01 = 0.85): void => {
    if (ghost || disposed) return;
    const c = Math.max(0, Math.min(1, Number.isFinite(intensity01) ? intensity01 : 0));
    const contactFrac = Math.max(0.2, Math.min(1, Number.isFinite(contactRatio01) ? contactRatio01 : 0.85));
    Color3.LerpToRef(baseSteelAlbedo, bloodTintColor, c * 0.24 * contactFrac, bladeMat.albedoColor);
    bladeMat.roughness = Math.max(0.14, baseSteelRoughness - c * 0.06);
    bladeMat.clearCoat.isEnabled = c > 0.12;
    bladeMat.clearCoat.intensity = c * 0.72;
    bladeMat.clearCoat.roughness = 0.06;
    if (stainOverlayMesh && !stainOverlayMesh.isDisposed() && stainOverlayMat) {
      stainOverlayMesh.isVisible = c > 0.02;
      stainOverlayMat.alpha = Math.min(0.96, c * 0.95);
    }
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    if (stainOverlayMat) stainOverlayMat.albedoTexture = null;
    const uniqueMats = new Set<PBRMaterial | StandardMaterial>([bladeMat, handleMat, guardMat]);
    if (edgeHighlightMat) uniqueMats.add(edgeHighlightMat);
    if (stainOverlayMat) uniqueMats.add(stainOverlayMat);
    for (const m of meshes) {
      if (!m.isDisposed()) { m.material = null; m.dispose(false, false); }
    }
    for (const mat of uniqueMats) mat.dispose(false, false);
    meshes.length = 0;
    if (!root.isDisposed()) root.dispose(false, false);
  };

  return { root, bladeMesh, meshes, applyBloodStain, dispose };
}
