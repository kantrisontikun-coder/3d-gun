import {
  BaseTexture,
  Color3,
  Constants,
  Material,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  RawCubeTexture,
  RawTexture,
  Scene,
  Texture,
  TransformNode,
  Vector3,
  VertexBuffer,
  VertexData,
} from '@babylonjs/core';

/**
 * Supported high-detail procedural weapon archetypes.
 */
export type HDWeaponArchetype =
  | 'katana'
  | 'chef_knife'
  | 'combat_knife'
  | 'dagger'
  | 'pocket_knife'
  | 'ice_pick'
  | 'box_cutter'
  | 'machete'
  | 'meat_cleaver'
  | 'hatchet';

/**
 * Canonical 1:1 real-world weapon dimensions in meters (1.0 m = 100 cm).
 *
 * Strict Z-origin guarantee:
 * - `z = 0` is the guard/ricasso junction where blade meets handle
 * - Blade extends strictly along `[0, +bladeLengthM]`
 * - Handle/hilt/guard extends strictly along `[-handleLengthM, 0]`
 */
export interface HDWeaponDimensionsMeters {
  readonly bladeLengthM: number;
  readonly handleLengthM: number;
  readonly totalLengthM: number;
  readonly bladeWidthM: number;
  readonly spineThicknessM: number;
}

export const HD_WEAPON_DIMENSIONS_M: Readonly<Record<HDWeaponArchetype, HDWeaponDimensionsMeters>> = {
  katana: {
    bladeLengthM: 0.65,
    handleLengthM: 0.26,
    totalLengthM: 0.91,
    bladeWidthM: 0.0315,
    spineThicknessM: 0.0072,
  },
  chef_knife: {
    bladeLengthM: 0.20,
    handleLengthM: 0.13,
    totalLengthM: 0.33,
    bladeWidthM: 0.046,
    spineThicknessM: 0.0029,
  },
  combat_knife: {
    bladeLengthM: 0.175,
    handleLengthM: 0.13,
    totalLengthM: 0.305,
    bladeWidthM: 0.033,
    spineThicknessM: 0.0054,
  },
  dagger: {
    bladeLengthM: 0.16,
    handleLengthM: 0.125,
    totalLengthM: 0.285,
    bladeWidthM: 0.025,
    spineThicknessM: 0.0064,
  },
  pocket_knife: {
    bladeLengthM: 0.085,
    handleLengthM: 0.105,
    totalLengthM: 0.19,
    bladeWidthM: 0.0185,
    spineThicknessM: 0.0028,
  },
  ice_pick: {
    bladeLengthM: 0.15,
    handleLengthM: 0.105,
    totalLengthM: 0.255,
    bladeWidthM: 0.0048,
    spineThicknessM: 0.0048,
  },
  box_cutter: {
    bladeLengthM: 0.04,
    handleLengthM: 0.105,
    totalLengthM: 0.145,
    bladeWidthM: 0.018,
    spineThicknessM: 0.00076,
  },
  machete: {
    bladeLengthM: 0.44,
    handleLengthM: 0.14,
    totalLengthM: 0.58,
    bladeWidthM: 0.062,
    spineThicknessM: 0.0038,
  },
  meat_cleaver: {
    bladeLengthM: 0.19,
    handleLengthM: 0.135,
    totalLengthM: 0.325,
    bladeWidthM: 0.092,
    spineThicknessM: 0.0046,
  },
  hatchet: {
    bladeLengthM: 0.105,
    handleLengthM: 0.255,
    totalLengthM: 0.36,
    bladeWidthM: 0.12,
    spineThicknessM: 0.028,
  },
};

/**
 * Default blade lengths in centimeters (100 cm = 1.0 meter).
 */
export const HD_WEAPON_DEFAULT_BLADE_LENGTH_CM: Readonly<Record<HDWeaponArchetype, number>> = {
  katana: HD_WEAPON_DIMENSIONS_M.katana.bladeLengthM * 100,
  chef_knife: HD_WEAPON_DIMENSIONS_M.chef_knife.bladeLengthM * 100,
  combat_knife: HD_WEAPON_DIMENSIONS_M.combat_knife.bladeLengthM * 100,
  dagger: HD_WEAPON_DIMENSIONS_M.dagger.bladeLengthM * 100,
  pocket_knife: HD_WEAPON_DIMENSIONS_M.pocket_knife.bladeLengthM * 100,
  ice_pick: HD_WEAPON_DIMENSIONS_M.ice_pick.bladeLengthM * 100,
  box_cutter: HD_WEAPON_DIMENSIONS_M.box_cutter.bladeLengthM * 100,
  machete: HD_WEAPON_DIMENSIONS_M.machete.bladeLengthM * 100,
  meat_cleaver: HD_WEAPON_DIMENSIONS_M.meat_cleaver.bladeLengthM * 100,
  hatchet: HD_WEAPON_DIMENSIONS_M.hatchet.bladeLengthM * 100,
};

export const HD_WEAPON_ARCHETYPES: readonly HDWeaponArchetype[] = [
  'katana',
  'chef_knife',
  'combat_knife',
  'dagger',
  'pocket_knife',
  'ice_pick',
  'box_cutter',
  'machete',
  'meat_cleaver',
  'hatchet',
];

const DEFAULT_WORLD_UNITS_PER_CM = 0.01;
const STUDIO_CUBE_SIZE = 16;
const STUDIO_EQUIRECT_W = 64;
const STUDIO_EQUIRECT_H = 32;
const BLOOD_TEX_WIDTH = 256;
const BLOOD_TEX_HEIGHT = 64;
const BLOOD_SHELL_NORMAL_OFFSET = 0.00032;

const BLADE_SURFACE_SUFFIXES: readonly string[] = [
  '_blade_body',
  '_blade_bevel',
  '_blade_fuller',
  '_steel_shaft',
  '_needle_tip',
  '_razor_body',
  '_razor_bevel',
  '_cleaver_body',
  '_cleaver_bevel',
  '_axe_head_body',
  '_axe_bit_bevel',
];

interface WeaponInstanceState {
  readonly scene: Scene;
  readonly archetype: HDWeaponArchetype;
  readonly prefix: string;
  readonly ownedMaterials: Material[];
  readonly bloodMesh: Mesh | null;
  bloodMat: PBRMaterial | null;
  bloodTex: RawTexture | null;
}

/** Tracks per-weapon owned materials and blood-coat overlay state for clean updates & disposal. */
const weaponStateByRoot = new WeakMap<TransformNode, WeaponInstanceState>();

/** Scene-cached lightweight in-memory studio reflection texture (prevents black PBR steel when scene.environmentTexture is null). */
const studioReflectionCache = new WeakMap<Scene, BaseTexture>();

/** Module-level cached RGBA pixel buffers so procedural textures are synthesized once. */
let cachedStudioCubeFaces: Uint8Array[] | null = null;
let cachedStudioEquirectPixels: Uint8Array | null = null;
let cachedBloodMaskPixels: Uint8Array | null = null;

interface WeaponMaterialSet {
  readonly spineSteel: PBRMaterial;
  readonly razorBevel: PBRMaterial;
  readonly grip: PBRMaterial;
  readonly gripAccent: PBRMaterial;
  readonly hardware: PBRMaterial;
  readonly all: Material[];
}

interface BuildContext {
  readonly scene: Scene;
  readonly root: TransformNode;
  readonly prefix: string;
  readonly mats: WeaponMaterialSet;
  readonly bladeMeshes: Mesh[];
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Generates 6 lightweight 16x16 RGBA cubemap faces representing a crisp overhead/horizon
 * photography softbox studio. Guarantees bright metallic highlights on every blade orientation
 * even when `scene.environmentTexture` is null.
 */
function getStudioCubeFaceBuffers(): Uint8Array[] {
  if (cachedStudioCubeFaces) {
    return cachedStudioCubeFaces;
  }

  const size = STUDIO_CUBE_SIZE;
  const faces: Uint8Array[] = [];

  // Cube face order in WebGL / Babylon RawCubeTexture: +X, -X, +Y, -Y, +Z, -Z
  for (let face = 0; face < 6; face++) {
    const buf = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      const v = (y + 0.5) / size; // 0 = top, 1 = bottom
      for (let x = 0; x < size; x++) {
        const u = (x + 0.5) / size;
        const idx = (y * size + x) * 4;

        let r = 165;
        let g = 176;
        let b = 192;

        if (face === 2) {
          // +Y: bright cool-white overhead studio softbox
          const dx = u - 0.5;
          const dy = v - 0.5;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const core = 1 - smoothstep(0.18, 0.68, dist);
          r = Math.round(205 + 50 * core);
          g = Math.round(215 + 40 * core);
          b = Math.round(228 + 27 * core);
        } else if (face === 3) {
          // -Y: lifted steel-slate studio floor bounce (never pitch black)
          const dx = u - 0.5;
          const dy = v - 0.5;
          const center = 1 - smoothstep(0.15, 0.72, Math.sqrt(dx * dx + dy * dy));
          r = Math.round(96 + 38 * center);
          g = Math.round(106 + 40 * center);
          b = Math.round(122 + 44 * center);
        } else {
          // Side walls (+X, -X, +Z, -Z): bright upper studio key strip + horizon sheen + floor bounce
          const upperSoftbox = Math.exp(-Math.pow((v - 0.22) / 0.17, 2));
          const horizonRim = Math.exp(-Math.pow((v - 0.52) / 0.12, 2));
          const sideStrip = Math.exp(-Math.pow((u - (face % 2 === 0 ? 0.34 : 0.66)) / 0.22, 2));
          const lum =
            0.44 +
            0.34 * upperSoftbox +
            0.22 * horizonRim +
            0.18 * sideStrip * (1 - 0.45 * v);
          r = Math.round(clamp(lum * 238, 92, 255));
          g = Math.round(clamp(lum * 246, 102, 255));
          b = Math.round(clamp(lum * 255, 116, 255));
        }

        buf[idx] = r;
        buf[idx + 1] = g;
        buf[idx + 2] = b;
        buf[idx + 3] = 255;
      }
    }
    faces.push(buf);
  }

  cachedStudioCubeFaces = faces;
  return faces;
}

function getStudioEquirectBuffers(): Uint8Array {
  if (cachedStudioEquirectPixels) {
    return cachedStudioEquirectPixels;
  }

  const w = STUDIO_EQUIRECT_W;
  const h = STUDIO_EQUIRECT_H;
  const buf = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h; // 0 = zenith (+Y), 1 = nadir (-Y)
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const idx = (y * w + x) * 4;
      const zenith = 1 - smoothstep(0.0, 0.35, v);
      const keyBand = Math.exp(-Math.pow((v - 0.36) / 0.12, 2)) * (0.7 + 0.3 * Math.cos(u * Math.PI * 4));
      const horizonRim = Math.exp(-Math.pow((v - 0.54) / 0.08, 2));
      const lum = 0.42 + 0.42 * zenith + 0.26 * keyBand + 0.16 * horizonRim;
      buf[idx] = Math.round(clamp(lum * 238, 92, 255));
      buf[idx + 1] = Math.round(clamp(lum * 246, 102, 255));
      buf[idx + 2] = Math.round(clamp(lum * 255, 116, 255));
      buf[idx + 3] = 255;
    }
  }
  cachedStudioEquirectPixels = buf;
  return buf;
}

/**
 * Returns a lightweight in-memory studio reflection texture cached once per `Scene`.
 * Uses a mipmapped `RawCubeTexture` in WebGL/WebGPU scenes and falls back seamlessly
 * to an equirectangular `RawTexture` in headless/constrained engines (e.g. `NullEngine`).
 * Automatically disposed when the scene itself is disposed.
 */
function getStudioReflectionFallback(scene: Scene): BaseTexture {
  const existing = studioReflectionCache.get(scene);
  if (existing) {
    return existing;
  }

  const createEquirectFallback = (): RawTexture => {
    const equirect = new RawTexture(
      getStudioEquirectBuffers(),
      STUDIO_EQUIRECT_W,
      STUDIO_EQUIRECT_H,
      Constants.TEXTUREFORMAT_RGBA,
      scene,
      true,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
      Constants.TEXTURETYPE_UNSIGNED_BYTE
    );
    equirect.name = 'hd_weapon_studio_reflection_equirect_fallback';
    equirect.coordinatesMode = Texture.FIXED_EQUIRECTANGULAR_MODE;
    equirect.level = 1.15;
    return equirect;
  };

  let refTex: BaseTexture;
  const isNullEngine = scene.getEngine().name === 'NullEngine';
  if (isNullEngine) {
    refTex = createEquirectFallback();
  } else {
    try {
      const cubeTex = new RawCubeTexture(
        scene,
        getStudioCubeFaceBuffers(),
        STUDIO_CUBE_SIZE,
        Constants.TEXTUREFORMAT_RGBA,
        Constants.TEXTURETYPE_UNSIGNED_BYTE,
        true,
        false,
        Texture.TRILINEAR_SAMPLINGMODE
      );
      cubeTex.name = 'hd_weapon_studio_reflection_fallback';
      cubeTex.level = 1.15;
      refTex = cubeTex;
    } catch {
      refTex = createEquirectFallback();
    }
  }

  studioReflectionCache.set(scene, refTex);
  scene.onDisposeObservable.addOnce(() => {
    const cached = studioReflectionCache.get(scene);
    if (cached) {
      studioReflectionCache.delete(scene);
      cached.dispose();
    }
  });

  return refTex;
}

/**
 * Synthesizes a 256x64 RGBA wet dark-crimson blood mask with an organic irregular wavy
 * meniscus and forward streak drips centered around `u = 0.5`.
 * - `u < boundary(v)`: opaque glossy dark-crimson arterial/venous blood with subtle clot mottling
 * - `u ≈ boundary(v)`: slightly brighter wet ruby meniscus with smooth feathered edge
 * - `u > boundary(v)`: transparent (`alpha = 0`)
 */
