import {
  AbstractMesh,
  Color3,
  DynamicTexture,
  Matrix,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Quaternion,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import type { BladeEdgeType, BladePreset } from './bladePresets';
import { type BladeBasis, CM_TO_WORLD, isFiniteVector3 } from './stabEngine';

export const STAB_CHANNEL_RENDERING_GROUP = 1;

interface CachedTextureKeySpec {
  edgeType: BladeEdgeType;
  hiltBruise: boolean;
  isExit: boolean;
}

const sceneDecalTextureCache = new WeakMap<Scene, Map<string, DynamicTexture>>();

function getTextureCacheForScene(scene: Scene): Map<string, DynamicTexture> {
  let cache = sceneDecalTextureCache.get(scene);
  if (!cache) {
    cache = new Map<string, DynamicTexture>();
    sceneDecalTextureCache.set(scene, cache);
    scene.onDisposeObservable.addOnce(() => {
      for (const tex of cache!.values()) {
        tex.dispose();
      }
      cache!.clear();
      sceneDecalTextureCache.delete(scene);
    });
  }
  return cache;
}

/**
 * Safely disposes a stab mesh and its non-cached material without destroying
 * shared cached DynamicTexture instances.
 */
export function disposeStabMeshSafely(mesh: AbstractMesh | null | undefined): void {
  if (!mesh || mesh.isDisposed()) return;
  const mat = mesh.material;
  if (mat instanceof StandardMaterial && mat.metadata && (mat.metadata as { usesCachedTexture?: boolean }).usesCachedTexture) {
    mat.diffuseTexture = null;
    mat.emissiveTexture = null;
  }
  mesh.dispose(false, true);
}

/**
 * Aligns a TransformNode so local (0,0,0) sits at `originWorld`,
 * local +X = basis.widthAxis, local +Y = basis.thicknessAxis, local +Z = basis.forward.
 */
export function alignNodeToBladeBasis(
  node: TransformNode,
  originWorld: Vector3,
  basis: BladeBasis
): void {
  if (!isFiniteVector3(originWorld)) return;
  node.position.copyFrom(originWorld);
  const rotMat = Matrix.Identity();
  Matrix.FromXYZAxesToRef(basis.widthAxis, basis.thicknessAxis, basis.forward, rotMat);
  if (!node.rotationQuaternion) {
    node.rotationQuaternion = new Quaternion();
  }
  Quaternion.FromRotationMatrixToRef(rotMat, node.rotationQuaternion);
}

function tagNonPickable(mesh: AbstractMesh): void {
  mesh.isPickable = false;
  mesh.metadata = { isStabVisual: true };
}

/**
 * Returns a cached procedural forensic wound DynamicTexture keyed by edgeType (+ hiltBruise + isExit).
 * Textures are generated at most once per scene/variant and reused across all stabs.
 */
export function getCachedWoundDecalTexture(
  scene: Scene,
  spec: CachedTextureKeySpec
): DynamicTexture {
  const cache = getTextureCacheForScene(scene);
  const key = `${spec.edgeType}_${spec.hiltBruise ? 'hilt' : 'clean'}_${spec.isExit ? 'exit' : 'entry'}`;
  const existing = cache.get(key);
  if (existing) return existing;

  const size = 256;
  const tex = new DynamicTexture(`tex_stab_wound_${key}`, { width: size, height: size }, scene, true);
  tex.hasAlpha = true;

  const ctx = tex.getContext();
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;

  // Optional subtle oval/ring guard contusion bruise when full blade embeds with guard impact
  if (spec.hiltBruise && !spec.isExit) {
    const bruiseGrad = ctx.createRadialGradient(cx, cy, size * 0.16, cx, cy, size * 0.46);
    bruiseGrad.addColorStop(0, 'rgba(92, 24, 58, 0.0)');
    bruiseGrad.addColorStop(0.55, 'rgba(110, 28, 64, 0.34)');
    bruiseGrad.addColorStop(0.78, 'rgba(72, 20, 52, 0.44)');
    bruiseGrad.addColorStop(1, 'rgba(60, 18, 45, 0.0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1.0, 0.72);
    ctx.fillStyle = bruiseGrad;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.46, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Subtle vital hemorrhagic halo
  const haloGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.36);
  haloGrad.addColorStop(0, 'rgba(128, 12, 22, 0.75)');
  haloGrad.addColorStop(0.45, 'rgba(145, 16, 26, 0.36)');
  haloGrad.addColorStop(1, 'rgba(120, 10, 18, 0.0)');
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, spec.edgeType === 'round' ? 0.84 : 0.5);
  ctx.fillStyle = haloGrad;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.38, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (spec.edgeType === 'round') {
    // Pinpoint circular puncture with narrow dark abrasion collar
    ctx.fillStyle = 'rgba(108, 22, 26, 0.78)';
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.14, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(26, 4, 8, 0.96)';
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.085, 0, Math.PI * 2);
    ctx.fill();

    // Subtle tiny radiating micro-splits on skin entry
    ctx.strokeStyle = 'rgba(58, 6, 12, 0.85)';
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * size * 0.06, cy + Math.sin(a) * size * 0.06);
      ctx.lineTo(cx + Math.cos(a) * size * 0.14, cy + Math.sin(a) * size * 0.14);
      ctx.stroke();
    }
  } else if (spec.edgeType === 'double') {
    // Symmetrical double-edge stiletto slit: sharp acute corners on BOTH ends (±X)
    const halfLen = size * 0.38;
    const halfGap = size * 0.065;

    ctx.fillStyle = 'rgba(130, 14, 24, 0.78)';
    ctx.beginPath();
    ctx.moveTo(cx - halfLen - 4, cy);
    ctx.quadraticCurveTo(cx, cy - halfGap * 1.45, cx + halfLen + 4, cy);
    ctx.quadraticCurveTo(cx, cy + halfGap * 1.45, cx - halfLen - 4, cy);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(22, 3, 7, 0.97)';
    ctx.beginPath();
    ctx.moveTo(cx - halfLen, cy);
    ctx.quadraticCurveTo(cx, cy - halfGap, cx + halfLen, cy);
    ctx.quadraticCurveTo(cx, cy + halfGap, cx - halfLen, cy);
    ctx.closePath();
    ctx.fill();
  } else {
    // Single-edge or serrated spine: sharp acute apex on +X (cutting edge), blunt/fishtail or abraded corner on -X (spine)
    const halfLen = size * 0.37;
    const halfGap = size * 0.072;
    const bluntHalf = size * 0.036;

    // Outer vital dermal margin
    ctx.fillStyle = 'rgba(132, 16, 26, 0.78)';
    ctx.beginPath();
    ctx.moveTo(cx + halfLen + 5, cy);
    ctx.quadraticCurveTo(cx + halfLen * 0.12, cy - halfGap * 1.5, cx - halfLen, cy - bluntHalf * 1.65);
    ctx.quadraticCurveTo(cx - halfLen - 8, cy, cx - halfLen, cy + bluntHalf * 1.65);
    ctx.quadraticCurveTo(cx + halfLen * 0.12, cy + halfGap * 1.5, cx + halfLen + 5, cy);
    ctx.closePath();
    ctx.fill();

    // Inner dark wound cavity
    ctx.fillStyle = 'rgba(22, 3, 7, 0.97)';
    ctx.beginPath();
    ctx.moveTo(cx + halfLen, cy);
    ctx.quadraticCurveTo(cx + halfLen * 0.1, cy - halfGap, cx - halfLen + 4, cy - bluntHalf);
    // Subtle fishtail split at spine corner
    ctx.lineTo(cx - halfLen - 4, cy - bluntHalf * 1.35);
    ctx.lineTo(cx - halfLen + 1, cy);
    ctx.lineTo(cx - halfLen - 4, cy + bluntHalf * 1.35);
    ctx.lineTo(cx - halfLen + 4, cy + bluntHalf);
    ctx.quadraticCurveTo(cx + halfLen * 0.1, cy + halfGap, cx + halfLen, cy);
    ctx.closePath();
    ctx.fill();

    // Serrated spine: draw abraded/scalloped drag marks near the blunt (-X) corner
    if (spec.edgeType === 'serrated') {
      ctx.fillStyle = 'rgba(120, 24, 30, 0.85)';
      for (let i = 0; i < 6; i++) {
        const sx = cx - halfLen - 3 - (i % 2) * 5;
        const sy = cy - bluntHalf * 2.2 + i * (bluntHalf * 0.88);
        ctx.beginPath();
        ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(72, 10, 16, 0.85)';
      ctx.lineWidth = 2;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(cx - halfLen + 2, cy + i * 5);
        ctx.lineTo(cx - halfLen - 12, cy + i * 6.5);
        ctx.stroke();
      }
    }
  }

  tex.update();
  cache.set(key, tex);
  return tex;
}

