import {
  Color3,
  FresnelParameters,
  Material,
  PBRMaterial,
  Scene,
  StandardMaterial,
} from '@babylonjs/core';
import type { BackgroundPreset } from '../types';
import { createTissueTextures, type TissueStyle } from './textures';

export interface OrganMaterialSet {
  brain: PBRMaterial;
  heart: PBRMaterial;
  lungs: PBRMaterial;
  aorta: PBRMaterial;
  esophagus: PBRMaterial;
  stomach: PBRMaterial;
  stomachRugae: PBRMaterial;
  chyme: PBRMaterial;
  liver: PBRMaterial;
  gallbladder: PBRMaterial;
  bileDuct: PBRMaterial;
  spleen: PBRMaterial;
  pancreas: PBRMaterial;
  duodenum: PBRMaterial;
  smallIntestine: PBRMaterial;
  largeIntestine: PBRMaterial;
  kidneys: PBRMaterial;
  spine: PBRMaterial;
  ribcage: PBRMaterial;
}

function makeOrganPbr(
  name: string,
  style: TissueStyle,
  scene: Scene,
  options: {
    albedoTint: Color3;
    roughness: number;
    clearCoatIntensity: number;
    clearCoatRoughness: number;
    subsurfaceTint: Color3;
    subsurfaceIntensity: number;
    uScale?: number;
    vScale?: number;
    bumpLevel?: number;
    doubleSided?: boolean;
  }
): PBRMaterial {
  const mat = new PBRMaterial(name, scene);
  const { albedo, bump } = createTissueTextures(style, scene);

  if (options.uScale) {
    albedo.uScale = options.uScale;
    bump.uScale = options.uScale;
  }
  if (options.vScale) {
    albedo.vScale = options.vScale;
    bump.vScale = options.vScale;
  }

  mat.albedoTexture = albedo;
  mat.albedoColor = options.albedoTint;
  mat.bumpTexture = bump;
  mat.bumpTexture.level = options.bumpLevel ?? 1.35;
  mat.metallic = 0.0;
  mat.roughness = options.roughness;

  // Moist serosal tissue sheen via Clearcoat
  mat.clearCoat.isEnabled = true;
  mat.clearCoat.intensity = options.clearCoatIntensity;
  mat.clearCoat.roughness = options.clearCoatRoughness;

  // Subtle organic Subsurface Scattering with crisp crevice retention
  mat.subSurface.isTranslucencyEnabled = true;
  mat.subSurface.translucencyIntensity = options.subsurfaceIntensity;
  mat.subSurface.tintColor = options.subsurfaceTint;

  mat.emissiveColor = Color3.Black();
  if (options.doubleSided) {
    mat.backFaceCulling = false;
  }
  return mat;
}