function getBloodMaskPixels(): Uint8Array {
  if (cachedBloodMaskPixels) {
    return cachedBloodMaskPixels;
  }

  const w = BLOOD_TEX_WIDTH;
  const h = BLOOD_TEX_HEIGHT;
  const data = new Uint8Array(w * h * 4);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    const a = v * Math.PI * 2;

    // Periodic multi-harmonic irregular wet boundary curve around u = 0.50 (stays within [0.42, 0.606])
    const wave =
      0.032 * Math.sin(a * 2 + 0.4) +
      0.022 * Math.sin(a * 5 - 1.1) +
      0.015 * Math.cos(a * 9 + 2.3) +
      0.009 * Math.sin(a * 15 - 0.6);
    const dripStreak = 0.028 * Math.pow(Math.max(0, Math.sin(a * 3 + 1.2)), 6);
    const boundaryU = 0.5 + wave + dripStreak;

    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const idx = (y * w + x) * 4;
      const distInside = boundaryU - u;

      if (distInside <= -0.012) {
        data[idx] = 90;
        data[idx + 1] = 6;
        data[idx + 2] = 10;
        data[idx + 3] = 0;
        continue;
      }

      // Smooth organic wet edge feathering
      const edgeMask = smoothstep(-0.012, 0.026, distInside);
      // Organic 2D venous/arterial pooling mottling
      const mottle =
        0.5 +
        0.28 * Math.sin(u * 26 + a * 3) +
        0.22 * Math.cos(u * 48 - a * 5 + 0.8);
      const tipPooling = clamp(1 - u * 1.4, 0, 1);
      const meniscusRim = 1 - smoothstep(0.0, 0.075, distInside);

      // Rich wet crimson core (#8A0B13–#B80F1A) with vivid oxygenated ruby meniscus rim
      const r = clamp(152 + 42 * mottle + 34 * meniscusRim - 12 * tipPooling, 134, 224);
      const g = clamp(12 + 7 * mottle + 10 * meniscusRim, 9, 30);
      const b = clamp(18 + 9 * mottle + 12 * meniscusRim, 13, 38);
      const alpha = edgeMask * (0.88 + 0.10 * tipPooling - 0.14 * meniscusRim * (1 - mottle));

      data[idx] = Math.round(r);
      data[idx + 1] = Math.round(g);
      data[idx + 2] = Math.round(b);
      data[idx + 3] = Math.round(clamp(alpha, 0, 1) * 255);
    }
  }

  cachedBloodMaskPixels = data;
  return data;
}

function isBladeCoatTargetName(meshName: string): boolean {
  for (let i = 0; i < BLADE_SURFACE_SUFFIXES.length; i++) {
    if (meshName.endsWith(BLADE_SURFACE_SUFFIXES[i])) {
      return true;
    }
  }
  return false;
}

function attachPart(mesh: Mesh, material: Material, ctx: BuildContext): Mesh {
  mesh.material = material;
  mesh.parent = ctx.root;
  mesh.isPickable = false;
  mesh.metadata = { isHDWeaponVisual: true };
  if (isBladeCoatTargetName(mesh.name)) {
    ctx.bladeMeshes.push(mesh);
  }
  return mesh;
}

interface PBRCreationOptions {
  readonly albedo: Color3;
  readonly metallic: number;
  readonly roughness: number;
  readonly emissive?: Color3;
  readonly doubleSided?: boolean;
  readonly clearCoatIntensity?: number;
  readonly clearCoatRoughness?: number;
  readonly useStudioFallback?: boolean;
  readonly environmentIntensity?: number;
}

function createPBR(name: string, scene: Scene, opts: PBRCreationOptions): PBRMaterial {
  const mat = new PBRMaterial(name, scene);
  mat.albedoColor = opts.albedo;
  mat.metallic = opts.metallic;
  mat.roughness = opts.roughness;

  if (opts.emissive) {
    mat.emissiveColor = opts.emissive;
  }
  if (opts.doubleSided) {
    mat.backFaceCulling = false;
  }
  if (opts.clearCoatIntensity !== undefined && opts.clearCoatIntensity > 0) {
    mat.clearCoat.isEnabled = true;
    mat.clearCoat.intensity = opts.clearCoatIntensity;
    mat.clearCoat.roughness = opts.clearCoatRoughness ?? 0.12;
  }
  if (opts.useStudioFallback) {
    // Guarantee crisp specular reflections even when the host scene has no environmentTexture
    if (!scene.environmentTexture) {
      mat.reflectionTexture = getStudioReflectionFallback(scene);
    }
    mat.environmentIntensity = opts.environmentIntensity ?? 1.2;
    mat.directIntensity = 1.25;
    mat.metallicF0Factor = 0.88;
  }
  return mat;
}

function createMaterialSet(archetype: HDWeaponArchetype, prefix: string, scene: Scene): WeaponMaterialSet {
  // Bright steel defaults tuned so blades ALWAYS gleam even with scene.environmentTexture === null
  let spineAlbedo = new Color3(0.74, 0.77, 0.82);
  let spineMetallic = 0.82;
  let spineRoughness = 0.28;
  let spineEmissive = new Color3(0.065, 0.072, 0.084);

  let bevelAlbedo = new Color3(0.95, 0.97, 1.0);
  let bevelRoughness = 0.08;

  let gripAlbedo = new Color3(0.14, 0.15, 0.17);
  let gripRoughness = 0.7;

  let gripAccentAlbedo = new Color3(0.28, 0.3, 0.34);
  let gripAccentMetallic = 0.15;
  let gripAccentRoughness = 0.52;

  let hardwareAlbedo = new Color3(0.76, 0.79, 0.84);
  let hardwareMetallic = 0.84;
  let hardwareRoughness = 0.24;

  switch (archetype) {
    case 'katana':
      spineAlbedo = new Color3(0.8, 0.83, 0.88);
      spineMetallic = 0.85;
      spineRoughness = 0.22;
      spineEmissive = new Color3(0.08, 0.088, 0.102);
      bevelAlbedo = new Color3(0.97, 0.985, 1.0);
      bevelRoughness = 0.06;
      gripAlbedo = new Color3(0.1, 0.11, 0.16); // Deep indigo-charcoal tsuka-ito cord
      gripRoughness = 0.78;
      gripAccentAlbedo = new Color3(0.8, 0.77, 0.7); // Pale samegawa rayskin core
      gripAccentMetallic = 0.02;
      gripAccentRoughness = 0.66;
      hardwareAlbedo = new Color3(0.84, 0.68, 0.3); // Bright antiqued brass habaki & fittings
      hardwareMetallic = 0.84;
      hardwareRoughness = 0.22;
      break;

    case 'chef_knife':
      spineAlbedo = new Color3(0.82, 0.85, 0.89);
      spineMetallic = 0.84;
      spineRoughness = 0.22;
      spineEmissive = new Color3(0.08, 0.086, 0.096);
      gripAlbedo = new Color3(0.13, 0.14, 0.16); // Matte POM ergonomic scales
      gripRoughness = 0.56;
      gripAccentAlbedo = new Color3(0.82, 0.85, 0.89); // Stainless full-tang & rivets
      gripAccentMetallic = 0.85;
      gripAccentRoughness = 0.2;
      hardwareAlbedo = new Color3(0.8, 0.83, 0.87); // Forged steel bolster
      hardwareMetallic = 0.84;
      hardwareRoughness = 0.22;
      break;

    case 'combat_knife':
      // Satin tactical gunmetal (luminous cool dark-steel, never pitch black!)
      spineAlbedo = new Color3(0.38, 0.41, 0.46);
      spineMetallic = 0.76;
      spineRoughness = 0.34;
      spineEmissive = new Color3(0.05, 0.056, 0.066);
      bevelAlbedo = new Color3(0.92, 0.95, 0.98);
      bevelRoughness = 0.09;
      gripAlbedo = new Color3(0.13, 0.14, 0.16); // Matte ribbed tactical rubber
      gripRoughness = 0.82;
      gripAccentAlbedo = new Color3(0.22, 0.24, 0.28); // Recessed fuller groove
      gripAccentMetallic = 0.58;
      gripAccentRoughness = 0.44;
      hardwareAlbedo = new Color3(0.42, 0.45, 0.5); // Parkerized steel guard & pommel
      hardwareMetallic = 0.8;
      hardwareRoughness = 0.32;
      break;

    case 'dagger':
      spineAlbedo = new Color3(0.76, 0.79, 0.84);
      spineMetallic = 0.85;
      spineRoughness = 0.23;
      spineEmissive = new Color3(0.075, 0.082, 0.094);
      bevelAlbedo = new Color3(0.96, 0.98, 1.0);
      bevelRoughness = 0.07;
      gripAlbedo = new Color3(0.16, 0.14, 0.15); // Dark fluted leather/ebony spindle
      gripRoughness = 0.64;
      gripAccentAlbedo = new Color3(0.78, 0.62, 0.28); // Brass wire grip bands
      gripAccentMetallic = 0.82;
      gripAccentRoughness = 0.25;
      hardwareAlbedo = new Color3(0.82, 0.66, 0.3); // Antiqued brass crossguard & pommel
      hardwareMetallic = 0.84;
      hardwareRoughness = 0.24;
      break;

    case 'pocket_knife':
      spineAlbedo = new Color3(0.78, 0.81, 0.85); // Bright stonewashed brushed steel
      spineMetallic = 0.83;
      spineRoughness = 0.26;
      spineEmissive = new Color3(0.075, 0.082, 0.092);
      gripAlbedo = new Color3(0.35, 0.22, 0.14); // Warm contoured hardwood/micarta scales
      gripRoughness = 0.6;
      gripAccentAlbedo = new Color3(0.36, 0.39, 0.44); // Steel liner
      gripAccentMetallic = 0.78;
      gripAccentRoughness = 0.32;
      hardwareAlbedo = new Color3(0.82, 0.85, 0.89); // Machined bolster & thumb stud
      hardwareMetallic = 0.85;
      hardwareRoughness = 0.2;
      break;

    case 'ice_pick':
      spineAlbedo = new Color3(0.84, 0.87, 0.91); // Machined polished shaft
      spineMetallic = 0.86;
      spineRoughness = 0.16;
      spineEmissive = new Color3(0.085, 0.092, 0.105);
      bevelAlbedo = new Color3(0.97, 0.985, 1.0); // Needle tip
      bevelRoughness = 0.06;
      gripAlbedo = new Color3(0.44, 0.25, 0.12); // Oiled fluted hardwood
      gripRoughness = 0.54;
      gripAccentAlbedo = new Color3(0.32, 0.18, 0.09);
      gripAccentMetallic = 0.02;
      gripAccentRoughness = 0.64;
      hardwareAlbedo = new Color3(0.84, 0.68, 0.3); // Machined brass ferrule & butt cap
      hardwareMetallic = 0.84;
      hardwareRoughness = 0.22;
      break;

    case 'box_cutter':
      spineAlbedo = new Color3(0.86, 0.89, 0.93); // Gleaming snap-off blade steel
      spineMetallic = 0.86;
      spineRoughness = 0.15;
      spineEmissive = new Color3(0.09, 0.096, 0.108);
      bevelAlbedo = new Color3(0.98, 0.99, 1.0); // Ultra-sharp razor edge
      bevelRoughness = 0.05;
      gripAlbedo = new Color3(0.92, 0.6, 0.08); // High-vis industrial utility casing
      gripRoughness = 0.4;
      gripAccentAlbedo = new Color3(0.16, 0.17, 0.2); // Ribbed elastomer grip & thumb lock
      gripAccentMetallic = 0.08;
      gripAccentRoughness = 0.72;
      hardwareAlbedo = new Color3(0.7, 0.74, 0.78); // Steel blade-guide nose channel
      hardwareMetallic = 0.82;
      hardwareRoughness = 0.26;
      break;

    case 'machete':
      spineAlbedo = new Color3(0.44, 0.47, 0.52); // Brushed forged carbon steel flat
      spineMetallic = 0.78;
      spineRoughness = 0.34;
      spineEmissive = new Color3(0.055, 0.06, 0.07);
      bevelAlbedo = new Color3(0.94, 0.96, 0.99); // Ground gleaming bevel
      bevelRoughness = 0.08;
      gripAlbedo = new Color3(0.17, 0.16, 0.15); // Textured matte polymer/hardwood grip
      gripRoughness = 0.74;
      gripAccentAlbedo = new Color3(0.56, 0.59, 0.64); // Exposed full tang
      gripAccentMetallic = 0.8;
      gripAccentRoughness = 0.32;
      hardwareAlbedo = new Color3(0.82, 0.68, 0.32); // Heavy brass rivets
      hardwareMetallic = 0.84;
      hardwareRoughness = 0.26;
      break;

    case 'meat_cleaver':
      spineAlbedo = new Color3(0.7, 0.73, 0.78); // Heavy brushed forged stainless
      spineMetallic = 0.82;
      spineRoughness = 0.28;
      spineEmissive = new Color3(0.07, 0.076, 0.086);
      bevelAlbedo = new Color3(0.96, 0.98, 1.0); // Distinct razor chopping bevel
      bevelRoughness = 0.07;
      gripAlbedo = new Color3(0.38, 0.22, 0.12); // Heavy hardwood scales
      gripRoughness = 0.58;
      gripAccentAlbedo = new Color3(0.7, 0.74, 0.78); // Full-tang steel spine
      gripAccentMetallic = 0.84;
      gripAccentRoughness = 0.26;
      hardwareAlbedo = new Color3(0.84, 0.68, 0.3); // Heavy brass rivets & bolster
      hardwareMetallic = 0.84;
      hardwareRoughness = 0.24;
      break;

    case 'hatchet':
      spineAlbedo = new Color3(0.4, 0.43, 0.48); // Forged slate-steel axe iron (never black)
      spineMetallic = 0.76;
      spineRoughness = 0.38;
      spineEmissive = new Color3(0.05, 0.056, 0.066);
      bevelAlbedo = new Color3(0.94, 0.96, 0.99); // Honed bright curved bit
      bevelRoughness = 0.08;
      gripAlbedo = new Color3(0.49, 0.31, 0.16); // Curved oiled hickory haft
      gripRoughness = 0.6;
      gripAccentAlbedo = new Color3(0.3, 0.18, 0.09); // Darker palm swell stain
      gripAccentMetallic = 0.02;
      gripAccentRoughness = 0.66;
      hardwareAlbedo = new Color3(0.52, 0.55, 0.6); // Forged steel eye wedge
      hardwareMetallic = 0.8;
      hardwareRoughness = 0.34;
      break;
  }

  const spineSteel = createPBR(`${prefix}_mat_spine_steel`, scene, {
    albedo: spineAlbedo,
    metallic: spineMetallic,
    roughness: spineRoughness,
    emissive: spineEmissive,
    doubleSided: true,
    clearCoatIntensity: 0.55,
    clearCoatRoughness: 0.16,
    useStudioFallback: true,
    environmentIntensity: 1.25,
  });
  const razorBevel = createPBR(`${prefix}_mat_razor_bevel`, scene, {
    albedo: bevelAlbedo,
    metallic: 0.9,
    roughness: bevelRoughness,
    emissive: new Color3(0.115, 0.125, 0.142),
    doubleSided: true,
    clearCoatIntensity: 0.95,
    clearCoatRoughness: 0.05,
    useStudioFallback: true,
    environmentIntensity: 1.4,
  });
  const grip = createPBR(`${prefix}_mat_grip`, scene, {
    albedo: gripAlbedo,
    metallic: 0.04,
    roughness: gripRoughness,
  });
  const gripAccent = createPBR(`${prefix}_mat_grip_accent`, scene, {
    albedo: gripAccentAlbedo,
    metallic: gripAccentMetallic,
    roughness: gripAccentRoughness,
    emissive: gripAccentMetallic > 0.35 ? new Color3(0.04, 0.044, 0.05) : undefined,
    useStudioFallback: gripAccentMetallic > 0.35,
    environmentIntensity: 1.15,
  });
  const hardware = createPBR(`${prefix}_mat_hardware`, scene, {
    albedo: hardwareAlbedo,
    metallic: hardwareMetallic,
    roughness: hardwareRoughness,
    emissive: new Color3(0.045, 0.045, 0.042),
    clearCoatIntensity: 0.4,
    clearCoatRoughness: 0.18,
    useStudioFallback: true,
    environmentIntensity: 1.2,
  });

  return {
    spineSteel,
    razorBevel,
    grip,
    gripAccent,
    hardware,
    all: [spineSteel, razorBevel, grip, gripAccent, hardware],
  };
}