/**
 * Computes the decal roll angle around `surfaceNormal` so the slit texture's local +X
 * matches `basis.widthAxis` projected onto the skin tangent plane.
 */
function computeDecalAngle(surfaceNormal: Vector3, widthAxis: Vector3): number {
  const n = surfaceNormal.clone().normalize();
  const refUp = Math.abs(Vector3.Dot(n, Vector3.Up())) > 0.98 ? Vector3.Right() : Vector3.Up();
  const tangentX = Vector3.Cross(refUp, n).normalize();
  const tangentY = Vector3.Cross(n, tangentX).normalize();

  const projected = widthAxis.subtract(n.scale(Vector3.Dot(widthAxis, n)));
  if (projected.lengthSquared() < 1e-6) {
    return 0;
  }
  projected.normalize();
  const px = Vector3.Dot(projected, tangentX);
  const py = Vector3.Dot(projected, tangentY);
  return Math.atan2(py, px);
}

export interface WoundDecalOptions {
  readonly scene: Scene;
  readonly sourceMesh: AbstractMesh;
  readonly position: Vector3;
  readonly worldNormal: Vector3;
  readonly basis: BladeBasis;
  readonly slitWidthCm: number;
  readonly edgeType: BladeEdgeType;
  readonly hiltBruise: boolean;
  readonly isExit: boolean;
  readonly name: string;
  readonly zOffset?: number;
}