export function createOrganMaterialSet(scene: Scene): OrganMaterialSet {
  const esophagus = makeOrganPbr('mat_esophagus', 'esophagus', scene, {
    albedoTint: new Color3(0.92, 0.48, 0.45),
    roughness: 0.44,
    clearCoatIntensity: 0.58,
    clearCoatRoughness: 0.22,
    subsurfaceTint: new Color3(0.84, 0.22, 0.2),
    subsurfaceIntensity: 0.14,
    uScale: 2,
    vScale: 5,
    bumpLevel: 1.35,
  });

  const stomach = makeOrganPbr('mat_stomach', 'stomach', scene, {
    albedoTint: new Color3(0.96, 0.42, 0.4),
    roughness: 0.38,
    clearCoatIntensity: 0.78,
    clearCoatRoughness: 0.16,
    subsurfaceTint: new Color3(0.92, 0.2, 0.22),
    subsurfaceIntensity: 0.16,
    uScale: 2,
    vScale: 2,
    bumpLevel: 1.45,
    doubleSided: true,
  });

  const stomachRugae = makeOrganPbr('mat_stomach_rugae', 'rugae', scene, {
    albedoTint: new Color3(0.88, 0.24, 0.32),
    roughness: 0.3,
    clearCoatIntensity: 0.88,
    clearCoatRoughness: 0.12,
    subsurfaceTint: new Color3(0.86, 0.14, 0.2),
    subsurfaceIntensity: 0.16,
    uScale: 3,
    vScale: 2,
    bumpLevel: 1.8,
    doubleSided: true,
  });

  const chyme = new PBRMaterial('mat_stomach_chyme', scene);
  chyme.albedoColor = new Color3(0.76, 0.52, 0.2);
  chyme.metallic = 0.0;
  chyme.roughness = 0.22;
  chyme.clearCoat.isEnabled = true;
  chyme.clearCoat.intensity = 0.92;
  chyme.clearCoat.roughness = 0.1;
  chyme.alpha = 0.92;
  chyme.emissiveColor = new Color3(0.16, 0.1, 0.02);

  const liver = makeOrganPbr('mat_liver', 'liver', scene, {
    albedoTint: new Color3(0.76, 0.2, 0.18),
    roughness: 0.32,
    clearCoatIntensity: 0.86,
    clearCoatRoughness: 0.14,
    subsurfaceTint: new Color3(0.56, 0.08, 0.1),
    subsurfaceIntensity: 0.12,
    uScale: 2.5,
    vScale: 2.5,
    bumpLevel: 1.45,
  });

  const gallbladder = makeOrganPbr('mat_gallbladder', 'gallbladder', scene, {
    albedoTint: new Color3(0.14, 0.86, 0.44),
    roughness: 0.28,
    clearCoatIntensity: 0.88,
    clearCoatRoughness: 0.14,
    subsurfaceTint: new Color3(0.1, 0.78, 0.36),
    subsurfaceIntensity: 0.22,
    uScale: 2,
    vScale: 2,
    bumpLevel: 1.4,
  });

  const bileDuct = new PBRMaterial('mat_bile_duct', scene);
  bileDuct.albedoColor = new Color3(0.12, 0.72, 0.38);
  bileDuct.metallic = 0.0;
  bileDuct.roughness = 0.3;
  bileDuct.clearCoat.isEnabled = true;
  bileDuct.clearCoat.intensity = 0.82;
  bileDuct.clearCoat.roughness = 0.16;
  bileDuct.emissiveColor = new Color3(0.02, 0.16, 0.08);

  const pancreas = makeOrganPbr('mat_pancreas', 'pancreas', scene, {
    albedoTint: new Color3(1.0, 0.74, 0.26),
    roughness: 0.44,
    clearCoatIntensity: 0.5,
    clearCoatRoughness: 0.24,
    subsurfaceTint: new Color3(0.95, 0.62, 0.16),
    subsurfaceIntensity: 0.14,
    uScale: 3,
    vScale: 1.5,
    bumpLevel: 1.75,
  });

  const duodenum = makeOrganPbr('mat_duodenum', 'intestine', scene, {
    albedoTint: new Color3(0.96, 0.56, 0.42),
    roughness: 0.38,
    clearCoatIntensity: 0.68,
    clearCoatRoughness: 0.18,
    subsurfaceTint: new Color3(0.9, 0.36, 0.28),
    subsurfaceIntensity: 0.15,
    uScale: 2,
    vScale: 5,
    bumpLevel: 1.45,
  });

  const smallIntestine = makeOrganPbr('mat_small_intestine', 'intestine', scene, {
    albedoTint: new Color3(0.96, 0.48, 0.4),
    roughness: 0.36,
    clearCoatIntensity: 0.74,
    clearCoatRoughness: 0.17,
    subsurfaceTint: new Color3(0.92, 0.3, 0.24),
    subsurfaceIntensity: 0.15,
    uScale: 2,
    vScale: 56,
    bumpLevel: 1.6,
  });

  const largeIntestine = makeOrganPbr('mat_large_intestine', 'colon', scene, {
    albedoTint: new Color3(0.76, 0.34, 0.3),
    roughness: 0.42,
    clearCoatIntensity: 0.62,
    clearCoatRoughness: 0.2,
    subsurfaceTint: new Color3(0.72, 0.22, 0.2),
    subsurfaceIntensity: 0.13,
    uScale: 2,
    vScale: 18,
    bumpLevel: 1.65,
  });

  const brain = makeOrganPbr('mat_brain', 'brain', scene, {
    albedoTint: new Color3(0.95, 0.76, 0.74),
    roughness: 0.42,
    clearCoatIntensity: 0.52,
    clearCoatRoughness: 0.24,
    subsurfaceTint: new Color3(0.9, 0.56, 0.58),
    subsurfaceIntensity: 0.16,
    uScale: 2,
    vScale: 2,
    bumpLevel: 1.7,
  });

  const heart = makeOrganPbr('mat_heart', 'heart', scene, {
    albedoTint: new Color3(0.88, 0.22, 0.26),
    roughness: 0.34,
    clearCoatIntensity: 0.85,
    clearCoatRoughness: 0.14,
    subsurfaceTint: new Color3(0.82, 0.12, 0.16),
    subsurfaceIntensity: 0.16,
    uScale: 2,
    vScale: 2,
    bumpLevel: 1.5,
  });

  const lungs = makeOrganPbr('mat_lungs', 'lungs', scene, {
    albedoTint: new Color3(0.94, 0.62, 0.66),
    roughness: 0.46,
    clearCoatIntensity: 0.48,
    clearCoatRoughness: 0.26,
    subsurfaceTint: new Color3(0.9, 0.42, 0.48),
    subsurfaceIntensity: 0.18,
    uScale: 2.2,
    vScale: 2.2,
    bumpLevel: 1.35,
  });

  const aorta = makeOrganPbr('mat_aorta', 'aorta', scene, {
    albedoTint: new Color3(0.92, 0.18, 0.22),
    roughness: 0.3,
    clearCoatIntensity: 0.84,
    clearCoatRoughness: 0.14,
    subsurfaceTint: new Color3(0.9, 0.12, 0.14),
    subsurfaceIntensity: 0.18,
    uScale: 1.5,
    vScale: 6,
    bumpLevel: 1.1,
  });

  const spleen = makeOrganPbr('mat_spleen', 'spleen', scene, {
    albedoTint: new Color3(0.56, 0.2, 0.38),
    roughness: 0.34,
    clearCoatIntensity: 0.82,
    clearCoatRoughness: 0.16,
    subsurfaceTint: new Color3(0.48, 0.12, 0.3),
    subsurfaceIntensity: 0.14,
    uScale: 2,
    vScale: 2,
    bumpLevel: 1.4,
  });

  const kidneys = makeOrganPbr('mat_kidneys', 'kidneys', scene, {
    albedoTint: new Color3(0.76, 0.28, 0.24),
    roughness: 0.36,
    clearCoatIntensity: 0.78,
    clearCoatRoughness: 0.16,
    subsurfaceTint: new Color3(0.68, 0.16, 0.14),
    subsurfaceIntensity: 0.14,
    uScale: 2,
    vScale: 2,
    bumpLevel: 1.3,
  });

  const spine = makeOrganPbr('mat_spine', 'bone', scene, {
    albedoTint: new Color3(0.92, 0.9, 0.84),
    roughness: 0.56,
    clearCoatIntensity: 0.2,
    clearCoatRoughness: 0.4,
    subsurfaceTint: new Color3(0.84, 0.8, 0.72),
    subsurfaceIntensity: 0.06,
    uScale: 1.5,
    vScale: 6,
    bumpLevel: 1.1,
  });

  // Translucent bony ribcage so heart, lungs, and aorta remain clearly visible inside
  const ribcage = makeOrganPbr('mat_ribcage', 'bone', scene, {
    albedoTint: new Color3(0.92, 0.92, 0.88),
    roughness: 0.48,
    clearCoatIntensity: 0.28,
    clearCoatRoughness: 0.34,
    subsurfaceTint: new Color3(0.86, 0.86, 0.8),
    subsurfaceIntensity: 0.06,
    uScale: 1.5,
    vScale: 3,
    bumpLevel: 0.9,
    doubleSided: true,
  });
  ribcage.alpha = 0.34;
  ribcage.transparencyMode = Material.MATERIAL_ALPHABLEND;
  ribcage.needDepthPrePass = false;

  return {
    brain,
    heart,
    lungs,
    aorta,
    esophagus,
    stomach,
    stomachRugae,
    chyme,
    liver,
    gallbladder,
    bileDuct,
    spleen,
    pancreas,
    duodenum,
    smallIntestine,
    largeIntestine,
    kidneys,
    spine,
    ribcage,
  };
}