/**
 * Builds a multi-facet loft mesh with split vertices along every cross-section crease
 * so bevel shoulders, ridges (`shinogi`), and spines catch razor-crisp metallic highlights.
 *
 * Cross-section points in each station MUST be ordered clockwise when viewed from -Z toward +Z
 * (`+Y -> +X -> -Y -> -X`) so triangles produce outward-facing normals in Babylon's LH system.
 */
function buildSplitFacetLoft(
  name: string,
  stations: readonly (readonly Vector3[])[],
  facetEdgePairs: readonly (readonly [number, number])[],
  scene: Scene,
  options?: {
    capStartRing?: readonly Vector3[];
    capEndRing?: readonly Vector3[];
  }
): Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];

  const stationCount = stations.length;
  const invStations = stationCount > 1 ? 1 / (stationCount - 1) : 1;

  for (let f = 0; f < facetEdgePairs.length; f++) {
    const [k0, k1] = facetEdgePairs[f];
    const baseVertex = positions.length / 3;

    for (let i = 0; i < stationCount; i++) {
      const p0 = stations[i][k0];
      const p1 = stations[i][k1];
      const u = i * invStations;
      positions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
      uvs.push(u, 0, u, 1);
    }

    for (let i = 0; i < stationCount - 1; i++) {
      const v00 = baseVertex + i * 2;
      const v01 = v00 + 1;
      const v10 = v00 + 2;
      const v11 = v00 + 3;

      const a = stations[i][k0];
      const b = stations[i][k1];
      const c = stations[i + 1][k1];
      const d = stations[i + 1][k0];

      // Skip zero-area degenerate triangles at sharp point tips
      if (Vector3.DistanceSquared(a, b) > 1e-12 || Vector3.DistanceSquared(b, c) > 1e-12) {
        if (Vector3.DistanceSquared(a, c) > 1e-12) {
          indices.push(v00, v01, v11);
        }
      }
      if (Vector3.DistanceSquared(a, c) > 1e-12 && Vector3.DistanceSquared(c, d) > 1e-12) {
        if (Vector3.DistanceSquared(a, d) > 1e-12) {
          indices.push(v00, v11, v10);
        }
      }
    }
  }

  // Optional crisp flat start cap (facing -Z)
  if (options?.capStartRing && options.capStartRing.length >= 3) {
    appendPlanarCap(positions, indices, uvs, options.capStartRing, false);
  }
  // Optional crisp flat end cap (facing +Z)
  if (options?.capEndRing && options.capEndRing.length >= 3) {
    appendPlanarCap(positions, indices, uvs, options.capEndRing, true);
  }

  const normals = new Array<number>(positions.length).fill(0);
  VertexData.ComputeNormals(positions, indices, normals);

  // Guard against any degenerate vertex leaving a zero-length normal
  for (let i = 0; i < normals.length; i += 3) {
    const nx = normals[i];
    const ny = normals[i + 1];
    const nz = normals[i + 2];
    if (nx * nx + ny * ny + nz * nz < 1e-10) {
      normals[i] = 0;
      normals[i + 1] = 1;
      normals[i + 2] = 0;
    }
  }

  const mesh = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = positions;
  vd.indices = indices;
  vd.normals = normals;
  vd.uvs = uvs;
  vd.applyToMesh(mesh, false);
  return mesh;
}

function appendPlanarCap(
  positions: number[],
  indices: number[],
  uvs: number[],
  ring: readonly Vector3[],
  facingPlusZ: boolean
): void {
  const n = ring.length;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let i = 0; i < n; i++) {
    cx += ring[i].x;
    cy += ring[i].y;
    cz += ring[i].z;
  }
  cx /= n;
  cy /= n;
  cz /= n;

  const centerIdx = positions.length / 3;
  positions.push(cx, cy, cz);
  uvs.push(0.5, 0.5);

  for (let i = 0; i < n; i++) {
    positions.push(ring[i].x, ring[i].y, ring[i].z);
    uvs.push(0.5 + ring[i].x * 10, 0.5 + ring[i].y * 10);
  }

  for (let i = 0; i < n; i++) {
    const curr = centerIdx + 1 + i;
    const next = centerIdx + 1 + ((i + 1) % n);
    if (facingPlusZ) {
      indices.push(centerIdx, next, curr);
    } else {
      indices.push(centerIdx, curr, next);
    }
  }
}

/**
 * Builds a smooth watertight organic loft (for curved handles, oval grips, contoured scales)
 * with closed endcaps at both ends. Rings are ordered CW in XY when looking from -Z toward +Z.
 */
function buildSmoothClosedLoft(
  name: string,
  rings: readonly (readonly Vector3[])[],
  scene: Scene
): Mesh {
  const ringCount = rings.length;
  const segCount = rings[0].length;
  const positions: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];

  for (let i = 0; i < ringCount; i++) {
    const u = ringCount > 1 ? i / (ringCount - 1) : 0;
    for (let j = 0; j < segCount; j++) {
      const p = rings[i][j];
      positions.push(p.x, p.y, p.z);
      uvs.push(u, j / segCount);
    }
  }

  for (let i = 0; i < ringCount - 1; i++) {
    const row0 = i * segCount;
    const row1 = (i + 1) * segCount;
    for (let j = 0; j < segCount; j++) {
      const jNext = (j + 1) % segCount;
      const v00 = row0 + j;
      const v01 = row0 + jNext;
      const v10 = row1 + j;
      const v11 = row1 + jNext;
      indices.push(v00, v01, v11, v00, v11, v10);
    }
  }

  appendPlanarCap(positions, indices, uvs, rings[0], false);
  appendPlanarCap(positions, indices, uvs, rings[ringCount - 1], true);

  const normals = new Array<number>(positions.length).fill(0);
  VertexData.ComputeNormals(positions, indices, normals);

  const mesh = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = positions;
  vd.indices = indices;
  vd.normals = normals;
  vd.uvs = uvs;
  vd.applyToMesh(mesh, false);
  return mesh;
}

/**
 * Helper to generate a CW elliptical ring in XY at z with center `(0, centerY, z)`.
 * Ordered CW from `+Y -> +X -> -Y -> -X` (matches Babylon LH outward normals).
 */
function createOvalRing(
  z: number,
  centerY: number,
  rx: number,
  ry: number,
  segments: number,
  superEllipsePower = 1.0
): Vector3[] {
  const ring: Vector3[] = [];
  for (let j = 0; j < segments; j++) {
    const a = (j / segments) * Math.PI * 2;
    const rawSin = Math.sin(a);
    const rawCos = Math.cos(a);
    const sx = Math.sign(rawSin) * Math.pow(Math.abs(rawSin), superEllipsePower);
    const cy = Math.sign(rawCos) * Math.pow(Math.abs(rawCos), superEllipsePower);
    ring.push(new Vector3(sx * rx, centerY + cy * ry, z));
  }
  return ring;
}

function addRivetPins(
  ctx: BuildContext,
  zPositions: readonly number[],
  yCenter: number,
  halfHandleX: number,
  radius: number,
  material: Material
): void {
  for (let i = 0; i < zPositions.length; i++) {
    const pin = MeshBuilder.CreateCylinder(
      `${ctx.prefix}_rivet_${i}`,
      { height: halfHandleX * 2 + 0.0014, diameter: radius * 2, tessellation: 12 },
      ctx.scene
    );
    pin.rotation.z = Math.PI / 2;
    pin.position.set(0, yCenter, zPositions[i]);
    attachPart(pin, material, ctx);
  }
}

// ============================================================================
// 1. KATANA — Shinogi-zukuri curved blade, kissaki tip, habaki, tsuba, tsuka
// ============================================================================
function buildKatana(ctx: BuildContext, bladeLen: number): void {
  const baseWidth = 0.0315;
  const baseHalfT = 0.0036;
  const soriPeak = Math.min(0.028, bladeLen * 0.036); // Authentic upward curve toward +Y

  const stations: Vector3[][] = [];
  const steps = 26;

  // Cross-section indices (8 points CW):
  // 0: muneRidge (0, spineY + gable)
  // 1: spineR (+spineT, spineY)
  // 2: shinogiR (+ridgeT, shinogiY)
  // 3: bevelR (+bevelT, bevelY)
  // 4: edge (0, edgeY)  <-- -Y cutting edge (ha)
  // 5: bevelL (-bevelT, bevelY)
  // 6: shinogiL (-ridgeT, shinogiY)
  // 7: spineL (-spineT, spineY)
  for (let i = 0; i <= steps; i++) {
    const u = i / steps; // 0 = habaki base (z=0), 1 = kissaki tip (z=bladeLen)
    const z = u * bladeLen;
    const soriY = soriPeak * u * u;

    // Gentle distal width taper up to yokote (u = 0.90), then sweeping kissaki fukura curve to point
    const isTip = u > 0.9;
    const tipU = isTip ? (u - 0.9) / 0.1 : 0;
    const widthScale = isTip
      ? Math.max(0.004, (1 - 0.14 * 0.9) * Math.pow(1 - tipU, 0.85))
      : 1 - 0.14 * u;

    const localW = baseWidth * widthScale;
    const thickScale = isTip
      ? Math.max(0.04, (1 - 0.34 * 0.9) * (1 - tipU * 0.94))
      : 1 - 0.34 * u;

    const spineY = soriY + baseWidth * 0.48 * (1 - 0.12 * u);
    const edgeY = spineY - localW;
    const shinogiY = spineY - localW * (isTip ? 0.32 + 0.15 * tipU : 0.32);
    const bevelY = edgeY + localW * (isTip ? 0.14 * (1 - tipU * 0.7) : 0.14);

    const ridgeHalfT = baseHalfT * thickScale;
    const spineHalfT = ridgeHalfT * 0.76;
    const bevelHalfT = ridgeHalfT * 0.34;
    const gableLift = ridgeHalfT * 0.42;

    stations.push([
      new Vector3(0, spineY + gableLift, z),
      new Vector3(spineHalfT, spineY, z),
      new Vector3(ridgeHalfT, shinogiY, z),
      new Vector3(bevelHalfT, bevelY, z),
      new Vector3(0, edgeY, z),
      new Vector3(-bevelHalfT, bevelY, z),
      new Vector3(-ridgeHalfT, shinogiY, z),
      new Vector3(-spineHalfT, spineY, z),
    ]);
  }

  // Spine + shinogi-ji + ji flats (brushed satin folded steel)
  const bodyMesh = buildSplitFacetLoft(
    `${ctx.prefix}_blade_body`,
    stations,
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [5, 6],
      [6, 7],
      [7, 0],
    ],
    ctx.scene,
    { capStartRing: stations[0] }
  );
  attachPart(bodyMesh, ctx.mats.spineSteel, ctx);

  // High-gloss honed razor bevel edge (ha)
  const bevelMesh = buildSplitFacetLoft(
    `${ctx.prefix}_blade_bevel`,
    stations,
    [
      [3, 4],
      [4, 5],
    ],
    ctx.scene
  );
  attachPart(bevelMesh, ctx.mats.razorBevel, ctx);

  // Brass habaki collar hugging the blade base (z = 0 .. 0.025)
  const habakiStations: Vector3[][] = [];
  for (let i = 0; i <= 2; i++) {
    const z = i * 0.0125;
    const pad = i === 0 ? 0.0018 : i === 1 ? 0.0014 : 0.0008;
    const topY = baseWidth * 0.48 + pad * 1.4;
    const botY = -baseWidth * 0.52 - pad * 0.8;
    const hx = baseHalfT + pad;
    habakiStations.push([
      new Vector3(0, topY + 0.0012, z),
      new Vector3(hx, topY - 0.001, z),
      new Vector3(hx * 0.92, botY + 0.004, z),
      new Vector3(0, botY, z),
      new Vector3(-hx * 0.92, botY + 0.004, z),
      new Vector3(-hx, topY - 0.001, z),
    ]);
  }
  const habaki = buildSplitFacetLoft(
    `${ctx.prefix}_habaki`,
    habakiStations,
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 0],
    ],
    ctx.scene,
    { capStartRing: habakiStations[0], capEndRing: habakiStations[2] }
  );
  attachPart(habaki, ctx.mats.hardware, ctx);

  // Twin brass seppa spacers flanking tsuba
  for (const offsetZ of [-0.0018, -0.0098]) {
    const seppa = MeshBuilder.CreateCylinder(
      `${ctx.prefix}_seppa_${offsetZ > -0.005 ? 'f' : 'b'}`,
      { height: 0.0022, diameter: 0.036, tessellation: 18 },
      ctx.scene
    );
    seppa.rotation.x = Math.PI / 2;
    seppa.scaling.set(0.66, 1, 1.08);
    seppa.position.set(0, 0, offsetZ);
    attachPart(seppa, ctx.mats.hardware, ctx);
  }

  // Sculpted oval tsuba guard (dark iron body + raised brass rim ring)
  const tsubaPlate = MeshBuilder.CreateCylinder(
    `${ctx.prefix}_tsuba_plate`,
    { height: 0.0046, diameter: 0.072, tessellation: 24 },
    ctx.scene
  );
  tsubaPlate.rotation.x = Math.PI / 2;
  tsubaPlate.scaling.set(0.92, 1, 1.08);
  tsubaPlate.position.set(0, 0, -0.0058);
  attachPart(tsubaPlate, ctx.mats.spineSteel, ctx);

  const tsubaRim = MeshBuilder.CreateTorus(
    `${ctx.prefix}_tsuba_rim`,
    { diameter: 0.071, thickness: 0.0054, tessellation: 24 },
    ctx.scene
  );
  tsubaRim.rotation.x = Math.PI / 2;
  tsubaRim.scaling.set(0.92, 1, 1.08);
  tsubaRim.position.set(0, 0, -0.0058);
  attachPart(tsubaRim, ctx.mats.hardware, ctx);

  // Brass fuchi collar behind tsuba
  const fuchi = MeshBuilder.CreateCylinder(
    `${ctx.prefix}_fuchi`,
    { height: 0.014, diameter: 0.032, tessellation: 16 },
    ctx.scene
  );
  fuchi.rotation.x = Math.PI / 2;
  fuchi.scaling.set(0.68, 1, 1.12);
  fuchi.position.set(0, 0, -0.018);
  attachPart(fuchi, ctx.mats.hardware, ctx);

  // Wrapped tsuka handle extending strictly along [-0.26, 0] (subtly continuing sori curve!)
  // Total hilt span from z = 0 (front of seppa/tsuba) to butt of kashira = 26.0 cm
  const tsukaStartZ = -0.024;
  const tsukaLen = 0.224;
  const tsukaEndZ = tsukaStartZ - tsukaLen; // -0.248 (kashira adds -0.012 -> -0.260)

  // Inner pale samegawa (rayskin) oval core
  const coreRings: Vector3[][] = [];
  for (let i = 0; i <= 10; i++) {
    const u = i / 10;
    const z = tsukaEndZ + u * tsukaLen; // build from butt (-Z) toward fuchi (+Z) for CW outward winding
    const fromGuard = 1 - u;
    const curveY = 0.008 * fromGuard * fromGuard;
    const waist = 1 - 0.07 * Math.sin(fromGuard * Math.PI);
    coreRings.push(createOvalRing(z, curveY, 0.01 * waist, 0.0168 * waist, 14, 0.92));
  }
  const samegawaCore = buildSmoothClosedLoft(`${ctx.prefix}_tsuka_core`, coreRings, ctx.scene);
  attachPart(samegawaCore, ctx.mats.gripAccent, ctx);

  // Alternating diamond tsuka-ito cord wrap bands
  const wrapCount = 12;
  for (let w = 0; w < wrapCount; w++) {
    const frac = (w + 0.5) / wrapCount;
    const z = tsukaStartZ - frac * tsukaLen;
    const curveY = 0.008 * frac * frac;
    const waist = 1 - 0.07 * Math.sin(frac * Math.PI);
    const band = MeshBuilder.CreateTorus(
      `${ctx.prefix}_tsuka_wrap_${w}`,
      { diameter: 0.032 * waist, thickness: 0.0046, tessellation: 14 },
      ctx.scene
    );
    band.rotation.x = Math.PI / 2 + (w % 2 === 0 ? 0.24 : -0.24);
    band.scaling.set(0.69, 1.0, 1.08);
    band.position.set(0, curveY, z);
    attachPart(band, ctx.mats.grip, ctx);
  }

  // Sculpted brass kashira pommel cap ending cleanly at z = -0.260
  const kashira = MeshBuilder.CreateSphere(
    `${ctx.prefix}_kashira`,
    { diameterX: 0.022, diameterY: 0.035, diameterZ: 0.02, segments: 12 },
    ctx.scene
  );
  kashira.position.set(0, 0.008, tsukaEndZ - 0.002);
  attachPart(kashira, ctx.mats.hardware, ctx);
}

