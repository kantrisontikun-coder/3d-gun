import { DynamicTexture, Scene } from '@babylonjs/core';

export interface ProceduralTexturePair {
  albedo: DynamicTexture;
  bump: DynamicTexture;
}

/** Deterministic pseudo-random for reproducible organic textures */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Convert a grayscale height canvas into a crisp tangent-space normal map DynamicTexture */
function heightToNormalTexture(
  name: string,
  heightCanvas: HTMLCanvasElement,
  strength: number,
  scene: Scene
): DynamicTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d')!;
  const src = hCtx.getImageData(0, 0, w, h).data;

  const normalTex = new DynamicTexture(name, { width: w, height: h }, scene, true);
  const nCtx = normalTex.getContext() as CanvasRenderingContext2D;
  const outImg = nCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * w + x) * 4;
      dst[idx + 0] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  nCtx.putImageData(outImg, 0, 0);
  normalTex.update(true);
  normalTex.wrapU = 1;
  normalTex.wrapV = 1;
  return normalTex;
}

function drawBranchingVeins(
  ctx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  size: number,
  color: string,
  count: number,
  seed: number
): void {
  const rand = mulberry32(seed);
  ctx.save();
  hCtx.save();
  ctx.lineCap = 'round';
  hCtx.lineCap = 'round';

  for (let i = 0; i < count; i++) {
    let x = rand() * size;
    let y = rand() * size;
    let angle = rand() * Math.PI * 2;
    const steps = 18 + Math.floor(rand() * 24);
    const width = 1.0 + rand() * 1.8;

    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    hCtx.strokeStyle = 'rgba(225, 225, 225, 0.52)';
    hCtx.lineWidth = width + 0.8;

    ctx.beginPath();
    hCtx.beginPath();
    ctx.moveTo(x, y);
    hCtx.moveTo(x, y);

    for (let s = 0; s < steps; s++) {
      angle += (rand() - 0.5) * 0.62;
      x += Math.cos(angle) * 10.5;
      y += Math.sin(angle) * 10.5;
      ctx.lineTo(x, y);
      hCtx.lineTo(x, y);
    }
    ctx.stroke();
    hCtx.stroke();
  }
  ctx.restore();
  hCtx.restore();
}

export type TissueStyle =
  | 'liver'
  | 'stomach'
  | 'rugae'
  | 'gallbladder'
  | 'pancreas'
  | 'intestine'
  | 'colon'
  | 'esophagus'
  | 'brain'
  | 'heart'
  | 'lungs'
  | 'aorta'
  | 'spleen'
  | 'kidneys'
  | 'bone';

