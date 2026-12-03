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
  const usesCached = Boolean(
    mat?.metadata && (mat.metadata as { usesCachedTexture?: boolean }).usesCachedTexture
  );
  if (usesCached) {
    if (mat instanceof StandardMaterial) {
      mat.diffuseTexture = null;
      mat.emissiveTexture = null;
    } else if (mat instanceof PBRMaterial) {
      mat.albedoTexture = null;
      mat.emissiveTexture = null;
    }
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

  // Rich wet dark-crimson hemorrhagic halo (wider & slightly more ragged on exit wounds)
  const haloRadius = spec.isExit ? size * 0.44 : size * 0.39;
  const haloGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, haloRadius);
  haloGrad.addColorStop(0, 'rgba(136, 8, 16, 0.92)');
  haloGrad.addColorStop(0.42, 'rgba(148, 12, 22, 0.62)');
  haloGrad.addColorStop(0.75, 'rgba(108, 8, 16, 0.28)');
  haloGrad.addColorStop(1, 'rgba(92, 6, 12, 0.0)');
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, spec.edgeType === 'round' ? 0.9 : spec.isExit ? 0.68 : 0.56);
  ctx.fillStyle = haloGrad;
  ctx.beginPath();
  ctx.arc(0, 0, haloRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Exit wound radiating blood smear droplets around everted margin
  if (spec.isExit) {
    ctx.fillStyle = 'rgba(116, 6, 14, 0.72)';
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + 0.35;
      const dist = size * (0.24 + (i % 3) * 0.055);
      const sx = cx + Math.cos(ang) * dist;
      const sy = cy + Math.sin(ang) * dist * 0.72;
      ctx.beginPath();
      ctx.arc(sx, sy, 4.5 + (i % 3) * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (spec.edgeType === 'round') {
    // Pinpoint circular puncture with wet crimson rim & dark abrasion collar
    ctx.fillStyle = 'rgba(128, 12, 20, 0.92)';
    ctx.beginPath();
    ctx.arc(cx, cy, size * (spec.isExit ? 0.17 : 0.145), 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(22, 2, 6, 0.98)';
    ctx.beginPath();
    ctx.arc(cx, cy, size * (spec.isExit ? 0.10 : 0.085), 0, Math.PI * 2);
    ctx.fill();

    // Radiating micro-splits on skin entry/exit
    ctx.strokeStyle = 'rgba(58, 4, 10, 0.9)';
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * size * 0.06, cy + Math.sin(a) * size * 0.06);
      ctx.lineTo(cx + Math.cos(a) * size * 0.15, cy + Math.sin(a) * size * 0.15);
      ctx.stroke();
    }
  } else if (spec.edgeType === 'double') {
    // Symmetrical double-edge stiletto slit: sharp acute corners on BOTH ends (±X)
    const halfLen = size * 0.39;
    const halfGap = size * (spec.isExit ? 0.088 : 0.07);

    ctx.fillStyle = 'rgba(146, 10, 20, 0.92)';
    ctx.beginPath();
    ctx.moveTo(cx - halfLen - 6, cy);
    ctx.quadraticCurveTo(cx, cy - halfGap * 1.65, cx + halfLen + 6, cy);
    ctx.quadraticCurveTo(cx, cy + halfGap * 1.65, cx - halfLen - 6, cy);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(20, 2, 6, 0.98)';
    ctx.beginPath();
    ctx.moveTo(cx - halfLen, cy);
    ctx.quadraticCurveTo(cx, cy - halfGap, cx + halfLen, cy);
    ctx.quadraticCurveTo(cx, cy + halfGap, cx - halfLen, cy);
    ctx.closePath();
    ctx.fill();

    // Subtle glossy wet tissue highlight along upper slit lip
    ctx.strokeStyle = 'rgba(255, 170, 178, 0.32)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(cx - halfLen * 0.65, cy - halfGap * 0.72);
    ctx.quadraticCurveTo(cx, cy - halfGap * 1.25, cx + halfLen * 0.65, cy - halfGap * 0.72);
    ctx.stroke();
  } else {
    // Single-edge or serrated spine: sharp acute apex on +X (cutting edge), blunt/fishtail or abraded corner on -X (spine)
    const halfLen = size * 0.38;
    const halfGap = size * (spec.isExit ? 0.095 : 0.076);
    const bluntHalf = size * (spec.isExit ? 0.048 : 0.038);

    // Outer wet vital dermal margin
    ctx.fillStyle = 'rgba(148, 12, 22, 0.92)';
    ctx.beginPath();
    ctx.moveTo(cx + halfLen + 7, cy);
    ctx.quadraticCurveTo(cx + halfLen * 0.12, cy - halfGap * 1.65, cx - halfLen, cy - bluntHalf * 1.8);
    ctx.quadraticCurveTo(cx - halfLen - 10, cy, cx - halfLen, cy + bluntHalf * 1.8);
    ctx.quadraticCurveTo(cx + halfLen * 0.12, cy + halfGap * 1.65, cx + halfLen + 7, cy);
    ctx.closePath();
    ctx.fill();

    // Inner dark wound cavity
    ctx.fillStyle = 'rgba(20, 2, 6, 0.98)';
    ctx.beginPath();
    ctx.moveTo(cx + halfLen, cy);
    ctx.quadraticCurveTo(cx + halfLen * 0.1, cy - halfGap, cx - halfLen + 4, cy - bluntHalf);
    // Subtle fishtail split at spine corner
    ctx.lineTo(cx - halfLen - 5, cy - bluntHalf * 1.4);
    ctx.lineTo(cx - halfLen + 1, cy);
    ctx.lineTo(cx - halfLen - 5, cy + bluntHalf * 1.4);
    ctx.lineTo(cx - halfLen + 4, cy + bluntHalf);
    ctx.quadraticCurveTo(cx + halfLen * 0.1, cy + halfGap, cx + halfLen, cy);
    ctx.closePath();
    ctx.fill();

    // Wet specular tissue rim highlight
    ctx.strokeStyle = 'rgba(255, 175, 182, 0.30)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(cx + halfLen * 0.72, cy - halfGap * 0.45);
    ctx.quadraticCurveTo(cx, cy - halfGap * 1.25, cx - halfLen * 0.65, cy - bluntHalf * 1.15);
    ctx.stroke();

    // Serrated spine: draw abraded/scalloped drag marks near the blunt (-X) corner
    if (spec.edgeType === 'serrated') {
      ctx.fillStyle = 'rgba(130, 18, 26, 0.9)';
      for (let i = 0; i < 6; i++) {
        const sx = cx - halfLen - 3 - (i % 2) * 5;
        const sy = cy - bluntHalf * 2.2 + i * (bluntHalf * 0.88);
        ctx.beginPath();
        ctx.arc(sx, sy, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(72, 8, 14, 0.9)';
      ctx.lineWidth = 2.1;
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
 * Falls back cleanly to `cullBackFaces = false` and a tangent-aligned non-pickable plane
 * so entry and exit wounds NEVER silently fail on thin or curved back torso meshes.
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

  // Size decal slightly larger than slit width to include wet crimson margin / hilt bruise halo
  const baseExtentWorld = Math.max(
    isExit ? 0.022 : 0.018,
    slitWidthCm * CM_TO_WORLD * (hiltBruise && !isExit ? 2.25 : isExit ? 1.85 : 1.7)
  );
  const decalSize = new Vector3(baseExtentWorld, baseExtentWorld, 0.065);

  let decal: Mesh | null = null;
  const tryProject = (cullBackFaces: boolean): Mesh | null => {
    try {
      const m = MeshBuilder.CreateDecal(name, sourceMesh, {
        position: position.clone(),
        normal: norm,
        size: decalSize,
        angle,
        cullBackFaces,
      });
      if (m.getTotalVertices() === 0) {
        m.dispose(false, true);
        return null;
      }
      return m;
    } catch {
      return null;
    }
  };

  decal = tryProject(true) ?? tryProject(false);

  // Tangent-aligned surface plane fallback guarantees exit/entry wounds render even across mesh seams
  if (!decal) {
    const plane = MeshBuilder.CreatePlane(name, { size: baseExtentWorld }, scene);
    plane.position.copyFrom(position.add(norm.scale(0.0026)));
    const projectedX = basis.widthAxis.subtract(norm.scale(Vector3.Dot(basis.widthAxis, norm)));
    const xAxis =
      projectedX.lengthSquared() > 1e-6
        ? projectedX.normalize()
        : Vector3.Cross(
            Math.abs(Vector3.Dot(norm, Vector3.Up())) > 0.95 ? Vector3.Right() : Vector3.Up(),
            norm
          ).normalize();
    const yAxis = Vector3.Cross(norm, xAxis).normalize();
    const rotMat = Matrix.Identity();
    Matrix.FromXYZAxesToRef(xAxis, yAxis, norm, rotMat);
    plane.rotationQuaternion = Quaternion.FromRotationMatrix(rotMat);
    decal = plane;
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
  readonly applyBloodStain: (intensity01: number, depthRatio01?: number) => void;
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

  // Rich wet crimson blood coat thickest at the blade tip (v = 0) with organic jagged drip edge
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0.0, 'rgba(92, 4, 10, 0.98)');
  grad.addColorStop(0.32, 'rgba(136, 8, 16, 0.95)');
  grad.addColorStop(0.68, 'rgba(118, 6, 14, 0.78)');
  grad.addColorStop(0.9, 'rgba(84, 4, 10, 0.25)');
  grad.addColorStop(1.0, 'rgba(60, 2, 8, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  // Organic tip-to-edge blood streaks and thick coagulated streaks
  ctx.fillStyle = 'rgba(162, 10, 18, 0.72)';
  for (let i = 0; i < 16; i++) {
    const x = 6 + ((i * 19) % 116);
    const len = 46 + ((i * 23) % 72);
    const rx = 3.5 + (i % 4);
    const ry = len * 0.5;
    ctx.save();
    ctx.translate(x, ry);
    ctx.scale(rx, ry);
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Dark pooling along cutting edge (left/right UV seam)
  const edgeGrad = ctx.createLinearGradient(0, 0, 128, 0);
  edgeGrad.addColorStop(0.0, 'rgba(68, 2, 8, 0.45)');
  edgeGrad.addColorStop(0.18, 'rgba(68, 2, 8, 0.0)');
  edgeGrad.addColorStop(0.82, 'rgba(68, 2, 8, 0.0)');
  edgeGrad.addColorStop(1.0, 'rgba(68, 2, 8, 0.45)');
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(0, 0, 128, 128);

  tex.update();
  cache.set(key, tex);
  return tex;
}

/**
 * Procedurally generates distinct 3D blade + guard + hilt geometry for each preset.
 * STRICT LOCAL ORIGIN:
 * - z = 0 is the guard / ricasso (base of the blade)
 * - Blade spans strictly [0, +bladeLength] (tip at z = +bladeLength)
 * - Handle / hilt spans strictly [-handleLength, 0]
 * - Width along ±X (+X = primary cutting edge), thickness along ±Y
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
  const hiltLen = preset.handleLengthCm * CM_TO_WORLD;
  const maxW = preset.maxWidthCm * CM_TO_WORLD;
  const thick = preset.thicknessCm * CM_TO_WORLD;

  const baseSteelAlbedo =
    preset.id === 'combat_knife'
      ? new Color3(0.46, 0.49, 0.54)
      : preset.id === 'katana'
        ? new Color3(0.90, 0.93, 0.97)
        : new Color3(0.84, 0.88, 0.92);
  const baseSteelMetallic =
    preset.id === 'combat_knife' ? 0.72 : preset.id === 'katana' ? 0.84 : 0.80;
  const baseSteelRoughness =
    preset.id === 'combat_knife' ? 0.28 : preset.id === 'katana' ? 0.18 : 0.22;

  const configurePreviewAlpha = (pm: PBRMaterial, alpha: number): void => {
    if (!ghost) return;
    pm.alpha = alpha;
    pm.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    pm.needDepthPrePass = true;
  };

  // Materials (non-cached, owned by meshes and disposed via mesh.dispose(false, true))
  // Preview mode uses crisp semi-transparent shaded PBR materials (NEVER blinding flat neon cyan)
  const makeBladeMat = (): PBRMaterial => {
    const pm = new PBRMaterial(`${namePrefix}_mat_steel`, scene);
    pm.albedoColor = baseSteelAlbedo.clone();
    pm.metallic = baseSteelMetallic;
    pm.roughness = baseSteelRoughness;
    pm.environmentIntensity = ghost ? 1.45 : 1.35;
    pm.directIntensity = 1.25;
    pm.specularIntensity = 1.25;
    pm.backFaceCulling = false;
    pm.twoSidedLighting = true;
    configurePreviewAlpha(pm, 0.82);
    steelMats.push(pm);
    return pm;
  };

  const makeGripMat = (): PBRMaterial => {
    const pm = new PBRMaterial(`${namePrefix}_mat_grip`, scene);
    if (preset.id === 'ice_pick' || preset.id === 'pocket_knife') {
      pm.albedoColor = new Color3(0.42, 0.24, 0.13);
      pm.metallic = 0.04;
      pm.roughness = 0.58;
    } else if (preset.id === 'katana') {
      pm.albedoColor = new Color3(0.14, 0.15, 0.20);
      pm.metallic = 0.06;
      pm.roughness = 0.68;
    } else {
      pm.albedoColor = new Color3(0.17, 0.18, 0.21);
      pm.metallic = 0.08;
      pm.roughness = 0.64;
    }
    configurePreviewAlpha(pm, 0.85);
    return pm;
  };

  const makeGuardMat = (): PBRMaterial => {
    const pm = new PBRMaterial(`${namePrefix}_mat_guard`, scene);
    if (preset.id === 'katana' || preset.id === 'dagger') {
      pm.albedoColor = new Color3(0.84, 0.68, 0.30);
      pm.metallic = 0.80;
      pm.roughness = 0.24;
    } else {
      pm.albedoColor = new Color3(0.46, 0.50, 0.55);
      pm.metallic = 0.76;
      pm.roughness = 0.28;
    }
    pm.environmentIntensity = 1.25;
    pm.twoSidedLighting = true;
    configurePreviewAlpha(pm, 0.85);
    return pm;
  };

  const makePreviewEdgeAccentMat = (): StandardMaterial => {
    const em = new StandardMaterial(`${namePrefix}_mat_edge_accent`, scene);
    em.diffuseColor = new Color3(0.95, 0.14, 0.22);
    em.emissiveColor = new Color3(0.88, 0.10, 0.18);
    em.specularColor = new Color3(0.2, 0.05, 0.05);
    em.alpha = 0.94;
    em.disableLighting = true;
    return em;
  };

  const registerPart = (mesh: Mesh, mat: StandardMaterial | PBRMaterial): Mesh => {
    mesh.material = mat;
    mesh.parent = root;
    mesh.renderingGroupId = 0;
    tagNonPickable(mesh);
    meshes.push(mesh);
    return mesh;
  };

  let stainOverlayMesh: Mesh | null = null;
  let stainOverlayMat: PBRMaterial | null = null;
  let stainRibbonSteps = 0;
  let stainIndicesPerStep = 0;
  let stainIsRoundShaft = false;

  // --- 1. BLADE GEOMETRY: strictly [0, +bladeLen] (guard at z=0, tip at z=+bladeLen) ---
  if (preset.edgeType === 'round') {
    // Ice Pick: cylindrical steel shaft [0, shaftLen] + conical needle tip [shaftLen, bladeLen]
    const tipLen = Math.min(0.028, bladeLen * 0.22);
    const shaftLen = Math.max(0.02, bladeLen - tipLen);
    const radius = Math.max(0.0018, maxW * 0.5);

    const shaftMesh = MeshBuilder.CreateCylinder(
      `${namePrefix}_shaft`,
      { height: shaftLen, diameter: radius * 2, tessellation: 14 },
      scene
    );
    shaftMesh.rotation.x = Math.PI / 2;
    shaftMesh.position.z = shaftLen * 0.5;
    registerPart(shaftMesh, makeBladeMat());

    const tipMesh = MeshBuilder.CreateCylinder(
      `${namePrefix}_tip`,
      { height: tipLen, diameterTop: 0.0004, diameterBottom: radius * 2, tessellation: 14 },
      scene
    );
    tipMesh.rotation.x = Math.PI / 2;
    tipMesh.position.z = shaftLen + tipLen * 0.5;
    registerPart(tipMesh, makeBladeMat());

    if (ghost) {
      // Crisp crimson tip highlight on Ice Pick preview
      const tipAccent = MeshBuilder.CreateCylinder(
        `${namePrefix}_tip_accent`,
        { height: tipLen * 0.95, diameterTop: 0.0006, diameterBottom: radius * 2.25, tessellation: 12 },
        scene
      );
      tipAccent.rotation.x = Math.PI / 2;
      tipAccent.position.z = shaftLen + tipLen * 0.52;
      registerPart(tipAccent, makePreviewEdgeAccentMat());
    } else {
      stainIsRoundShaft = true;
      stainOverlayMesh = MeshBuilder.CreateCylinder(
        `${namePrefix}_blood_overlay`,
        { height: bladeLen, diameterTop: radius * 1.15, diameterBottom: radius * 2.32, tessellation: 12 },
        scene
      );
      // Bake vertices [0 -> -bladeLen] and anchor position at tip z = +bladeLen so scaling.z coats from tip inward
      stainOverlayMesh.bakeTransformIntoVertices(
        Matrix.RotationX(Math.PI / 2).multiply(Matrix.Translation(0, 0, -bladeLen * 0.5))
      );
      stainOverlayMesh.position.z = bladeLen;
    }
  } else {
    // Tapered beveled blade ribbon from tip (u=0, z=+bladeLen) down to guard/ricasso (u=1, z=0)
    const steps = preset.id === 'katana' ? 24 : 16;
    const rings: Vector3[][] = [];
    const stainRings: Vector3[][] = [];
    const primaryEdgePath: Vector3[] = [];
    const secondaryEdgePath: Vector3[] = [];
    const taperSpan = Math.max(0.15, preset.taperRatio);

    for (let i = 0; i <= steps; i++) {
      const u = i / steps; // 0 = tip (+bladeLen), 1 = guard/ricasso (0)
      const z = (1 - u) * bladeLen;

      const taperU = Math.min(1, u / taperSpan);
      let widthScale = u === 0 ? 0.02 : 0.06 + 0.94 * Math.pow(taperU, 0.68);
      if (preset.id === 'chef_knife') {
        widthScale = u === 0 ? 0.02 : 0.08 + 0.92 * Math.pow(u, 0.78);
      } else if (preset.id === 'combat_knife' && u < 0.25) {
        widthScale = 0.03 + 0.72 * Math.pow(u / 0.25, 0.85);
      }

      const halfW = maxW * 0.5 * widthScale;
      const halfT = Math.max(0.0004, thick * 0.5 * (0.28 + 0.72 * Math.pow(u, 0.55)));
      const soriOffset = preset.id === 'katana' ? -0.016 * Math.sin(u * Math.PI) : 0;

      primaryEdgePath.push(new Vector3(halfW + soriOffset + 0.0006, 0, z));

      if (preset.edgeType === 'double') {
        secondaryEdgePath.push(new Vector3(-halfW + soriOffset - 0.0006, 0, z));
        rings.push([
          new Vector3(halfW + soriOffset, 0, z),
          new Vector3(soriOffset, halfT, z),
          new Vector3(-halfW + soriOffset, 0, z),
          new Vector3(soriOffset, -halfT, z),
          new Vector3(halfW + soriOffset, 0, z),
        ]);
      } else {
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

      if (!ghost) {
        const offY = halfT + 0.00055;
        stainRings.push([
          new Vector3(halfW * 1.04 + soriOffset, 0, z),
          new Vector3(soriOffset, offY, z),
          new Vector3(-halfW * 0.90 + soriOffset, offY * 0.88, z),
          new Vector3(-halfW * 0.90 + soriOffset, -offY * 0.88, z),
          new Vector3(soriOffset, -offY, z),
          new Vector3(halfW * 1.04 + soriOffset, 0, z),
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

    if (ghost) {
      // Sleek crimson-red highlight strictly along cutting edge (+X, and -X for double-edge) + tip
      const accentMat = makePreviewEdgeAccentMat();
      const edgeTube = MeshBuilder.CreateTube(
        `${namePrefix}_edge_accent`,
        { path: primaryEdgePath, radius: 0.0011, tessellation: 6 },
        scene
      );
      registerPart(edgeTube, accentMat);

      if (secondaryEdgePath.length >= 2) {
        const edgeTube2 = MeshBuilder.CreateTube(
          `${namePrefix}_edge_accent_2`,
          { path: secondaryEdgePath, radius: 0.0011, tessellation: 6 },
          scene
        );
        registerPart(edgeTube2, accentMat);
      }

      const tipGlow = MeshBuilder.CreateSphere(
        `${namePrefix}_tip_accent`,
        { diameter: 0.0046, segments: 8 },
        scene
      );
      tipGlow.position.set(0, 0, bladeLen);
      registerPart(tipGlow, accentMat);
    } else if (stainRings.length >= 2) {
      stainRibbonSteps = stainRings.length - 1;
      const ptsPerRing = stainRings[0].length;
      stainIndicesPerStep = (ptsPerRing - 1) * 6;
      stainOverlayMesh = MeshBuilder.CreateRibbon(
        `${namePrefix}_blood_overlay`,
        {
          pathArray: stainRings,
          closeArray: false,
          closePath: false,
          sideOrientation: Mesh.FRONTSIDE,
        },
        scene
      );
      stainOverlayMesh.createNormals(false);
    }

    // Procedural spine serration teeth for combat_knife inside [0, +bladeLen]
    if (preset.edgeType === 'serrated') {
      const toothCount = 7;
      for (let t = 0; t < toothCount; t++) {
        const frac = 0.42 + (t / toothCount) * 0.44;
        const tooth = MeshBuilder.CreateBox(
          `${namePrefix}_serration_${t}`,
          { width: maxW * 0.16, height: thick * 0.88, depth: 0.0042 },
          scene
        );
        tooth.position.set(-maxW * 0.44, 0, (1 - frac) * bladeLen);
        tooth.rotation.y = 0.25;
        registerPart(tooth, makeBladeMat());
      }
    }
  }

  if (stainOverlayMesh) {
    stainOverlayMat = new PBRMaterial(`${namePrefix}_mat_blood_overlay`, scene);
    stainOverlayMat.albedoTexture = getCachedStabBladeStainTexture(scene);
    stainOverlayMat.useAlphaFromAlbedoTexture = true;
    stainOverlayMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    stainOverlayMat.albedoColor = new Color3(0.86, 0.05, 0.08);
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
    stainOverlayMat.metadata = { usesCachedTexture: true };
    stainOverlayMesh.isVisible = false;
    registerPart(stainOverlayMesh, stainOverlayMat);
  }

  // --- 2. GUARD / BOLSTER: flush at z = 0 (strict physical stop boundary) ---
  let guardDepth = 0;
  if (preset.hasGuard) {
    if (preset.id === 'katana') {
      const habaki = MeshBuilder.CreateBox(
        `${namePrefix}_habaki`,
        { width: maxW * 1.15, height: thick * 1.65, depth: 0.022 },
        scene
      );
      habaki.position.z = 0.011;
      registerPart(habaki, makeGuardMat());

      guardDepth = 0.006;
      const tsuba = MeshBuilder.CreateCylinder(
        `${namePrefix}_tsuba`,
        { height: guardDepth, diameter: 0.072, tessellation: 22 },
        scene
      );
      tsuba.rotation.x = Math.PI / 2;
      tsuba.position.z = -guardDepth * 0.5;
      registerPart(tsuba, makeGuardMat());
    } else if (preset.id === 'chef_knife') {
      guardDepth = 0.014;
      const bolster = MeshBuilder.CreateBox(
        `${namePrefix}_bolster`,
        { width: maxW * 0.72, height: thick * 3.4, depth: guardDepth },
        scene
      );
      bolster.position.set(-maxW * 0.10, 0, -guardDepth * 0.5);
      registerPart(bolster, makeGuardMat());
    } else {
      guardDepth = 0.009;
      const guard = MeshBuilder.CreateBox(
        `${namePrefix}_guard`,
        { width: maxW * 2.1, height: Math.max(0.016, thick * 3.2), depth: guardDepth },
        scene
      );
      guard.position.z = -guardDepth * 0.5;
      registerPart(guard, makeGuardMat());
    }
  }

  // --- 3. HILT / HANDLE: strictly [-hiltLen, 0] ---
  const gripSpan = Math.max(0.04, hiltLen - guardDepth);
  if (preset.id === 'ice_pick') {
    const handle = MeshBuilder.CreateCylinder(
      `${namePrefix}_hilt`,
      { height: gripSpan, diameterTop: 0.015, diameterBottom: 0.024, tessellation: 14 },
      scene
    );
    handle.rotation.x = Math.PI / 2;
    handle.position.z = -(guardDepth + gripSpan * 0.5);
    registerPart(handle, makeGripMat());
  } else {
    const gripWidth =
      preset.id === 'katana'
        ? 0.032
        : Math.max(0.022, Math.min(0.034, maxW * 0.78));
    const gripThick = preset.id === 'katana' ? 0.022 : 0.018;
    const hasPommel = preset.id === 'dagger' || preset.id === 'combat_knife';
    const pommelLen = hasPommel ? 0.014 : 0;
    const mainGripLen = Math.max(0.04, gripSpan - pommelLen);

    const handle = MeshBuilder.CreateBox(
      `${namePrefix}_hilt`,
      { width: gripWidth, height: gripThick, depth: mainGripLen },
      scene
    );
    handle.position.set(
      preset.id === 'chef_knife' ? -maxW * 0.16 : 0,
      0,
      -(guardDepth + mainGripLen * 0.5)
    );
    registerPart(handle, makeGripMat());

    if (hasPommel) {
      const pommel = MeshBuilder.CreateCylinder(
        `${namePrefix}_pommel`,
        { height: pommelLen, diameter: gripWidth * 1.02, tessellation: 12 },
        scene
      );
      pommel.rotation.x = Math.PI / 2;
      pommel.position.z = -(guardDepth + mainGripLen + pommelLen * 0.5);
      registerPart(pommel, makeGuardMat());
    }
  }

  const bloodTint = new Color3(0.46, 0.025, 0.038);
  const applyBloodStain = (intensity01: number, depthRatio01 = 0.85): void => {
    if (ghost) return;
    const c = Math.max(0, Math.min(1, Number.isFinite(intensity01) ? intensity01 : 0));
    const depthFrac = Math.max(0.12, Math.min(1, Number.isFinite(depthRatio01) ? depthRatio01 : 0.85));
    for (const pm of steelMats) {
      // Keep gleaming steel visible while subtly tinting & adding wet gloss under blood
      Color3.LerpToRef(baseSteelAlbedo, bloodTint, c * 0.24 * depthFrac, pm.albedoColor);
      pm.roughness = Math.max(0.14, baseSteelRoughness - c * 0.06);
      pm.clearCoat.isEnabled = c > 0.12;
      pm.clearCoat.intensity = c * 0.7;
      pm.clearCoat.roughness = 0.06;
    }
    if (stainOverlayMesh && !stainOverlayMesh.isDisposed() && stainOverlayMat) {
      stainOverlayMesh.isVisible = c > 0.02;
      stainOverlayMat.alpha = Math.min(0.96, c * 0.96);
      if (stainIsRoundShaft) {
        stainOverlayMesh.scaling.z = depthFrac;
      } else if (stainRibbonSteps > 0 && stainOverlayMesh.subMeshes.length > 0) {
        const activeSteps = Math.max(1, Math.min(stainRibbonSteps, Math.ceil(depthFrac * stainRibbonSteps)));
        stainOverlayMesh.subMeshes[0].indexCount = activeSteps * stainIndicesPerStep;
      }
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