// ============================================================================
// 2. CHEF KNIFE — Tapered triangular spine, forged bolster, sharp belly, riveted grip
// ============================================================================
function buildChefKnife(ctx: BuildContext, bladeLen: number): void {
  const heelHeight = 0.046;
  const baseHalfT = 0.00145;
  const spineBaseY = 0.011; // Spine sits slightly above grip centerline; tall heel drops into -Y!

  const stations: Vector3[][] = [];
  const steps = 20;

  // 6-point CW single-bevel chef cross-section:
  // 0: spineR, 1: bevelR, 2: edge (-Y), 3: bevelL, 4: spineL, 5: spineTop
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const z = u * bladeLen;

    // Straight spine dropping gently near tip
    const spineDropTip = 0.007;
    const spineY = spineBaseY - spineDropTip * Math.pow(u, 2.4);
    // Tall heel sweeping smoothly upward along a classic French/Gyuto belly curve to meet spine cleanly at tip
    const edgeY = spineBaseY - heelHeight + (heelHeight - spineDropTip) * Math.pow(u, 1.38);
    const localH = Math.max(0.0005, spineY - edgeY);
    const bevelY = edgeY + Math.min(0.0055, localH * 0.22);

    // Full distal taper from forged bolster to razor tip
    const halfSpineT = Math.max(0.00018, baseHalfT * (1 - 0.86 * Math.pow(u, 0.8)));
    const halfBevelT = Math.max(0.0001, halfSpineT * 0.34);

    stations.push([
      new Vector3(halfSpineT, spineY, z),
      new Vector3(halfBevelT, bevelY, z),
      new Vector3(0, edgeY, z),
      new Vector3(-halfBevelT, bevelY, z),
      new Vector3(-halfSpineT, spineY, z),
    ]);
  }

  const bodyMesh = buildSplitFacetLoft(
    `${ctx.prefix}_blade_body`,
    stations,
    [
      [4, 0], // Flat crisp spine top
      [0, 1], // Right flat grind
      [3, 4], // Left flat grind
    ],
    ctx.scene,
    { capStartRing: stations[0] }
  );
  attachPart(bodyMesh, ctx.mats.spineSteel, ctx);

  const bevelMesh = buildSplitFacetLoft(
    `${ctx.prefix}_blade_bevel`,
    stations,
    [
      [1, 2],
      [2, 3],
    ],
    ctx.scene
  );
  attachPart(bevelMesh, ctx.mats.razorBevel, ctx);

  // Forged integral steel bolster strictly behind ricasso: [-0.018, 0.000]
  const bolsterRings: Vector3[][] = [
    createOvalRing(-0.018, 0.001, 0.0095, 0.0125, 12, 0.85),
    createOvalRing(-0.008, 0.002, 0.0072, 0.0145, 12, 0.85),
    createOvalRing(0.0, 0.003, 0.0032, 0.0135, 12, 0.85),
  ];
  const bolster = buildSmoothClosedLoft(`${ctx.prefix}_bolster`, bolsterRings, ctx.scene);
  attachPart(bolster, ctx.mats.hardware, ctx);

  // Ergonomic contoured handle strictly in [-0.130, -0.016]
  const handleLen = 0.114;
  const handleRings: Vector3[][] = [];
  for (let i = 0; i <= 12; i++) {
    const u = i / 12; // 0 = butt (-0.130), 1 = bolster (-0.016)
    const z = -0.016 - (1 - u) * handleLen;
    const fromBolster = 1 - u;
    const yOff = -0.005 * Math.sin(fromBolster * Math.PI * 0.85) - 0.003 * Math.pow(fromBolster, 2);
    const rx = 0.0098 + 0.0018 * Math.sin(fromBolster * Math.PI);
    const ry = 0.0122 + 0.0032 * Math.sin(fromBolster * Math.PI * 0.9) + 0.002 * Math.pow(fromBolster, 3);
    handleRings.push(createOvalRing(z, yOff, rx, ry, 14, 0.78));
  }
  const handle = buildSmoothClosedLoft(`${ctx.prefix}_handle`, handleRings, ctx.scene);
  attachPart(handle, ctx.mats.grip, ctx);

  // Visible brushed full-tang steel spine strip
  const tangStrip = MeshBuilder.CreateBox(
    `${ctx.prefix}_full_tang`,
    { width: 0.0032, height: 0.027, depth: handleLen * 0.94 },
    ctx.scene
  );
  tangStrip.position.set(0, -0.003, -0.016 - handleLen * 0.49);
  attachPart(tangStrip, ctx.mats.gripAccent, ctx);

  // 3 stainless steel rivets
  addRivetPins(
    ctx,
    [-0.038, -0.072, -0.106],
    -0.004,
    0.0112,
    0.003,
    ctx.mats.gripAccent
  );
}

// ============================================================================
// 3. COMBAT KNIFE — Clip-point, fuller groove, serrated spine, double guard, ribbed grip
// ============================================================================
function buildCombatKnife(ctx: BuildContext, bladeLen: number): void {
  const bladeW = 0.033;
  const baseHalfT = 0.0027;

  const stations: Vector3[][] = [];
  const steps = 22;

  // 10-point CW cross-section with recessed fuller channel on both ±X flats:
  // 0: spineR, 1: fullerTopR, 2: fullerDeepR, 3: fullerBotR, 4: bevelR,
  // 5: edge (-Y),
  // 6: bevelL, 7: fullerBotL, 8: fullerDeepL, 9: fullerTopL, 10: spineL
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const z = u * bladeLen;

    // Clip-point spine drops steeply into a concave clipped swedge over final 30%
    let spineY = bladeW * 0.46;
    if (u > 0.68) {
      const clipU = (u - 0.68) / 0.32;
      const concaveDrop = Math.pow(clipU, 1.35);
      spineY = bladeW * (0.46 - 0.5 * concaveDrop);
    }

    // Straight cutting edge curving smoothly up to meet clip point
    let edgeY = -bladeW * 0.54;
    if (u > 0.62) {
      const bellyU = (u - 0.62) / 0.38;
      edgeY = bladeW * (-0.54 + 0.5 * Math.pow(bellyU, 1.55));
    }

    const localH = Math.max(0.0006, spineY - edgeY);
    const bevelY = edgeY + Math.min(0.0068, localH * 0.3);

    // Recessed fuller groove runs between u = 0.14 and u = 0.66
    const fullerMask =
      smoothstep(0.11, 0.19, u) * (1 - smoothstep(0.6, 0.69, u));

    const halfT = Math.max(0.00025, baseHalfT * (1 - 0.72 * Math.pow(u, 1.45)));
    const spineHalfT = u > 0.72 ? halfT * (1 - 0.65 * ((u - 0.72) / 0.28)) : halfT;
    const fullerDepth = halfT * (1 - 0.42 * fullerMask);
    const bevelHalfT = halfT * 0.38;

    const fullerTopY = spineY - localH * 0.18;
    const fullerMidY = spineY - localH * 0.31;
    const fullerBotY = spineY - localH * 0.44;

    stations.push([
      new Vector3(spineHalfT, spineY, z),
      new Vector3(halfT, fullerTopY, z),
      new Vector3(fullerDepth, fullerMidY, z),
      new Vector3(halfT, fullerBotY, z),
      new Vector3(bevelHalfT, bevelY, z),
      new Vector3(0, edgeY, z),
      new Vector3(-bevelHalfT, bevelY, z),
      new Vector3(-halfT, fullerBotY, z),
      new Vector3(-fullerDepth, fullerMidY, z),
      new Vector3(-halfT, fullerTopY, z),
      new Vector3(-spineHalfT, spineY, z),
    ]);
  }

  // Main black-oxide tactical flats & spine
  const bodyMesh = buildSplitFacetLoft(
    `${ctx.prefix}_blade_body`,
    stations,
    [
      [10, 0], // Spine top
      [0, 1],
      [3, 4],
      [6, 7],
      [9, 10],
    ],
    ctx.scene,
    { capStartRing: stations[0] }
  );
  attachPart(bodyMesh, ctx.mats.spineSteel, ctx);

  // Dark recessed fuller groove facets on ±X
  const fullerMesh = buildSplitFacetLoft(
    `${ctx.prefix}_blade_fuller`,
    stations,
    [
      [1, 2],
      [2, 3],
      [7, 8],
      [8, 9],
    ],
    ctx.scene
  );
  attachPart(fullerMesh, ctx.mats.gripAccent, ctx);

  // High-gloss honed razor bevel edge (-Y)
  const bevelMesh = buildSplitFacetLoft(
    `${ctx.prefix}_blade_bevel`,
    stations,
    [
      [4, 5],
      [5, 6],
    ],
    ctx.scene
  );
  attachPart(bevelMesh, ctx.mats.razorBevel, ctx);

  // Serrated sawback spine teeth along rear-mid spine (+Y)
  const toothCount = 8;
  const toothStartZ = bladeLen * 0.14;
  const toothSpanZ = bladeLen * 0.36;
  const toothPitch = toothSpanZ / toothCount;
  const spineTopY = bladeW * 0.46;

  for (let t = 0; t < toothCount; t++) {
    const z0 = toothStartZ + t * toothPitch;
    const zMid = z0 + toothPitch * 0.62;
    const z1 = z0 + toothPitch * 0.92;
    const toothH = 0.0036;
    const toothHalfX = baseHalfT * 0.72;

    const toothStations: Vector3[][] = [
      [
        new Vector3(toothHalfX, spineTopY - 0.0006, z0),
        new Vector3(-toothHalfX, spineTopY - 0.0006, z0),
        new Vector3(0, spineTopY - 0.0006, z0),
      ],
      [
        new Vector3(toothHalfX * 0.55, spineTopY + toothH, zMid),
        new Vector3(-toothHalfX * 0.55, spineTopY + toothH, zMid),
        new Vector3(0, spineTopY - 0.0006, zMid),
      ],
      [
        new Vector3(toothHalfX, spineTopY - 0.0006, z1),
        new Vector3(-toothHalfX, spineTopY - 0.0006, z1),
        new Vector3(0, spineTopY - 0.0006, z1),
      ],
    ];
    const toothMesh = buildSplitFacetLoft(
      `${ctx.prefix}_serration_${t}`,
      toothStations,
      [
        [1, 0],
        [0, 2],
        [2, 1],
      ],
      ctx.scene
    );
    attachPart(toothMesh, ctx.mats.spineSteel, ctx);
  }

  // Double tactical crossguard strictly behind ricasso (Z <= 0 so embedded stabs never clip guard)
  const guardCore = MeshBuilder.CreateBox(
    `${ctx.prefix}_guard_core`,
    { width: 0.022, height: 0.062, depth: 0.008 },
    ctx.scene
  );
  guardCore.position.set(0, -0.001, -0.004);
  attachPart(guardCore, ctx.mats.hardware, ctx);

  for (const sign of [1, -1]) {
    const quillon = MeshBuilder.CreateBox(
      `${ctx.prefix}_guard_tip_${sign > 0 ? 'top' : 'bot'}`,
      { width: 0.018, height: 0.011, depth: 0.008 },
      ctx.scene
    );
    quillon.position.set(0, sign * 0.031, -0.0065);
    quillon.rotation.x = -sign * 0.28;
    attachPart(quillon, ctx.mats.hardware, ctx);
  }

  // Ribbed oval tactical rubberized grip strictly in [-0.104, -0.008]
  const gripLen = 0.096;
  const gripRings: Vector3[][] = [];
  const gripSamples = 24;
  for (let i = 0; i <= gripSamples; i++) {
    const u = i / gripSamples; // 0 = pommel end, 1 = guard
    const z = -0.008 - (1 - u) * gripLen;
    const swell = 1 + 0.14 * Math.sin(u * Math.PI);
    // 6 crisp ergonomic rib grooves
    const ribWave = u > 0.1 && u < 0.9 ? Math.sin(((u - 0.1) / 0.8) * Math.PI * 12) : 0;
    const ribMod = 1 + 0.055 * ribWave;
    gripRings.push(createOvalRing(z, -0.001, 0.0115 * swell * ribMod, 0.0155 * swell * ribMod, 16, 0.86));
  }
  const gripMesh = buildSmoothClosedLoft(`${ctx.prefix}_tactical_grip`, gripRings, ctx.scene);
  attachPart(gripMesh, ctx.mats.grip, ctx);

  // Heavy beveled steel pommel cap + lanyard ring ending cleanly at z = -0.130
  const pommel = MeshBuilder.CreateCylinder(
    `${ctx.prefix}_pommel`,
    { height: 0.014, diameterTop: 0.024, diameterBottom: 0.029, tessellation: 16 },
    ctx.scene
  );
  pommel.rotation.x = Math.PI / 2;
  pommel.scaling.set(0.84, 1, 1.06);
  pommel.position.set(0, -0.001, -0.008 - gripLen - 0.007);
  attachPart(pommel, ctx.mats.hardware, ctx);

  const lanyardLoop = MeshBuilder.CreateTorus(
    `${ctx.prefix}_lanyard_ring`,
    { diameter: 0.011, thickness: 0.0028, tessellation: 14 },
    ctx.scene
  );
  lanyardLoop.rotation.y = Math.PI / 2;
  lanyardLoop.position.set(0, -0.001, -0.008 - gripLen - 0.019);
  attachPart(lanyardLoop, ctx.mats.hardware, ctx);
}