/**
 * Projects a skin-conforming wound decal with world-space normal and incremental zOffset.
 * Guards against 0-vertex decals (disposes and returns null safely).
 */
export function createWoundDecalMesh(opts: WoundDecalOptions): Mesh | null {
  const {
    scene,
    sourceMesh,
    position,
    worldNormal,
    basis,
    slitWidthCm,
    edgeType,
    hiltBruise,
    isExit,
    name,
    zOffset = -2,
  } = opts;

  if (!isFiniteVector3(position) || !isFiniteVector3(worldNormal) || worldNormal.lengthSquared() < 1e-6) {
    return null;
  }

  const norm = worldNormal.clone().normalize();
  const angle = computeDecalAngle(norm, basis.widthAxis);

  // Size decal slightly larger than slit width to include vital margin / hilt bruise halo
  const baseExtentWorld = Math.max(0.014, slitWidthCm * CM_TO_WORLD * (hiltBruise && !isExit ? 2.15 : 1.55));
  const decalSize = new Vector3(baseExtentWorld, baseExtentWorld, 0.055);

  let decal: Mesh;
  try {
    decal = MeshBuilder.CreateDecal(name, sourceMesh, {
      position: position.clone(),
      normal: norm,
      size: decalSize,
      angle,
      cullBackFaces: true,
    });
  } catch {
    return null;
  }

  if (decal.getTotalVertices() === 0) {
    decal.dispose(false, true);
    return null;
  }

  const cachedTex = getCachedWoundDecalTexture(scene, { edgeType, hiltBruise, isExit });
  const mat = new StandardMaterial(`mat_${name}`, scene);
  mat.diffuseTexture = cachedTex;
  mat.emissiveTexture = cachedTex;
  mat.useAlphaFromDiffuseTexture = true;
  mat.backFaceCulling = false;
  mat.disableLighting = true;
  mat.zOffset = zOffset;
  mat.metadata = { usesCachedTexture: true };

  decal.material = mat;
  decal.renderingGroupId = 0;
  tagNonPickable(decal);
  return decal;
}

export interface BuiltBladeAssembly {
  readonly root: TransformNode;
  readonly meshes: Mesh[];
  readonly applyBloodStain: (intensity01: number) => void;
}