export function createTissueTextures(
  style: TissueStyle,
  scene: Scene
): ProceduralTexturePair {
  const size = 512;
  const albedo = new DynamicTexture(`tex_${style}_albedo`, { width: size, height: size }, scene, true);
  const ctx = albedo.getContext() as CanvasRenderingContext2D;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hCtx = heightCanvas.getContext('2d')!;
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);

  const rand = mulberry32(style.length * 19937 + style.charCodeAt(0) * 131);

  switch (style) {
    case 'liver': {
      // Rich mahogany-crimson hepatic parenchyma with fine lobule reticulation & capsular vessels
      ctx.fillStyle = '#6b2024';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 950; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 4 + rand() * 12;
        ctx.fillStyle = rand() > 0.45 ? 'rgba(138, 44, 46, 0.28)' : 'rgba(64, 15, 20, 0.34)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();

        hCtx.fillStyle = rand() > 0.5 ? 'rgba(168,168,168,0.34)' : 'rgba(92,92,92,0.34)';
        hCtx.beginPath();
        hCtx.arc(x, y, r, 0, Math.PI * 2);
        hCtx.fill();
      }
      // Subtle micro-lobule outlines
      for (let i = 0; i < 360; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 3 + rand() * 6;
        ctx.strokeStyle = 'rgba(54, 12, 16, 0.26)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      drawBranchingVeins(ctx, hCtx, size, 'rgba(52, 11, 20, 0.52)', 44, 101);
      break;
    }

    case 'stomach': {
      ctx.fillStyle = '#c4585a';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 96; i++) {
        const y = (i / 96) * size;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(232, 134, 128, 0.18)' : 'rgba(142, 48, 54, 0.16)';
        ctx.fillRect(0, y, size, 4);
        hCtx.fillStyle = i % 2 === 0 ? 'rgba(155,155,155,0.28)' : 'rgba(105,105,105,0.28)';
        hCtx.fillRect(0, y, size, 4);
      }
      for (let i = 0; i < 380; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 6 + rand() * 20;
        ctx.fillStyle = rand() > 0.5 ? 'rgba(238, 144, 138, 0.15)' : 'rgba(128, 42, 48, 0.18)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      drawBranchingVeins(ctx, hCtx, size, 'rgba(124, 24, 38, 0.54)', 48, 202);
      break;
    }

    case 'rugae': {
      ctx.fillStyle = '#922636';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 22; i++) {
        const baseX = (i / 22) * size;
        ctx.strokeStyle = 'rgba(236, 120, 132, 0.72)';
        ctx.lineWidth = 11;
        hCtx.strokeStyle = 'rgba(242, 242, 242, 0.9)';
        hCtx.lineWidth = 12;

        ctx.beginPath();
        hCtx.beginPath();
        for (let y = 0; y <= size; y += 12) {
          const wave = Math.sin((y / size) * Math.PI * 4 + i * 1.1) * 12;
          if (y === 0) {
            ctx.moveTo(baseX + wave, y);
            hCtx.moveTo(baseX + wave, y);
          } else {
            ctx.lineTo(baseX + wave, y);
            hCtx.lineTo(baseX + wave, y);
          }
        }
        ctx.stroke();
        hCtx.stroke();

        ctx.strokeStyle = 'rgba(78, 14, 26, 0.65)';
        ctx.lineWidth = 5.5;
        hCtx.strokeStyle = 'rgba(34, 34, 34, 0.82)';
        hCtx.lineWidth = 6.5;
        ctx.stroke();
        hCtx.stroke();
      }
      break;
    }

    case 'gallbladder': {
      ctx.fillStyle = '#1f7a4e';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 480; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 5 + rand() * 15;
        ctx.fillStyle = rand() > 0.45 ? 'rgba(66, 188, 118, 0.28)' : 'rgba(14, 72, 46, 0.34)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        hCtx.fillStyle = rand() > 0.5 ? 'rgba(182,182,182,0.42)' : 'rgba(78,78,78,0.42)';
        hCtx.beginPath();
        hCtx.arc(x, y, r, 0, Math.PI * 2);
        hCtx.fill();
      }
      drawBranchingVeins(ctx, hCtx, size, 'rgba(12, 58, 36, 0.56)', 30, 303);
      break;
    }

    case 'pancreas': {
      // Crisp cobblestone acinar lobules with distinct interlobular crevices
      ctx.fillStyle = '#d49a3c';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 760; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const rx = 6 + rand() * 11;
        const ry = 5 + rand() * 9;
        const rot = rand() * Math.PI;
        ctx.fillStyle = rand() > 0.42 ? 'rgba(248, 210, 122, 0.54)' : 'rgba(176, 116, 40, 0.48)';
        ctx.strokeStyle = 'rgba(116, 68, 24, 0.46)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        hCtx.fillStyle = 'rgba(224, 224, 224, 0.65)';
        hCtx.strokeStyle = 'rgba(42, 42, 42, 0.78)';
        hCtx.lineWidth = 2.2;
        hCtx.beginPath();
        hCtx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
        hCtx.fill();
        hCtx.stroke();
      }
      break;
    }

    case 'intestine': {
      // Vivid coral-salmon serosa with sharp circular plicae striations & rich mesenteric capillaries
      ctx.fillStyle = '#d67464';
      ctx.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y += 14) {
        ctx.fillStyle = 'rgba(248, 178, 160, 0.28)';
        ctx.fillRect(0, y, size, 5);
        ctx.fillStyle = 'rgba(146, 58, 52, 0.28)';
        ctx.fillRect(0, y + 7, size, 4);

        hCtx.fillStyle = 'rgba(210, 210, 210, 0.58)';
        hCtx.fillRect(0, y, size, 5);
        hCtx.fillStyle = 'rgba(62, 62, 62, 0.58)';
        hCtx.fillRect(0, y + 7, size, 4);
      }
      for (let i = 0; i < 320; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 5 + rand() * 14;
        ctx.fillStyle = rand() > 0.5 ? 'rgba(245, 164, 146, 0.14)' : 'rgba(134, 48, 46, 0.16)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      drawBranchingVeins(ctx, hCtx, size, 'rgba(142, 34, 44, 0.55)', 54, 505);
      break;
    }

    case 'colon': {
      // Rich terracotta-rose with defined haustral creases & pale taenia coli band
      ctx.fillStyle = '#b46055';
      ctx.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y += 36) {
        ctx.fillStyle = 'rgba(104, 42, 40, 0.44)';
        ctx.fillRect(0, y, size, 9);
        ctx.fillStyle = 'rgba(228, 152, 136, 0.28)';
        ctx.fillRect(0, y + 11, size, 16);

        hCtx.fillStyle = 'rgba(42, 42, 42, 0.78)';
        hCtx.fillRect(0, y, size, 9);
        hCtx.fillStyle = 'rgba(218, 218, 218, 0.65)';
        hCtx.fillRect(0, y + 11, size, 16);
      }
      ctx.fillStyle = 'rgba(238, 194, 176, 0.36)';
      ctx.fillRect(size * 0.44, 0, size * 0.12, size);
      drawBranchingVeins(ctx, hCtx, size, 'rgba(116, 30, 38, 0.48)', 42, 606);
      break;
    }

    case 'esophagus': {
      ctx.fillStyle = '#cb6f69';
      ctx.fillRect(0, 0, size, size);
      for (let x = 0; x < size; x += 10) {
        ctx.fillStyle = x % 20 === 0 ? 'rgba(238, 158, 146, 0.26)' : 'rgba(148, 56, 56, 0.24)';
        ctx.fillRect(x, 0, 5, size);
        hCtx.fillStyle = x % 20 === 0 ? 'rgba(190,190,190,0.48)' : 'rgba(78,78,78,0.48)';
        hCtx.fillRect(x, 0, 5, size);
      }
      drawBranchingVeins(ctx, hCtx, size, 'rgba(132, 34, 44, 0.45)', 26, 707);
      break;
    }

    case 'brain': {
      // Pale rose-grey cerebral cortex with convoluted gyri and dark sulci creases
      ctx.fillStyle = '#d8a6a0';
      ctx.fillRect(0, 0, size, size);
      ctx.lineCap = 'round';
      hCtx.lineCap = 'round';
      for (let i = 0; i < 42; i++) {
        let x = rand() * size;
        let y = rand() * size;
        let angle = rand() * Math.PI * 2;
        const steps = 16 + Math.floor(rand() * 14);

        // Raised gyrus ridge
        ctx.strokeStyle = 'rgba(235, 192, 184, 0.72)';
        ctx.lineWidth = 16;
        hCtx.strokeStyle = 'rgba(235, 235, 235, 0.85)';
        hCtx.lineWidth = 16;
        ctx.beginPath();
        hCtx.beginPath();
        ctx.moveTo(x, y);
        hCtx.moveTo(x, y);
        for (let s = 0; s < steps; s++) {
          angle += (rand() - 0.5) * 1.15;
          x += Math.cos(angle) * 14;
          y += Math.sin(angle) * 14;
          ctx.lineTo(x, y);
          hCtx.lineTo(x, y);
        }
        ctx.stroke();
        hCtx.stroke();

        // Deep sulcus groove alongside
        ctx.strokeStyle = 'rgba(118, 54, 62, 0.65)';
        ctx.lineWidth = 4.5;
        hCtx.strokeStyle = 'rgba(28, 28, 28, 0.85)';
        hCtx.lineWidth = 5;
        ctx.stroke();
        hCtx.stroke();
      }
      drawBranchingVeins(ctx, hCtx, size, 'rgba(138, 32, 48, 0.46)', 34, 808);
      break;
    }

    case 'heart': {
      // Deep crimson myocardial muscle striations + coronary vessels + epicardial fat flecks
      ctx.fillStyle = '#99262e';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 110; i++) {
        const y = (i / 110) * size;
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(182, 54, 60, 0.25)' : 'rgba(92, 18, 26, 0.24)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(size * 0.33, y + 18, size * 0.66, y - 18, size, y);
        ctx.stroke();

        hCtx.strokeStyle = i % 2 === 0 ? 'rgba(176,176,176,0.34)' : 'rgba(84,84,84,0.34)';
        hCtx.lineWidth = 3;
        hCtx.beginPath();
        hCtx.moveTo(0, y);
        hCtx.bezierCurveTo(size * 0.33, y + 18, size * 0.66, y - 18, size, y);
        hCtx.stroke();
      }
      // Subtle epicardial fat along grooves
      for (let i = 0; i < 120; i++) {
        const x = rand() * size;
        const y = rand() * size;
        ctx.fillStyle = 'rgba(236, 198, 120, 0.14)';
        ctx.beginPath();
        ctx.arc(x, y, 4 + rand() * 10, 0, Math.PI * 2);
        ctx.fill();
      }
      drawBranchingVeins(ctx, hCtx, size, 'rgba(64, 10, 22, 0.65)', 52, 909);
      break;
    }

    case 'lungs': {
      // Soft coral-pink spongy pulmonary lobules with fine polygonal septa
      ctx.fillStyle = '#cf7f86';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 620; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 6 + rand() * 14;
        ctx.fillStyle = rand() > 0.45 ? 'rgba(235, 162, 168, 0.28)' : 'rgba(154, 78, 92, 0.26)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(108, 62, 76, 0.24)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        hCtx.fillStyle = rand() > 0.5 ? 'rgba(175,175,175,0.38)' : 'rgba(92,92,92,0.38)';
        hCtx.beginPath();
        hCtx.arc(x, y, r, 0, Math.PI * 2);
        hCtx.fill();
      }
      drawBranchingVeins(ctx, hCtx, size, 'rgba(92, 46, 62, 0.34)', 36, 1010);
      break;
    }

    case 'aorta': {
      // Bright elastic crimson arterial wall with smooth circumferential bands
      ctx.fillStyle = '#b91c2c';
      ctx.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y += 16) {
        ctx.fillStyle = 'rgba(239, 83, 98, 0.22)';
        ctx.fillRect(0, y, size, 6);
        hCtx.fillStyle = 'rgba(175,175,175,0.32)';
        hCtx.fillRect(0, y, size, 6);
      }
      drawBranchingVeins(ctx, hCtx, size, 'rgba(95, 12, 22, 0.38)', 20, 1111);
      break;
    }

    case 'spleen': {
      // Deep purplish-maroon splenic capsule
      ctx.fillStyle = '#5c233c';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 650; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 4 + rand() * 12;
        ctx.fillStyle = rand() > 0.5 ? 'rgba(128, 48, 86, 0.3)' : 'rgba(54, 16, 36, 0.34)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        hCtx.fillStyle = rand() > 0.5 ? 'rgba(165,165,165,0.32)' : 'rgba(95,95,95,0.32)';
        hCtx.beginPath();
        hCtx.arc(x, y, r, 0, Math.PI * 2);
        hCtx.fill();
      }
      drawBranchingVeins(ctx, hCtx, size, 'rgba(42, 10, 28, 0.5)', 30, 1212);
      break;
    }

    case 'kidneys': {
      // Smooth reddish-brown renal parenchyma
      ctx.fillStyle = '#7e302c';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 600; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 5 + rand() * 12;
        ctx.fillStyle = rand() > 0.5 ? 'rgba(162, 74, 62, 0.26)' : 'rgba(84, 24, 22, 0.3)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        hCtx.fillStyle = rand() > 0.5 ? 'rgba(165,165,165,0.3)' : 'rgba(98,98,98,0.3)';
        hCtx.beginPath();
        hCtx.arc(x, y, r, 0, Math.PI * 2);
        hCtx.fill();
      }
      drawBranchingVeins(ctx, hCtx, size, 'rgba(62, 14, 18, 0.48)', 28, 1313);
      break;
    }

    case 'bone': {
      // Ivory cortical bone with subtle longitudinal osteon grain
      ctx.fillStyle = '#ddd7c8';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 240; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const len = 18 + rand() * 44;
        ctx.strokeStyle = rand() > 0.5 ? 'rgba(248, 244, 234, 0.35)' : 'rgba(176, 168, 150, 0.28)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + len * 0.25, y + len);
        ctx.stroke();

        hCtx.strokeStyle = rand() > 0.5 ? 'rgba(172,172,172,0.35)' : 'rgba(104,104,104,0.35)';
        hCtx.lineWidth = 1.5;
        hCtx.beginPath();
        hCtx.moveTo(x, y);
        hCtx.lineTo(x + len * 0.25, y + len);
        hCtx.stroke();
      }
      break;
    }
  }

  albedo.update(true);
  albedo.wrapU = 1;
  albedo.wrapV = 1;

  const strength =
    style === 'rugae' || style === 'pancreas' || style === 'brain'
      ? 3.0
      : style === 'colon' || style === 'intestine' || style === 'heart'
        ? 2.4
        : 1.9;
  const bump = heightToNormalTexture(`tex_${style}_bump`, heightCanvas, strength, scene);

  return { albedo, bump };
}