// ============================================================================
// 4. DAGGER — Symmetrical diamond cross-section double-edged stiletto, curved guard, weighted pommel
// ============================================================================
function buildDagger(ctx: BuildContext, bladeLen: number): void {
  const maxHalfW = 0.0125;
  const maxHalfT = 0.0032;

  const stations: Vector3[][] = [];
  const steps = 20;

  // 8-point symmetrical CW diamond cross-section with crisp central median ridge & dual razor bevels:
  // 0: topEdge (+Y), 1: topBevelR, 2: medianRidgeR (+X), 3: botBevelR,
  // 4: botEdge (-Y), 5: botBevelL, 6: medianRidgeL (-X), 7: topBevelL
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const z = u * bladeLen;

    // Slight ricasso shoulder near z=0, then graceful continuous diamond taper to needle point
    const widthScale =
      u < 0.08
        ? 0.88 + 0.12 * (u / 0.08)
        : Math.max(0.003, Math.pow(1 - (u - 0.08) / 0.92, 0.86));
    const thickScale = Math.max(0.02, Math.pow(1 - u, 0.72));

    const hw = maxHalfW * widthScale;
    const ht = maxHalfT * thickScale;
    const bevelW = hw * 0.76;
    const bevelT = ht * 0.28;

    stations.push([
      new Vector3(0, hw, z),
      new Vector3(bevelT, bevelW, z),
      new Vector3(ht, 0, z),
      new Vector3(bevelT, -bevelW, z),
      new Vector3(0, -hw, z),
      new Vector3(-bevelT, -bevelW, z),
      new Vector3(-ht, 0, z),
      new Vector3(-bevelT, bevelW, z),
    ]);
  }

  // Central diamond facets meeting at crisp median ridge
  const bodyMesh = buildSplitFacetLoft(
    `${ctx.prefix}_blade_body`,
    stations,
    [
      [1, 2],
      [2, 3],
      [5, 6],
      [6, 7],
    ],
    ctx.scene,
    { capStartRing: stations[0] }
  );
  attachPart(bodyMesh, ctx.mats.spineSteel, ctx);

  // Dual high-gloss honed razor bevels (both -Y and +Y edges!)
  const bevelMesh = buildSplitFacetLoft(
    `${ctx.prefix}_blade_bevel`,
    stations,
    [
      [3, 4],
      [4, 5],
      [7, 0],
      [0, 1],
    ],
    ctx.scene
  );
  attachPart(bevelMesh, ctx.mats.razorBevel, ctx);

  // Curved brass crossguard strictly behind ricasso (Z <= 0, gracefully sweeping toward grip)
  const guardRings: Vector3[][] = [];
  const guardSteps = 14;
  for (let i = 0; i <= guardSteps; i++) {
    const t = (i / guardSteps) * 2 - 1; // -1 (bottom quillon) .. +1 (top quillon)
    const y = t * 0.036;
    const zCurve = -0.0055 - 0.0085 * t * t; // Swept curved guard staying strictly <= 0
    const rx = 0.0085 - 0.003 * Math.abs(t) + 0.0022 * Math.pow(Math.abs(t), 4);
    const rz = 0.0042 + 0.0014 * Math.pow(Math.abs(t), 4);
    const ring: Vector3[] = [];
    for (let j = 0; j < 10; j++) {
      const a = (j / 10) * Math.PI * 2;
      ring.push(new Vector3(Math.cos(a) * rx, y, zCurve + Math.sin(a) * rz));
    }
    guardRings.push(ring);
  }
  const guardMesh = buildSmoothClosedLoft(`${ctx.prefix}_crossguard`, guardRings, ctx.scene);
  attachPart(guardMesh, ctx.mats.hardware, ctx);

  // Waisted ergonomic spindle grip strictly in [-0.098, -0.006]
  const gripLen = 0.092;
  const gripRings: Vector3[][] = [];
  for (let i = 0; i <= 16; i++) {
    const u = i / 16; // 0 = pommel, 1 = guard
    const z = -0.006 - (1 - u) * gripLen;
    // Classic Fairbairn-Sykes cigar swell in center tapering near guard & pommel
    const profile = 0.72 + 0.34 * Math.sin(u * Math.PI);
    gripRings.push(createOvalRing(z, 0, 0.0096 * profile, 0.0112 * profile, 16, 0.96));
  }
  const gripMesh = buildSmoothClosedLoft(`${ctx.prefix}_spindle_grip`, gripRings, ctx.scene);
  attachPart(gripMesh, ctx.mats.grip, ctx);

  for (let r = 0; r < 5; r++) {
    const frac = 0.18 + r * 0.16;
    const z = -0.006 - frac * gripLen;
    const profile = 0.72 + 0.34 * Math.sin(frac * Math.PI);
    const band = MeshBuilder.CreateTorus(
      `${ctx.prefix}_grip_ring_${r}`,
      { diameter: 0.021 * profile, thickness: 0.0022, tessellation: 16 },
      ctx.scene
    );
    band.rotation.x = Math.PI / 2;
    band.scaling.set(0.88, 1, 1.04);
    band.position.set(0, 0, z);
    attachPart(band, ctx.mats.gripAccent, ctx);
  }

  // Weighted faceted teardrop pommel ending cleanly at z = -0.125
  const pommel = MeshBuilder.CreateSphere(
    `${ctx.prefix}_weighted_pommel`,
    { diameterX: 0.022, diameterY: 0.024, diameterZ: 0.022, segments: 12 },
    ctx.scene
  );
  pommel.position.set(0, 0, -0.006 - gripLen - 0.009);
  attachPart(pommel, ctx.mats.hardware, ctx);

  const pommelNut = MeshBuilder.CreateSphere(
    `${ctx.prefix}_pommel_finial`,
    { diameter: 0.008, segments: 8 },
    ctx.scene
  );
  pommelNut.position.set(0, 0, -0.006 - gripLen - 0.023);
  attachPart(pommelNut, ctx.mats.hardware, ctx);
}

// ============================================================================
// 5. POCKET KNIFE — Slim drop-point blade, thumb stud, pivot bolster, contoured scales
// ============================================================================
function buildPocketKnife(ctx: BuildContext, bladeLen: number): void {
  const bladeW = 0.0185;
  const baseHalfT = 0.0014;

  const stations: Vector3[][] = [];
  const steps = 18;

  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const z = u * bladeLen;

    // Drop-point spine: gentle convex drop over final 42%
    const dropFrac = smoothstep(0.55, 1.0, u);
    const spineY = bladeW * (0.46 - 0.44 * Math.pow(dropFrac, 1.45));

    // Gently swept belly edge (-Y) meeting dropped tip
    const bellyFrac = smoothstep(0.5, 1.0, u);
    const edgeY = bladeW * (-0.54 + 0.56 * Math.pow(bellyFrac, 1.55));

    const localH = Math.max(0.0004, spineY - edgeY);
    const bevelY = edgeY + Math.min(0.0038, localH * 0.25);
    const halfT = Math.max(0.00016, baseHalfT * (1 - 0.8 * Math.pow(u, 1.2)));
    const bevelHalfT = halfT * 0.34;

    stations.push([
      new Vector3(halfT, spineY, z),
      new Vector3(bevelHalfT, bevelY, z),
      new Vector3(0, edgeY, z),
      new Vector3(-bevelHalfT, bevelY, z),
      new Vector3(-halfT, spineY, z),
    ]);
  }

  const bodyMesh = buildSplitFacetLoft(
    `${ctx.prefix}_blade_body`,
    stations,
    [
      [4, 0],
      [0, 1],
      [3, 4],
    ],
    ctx.scene,
    { capStartRing: stations[0] }
  );
  attachPart(bodyMesh, ctx.mats.spineSteel, ctx);

  const bevelMesh = buildSplitFacetLoft(
    `${ctx.prefix}_blade_bevel`,
    stations,
    [
      [1, 2],
      [2, 3],
    ],
    ctx.scene
  );
  attachPart(bevelMesh, ctx.mats.razorBevel, ctx);

  // Dual machined knurled thumb stud near spine/ricasso (on blade side)
  const thumbStud = MeshBuilder.CreateCylinder(
    `${ctx.prefix}_thumb_stud`,
    { height: 0.011, diameter: 0.0046, tessellation: 12 },
    ctx.scene
  );
  thumbStud.rotation.z = Math.PI / 2;
  thumbStud.position.set(0, bladeW * 0.24, Math.min(0.018, bladeLen * 0.22));
  attachPart(thumbStud, ctx.mats.hardware, ctx);

  // Brushed metallic pivot bolster strictly behind ricasso: [-0.020, 0.000]
  const bolsterRings: Vector3[][] = [
    createOvalRing(-0.02, 0, 0.0068, 0.0118, 12, 0.68),
    createOvalRing(-0.008, 0, 0.0072, 0.0122, 12, 0.68),
    createOvalRing(0.0, 0, 0.0052, 0.0102, 12, 0.68),
  ];
  const bolster = buildSmoothClosedLoft(`${ctx.prefix}_pivot_bolster`, bolsterRings, ctx.scene);
  attachPart(bolster, ctx.mats.hardware, ctx);

  const pivotScrew = MeshBuilder.CreateCylinder(
    `${ctx.prefix}_pivot_screw`,
    { height: 0.0156, diameter: 0.0068, tessellation: 14 },
    ctx.scene
  );
  pivotScrew.rotation.z = Math.PI / 2;
  pivotScrew.position.set(0, 0, -0.009);
  attachPart(pivotScrew, ctx.mats.gripAccent, ctx);

  // Contoured folding handle scales strictly in [-0.105, -0.020]
  const handleLen = 0.085;
  const scaleRings: Vector3[][] = [];
  for (let i = 0; i <= 12; i++) {
    const u = i / 12; // 0 = butt (-0.105), 1 = bolster (-0.020)
    const z = -0.02 - (1 - u) * handleLen;
    const fromBolster = 1 - u;
    const fingerNotch = -0.0022 * Math.exp(-Math.pow((fromBolster - 0.16) / 0.11, 2));
    const buttTaper = 1 - 0.18 * Math.pow(fromBolster, 3);
    const rx = 0.0072 * (0.94 + 0.08 * Math.sin(fromBolster * Math.PI)) * buttTaper;
    const ry = (0.0118 + fingerNotch) * buttTaper;
    scaleRings.push(createOvalRing(z, fingerNotch * 0.5, rx, ry, 14, 0.66));
  }
  const scales = buildSmoothClosedLoft(`${ctx.prefix}_handle_scales`, scaleRings, ctx.scene);
  attachPart(scales, ctx.mats.grip, ctx);

  // Dark metallic folding liner & backspacer visible along spine
  const liner = MeshBuilder.CreateBox(
    `${ctx.prefix}_liner_backspacer`,
    { width: 0.0036, height: 0.021, depth: handleLen * 0.94 },
    ctx.scene
  );
  liner.position.set(0, 0.0005, -0.02 - handleLen * 0.48);
  attachPart(liner, ctx.mats.gripAccent, ctx);

  // Scale screw pins
  addRivetPins(ctx, [-0.054, -0.09], 0, 0.0072, 0.002, ctx.mats.hardware);
}