/**
 * True Rim-Only Fresnel X-Ray Material (compatible with 540-joint GPU bone skinning).
 *
 * Babylon StandardMaterial's Fresnel shader computes:
 *   f = clamp(pow(bias + abs(dot(V, N)), power), 0, 1)
 *   alpha += leftLum * (1 - f) + rightLum * f
 * Setting base alpha ≈ 0.01, rightLum ≈ 0.035 (center), leftLum = rimAlpha (edge),
 * and power ≈ 0.28 yields an ultra-clear ~4-6% center with a razor-crisp silhouette edge.
 */
export function createXRayHologramMaterial(
  name: string,
  scene: Scene,
  opacity: number
): StandardMaterial {
  const mat = new StandardMaterial(name, scene);
  mat.disableLighting = true;
  mat.diffuseColor = Color3.Black();
  mat.specularColor = Color3.Black();
  mat.emissiveColor = new Color3(0.32, 0.9, 0.98);

  mat.opacityFresnelParameters = new FresnelParameters();
  mat.opacityFresnelParameters.power = 0.28;
  mat.opacityFresnelParameters.bias = 0.0;

  mat.emissiveFresnelParameters = new FresnelParameters();
  mat.emissiveFresnelParameters.power = 0.32;
  mat.emissiveFresnelParameters.bias = 0.0;

  updateXRayOpacity(mat, opacity);
  applyXRayTheme(mat, 'dark');

  mat.alphaMode = Material.MATERIAL_ALPHABLEND;
  mat.needDepthPrePass = false;
  mat.disableDepthWrite = true;
  mat.backFaceCulling = true;
  return mat;
}

