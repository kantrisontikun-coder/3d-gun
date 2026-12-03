import {
  Constants,
  CubeMapToSphericalPolynomialTools,
  RawCubeTexture,
  Scene,
  Texture,
} from '@babylonjs/core';

interface SoftboxSpec {
  readonly dx: number;
  readonly dy: number;
  readonly dz: number;
  readonly halfAngleCos: number;
  readonly feather: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly power: number;
}

const STUDIO_SOFTBOXES: readonly SoftboxSpec[] = [
  // Overhead clinical softbox
  { dx: 0.0, dy: 0.98, dz: 0.12, halfAngleCos: 0.72, feather: 0.18, r: 1.0, g: 0.99, b: 0.97, power: 1.15 },
  // Front-right key softbox
  { dx: 0.56, dy: 0.44, dz: 0.70, halfAngleCos: 0.80, feather: 0.14, r: 1.0, g: 0.96, b: 0.92, power: 1.25 },
  // Front-left fill strip
  { dx: -0.68, dy: 0.28, dz: 0.67, halfAngleCos: 0.83, feather: 0.13, r: 0.90, g: 0.95, b: 1.0, power: 0.95 },
  // Back-left rim softbox (lights blades cleanly from behind)
  { dx: -0.58, dy: 0.42, dz: -0.70, halfAngleCos: 0.80, feather: 0.14, r: 0.88, g: 0.95, b: 1.0, power: 1.2 },
  // Back-right fill softbox (ensures steel gleam on back views)
  { dx: 0.62, dy: 0.34, dz: -0.71, halfAngleCos: 0.82, feather: 0.14, r: 0.98, g: 0.97, b: 0.95, power: 1.05 },
  // Side grazing strips for crisp metallic edge highlights
  { dx: 0.97, dy: 0.16, dz: 0.0, halfAngleCos: 0.86, feather: 0.12, r: 0.94, g: 0.97, b: 1.0, power: 0.85 },
  { dx: -0.97, dy: 0.16, dz: 0.0, halfAngleCos: 0.86, feather: 0.12, r: 0.94, g: 0.97, b: 1.0, power: 0.85 },
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function sampleStudioDirection(dx: number, dy: number, dz: number): [number, number, number] {
  const len = Math.hypot(dx, dy, dz) || 1;
  const nx = dx / len;
  const ny = dy / len;
  const nz = dz / len;

  // Base clinical cyclorama gradient: bright cool ceiling -> silver horizon -> soft slate bounce
  let r: number;
  let g: number;
  let b: number;

  if (ny >= 0) {
    const upT = Math.pow(ny, 0.72);
    r = 0.28 + 0.30 * upT;
    g = 0.32 + 0.31 * upT;
    b = 0.38 + 0.30 * upT;
  } else {
    const downT = Math.pow(-ny, 0.75);
    r = 0.28 - 0.13 * downT;
    g = 0.32 - 0.15 * downT;
    b = 0.38 - 0.17 * downT;
  }

  // Crisp studio horizon band so flat metallic blade bevels show authentic steel contrast
  const horizonBand = Math.exp(-Math.pow((ny - 0.06) / 0.14, 2));
  r += 0.20 * horizonBand;
  g += 0.22 * horizonBand;
  b += 0.25 * horizonBand;

  // Subtle darker contrast dip just below horizon for sharp steel reflection line
  const contrastDip = Math.exp(-Math.pow((ny + 0.18) / 0.13, 2));
  r *= 1 - 0.28 * contrastDip;
  g *= 1 - 0.28 * contrastDip;
  b *= 1 - 0.24 * contrastDip;

  // Additive studio softboxes positioned 360 deg around the subject
  for (const box of STUDIO_SOFTBOXES) {
    const bLen = Math.hypot(box.dx, box.dy, box.dz) || 1;
    const dot = (nx * box.dx + ny * box.dy + nz * box.dz) / bLen;
    if (dot > box.halfAngleCos - box.feather) {
      const m = smoothstep(box.halfAngleCos - box.feather, box.halfAngleCos + 0.03, dot);
      const gain = m * box.power;
      r += box.r * gain;
      g += box.g * gain;
      b += box.b * gain;
    }
  }

  // Soft filmic knee to preserve crisp specular roll-off inside 8-bit sRGB cubemap
  const tone = (v: number): number => {
    const mapped = v / (1 + v * 0.38);
    return Math.max(0, Math.min(255, Math.round(Math.pow(Math.min(1, mapped), 1 / 2.2) * 255)));
  };

  return [tone(r), tone(g), tone(b)];
}

/**
 * Generates a lightweight procedural 128x128 Studio Softbox IBL RawCubeTexture entirely in memory
 * (zero external network files or URLs). Provides crisp steel reflections from front and back angles.
 */
export function createProceduralStudioEnvironment(scene: Scene): RawCubeTexture {
  const size = 128;
  const faces: Uint8Array[] = [];

  // RawCubeTexture face order: +X (right), -X (left), +Y (up), -Y (down), +Z (front), -Z (back)
  for (let faceIdx = 0; faceIdx < 6; faceIdx++) {
    const buf = new Uint8Array(size * size * 4);
    let ptr = 0;

    for (let y = 0; y < size; y++) {
      const v = ((y + 0.5) / size) * 2 - 1;
      for (let x = 0; x < size; x++) {
        const u = ((x + 0.5) / size) * 2 - 1;

        let dx = 0;
        let dy = 0;
        let dz = 0;
        switch (faceIdx) {
          case 0: // +X
            dx = 1; dy = -v; dz = -u;
            break;
          case 1: // -X
            dx = -1; dy = -v; dz = u;
            break;
          case 2: // +Y
            dx = u; dy = 1; dz = v;
            break;
          case 3: // -Y
            dx = u; dy = -1; dz = -v;
            break;
          case 4: // +Z
            dx = u; dy = -v; dz = 1;
            break;
          default: // -Z
            dx = -u; dy = -v; dz = -1;
            break;
        }

        const [r, g, b] = sampleStudioDirection(dx, dy, dz);
        buf[ptr++] = r;
        buf[ptr++] = g;
        buf[ptr++] = b;
        buf[ptr++] = 255;
      }
    }
    faces.push(buf);
  }

  const cubeTex = new RawCubeTexture(
    scene,
    faces,
    size,
    Constants.TEXTUREFORMAT_RGBA,
    Constants.TEXTURETYPE_UNSIGNED_BYTE,
    true,
    false,
    Texture.TRILINEAR_SAMPLINGMODE
  );
  cubeTex.name = 'procedural_studio_ibl_env';
  cubeTex.gammaSpace = true;
  cubeTex.coordinatesMode = Texture.CUBIC_MODE;

  // Precompute diffuse spherical polynomial irradiance synchronously so metallic & dielectric PBR materials respond naturally
  cubeTex.sphericalPolynomial = CubeMapToSphericalPolynomialTools.ConvertCubeMapToSphericalPolynomial({
    right: faces[0],
    left: faces[1],
    up: faces[2],
    down: faces[3],
    front: faces[4],
    back: faces[5],
    size,
    format: Constants.TEXTUREFORMAT_RGBA,
    type: Constants.TEXTURETYPE_UNSIGNED_BYTE,
    gammaSpace: true,
  });

  return cubeTex;
}