// ============================================================================
// 6. ICE PICK — Machined tapered cylindrical steel shaft to needle point, ferrule, fluted wood grip
// ============================================================================
function buildIcePick(ctx: BuildContext, bladeLen: number): void {
  const baseRadius = 0.0024;
  const shaftSegs = 16;

  // Machined tapered steel shaft transitioning smoothly into a long needle point
  const shaftRings: Vector3[][] = [];
  const tipRings: Vector3[][] = [];
  const splitZ = bladeLen * 0.72;

  for (let i = 0; i <= 6; i++) {
    const u = i / 6;
    const z = u * splitZ;
    const r = baseRadius * (1 - 0.24 * u);
    shaftRings.push(createOvalRing(z, 0, r, r, shaftSegs, 1.0));
  }
  const shaftMesh = buildSmoothClosedLoft(`${ctx.prefix}_steel_shaft`, shaftRings, ctx.scene);
  attachPart(shaftMesh, ctx.mats.spineSteel, ctx);

  // High-gloss finely honed needle point from splitZ -> bladeLen
  for (let i = 0; i <= 8; i++) {
    const u = i / 8;
    const z = splitZ + u * (bladeLen - splitZ);
    const r = Math.max(0.00012, baseRadius * 0.76 * Math.pow(1 - u, 1.15));
    tipRings.push(createOvalRing(z, 0, r, r, shaftSegs, 1.0));
  }
  const needleMesh = buildSmoothClosedLoft(`${ctx.prefix}_needle_tip`, tipRings, ctx.scene);
  attachPart(needleMesh, ctx.mats.razorBevel, ctx);

  // Machined brass ferrule collar strictly behind shaft junction: [-0.016, 0.000]
  const ferrule = MeshBuilder.CreateCylinder(
    `${ctx.prefix}_ferrule`,
    { height: 0.016, diameterTop: 0.0092, diameterBottom: 0.0148, tessellation: 18 },
    ctx.scene
  );
  ferrule.rotation.x = Math.PI / 2;
  ferrule.position.set(0, 0, -0.008);
  attachPart(ferrule, ctx.mats.hardware, ctx);

  const ferruleRing = MeshBuilder.CreateTorus(
    `${ctx.prefix}_ferrule_ring`,
    { diameter: 0.0142, thickness: 0.002, tessellation: 18 },
    ctx.scene
  );
  ferruleRing.rotation.x = Math.PI / 2;
  ferruleRing.position.set(0, 0, -0.015);
  attachPart(ferruleRing, ctx.mats.hardware, ctx);

  // Lathe-turned fluted wooden grip strictly in [-0.099, -0.016] with 8 crisp longitudinal flutes
  const gripLen = 0.083;
  const fluteCount = 8;
  const radialSteps = fluteCount * 4;
  const gripRings: Vector3[][] = [];

  for (let i = 0; i <= 16; i++) {
    const u = i / 16; // 0 = butt (-0.099), 1 = ferrule (-0.016)
    const z = -0.016 - (1 - u) * gripLen;
    const fromFerrule = 1 - u;

    // Classic ergonomic tear-drop swell tapering at neck, broad at palm
    const baseR =
      0.0074 +
      0.0056 * Math.sin(Math.pow(fromFerrule, 0.75) * Math.PI) +
      0.002 * Math.sin(fromFerrule * Math.PI * 0.5);

    const fluteDepth =
      0.0012 * smoothstep(0.1, 0.24, fromFerrule) * (1 - smoothstep(0.78, 0.92, fromFerrule));

    const ring: Vector3[] = [];
    for (let j = 0; j < radialSteps; j++) {
      const a = (j / radialSteps) * Math.PI * 2;
      const fluteWave = Math.cos(a * fluteCount);
      const r = baseR - fluteDepth * Math.max(0, fluteWave);
      // CW order: sin(a) -> X, cos(a) -> Y
      ring.push(new Vector3(Math.sin(a) * r, Math.cos(a) * r, z));
    }
    gripRings.push(ring);
  }
  const flutedGrip = buildSmoothClosedLoft(`${ctx.prefix}_fluted_wood_grip`, gripRings, ctx.scene);
  attachPart(flutedGrip, ctx.mats.grip, ctx);

  // Domed brass butt cap ending cleanly at z = -0.105
  const buttCap = MeshBuilder.CreateSphere(
    `${ctx.prefix}_butt_cap`,
    { diameterX: 0.0185, diameterY: 0.0185, diameterZ: 0.012, segments: 14 },
    ctx.scene
  );
  buttCap.position.set(0, 0, -0.016 - gripLen);
  attachPart(buttCap, ctx.mats.hardware, ctx);
}

// ============================================================================
// 7. BOX CUTTER — Angled snap-off segmented razor blade, ribbed utility casing, slide lock
// ============================================================================
function buildBoxCutter(ctx: BuildContext, bladeLen: number): void {
  const bladeH = 0.018;
  const halfT = 0.00038; // Authentic ultra-thin 0.76 mm snap-off razor blade

  // Angled snap-off leading edge: -Y razor edge extends all the way to z = +bladeLen,
  // while +Y spine ends earlier at z = bladeLen - slantOffset (authentic ~59 deg utility tip!)
  const slantOffset = Math.min(bladeLen * 0.34, bladeH * 0.62);
  const spineEndZ = Math.max(bladeLen * 0.45, bladeLen - slantOffset);

  const spineY = bladeH * 0.5;
  const edgeY = -bladeH * 0.5;
  const bevelY = edgeY + 0.0034;

  // Build snap-off trapezoid blade stations strictly in [0, +bladeLen]
  const stations: Vector3[][] = [
    // Station 0: blade emerging from metallic nose channel at z = 0
    [
      new Vector3(halfT, spineY, 0),
      new Vector3(halfT * 0.65, bevelY, 0),
      new Vector3(0, edgeY, 0),
      new Vector3(-halfT * 0.65, bevelY, 0),
      new Vector3(-halfT, spineY, 0),
    ],
    // Station 1: upper front corner of trapezoid (spine ends here; edge continues to full bladeLen!)
    [
      new Vector3(halfT, spineY, spineEndZ),
      new Vector3(halfT * 0.65, bevelY, bladeLen - slantOffset * 0.18),
      new Vector3(0, edgeY, bladeLen),
      new Vector3(-halfT * 0.65, bevelY, bladeLen - slantOffset * 0.18),
      new Vector3(-halfT, spineY, spineEndZ),
    ],
  ];

  const bladeBody = buildSplitFacetLoft(
    `${ctx.prefix}_razor_body`,
    stations,
    [
      [4, 0],
      [0, 1],
      [3, 4],
    ],
    ctx.scene,
    { capStartRing: stations[0], capEndRing: stations[1] }
  );
  attachPart(bladeBody, ctx.mats.spineSteel, ctx);

  const bladeBevel = buildSplitFacetLoft(
    `${ctx.prefix}_razor_bevel`,
    stations,
    [
      [1, 2],
      [2, 3],
    ],
    ctx.scene
  );
  attachPart(bladeBevel, ctx.mats.razorBevel, ctx);

  // Diagonal snap-off segment score lines strictly inside [0, +bladeLen]
  const segPitch = 0.009;
  const slantAngle = Math.atan2(slantOffset, bladeH);
  const scoreLen = Math.hypot(slantOffset, bladeH * 0.86);
  const halfScoreZ = 0.5 * scoreLen * Math.sin(slantAngle) + 0.0005;
  const maxSegs = Math.max(1, Math.floor((spineEndZ - 0.003) / segPitch));

  for (let s = 1; s <= maxSegs; s++) {
    const zMid = s * segPitch + slantOffset * 0.22;
    if (zMid - halfScoreZ < 0.0005 || zMid + halfScoreZ > bladeLen - 0.001) continue;
    const score = MeshBuilder.CreateBox(
      `${ctx.prefix}_score_${s}`,
      { width: halfT * 2.25, height: scoreLen, depth: 0.00055 },
      ctx.scene
    );
    score.position.set(0, 0.0004, zMid);
    score.rotation.x = -slantAngle;
    attachPart(score, ctx.mats.gripAccent, ctx);
  }

  // Metallic blade-guide nose shroud strictly behind z = 0: [-0.014, 0.000]
  const noseGuide = MeshBuilder.CreateBox(
    `${ctx.prefix}_nose_channel`,
    { width: 0.0068, height: 0.0225, depth: 0.014 },
    ctx.scene
  );
  noseGuide.position.set(0, 0, -0.007);
  attachPart(noseGuide, ctx.mats.hardware, ctx);

  // Ribbed ergonomic utility casing strictly in [-0.097, -0.012] (~14.5 cm total with 4 cm blade)
  const casingLen = 0.085;
  const casingRings: Vector3[][] = [];
  for (let i = 0; i <= 12; i++) {
    const u = i / 12; // 0 = rear tail (-0.097), 1 = nose (-0.012)
    const z = -0.012 - (1 - u) * casingLen;
    const fromNose = 1 - u;
    const widthProfile = 0.85 + 0.22 * Math.sin(fromNose * Math.PI);
    const heightProfile = 0.88 + 0.16 * Math.sin(fromNose * Math.PI * 0.85);
    const rx = 0.0074 * widthProfile;
    const ry = 0.0132 * heightProfile;
    casingRings.push(createOvalRing(z, 0.001, rx, ry, 14, 0.48));
  }
  const casing = buildSmoothClosedLoft(`${ctx.prefix}_utility_casing`, casingRings, ctx.scene);
  attachPart(casing, ctx.mats.grip, ctx);

  // Dark rubberized ribbed side grip inserts on ±X
  const ribCount = 6;
  for (let r = 0; r < ribCount; r++) {
    const z = -0.032 - r * 0.0095;
    const rib = MeshBuilder.CreateBox(
      `${ctx.prefix}_casing_rib_${r}`,
      { width: 0.0185, height: 0.0152, depth: 0.0042 },
      ctx.scene
    );
    rib.position.set(0, -0.001, z);
    attachPart(rib, ctx.mats.gripAccent, ctx);
  }

  // Recessed top slider track slot (+Y) + slide thumb lock with tactile ridges
  const track = MeshBuilder.CreateBox(
    `${ctx.prefix}_slider_track`,
    { width: 0.0068, height: 0.0034, depth: 0.064 },
    ctx.scene
  );
  track.position.set(0, 0.0148, -0.05);
  attachPart(track, ctx.mats.gripAccent, ctx);

  const thumbSlider = MeshBuilder.CreateBox(
    `${ctx.prefix}_thumb_lock`,
    { width: 0.011, height: 0.0064, depth: 0.02 },
    ctx.scene
  );
  thumbSlider.position.set(0, 0.0174, -0.028);
  attachPart(thumbSlider, ctx.mats.gripAccent, ctx);

  for (let t = -2; t <= 2; t++) {
    const ridge = MeshBuilder.CreateBox(
      `${ctx.prefix}_slider_ridge_${t + 2}`,
      { width: 0.0115, height: 0.002, depth: 0.0018 },
      ctx.scene
    );
    ridge.position.set(0, 0.0208, -0.028 + t * 0.0036);
    attachPart(ridge, ctx.mats.hardware, ctx);
  }

  // Rear snap-off cap plug ending cleanly at z = -0.105
  const tailCap = MeshBuilder.CreateBox(
    `${ctx.prefix}_tail_cap`,
    { width: 0.0124, height: 0.021, depth: 0.01 },
    ctx.scene
  );
  tailCap.position.set(0, 0.001, -0.1);
  attachPart(tailCap, ctx.mats.gripAccent, ctx);
}

// ============================================================================
// 8. MACHETE — Wide swept belly blade, bevelled edge, full-tang riveted handle
// ============================================================================
function buildMachete(ctx: BuildContext, bladeLen: number): void {
  const baseW = 0.04;
  const maxBellyW = 0.062;
  const baseHalfT = 0.0019;

  const stations: Vector3[][] = [];
  const steps = 24;

  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const z = u * bladeLen;

    // Gentle upward bush-machete sweep toward tip
    const sweepY = 0.022 * Math.pow(u, 1.85);
    // Flaring wide forward belly peaking around u = 0.74, then sweeping sharply into point
    const flare = Math.sin(Math.pow(u, 0.8) * Math.PI * 0.82);
    let localW = baseW + (maxBellyW - baseW) * flare;
    if (u > 0.86) {
      const tipU = (u - 0.86) / 0.14;
      localW = Math.max(0.0008, localW * Math.pow(1 - tipU, 0.85));
    }

    const spineY = sweepY + baseW * 0.45 * (1 - 0.18 * smoothstep(0.86, 1.0, u));
    const edgeY = spineY - localW;
    const bevelY = edgeY + Math.min(0.0115, localW * 0.25);

    const halfT = Math.max(0.00028, baseHalfT * (1 - 0.46 * u));
    const bevelHalfT = halfT * 0.46;

    stations.push([
      new Vector3(halfT, spineY, z),
      new Vector3(bevelHalfT, bevelY, z),
      new Vector3(0, edgeY, z),
      new Vector3(-bevelHalfT, bevelY, z),
      new Vector3(-halfT, spineY, z),
    ]);
  }

  const bodyMesh = buildSplitFacetLoft(
    `${ctx.prefix}_blade_body`,
    stations,
    [
      [4, 0],
      [0, 1],
      [3, 4],
    ],
    ctx.scene,
    { capStartRing: stations[0] }
  );
  attachPart(bodyMesh, ctx.mats.spineSteel, ctx);

  const bevelMesh = buildSplitFacetLoft(
    `${ctx.prefix}_blade_bevel`,
    stations,
    [
      [1, 2],
      [2, 3],
    ],
    ctx.scene
  );
  attachPart(bevelMesh, ctx.mats.razorBevel, ctx);

  // Integral front finger-guard lip strictly behind z = 0 (-Y side)
  const fingerGuard = MeshBuilder.CreateBox(
    `${ctx.prefix}_finger_guard`,
    { width: 0.02, height: 0.02, depth: 0.012 },
    ctx.scene
  );
  fingerGuard.position.set(0, -0.014, -0.009);
  fingerGuard.rotation.x = 0.2;
  attachPart(fingerGuard, ctx.mats.grip, ctx);

  // Full-tang ergonomic handle strictly in [-0.140, 0.000] with hooked chopping pommel
  const handleLen = 0.14;
  const handleRings: Vector3[][] = [];
  for (let i = 0; i <= 14; i++) {
    const u = i / 14; // 0 = hooked butt (-0.140), 1 = guard (0.000)
    const z = -(1 - u) * handleLen;
    const fromGuard = 1 - u;
    // Hooked downward butt swell prevents hand slipping during heavy swings
    const hookDrop = -0.014 * Math.pow(Math.max(0, fromGuard - 0.65) / 0.35, 1.8);
    const rx = 0.0108 + 0.0018 * Math.sin(fromGuard * Math.PI);
    const ry = 0.0155 + 0.003 * Math.sin(fromGuard * Math.PI) + 0.005 * Math.pow(fromGuard, 3);
    handleRings.push(createOvalRing(z, hookDrop, rx, ry, 14, 0.72));
  }
  const handle = buildSmoothClosedLoft(`${ctx.prefix}_machete_handle`, handleRings, ctx.scene);
  attachPart(handle, ctx.mats.grip, ctx);

  // Visible exposed full-tang steel core
  const fullTang = MeshBuilder.CreateBox(
    `${ctx.prefix}_full_tang`,
    { width: 0.0038, height: 0.033, depth: handleLen * 0.94 },
    ctx.scene
  );
  fullTang.position.set(0, -0.002, -handleLen * 0.49);
  attachPart(fullTang, ctx.mats.gripAccent, ctx);

  addRivetPins(ctx, [-0.034, -0.074, -0.114], -0.002, 0.0124, 0.0036, ctx.mats.hardware);
}