/**
 * Update Rim-Only Fresnel opacity cleanly from user slider (0..1, default 0.28).
 * At default 0.28: center alpha ≈ 0.045, grazing silhouette edge ≈ 0.72.
 */
export function updateXRayOpacity(mat: StandardMaterial, opacity01: number): void {
  const o = Math.max(0, Math.min(1, opacity01));
  if (o <= 0.001) {
    mat.alpha = 0;
    if (mat.opacityFresnelParameters) {
      mat.opacityFresnelParameters.leftColor = Color3.Black();
      mat.opacityFresnelParameters.rightColor = Color3.Black();
    }
    return;
  }
  const centerAlpha = Math.min(0.28, o * 0.14); // 0.28 -> ~0.039
  const rimAlpha = Math.min(0.95, o * 2.5);     // 0.28 -> ~0.70
  mat.alpha = 0.008 * Math.min(1, o * 3);
  if (mat.opacityFresnelParameters) {
    mat.opacityFresnelParameters.leftColor = new Color3(rimAlpha, rimAlpha, rimAlpha);
    mat.opacityFresnelParameters.rightColor = new Color3(centerAlpha, centerAlpha, centerAlpha);
  }
}

/**
 * Automatically adapt X-Ray Rim outline color to background theme so the character
 * silhouette remains crisp on Dark, Neutral, and Light clinical backdrops.
 */
export function applyXRayTheme(mat: StandardMaterial, theme: BackgroundPreset): void {
  if (!mat.emissiveFresnelParameters || !mat.opacityFresnelParameters) return;

  if (theme === 'light') {
    // Crisp dark slate-blue rim outline on Light clinical off-white background
    const rim = new Color3(0.14, 0.26, 0.42);
    const center = new Color3(0.32, 0.44, 0.56);
    mat.emissiveColor = rim;
    mat.emissiveFresnelParameters.leftColor = rim;
    mat.emissiveFresnelParameters.rightColor = center;
    mat.opacityFresnelParameters.power = 0.24;
  } else if (theme === 'neutral') {
    // Clean pale cyan-ice rim on Neutral studio grey
    const rim = new Color3(0.35, 0.9, 0.98);
    const center = new Color3(0.18, 0.46, 0.54);
    mat.emissiveColor = rim;
    mat.emissiveFresnelParameters.leftColor = rim;
    mat.emissiveFresnelParameters.rightColor = center;
    mat.opacityFresnelParameters.power = 0.26;
  } else {
    // Vivid bio-cyan rim on Dark background, zero tint wash over organs
    const rim = new Color3(0.34, 0.92, 1.0);
    const center = new Color3(0.12, 0.42, 0.52);
    mat.emissiveColor = rim;
    mat.emissiveFresnelParameters.leftColor = rim;
    mat.emissiveFresnelParameters.rightColor = center;
    mat.opacityFresnelParameters.power = 0.28;
  }
}