function getCachedStabBladeStainTexture(scene: Scene): DynamicTexture {
  const cache = getTextureCacheForScene(scene);
  const key = 'stab_blade_blood_stain';
  const existing = cache.get(key);
  if (existing) return existing;

  const tex = new DynamicTexture('tex_stab_blade_blood', { width: 128, height: 128 }, scene, true);
  tex.hasAlpha = true;
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, 128, 128);

  // Blood coat thickest near the tip (top of UV) tapering along blade body
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0.0, 'rgba(128, 6, 14, 0.96)');
  grad.addColorStop(0.45, 'rgba(148, 12, 20, 0.84)');
  grad.addColorStop(0.78, 'rgba(110, 8, 16, 0.36)');
  grad.addColorStop(1.0, 'rgba(85, 6, 12, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  ctx.fillStyle = 'rgba(170, 14, 24, 0.58)';
  for (let i = 0; i < 12; i++) {
    const x = 10 + ((i * 21) % 108);
    const len = 30 + ((i * 17) % 62);
    const rx = 4 + (i % 3);
    const ry = len * 0.5;
    ctx.save();
    ctx.translate(x, ry);
    ctx.scale(rx, ry);
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  tex.update();
  cache.set(key, tex);
  return tex;
}

/**
 * Procedurally generates distinct 3D blade + guard + hilt geometry for each preset.
 * Convention: tip at local (0,0,0), blade along -Z, width along ±X (+X = cutting edge), thickness along ±Y.
 * All created meshes are strictly non-pickable (`isPickable = false`).
 */
export function buildBladeAssembly(
  scene: Scene,
  preset: BladePreset,
  ghost: boolean,
  namePrefix: string
): BuiltBladeAssembly {
  const root = new TransformNode(`${namePrefix}_root`, scene);
  const meshes: Mesh[] = [];
  const steelMats: PBRMaterial[] = [];

  const bladeLen = preset.bladeLengthCm * CM_TO_WORLD;
  const maxW = preset.maxWidthCm * CM_TO_WORLD;
  const thick = preset.thicknessCm * CM_TO_WORLD;

  const baseSteelAlbedo =
    preset.id === 'combat_knife'
      ? new Color3(0.20, 0.22, 0.25)
      : preset.id === 'katana'
        ? new Color3(0.84, 0.87, 0.91)
        : new Color3(0.74, 0.78, 0.82);
  const baseSteelRoughness =
    preset.id === 'combat_knife' ? 0.44 : preset.id === 'katana' ? 0.14 : 0.22;

  // Materials (non-cached, owned by meshes and disposed via mesh.dispose(false, true))
  const makeBladeMat = (): StandardMaterial | PBRMaterial => {
    if (ghost) {
      const gm = new StandardMaterial(`${namePrefix}_mat_ghost_blade`, scene);
      gm.diffuseColor = new Color3(0.18, 0.88, 0.82);
      gm.emissiveColor = new Color3(0.12, 0.68, 0.65);
      gm.alpha = 0.42;
      gm.backFaceCulling = false;
      gm.disableLighting = false;
      return gm;
    }
    const pm = new PBRMaterial(`${namePrefix}_mat_steel`, scene);
    pm.albedoColor = baseSteelAlbedo.clone();
    pm.metallic = preset.id === 'combat_knife' ? 0.78 : preset.id === 'katana' ? 0.96 : 0.92;
    pm.roughness = baseSteelRoughness;
    steelMats.push(pm);
    return pm;
  };

  const makeGripMat = (): StandardMaterial | PBRMaterial => {
    if (ghost) {
      const gm = new StandardMaterial(`${namePrefix}_mat_ghost_grip`, scene);
      gm.diffuseColor = new Color3(0.22, 0.56, 0.76);
      gm.emissiveColor = new Color3(0.08, 0.28, 0.42);
      gm.alpha = 0.30;
      gm.backFaceCulling = false;
      return gm;
    }
    const pm = new PBRMaterial(`${namePrefix}_mat_grip`, scene);
    if (preset.id === 'ice_pick' || preset.id === 'pocket_knife') {
      pm.albedoColor = new Color3(0.36, 0.20, 0.11);
      pm.metallic = 0.04;
      pm.roughness = 0.58;
    } else if (preset.id === 'katana') {
      pm.albedoColor = new Color3(0.12, 0.12, 0.16);
      pm.metallic = 0.08;
      pm.roughness = 0.68;
    } else {
      pm.albedoColor = new Color3(0.14, 0.15, 0.17);
      pm.metallic = 0.1;
      pm.roughness = 0.62;
    }
    return pm;
  };

  const makeGuardMat = (): StandardMaterial | PBRMaterial => {
    if (ghost) {
      const gm = new StandardMaterial(`${namePrefix}_mat_ghost_guard`, scene);
      gm.diffuseColor = new Color3(0.32, 0.82, 0.96);
      gm.emissiveColor = new Color3(0.12, 0.44, 0.62);
      gm.alpha = 0.38;
      gm.backFaceCulling = false;
      return gm;
    }
    const pm = new PBRMaterial(`${namePrefix}_mat_guard`, scene);
    if (preset.id === 'katana' || preset.id === 'dagger') {
      pm.albedoColor = new Color3(0.76, 0.60, 0.26);
      pm.metallic = 0.88;
      pm.roughness = 0.28;
    } else {
      pm.albedoColor = new Color3(0.32, 0.35, 0.39);
      pm.metallic = 0.82;
      pm.roughness = 0.34;
    }
    return pm;
  };

  const registerPart = (mesh: Mesh, mat: StandardMaterial | PBRMaterial): Mesh => {
    mesh.material = mat;
    mesh.parent = root;
    mesh.renderingGroupId = ghost ? 1 : 0;
    tagNonPickable(mesh);
    meshes.push(mesh);
    return mesh;
  };

  let stainOverlayMesh: Mesh | null = null;
  let stainOverlayMat: StandardMaterial | null = null;

  // --- 1. BLADE GEOMETRY ---
  if (preset.edgeType === 'round') {
    // Ice Pick: slender conical needle tip + cylindrical steel shaft
    const tipLen = Math.min(0.028, bladeLen * 0.22);
    const shaftLen = Math.max(0.02, bladeLen - tipLen);
    const radius = Math.max(0.0018, maxW * 0.5);

    const tipMesh = MeshBuilder.CreateCylinder(
      `${namePrefix}_tip`,
      { height: tipLen, diameterTop: 0.0004, diameterBottom: radius * 2, tessellation: 14 },
      scene
    );
    tipMesh.rotation.x = Math.PI / 2;
    tipMesh.position.z = -tipLen * 0.5;
    registerPart(tipMesh, makeBladeMat());

    const shaftMesh = MeshBuilder.CreateCylinder(
      `${namePrefix}_shaft`,
      { height: shaftLen, diameter: radius * 2, tessellation: 14 },
      scene
    );
    shaftMesh.rotation.x = Math.PI / 2;
    shaftMesh.position.z = -(tipLen + shaftLen * 0.5);
    registerPart(shaftMesh, makeBladeMat());

    if (!ghost) {
      const stainLen = bladeLen * 0.82;
      stainOverlayMesh = MeshBuilder.CreateCylinder(
        `${namePrefix}_blood_overlay`,
        { height: stainLen, diameterTop: radius * 1.1, diameterBottom: radius * 2.24, tessellation: 12 },
        scene
      );
      stainOverlayMesh.rotation.x = Math.PI / 2;
      stainOverlayMesh.position.z = -stainLen * 0.5;
    }
  } else {
    // Tapered beveled blade ribbon/extrusion from z = 0 (tip) to z = -bladeLen (base)
    const steps = preset.id === 'katana' ? 24 : 16;
    const rings: Vector3[][] = [];
    const stainRings: Vector3[][] = [];
    const taperSpan = Math.max(0.15, preset.taperRatio);

    for (let i = 0; i <= steps; i++) {
      const u = i / steps; // 0 = tip, 1 = ricasso/guard
      const z = -u * bladeLen;

      // Smooth tip-to-heel width profile per preset
      const taperU = Math.min(1, u / taperSpan);
      let widthScale = u === 0 ? 0.02 : 0.06 + 0.94 * Math.pow(taperU, 0.68);
      if (preset.id === 'chef_knife') {
        widthScale = u === 0 ? 0.02 : 0.08 + 0.92 * Math.pow(u, 0.78);
      } else if (preset.id === 'combat_knife' && u < 0.25) {
        // Clip-point tip profile
        widthScale = 0.03 + 0.72 * Math.pow(u / 0.25, 0.85);
      }

      const halfW = maxW * 0.5 * widthScale;
      const halfT = Math.max(0.0004, thick * 0.5 * (0.28 + 0.72 * Math.pow(u, 0.55)));
      // Subtle upward sori curve for katana
      const soriOffset = preset.id === 'katana' ? -0.016 * Math.sin(u * Math.PI) : 0;

      if (preset.edgeType === 'double') {
        // Symmetrical diamond stiletto cross-section: sharp on +X and -X, central fuller ridge on ±Y
        rings.push([
          new Vector3(halfW + soriOffset, 0, z),
          new Vector3(soriOffset, halfT, z),
          new Vector3(-halfW + soriOffset, 0, z),
          new Vector3(soriOffset, -halfT, z),
          new Vector3(halfW + soriOffset, 0, z),
        ]);
      } else {
        // Single-edge / serrated wedge cross-section: razor edge at +X, flat spine at -X
        const spineEdgeX = -halfW * 0.85 + soriOffset;
        rings.push([
          new Vector3(halfW + soriOffset, 0, z),
          new Vector3(halfW * 0.15 + soriOffset, halfT * 0.92, z),
          new Vector3(spineEdgeX, halfT, z),
          new Vector3(spineEdgeX, -halfT, z),
          new Vector3(halfW * 0.15 + soriOffset, -halfT * 0.92, z),
          new Vector3(halfW + soriOffset, 0, z),
        ]);
      }

      if (!ghost && u <= 0.88) {
        const offY = halfT + 0.00045;
        stainRings.push([
          new Vector3(halfW * 1.02 + soriOffset, 0, z),
          new Vector3(soriOffset, offY, z),
          new Vector3(-halfW * 0.88 + soriOffset, offY * 0.85, z),
          new Vector3(-halfW * 0.88 + soriOffset, -offY * 0.85, z),
          new Vector3(soriOffset, -offY, z),
          new Vector3(halfW * 1.02 + soriOffset, 0, z),
        ]);
      }
    }

    const bladeMesh = MeshBuilder.CreateRibbon(
      `${namePrefix}_blade`,
      {
        pathArray: rings,
        closeArray: false,
        closePath: false,
        sideOrientation: Mesh.DOUBLESIDE,
      },
      scene
    );
    bladeMesh.createNormals(false);
    registerPart(bladeMesh, makeBladeMat());

    if (!ghost && stainRings.length >= 2) {
      stainOverlayMesh = MeshBuilder.CreateRibbon(
        `${namePrefix}_blood_overlay`,
        {
          pathArray: stainRings,
          closeArray: false,
          closePath: false,
          sideOrientation: Mesh.DOUBLESIDE,
        },
        scene
      );
    }

    // Procedural spine serration teeth for combat_knife
    if (preset.edgeType === 'serrated') {
      const toothCount = 7;
      for (let t = 0; t < toothCount; t++) {
        const frac = 0.42 + (t / toothCount) * 0.44;
        const tooth = MeshBuilder.CreateBox(
          `${namePrefix}_serration_${t}`,
          { width: maxW * 0.16, height: thick * 0.88, depth: 0.0042 },
          scene
        );
        tooth.position.set(-maxW * 0.44, 0, -frac * bladeLen);
        tooth.rotation.y = 0.25;
        registerPart(tooth, makeBladeMat());
      }
    }
  }

  if (stainOverlayMesh) {
    stainOverlayMat = new StandardMaterial(`${namePrefix}_mat_blood_overlay`, scene);
    stainOverlayMat.diffuseTexture = getCachedStabBladeStainTexture(scene);
    stainOverlayMat.diffuseTexture.hasAlpha = true;
    stainOverlayMat.useAlphaFromDiffuseTexture = true;
    stainOverlayMat.emissiveColor = new Color3(0.22, 0.015, 0.025);
    stainOverlayMat.specularColor = new Color3(0.45, 0.12, 0.14);
    stainOverlayMat.alpha = 0;
    stainOverlayMat.backFaceCulling = false;
    stainOverlayMat.zOffset = -1;
    stainOverlayMat.metadata = { usesCachedTexture: true };
    stainOverlayMesh.isVisible = false;
    registerPart(stainOverlayMesh, stainOverlayMat);
  }

  // --- 2. GUARD / BOLSTER ---
  if (preset.hasGuard) {
    if (preset.id === 'katana') {
      // Habaki brass collar + circular Tsuba guard
      const habaki = MeshBuilder.CreateBox(
        `${namePrefix}_habaki`,
        { width: maxW * 1.15, height: thick * 1.65, depth: 0.022 },
        scene
      );
      habaki.position.z = -bladeLen + 0.011;
      registerPart(habaki, makeGuardMat());

      const tsuba = MeshBuilder.CreateCylinder(
        `${namePrefix}_tsuba`,
        { height: 0.006, diameter: 0.072, tessellation: 22 },
        scene
      );
      tsuba.rotation.x = Math.PI / 2;
      tsuba.position.z = -bladeLen - 0.003;
      registerPart(tsuba, makeGuardMat());
    } else if (preset.id === 'chef_knife') {
      // Forged chef bolster
      const bolster = MeshBuilder.CreateBox(
        `${namePrefix}_bolster`,
        { width: maxW * 0.72, height: thick * 3.6, depth: 0.016 },
        scene
      );
      bolster.position.set(-maxW * 0.10, 0, -bladeLen - 0.008);
      registerPart(bolster, makeGuardMat());
    } else {
      // Tactical / Stiletto crossguard
      const guard = MeshBuilder.CreateBox(
        `${namePrefix}_guard`,
        { width: maxW * 2.1, height: Math.max(0.016, thick * 3.2), depth: 0.009 },
        scene
      );
      guard.position.z = -bladeLen - 0.0045;
      registerPart(guard, makeGuardMat());
    }
  }

  // --- 3. HILT / HANDLE ---
  const hiltLen =
    preset.id === 'katana'
      ? 0.26
      : preset.id === 'pocket_knife'
        ? 0.105
        : preset.id === 'ice_pick'
          ? 0.095
          : 0.125;

  if (preset.id === 'ice_pick') {
    const handle = MeshBuilder.CreateCylinder(
      `${namePrefix}_hilt`,
      { height: hiltLen, diameterTop: 0.015, diameterBottom: 0.024, tessellation: 14 },
      scene
    );
    handle.rotation.x = Math.PI / 2;
    handle.position.z = -(bladeLen + hiltLen * 0.5);
    registerPart(handle, makeGripMat());
  } else {
    const gripWidth =
      preset.id === 'katana'
        ? 0.032
        : Math.max(0.022, Math.min(0.034, maxW * 0.78));
    const gripThick = preset.id === 'katana' ? 0.022 : 0.018;
    const handle = MeshBuilder.CreateBox(
      `${namePrefix}_hilt`,
      { width: gripWidth, height: gripThick, depth: hiltLen },
      scene
    );
    handle.position.set(preset.id === 'chef_knife' ? -maxW * 0.16 : 0, 0, -(bladeLen + 0.008 + hiltLen * 0.5));
    registerPart(handle, makeGripMat());

    if (preset.id === 'dagger' || preset.id === 'combat_knife') {
      const pommel = MeshBuilder.CreateCylinder(
        `${namePrefix}_pommel`,
        { height: 0.014, diameter: gripWidth * 1.02, tessellation: 12 },
        scene
      );
      pommel.rotation.x = Math.PI / 2;
      pommel.position.z = -(bladeLen + 0.008 + hiltLen + 0.007);
      registerPart(pommel, makeGuardMat());
    }
  }

  // Ghost mode: add a crisp cutting-edge orientation indicator line along +X so rib-plane alignment is crystal clear
  if (ghost && preset.edgeType !== 'round') {
    const indicator = MeshBuilder.CreateBox(
      `${namePrefix}_edge_guide`,
      { width: maxW * 1.15, height: 0.0022, depth: 0.0022 },
      scene
    );
    indicator.position.set(0, 0, -0.008);
    const guideMat = new StandardMaterial(`${namePrefix}_mat_guide`, scene);
    guideMat.emissiveColor = new Color3(0.98, 0.35, 0.45);
    guideMat.diffuseColor = new Color3(0.98, 0.35, 0.45);
    guideMat.alpha = 0.85;
    guideMat.disableLighting = true;
    registerPart(indicator, guideMat);
  }

  const bloodTint = new Color3(0.38, 0.025, 0.035);
  const applyBloodStain = (intensity01: number): void => {
    if (ghost) return;
    const c = Math.max(0, Math.min(1, Number.isFinite(intensity01) ? intensity01 : 0));
    for (const pm of steelMats) {
      Color3.LerpToRef(baseSteelAlbedo, bloodTint, c * 0.48, pm.albedoColor);
      pm.roughness = Math.max(0.1, baseSteelRoughness - c * 0.12);
    }
    if (stainOverlayMesh && !stainOverlayMesh.isDisposed() && stainOverlayMat) {
      stainOverlayMesh.isVisible = c > 0.02;
      stainOverlayMat.alpha = c * 0.9;
    }
  };

  return { root, meshes, applyBloodStain };
}

/**
 * Builds the X-Ray internal wound channel:
 * - Thin cylinder for `ice_pick` (round shaft)
 * - Tapered flat wedge (`ExtrudeShapeCustom`) aligned to `rollAngleRad` and `channelLengthCm` for bladed weapons
 * Never builds a thick ballistic tube. Assigned dedicated `renderingGroupId` with proper alpha.
 */
export function buildWoundChannelMesh(
  scene: Scene,
  preset: BladePreset,
  entryPoint: Vector3,
  basis: BladeBasis,
  channelLengthCm: number,
  xrayEnabled: boolean,
  name: string
): Mesh | null {
  const lenWorld = Math.max(0.004, channelLengthCm * CM_TO_WORLD);
  if (!isFiniteVector3(entryPoint) || !Number.isFinite(lenWorld)) {
    return null;
  }

  let channelMesh: Mesh;

  if (preset.edgeType === 'round') {
    const r = Math.max(0.0018, preset.maxWidthCm * 0.5 * CM_TO_WORLD);
    channelMesh = MeshBuilder.CreateCylinder(
      name,
      { height: lenWorld, diameterTop: r * 1.2, diameterBottom: r * 2.1, tessellation: 12 },
      scene
    );
    // Bake local cylinder along +Z from z=0 to z=+lenWorld so alignNodeToBladeBasis works identically
    channelMesh.bakeTransformIntoVertices(
      Matrix.RotationX(Math.PI / 2).multiply(Matrix.Translation(0, 0, lenWorld * 0.5))
    );
  } else {
    const halfW = Math.max(0.004, preset.maxWidthCm * 0.5 * CM_TO_WORLD);
    const halfT = Math.max(0.0012, preset.thicknessCm * 0.55 * CM_TO_WORLD);

    // Sharp flat blade wedge cross-section in XY plane (wide along X, thin along Y)
    const shape: Vector3[] = [
      new Vector3(halfW, 0, 0),
      new Vector3(0, halfT, 0),
      new Vector3(-halfW, 0, 0),
      new Vector3(0, -halfT, 0),
      new Vector3(halfW, 0, 0),
    ];

    const segs = 12;
    const path: Vector3[] = [];
    for (let i = 0; i <= segs; i++) {
      path.push(new Vector3(0, 0, (i / segs) * lenWorld));
    }

    // Taper smoothly from entry slit width at z=0 down to sharp tip point at z=lenWorld
    const depthRatio = Math.min(1, channelLengthCm / Math.max(0.1, preset.bladeLengthCm));
    const entryScale = Math.max(0.3, Math.min(1, depthRatio / Math.max(0.2, preset.taperRatio)));

    channelMesh = MeshBuilder.ExtrudeShapeCustom(
      name,
      {
        shape,
        path,
        scaleFunction: (i: number) => {
          const u = i / segs; // 0 = entry skin, 1 = deepest tip
          const remaining = 1 - u;
          return Math.max(0.05, entryScale * Math.pow(remaining, 0.62));
        },
        rotationFunction: () => 0,
        cap: Mesh.CAP_ALL,
        sideOrientation: Mesh.DOUBLESIDE,
      },
      scene
    );
  }

  const mat = new StandardMaterial(`mat_${name}`, scene);
  mat.diffuseColor = new Color3(0.86, 0.08, 0.16);
  mat.emissiveColor = new Color3(0.68, 0.04, 0.10);
  mat.specularColor = new Color3(0.4, 0.15, 0.18);
  mat.alpha = xrayEnabled ? 0.72 : 0.0;
  mat.backFaceCulling = false;
  mat.needDepthPrePass = false;

  channelMesh.material = mat;
  channelMesh.renderingGroupId = STAB_CHANNEL_RENDERING_GROUP;
  channelMesh.isVisible = xrayEnabled;
  tagNonPickable(channelMesh);
  alignNodeToBladeBasis(channelMesh, entryPoint, basis);

  return channelMesh;
}