// ============================================================================
// 9. MEAT CLEAVER — Tall thin rectangular blade, pierced hanging hole, distinct bevel, heavy riveted handle
// ============================================================================
function buildPiercedCleaverBody(
  name: string,
  bladeLen: number,
  bevelY: number,
  spineY: number,
  halfSpineT: number,
  halfBevelT: number,
  holeZ: number,
  holeY: number,
  holeR: number,
  scene: Scene
): Mesh {
  // Build a star-convex angular mapping around the circular hanging hole (holeZ, holeY)
  // to the exact 4 corners and perimeter of [0, bladeLen] x [bevelY, spineY].
  const cornerAngles = [
    Math.atan2(spineY - holeY, bladeLen - holeZ),
    Math.atan2(spineY - holeY, 0 - holeZ),
    Math.atan2(bevelY - holeY, 0 - holeZ),
    Math.atan2(bevelY - holeY, bladeLen - holeZ),
  ];

  const rawAngles: number[] = [...cornerAngles];
  const baseSegs = 24;
  for (let i = 0; i < baseSegs; i++) {
    rawAngles.push(-Math.PI + (i / baseSegs) * Math.PI * 2);
  }
  rawAngles.sort((a, b) => a - b);

  // Deduplicate very close angles
  const angles: number[] = [];
  for (const a of rawAngles) {
    if (angles.length === 0 || a - angles[angles.length - 1] > 0.02) {
      angles.push(a);
    }
  }

  const rayToRect = (angle: number): { z: number; y: number } => {
    const dz = Math.cos(angle);
    const dy = Math.sin(angle);
    let tMin = Infinity;
    if (dz > 1e-7) tMin = Math.min(tMin, (bladeLen - holeZ) / dz);
    if (dz < -1e-7) tMin = Math.min(tMin, (0 - holeZ) / dz);
    if (dy > 1e-7) tMin = Math.min(tMin, (spineY - holeY) / dy);
    if (dy < -1e-7) tMin = Math.min(tMin, (bevelY - holeY) / dy);
    return {
      z: clamp(holeZ + dz * tMin, 0, bladeLen),
      y: clamp(holeY + dy * tMin, bevelY, spineY),
    };
  };

  const halfThickAtY = (y: number): number => {
    const t = clamp((y - bevelY) / Math.max(1e-5, spineY - bevelY), 0, 1);
    return halfBevelT + (halfSpineT - halfBevelT) * t;
  };

  const positions: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];

  const n = angles.length;
  const innerPts: { z: number; y: number; ht: number }[] = [];
  const outerPts: { z: number; y: number; ht: number }[] = [];

  for (let i = 0; i < n; i++) {
    const a = angles[i];
    const iz = holeZ + Math.cos(a) * holeR;
    const iy = holeY + Math.sin(a) * holeR;
    const outer = rayToRect(a);
    innerPts.push({ z: iz, y: iy, ht: halfThickAtY(iy) });
    outerPts.push({ z: outer.z, y: outer.y, ht: halfThickAtY(outer.y) });
  }

  const pushQuad = (a: Vector3, b: Vector3, c: Vector3, d: Vector3): void => {
    const base = positions.length / 3;
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  // Emit right (+X) and left (-X) flat cheeks, inner bore cylinder wall, and outer perimeter walls
  for (let i = 0; i < n; i++) {
    const iNext = (i + 1) % n;
    const in0 = innerPts[i];
    const in1 = innerPts[iNext];
    const out0 = outerPts[i];
    const out1 = outerPts[iNext];

    const rIn0 = new Vector3(in0.ht, in0.y, in0.z);
    const rIn1 = new Vector3(in1.ht, in1.y, in1.z);
    const rOut0 = new Vector3(out0.ht, out0.y, out0.z);
    const rOut1 = new Vector3(out1.ht, out1.y, out1.z);

    const lIn0 = new Vector3(-in0.ht, in0.y, in0.z);
    const lIn1 = new Vector3(-in1.ht, in1.y, in1.z);
    const lOut0 = new Vector3(-out0.ht, out0.y, out0.z);
    const lOut1 = new Vector3(-out1.ht, out1.y, out1.z);

    // Right flat face (+X normal)
    pushQuad(rIn0, rOut0, rOut1, rIn1);
    // Left flat face (-X normal)
    pushQuad(lIn0, lIn1, lOut1, lOut0);
    // Inner circular hanging-hole bore wall (pointing inward toward hole axis)
    pushQuad(rIn0, rIn1, lIn1, lIn0);
    // Outer perimeter wall (spine +Y, nose +Z, heel -Z; skip bottom bevel seam where bevel attaches)
    const isBottomSeam =
      Math.abs(out0.y - bevelY) < 1e-5 && Math.abs(out1.y - bevelY) < 1e-5;
    if (!isBottomSeam) {
      pushQuad(rOut0, lOut0, lOut1, rOut1);
    }
  }

  const normals = new Array<number>(positions.length).fill(0);
  VertexData.ComputeNormals(positions, indices, normals);

  const mesh = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = positions;
  vd.indices = indices;
  vd.normals = normals;
  vd.uvs = uvs;
  vd.applyToMesh(mesh, false);
  return mesh;
}

function buildMeatCleaver(ctx: BuildContext, bladeLen: number): void {
  const bladeH = 0.092;
  const spineY = 0.018; // Handle aligns near upper spine; tall blade drops deep into -Y
  const edgeBaseY = spineY - bladeH;
  const bevelY = edgeBaseY + 0.011;
  const halfSpineT = 0.0023;
  const halfBevelT = 0.0011;

  // Genuine see-through circular hanging hole near upper-front corner (+Y, near tip)
  const holeR = 0.0062;
  const holeZ = bladeLen - 0.022;
  const holeY = spineY - 0.018;

  const bodyMesh = buildPiercedCleaverBody(
    `${ctx.prefix}_cleaver_body`,
    bladeLen,
    bevelY,
    spineY,
    halfSpineT,
    halfBevelT,
    holeZ,
    holeY,
    holeR,
    ctx.scene
  );
  attachPart(bodyMesh, ctx.mats.spineSteel, ctx);

  // Distinct high-gloss honed bevel along the gently convex -Y chopping edge
  const bevelStations: Vector3[][] = [];
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const z = u * bladeLen;
    // Slight classic butcher belly convexity along cutting edge
    const bellyDrop = -0.0032 * Math.sin(u * Math.PI);
    const edgeY = edgeBaseY + bellyDrop;
    bevelStations.push([
      new Vector3(halfBevelT, bevelY, z),
      new Vector3(0, edgeY, z),
      new Vector3(-halfBevelT, bevelY, z),
    ]);
  }
  const bevelMesh = buildSplitFacetLoft(
    `${ctx.prefix}_cleaver_bevel`,
    bevelStations,
    [
      [0, 1],
      [1, 2],
    ],
    ctx.scene,
    { capStartRing: bevelStations[0], capEndRing: bevelStations[steps] }
  );
  attachPart(bevelMesh, ctx.mats.razorBevel, ctx);

  // Heavy forged steel bolster collar strictly behind heel: [-0.014, 0.000]
  const bolster = MeshBuilder.CreateBox(
    `${ctx.prefix}_bolster`,
    { width: 0.019, height: 0.032, depth: 0.014 },
    ctx.scene
  );
  bolster.position.set(0, 0, -0.007);
  attachPart(bolster, ctx.mats.hardware, ctx);

  // Heavy contoured full-tang riveted hardwood handle strictly in [-0.135, -0.012]
  const handleLen = 0.123;
  const handleRings: Vector3[][] = [];
  for (let i = 0; i <= 12; i++) {
    const u = i / 12; // 0 = butt (-0.135), 1 = bolster (-0.012)
    const z = -0.012 - (1 - u) * handleLen;
    const fromBolster = 1 - u;
    const rx = 0.0112 + 0.002 * Math.sin(fromBolster * Math.PI);
    const ry = 0.0155 + 0.0028 * Math.pow(fromBolster, 1.5);
    handleRings.push(createOvalRing(z, -0.001, rx, ry, 14, 0.72));
  }
  const handle = buildSmoothClosedLoft(`${ctx.prefix}_cleaver_handle`, handleRings, ctx.scene);
  attachPart(handle, ctx.mats.grip, ctx);

  // Full-tang steel spine visible along handle
  const tang = MeshBuilder.CreateBox(
    `${ctx.prefix}_full_tang`,
    { width: 0.0046, height: 0.034, depth: handleLen * 0.94 },
    ctx.scene
  );
  tang.position.set(0, -0.001, -0.012 - handleLen * 0.48);
  attachPart(tang, ctx.mats.gripAccent, ctx);

  // 3 heavy brass rivets
  addRivetPins(ctx, [-0.038, -0.074, -0.11], -0.001, 0.0128, 0.004, ctx.mats.hardware);
}

// ============================================================================
// 10. HATCHET — Wedge-tapered forged axe head with sharp curved bit + curved ergonomic haft
// ============================================================================
function buildHatchet(ctx: BuildContext, bladeLen: number): void {
  // Strict z = 0 junction:
  // - Curved ergonomic hickory haft extends strictly along [-0.255, 0.000] (~25.5 cm)
  // - Wedge-tapered forged axe head + sharp curved bit extend strictly along [0.000, +bladeLen] (default 10.5 cm)
  // -> Realistic 36.0 cm total camp hatchet with zero handle protrusion into z > 0!
  const haftLen = HD_WEAPON_DIMENSIONS_M.hatchet.handleLengthM; // 0.255 m
  const haftRings: Vector3[][] = [];

  for (let i = 0; i <= 18; i++) {
    const u = i / 18; // 0 = butt swell (-0.255), 1 = axe head eye junction (0.000)
    const z = -(1 - u) * haftLen;
    // Authentic S-curve ergonomic camp hatchet haft profile leading cleanly into axe eye at (0, 0.018, 0)
    const curveY =
      -0.014 * Math.pow(Math.max(0, 0.24 - u) / 0.24, 1.8) +
      0.01 * Math.sin(u * Math.PI) +
      0.018 * Math.pow(u, 1.35);

    const buttFlare = 1 + 0.34 * Math.pow(Math.max(0, 0.25 - u) / 0.25, 1.7);
    const eyeTaper = 1 + 0.14 * smoothstep(0.76, 1.0, u);
    const rx = 0.0112 * (0.94 + 0.1 * Math.sin(u * Math.PI)) * eyeTaper;
    const ry = 0.0172 * buttFlare * eyeTaper;

    haftRings.push(createOvalRing(z, curveY, rx, ry, 14, 0.82));
  }
  const haftMesh = buildSmoothClosedLoft(`${ctx.prefix}_hickory_haft`, haftRings, ctx.scene);
  attachPart(haftMesh, ctx.mats.grip, ctx);

  // Wedge-tapered forged axe head strictly in [0.000, +bladeLen]:
  // Poll at +Y, flared cheeks wrapping eye collar, tapering down into wide gleaming curved bit at -Y!
  const pollTopY = 0.048;
  const eyeCenterY = 0.018;
  const bitDeepY = -0.072; // Wide chopping beard sweeping into -Y

  const headStations: Vector3[][] = [];
  const headSteps = 12;

  for (let i = 0; i <= headSteps; i++) {
    const u = i / headSteps; // 0 = rear heel of bit (z = 0), 1 = front toe of bit (z = bladeLen)
    // Flared bearded bit spans full [0, bladeLen]; eye & poll sit centered cleanly inside [0.14..0.86]*bladeLen
    const bitZ = u * bladeLen;
    const eyeZ = bladeLen * (0.14 + u * 0.72);
    const pollZ = bladeLen * (0.2 + u * 0.6);

    // Sharp curved axe bit arcs deepest at center (u = 0.5)
    const bitCurve = Math.sin(u * Math.PI);
    const edgeY = bitDeepY + 0.014 * (1 - bitCurve);
    const bevelY = edgeY + 0.015;

    // Wedge taper: thick forged eye & poll tapering smoothly down to thin sharp bevel
    const eyeHalfX = 0.0138 + 0.0028 * bitCurve;
    const pollHalfX = 0.0115;
    const bevelHalfX = 0.0024 + 0.0005 * bitCurve;

    headStations.push([
      new Vector3(pollHalfX, pollTopY, pollZ),
      new Vector3(eyeHalfX, eyeCenterY, eyeZ),
      new Vector3(bevelHalfX, bevelY, bitZ * 0.84 + eyeZ * 0.16),
      new Vector3(0, edgeY, bitZ),
      new Vector3(-bevelHalfX, bevelY, bitZ * 0.84 + eyeZ * 0.16),
      new Vector3(-eyeHalfX, eyeCenterY, eyeZ),
      new Vector3(-pollHalfX, pollTopY, pollZ),
    ]);
  }

  // Dark forged iron axe cheeks & hammer poll
  const headBody = buildSplitFacetLoft(
    `${ctx.prefix}_axe_head_body`,
    headStations,
    [
      [6, 0], // Flat hammer poll top (+Y)
      [0, 1], // Upper poll cheek R
      [1, 2], // Lower forged cheek R
      [4, 5], // Lower forged cheek L
      [5, 6], // Upper poll cheek L
    ],
    ctx.scene,
    { capStartRing: headStations[0], capEndRing: headStations[headSteps] }
  );
  attachPart(headBody, ctx.mats.spineSteel, ctx);

  // Gleaming high-gloss honed sharp curved bit (-Y)
  const bitBevel = buildSplitFacetLoft(
    `${ctx.prefix}_axe_bit_bevel`,
    headStations,
    [
      [2, 3],
      [3, 4],
    ],
    ctx.scene
  );
  attachPart(bitBevel, ctx.mats.razorBevel, ctx);

  // Forged steel eye wedge flush atop the axe eye strictly inside [0, +bladeLen]
  const eyeWedge = MeshBuilder.CreateBox(
    `${ctx.prefix}_eye_wedge`,
    { width: 0.0045, height: 0.012, depth: Math.min(0.016, bladeLen * 0.2) },
    ctx.scene
  );
  eyeWedge.position.set(0, pollTopY - 0.004, bladeLen * 0.5);
  attachPart(eyeWedge, ctx.mats.hardware, ctx);
}

// ============================================================================
// CONFORMAL BLADE BLOOD COAT OVERLAY
// ============================================================================

/**
 * Builds a single lightweight conformal blood-coat shell hugging the exact 3D blade geometry
 * (slightly offset along vertex normals to eliminate Z-fighting) with UVs mapped from tip (`+Z`, u=0)
 * back to blade base (`zMin`, u=1) so `setWeaponBloodStain` slides an irregular wet edge mask
 * smoothly in O(1) with zero per-frame allocations.
 */
function buildBladeBloodOverlayMesh(
  ctx: BuildContext,
  archetype: HDWeaponArchetype
): Mesh | null {
  if (ctx.bladeMeshes.length === 0) return null;

  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  interface ExtractedBladeGeometry {
    readonly positions: ArrayLike<number>;
    readonly normals: ArrayLike<number>;
    readonly indices: ArrayLike<number>;
  }

  const sources: ExtractedBladeGeometry[] = [];
  for (let m = 0; m < ctx.bladeMeshes.length; m++) {
    const mesh = ctx.bladeMeshes[m];
    const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
    const nrm = mesh.getVerticesData(VertexBuffer.NormalKind);
    const idx = mesh.getIndices();
    if (!pos || !nrm || !idx || pos.length === 0 || idx.length === 0) continue;

    for (let i = 0; i < pos.length; i += 3) {
      const y = pos[i + 1];
      const z = pos[i + 2];
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    sources.push({ positions: pos, normals: nrm, indices: idx });
  }

  if (sources.length === 0 || !Number.isFinite(minZ) || !Number.isFinite(maxZ)) {
    return null;
  }

  const spanZ = Math.max(1e-4, maxZ - minZ);
  const spanY = Math.max(1e-4, maxY - minY);

  const outPositions: number[] = [];
  const outNormals: number[] = [];
  const outUvs: number[] = [];
  const outIndices: number[] = [];

  for (let s = 0; s < sources.length; s++) {
    const src = sources[s];
    const baseVertex = outPositions.length / 3;
    const vertCount = src.positions.length / 3;

    for (let vIdx = 0; vIdx < vertCount; vIdx++) {
      const o = vIdx * 3;
      const x = src.positions[o];
      const y = src.positions[o + 1];
      const z = src.positions[o + 2];
      let nx = src.normals[o];
      let ny = src.normals[o + 1];
      let nz = src.normals[o + 2];

      const nLen = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (nLen > 1e-6) {
        nx /= nLen;
        ny /= nLen;
        nz /= nLen;
      } else {
        nx = x >= 0 ? 1 : -1;
        ny = 0;
        nz = 0;
      }

      outPositions.push(
        x + nx * BLOOD_SHELL_NORMAL_OFFSET,
        y + ny * BLOOD_SHELL_NORMAL_OFFSET,
        clamp(z + nz * BLOOD_SHELL_NORMAL_OFFSET, minZ, maxZ)
      );
      outNormals.push(nx, ny, nz);

      // u = 0 at leading tip (+Z) -> u = 1 at blade base (zMin)
      const uFromTip = clamp((maxZ - z) / spanZ, 0, 1);
      const uCoord =
        archetype === 'hatchet'
          ? clamp((y - minY) / spanY, 0, 1) // Hatchet chops enter from the sharp curved -Y bit upward
          : uFromTip;

      let vCoord: number;
      if (archetype === 'ice_pick') {
        vCoord = Math.atan2(y, x) / (Math.PI * 2) + 0.5;
      } else if (archetype === 'hatchet') {
        vCoord = uFromTip * 0.45 + (x >= 0 ? 0.0 : 0.5);
      } else {
        // Asymmetric wet drip boundary across +X / -X faces and blade height
        vCoord = clamp((y - minY) / spanY, 0, 1) * 0.45 + (x >= 0 ? 0.0 : 0.5);
      }
      outUvs.push(uCoord, vCoord);
    }

    for (let i = 0; i < src.indices.length; i++) {
      outIndices.push(baseVertex + src.indices[i]);
    }
  }

  const bloodMesh = new Mesh(`${ctx.prefix}_blood_coat`, ctx.scene);
  const vd = new VertexData();
  vd.positions = outPositions;
  vd.normals = outNormals;
  vd.uvs = outUvs;
  vd.indices = outIndices;
  vd.applyToMesh(bloodMesh, false);

  bloodMesh.parent = ctx.root;
  bloodMesh.isPickable = false;
  bloodMesh.isVisible = false;
  bloodMesh.metadata = { isHDWeaponVisual: true, isHDWeaponBloodOverlay: true };

  return bloodMesh;
}

function ensureBloodCoatMaterial(state: WeaponInstanceState): {
  mat: PBRMaterial;
  tex: RawTexture;
} {
  if (state.bloodMat && state.bloodTex) {
    return { mat: state.bloodMat, tex: state.bloodTex };
  }

  const tex = new RawTexture(
    getBloodMaskPixels(),
    BLOOD_TEX_WIDTH,
    BLOOD_TEX_HEIGHT,
    Constants.TEXTUREFORMAT_RGBA,
    state.scene,
    false,
    false,
    Texture.BILINEAR_SAMPLINGMODE,
    Constants.TEXTURETYPE_UNSIGNED_BYTE
  );
  tex.name = `${state.prefix}_blood_mask_tex`;
  tex.hasAlpha = true;
  tex.wrapU = Texture.CLAMP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.uScale = 0.4;
  tex.vScale = 1.0;

  const mat = new PBRMaterial(`${state.prefix}_mat_blood_coat`, state.scene);
  mat.albedoColor = new Color3(1, 1, 1);
  mat.albedoTexture = tex;
  mat.useAlphaFromAlbedoTexture = true;
  mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  mat.metallic = 0.0;
  mat.roughness = 0.16;
  mat.emissiveColor = new Color3(0.16, 0.01, 0.015);
  mat.clearCoat.isEnabled = true;
  mat.clearCoat.intensity = 0.9;
  mat.clearCoat.roughness = 0.08;
  if (!state.scene.environmentTexture) {
    mat.reflectionTexture = getStudioReflectionFallback(state.scene);
  }
  mat.environmentIntensity = 1.25;
  mat.directIntensity = 1.3;
  mat.backFaceCulling = false;
  mat.zOffset = -2;
  mat.needDepthPrePass = false;

  state.bloodMat = mat;
  state.bloodTex = tex;
  if (state.bloodMesh && !state.bloodMesh.isDisposed()) {
    state.bloodMesh.material = mat;
  }

  return { mat, tex };
}

// ============================================================================
// PUBLIC API
// ============================================================================

/**
 * Builds a high-detail procedural 3D weapon mesh assembly in the locked canonical local frame:
 * - `(0, 0, 0)` = strict guard/ricasso junction where blade meets handle
 * - Blade extends strictly along `[0, +bladeLength]` (`+Z` toward tip)
 * - Handle/hilt/guard extends strictly along `[-handleLength, 0]` (never clips inside body on embedded stabs)
 * - `-Y` = primary cutting edge
 * - `±X` = flat sides of blade
 * - All child meshes (including built-in blood overlay) have `isPickable = false`.
 *
 * Includes anti-black-metal steel calibration (bright silver albedo, clearcoat sheen, balanced
 * emissive rim, and scene-cached studio reflection fallback when `scene.environmentTexture` is null).
 *
 * @param archetype Weapon archetype identifier.
 * @param scene Target Babylon.js scene.
 * @param targetBladeLengthCm Optional target blade length in centimeters (defaults to 1:1 realistic length).
 * @param worldUnitsPerCm Scene units per centimeter (default `0.01`, i.e., 1 scene unit = 1 meter = 100 cm).
 */
export function buildHDWeaponMesh(
  archetype: HDWeaponArchetype,
  scene: Scene,
  targetBladeLengthCm?: number,
  worldUnitsPerCm = DEFAULT_WORLD_UNITS_PER_CM
): TransformNode {
  const dimsM = HD_WEAPON_DIMENSIONS_M[archetype];
  const defaultCm = dimsM.bladeLengthM * 100;
  const resolvedCm =
    targetBladeLengthCm !== undefined &&
    Number.isFinite(targetBladeLengthCm) &&
    targetBladeLengthCm > 0
      ? clamp(targetBladeLengthCm, 2.0, 150.0)
      : defaultCm;
  const resolvedUnitsPerCm =
    Number.isFinite(worldUnitsPerCm) && worldUnitsPerCm > 0
      ? worldUnitsPerCm
      : DEFAULT_WORLD_UNITS_PER_CM;

  // Build in canonical meters (1.0 = 1m), then apply exact uniform scale if worldUnitsPerCm !== 0.01
  const bladeLenMeters = resolvedCm * DEFAULT_WORLD_UNITS_PER_CM;
  const unitScaleFactor = resolvedUnitsPerCm / DEFAULT_WORLD_UNITS_PER_CM;

  const prefix = `hd_wpn_${archetype}`;
  const root = new TransformNode(`${prefix}_root`, scene);
  root.metadata = {
    isHDWeaponRoot: true,
    archetype,
    bladeLengthCm: resolvedCm,
    bladeLengthM: bladeLenMeters,
    handleLengthM: dimsM.handleLengthM,
    totalLengthM: bladeLenMeters + dimsM.handleLengthM,
    worldUnitsPerCm: resolvedUnitsPerCm,
  };

  const mats = createMaterialSet(archetype, prefix, scene);
  const ctx: BuildContext = { scene, root, prefix, mats, bladeMeshes: [] };

  switch (archetype) {
    case 'katana':
      buildKatana(ctx, bladeLenMeters);
      break;
    case 'chef_knife':
      buildChefKnife(ctx, bladeLenMeters);
      break;
    case 'combat_knife':
      buildCombatKnife(ctx, bladeLenMeters);
      break;
    case 'dagger':
      buildDagger(ctx, bladeLenMeters);
      break;
    case 'pocket_knife':
      buildPocketKnife(ctx, bladeLenMeters);
      break;
    case 'ice_pick':
      buildIcePick(ctx, bladeLenMeters);
      break;
    case 'box_cutter':
      buildBoxCutter(ctx, bladeLenMeters);
      break;
    case 'machete':
      buildMachete(ctx, bladeLenMeters);
      break;
    case 'meat_cleaver':
      buildMeatCleaver(ctx, bladeLenMeters);
      break;
    case 'hatchet':
      buildHatchet(ctx, bladeLenMeters);
      break;
  }

  // Build conformal wet blood-coat overlay shell (hidden by default until setWeaponBloodStain is called)
  const bloodMesh = buildBladeBloodOverlayMesh(ctx, archetype);

  weaponStateByRoot.set(root, {
    scene,
    archetype,
    prefix,
    ownedMaterials: [...mats.all],
    bloodMesh,
    bloodMat: null,
    bloodTex: null,
  });

  // Defensive pass guaranteeing every child mesh is non-pickable and uniformly scaled to worldUnitsPerCm
  const allChildren = root.getChildMeshes(false);
  const needsScale = Math.abs(unitScaleFactor - 1) > 1e-6;
  for (let i = 0; i < allChildren.length; i++) {
    const child = allChildren[i];
    child.isPickable = false;
    if (needsScale) {
      child.position.scaleInPlace(unitScaleFactor);
      child.scaling.scaleInPlace(unitScaleFactor);
    }
  }

  return root;
}

/**
 * Applies a glossy wet dark-crimson blood layer covering the weapon blade from the tip (`+Z`)
 * back along `depthRatio` (`0..1`) with an organic irregular wet edge mask.
 *
 * Pass `depthRatio = 0` (or `intensity = 0`) to wipe the blade clean.
 *
 * @param root Weapon root node returned by {@link buildHDWeaponMesh}.
 * @param depthRatio Coverage fraction from blade tip toward hilt (`0` = clean, `1` = full blade).
 * @param intensity Wet blood coat opacity/glossiness strength (`0..1`, default `1.0`).
 */
export function setWeaponBloodStain(
  root: TransformNode,
  depthRatio: number,
  intensity = 1.0
): void {
  if (!root || root.isDisposed()) return;

  const state = weaponStateByRoot.get(root);
  if (!state || !state.bloodMesh || state.bloodMesh.isDisposed()) return;

  const depth = Number.isFinite(depthRatio) ? clamp(depthRatio, 0, 1) : 0;
  const alpha = Number.isFinite(intensity) ? clamp(intensity, 0, 1) : 0;

  if (depth <= 0.002 || alpha <= 0.002) {
    state.bloodMesh.isVisible = false;
    return;
  }

  const { mat, tex } = ensureBloodCoatMaterial(state);

  // Maps vertex u in [0, 1] via u' = u * 0.40 + (0.61 - depth * 0.61):
  // - u = 0 (tip) enters solid crimson immediately
  // - u = depth aligns directly with the organic wavy wet edge mask around texU = 0.50
  // - depth = 1.0 shifts entire blade [0..0.40] below the mask minimum (0.422) for 100% coverage
  tex.uOffset = 0.61 - depth * 0.61;
  mat.alpha = 0.30 + 0.70 * alpha;
  mat.clearCoat.intensity = 0.55 + 0.35 * alpha;
  mat.clearCoat.roughness = 0.08;
  mat.emissiveColor.set(0.16 * alpha, 0.01 * alpha, 0.015 * alpha);

  state.bloodMesh.isPickable = false;
  state.bloodMesh.isVisible = true;
}

/**
 * Safely disposes a weapon hierarchy created by {@link buildHDWeaponMesh}, including
 * all child meshes, blood-coat overlays, owned PBR materials, per-weapon textures, and the root
 * `TransformNode`, while preserving the scene-cached studio reflection texture.
 */
export function disposeHDWeaponMesh(root: TransformNode): void {
  if (!root || root.isDisposed()) return;

  const state = weaponStateByRoot.get(root);
  const childMeshes = root.getChildMeshes(false);
  const fallbackMaterials = new Set<Material>();

  for (let i = 0; i < childMeshes.length; i++) {
    const mesh = childMeshes[i];
    if (mesh.isDisposed()) continue;
    if (!state && mesh.material) {
      fallbackMaterials.add(mesh.material);
    }
    mesh.material = null;
    mesh.dispose(false, false);
  }

  const matsToDispose: Material[] = state
    ? [...state.ownedMaterials]
    : Array.from(fallbackMaterials);

  if (state?.bloodMat) {
    state.bloodMat.albedoTexture = null;
    matsToDispose.push(state.bloodMat);
  }

  for (let i = 0; i < matsToDispose.length; i++) {
    const mat = matsToDispose[i];
    // Detach shared scene-cached studio reflection cubemap BEFORE disposing material
    if (mat instanceof PBRMaterial) {
      mat.reflectionTexture = null;
    }
    mat.dispose(false, true);
  }

  if (state?.bloodTex) {
    state.bloodTex.dispose();
  }

  weaponStateByRoot.delete(root);

  const childNodes = root.getChildTransformNodes(false);
  for (let i = 0; i < childNodes.length; i++) {
    if (!childNodes[i].isDisposed()) {
      childNodes[i].dispose(false, false);
    }
  }

  root.dispose(false, false);
}
