import {
  Camera,
  Color3,
  Matrix,
  MeshBuilder,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import type { CalibrationConfig } from '../types';

interface LandmarkSpec {
  key: keyof CalibrationConfig['landmarksNormalizedY'];
  labelTh: string;
  labelEn: string;
  color: Color3;
  hex: string;
}

const LANDMARKS: LandmarkSpec[] = [
  { key: 'xiphoid', labelTh: 'ลิ้นปี่', labelEn: 'Xiphoid', color: new Color3(0.22, 0.85, 0.96), hex: '#38bdf8' },
  { key: 'costalMargin', labelTh: 'ชายโครงล่าง', labelEn: 'Costal', color: new Color3(0.24, 0.92, 0.64), hex: '#34d399' },
  { key: 'transpyloric', labelTh: 'ทรานส์ไพโลริก', labelEn: 'Transpyloric', color: new Color3(0.98, 0.78, 0.25), hex: '#fbbf24' },
  { key: 'umbilicus', labelTh: 'สะดือ', labelEn: 'Umbilicus', color: new Color3(0.96, 0.48, 0.42), hex: '#fb7185' },
];

/**
 * Renders 3D horizontal anatomical reference rings paired with crisp Retina-sharp
 * HTML overlay labels projected via Vector3.Project and clamped inside the viewport.
 */
export class AnatomicalLandmarksRig {
  private readonly scene: Scene;
  private readonly root: TransformNode;
  private readonly planeNodes: Record<string, TransformNode> = {};
  private readonly overlayEl: HTMLDivElement;
  private readonly labelEls: Record<string, HTMLDivElement> = {};
  private visible = false;

  constructor(scene: Scene, landmarksY: CalibrationConfig['landmarksNormalizedY'], centerZ: number) {
    this.scene = scene;
    this.root = new TransformNode('anatomical_landmarks_root', scene);

    // Create Retina-crisp HTML overlay container (pointer-events: none)
    const existing = document.getElementById('landmarks-overlay');
    if (existing) existing.remove();

    this.overlayEl = document.createElement('div');
    this.overlayEl.id = 'landmarks-overlay';
    this.overlayEl.className = 'landmarks-overlay hidden';
    const host = document.getElementById('app') || document.body;
    host.appendChild(this.overlayEl);

    for (const spec of LANDMARKS) {
      const node = new TransformNode(`landmark_${spec.key}`, scene);
      node.parent = this.root;
      node.position = new Vector3(0, landmarksY[spec.key], centerZ);

      // Horizontal 3D reference ring framing torso
      const ring = MeshBuilder.CreateTorus(
        `landmark_ring_${spec.key}`,
        { diameter: 0.26, thickness: 0.0022, tessellation: 48 },
        scene
      );
      ring.parent = node;
      ring.isPickable = false;

      const ringMat = new StandardMaterial(`mat_lm_ring_${spec.key}`, scene);
      ringMat.emissiveColor = spec.color;
      ringMat.diffuseColor = spec.color;
      ringMat.alpha = 0.85;
      ring.material = ringMat;

      // Subtle translucent plane disc
      const disc = MeshBuilder.CreateDisc(
        `landmark_disc_${spec.key}`,
        { radius: 0.13, tessellation: 48 },
        scene
      );
      disc.rotation.x = Math.PI / 2;
      disc.parent = node;
      disc.isPickable = false;

      const discMat = new StandardMaterial(`mat_lm_disc_${spec.key}`, scene);
      discMat.emissiveColor = spec.color;
      discMat.diffuseColor = spec.color;
      discMat.alpha = 0.09;
      discMat.backFaceCulling = false;
      discMat.disableDepthWrite = true;
      disc.material = discMat;

      // Retina-sharp HTML label pill
      const pill = document.createElement('div');
      pill.className = 'landmark-pill';
      pill.style.borderColor = spec.hex;
      pill.innerHTML = `<span class="lm-dot" style="background:${spec.hex}"></span><span class="lm-th">${spec.labelTh}</span><span class="lm-en">${spec.labelEn}</span>`;
      this.overlayEl.appendChild(pill);

      this.planeNodes[spec.key] = node;
      this.labelEls[spec.key] = pill;
    }

    // Hidden by default so the initial 3D view stays clean
    this.setVisible(false);
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.root.setEnabled(visible);
    this.overlayEl.classList.toggle('hidden', !visible);
  }

  isVisible(): boolean {
    return this.visible;
  }

  updatePositions(landmarksY: CalibrationConfig['landmarksNormalizedY'], centerZ: number): void {
    for (const spec of LANDMARKS) {
      const node = this.planeNodes[spec.key];
      if (node) {
        node.position.y = landmarksY[spec.key];
        node.position.z = centerZ;
      }
    }
  }

  /**
   * Projects each 3D landmark ring anchor into CSS screen pixels via Vector3.Project,
   * clamps cleanly within safe viewport margins, and resolves vertical overlaps.
   */
  updateScreenLabels(camera: Camera, canvas: HTMLCanvasElement): void {
    if (!this.visible) return;

    const vw = canvas.clientWidth;
    const vh = canvas.clientHeight;
    if (vw <= 0 || vh <= 0) return;

    const viewport = camera.viewport.toGlobal(vw, vh);
    const transformMat = this.scene.getTransformMatrix();
    const identity = Matrix.Identity();

    const marginX = 8;
    const topSafe = 62;
    const bottomSafe = 82;

    interface ProjectedLabel {
      el: HTMLDivElement;
      x: number;
      y: number;
      w: number;
      h: number;
      visible: boolean;
    }

    const items: ProjectedLabel[] = [];

    for (const spec of LANDMARKS) {
      const node = this.planeNodes[spec.key];
      const el = this.labelEls[spec.key];
      if (!node || !el) continue;

      // Pick the ring edge point that projects further to the right side of the screen
      const pNegX = new Vector3(-0.135, node.position.y, node.position.z);
      const pPosX = new Vector3(0.135, node.position.y, node.position.z);
      const projNeg = Vector3.Project(pNegX, identity, transformMat, viewport);
      const projPos = Vector3.Project(pPosX, identity, transformMat, viewport);
      const best = projNeg.x >= projPos.x ? projNeg : projPos;

      const inFront = best.z >= 0 && best.z <= 1;
      const w = el.offsetWidth || 124;
      const h = el.offsetHeight || 22;

      const rawX = best.x + 8;
      const rawY = best.y - h * 0.5;
      const clampedX = Math.max(marginX, Math.min(vw - w - marginX, rawX));
      const clampedY = Math.max(topSafe, Math.min(vh - bottomSafe - h, rawY));

      items.push({ el, x: clampedX, y: clampedY, w, h, visible: inFront });
    }

    // Gentle vertical de-overlap so adjacent labels remain crisp & legible on small mobile screens
    const visibleItems = items.filter((it) => it.visible).sort((a, b) => a.y - b.y);
    for (let i = 1; i < visibleItems.length; i++) {
      const prev = visibleItems[i - 1];
      const cur = visibleItems[i];
      const minGap = prev.h + 4;
      if (cur.y - prev.y < minGap) {
        cur.y = prev.y + minGap;
      }
    }
    // Clamp upward if last item pushed below bottomSafe
    for (let i = visibleItems.length - 1; i >= 0; i--) {
      const cur = visibleItems[i];
      const maxY = vh - bottomSafe - cur.h;
      if (cur.y > maxY) {
        cur.y = maxY;
      }
      if (i > 0) {
        const prev = visibleItems[i - 1];
        const minGap = prev.h + 4;
        if (cur.y - prev.y < minGap) {
          prev.y = Math.max(topSafe, cur.y - minGap);
        }
      }
    }

    for (const item of items) {
      if (!item.visible) {
        item.el.style.opacity = '0';
      } else {
        item.el.style.opacity = '1';
        item.el.style.transform = `translate3d(${item.x.toFixed(1)}px, ${item.y.toFixed(1)}px, 0)`;
      }
    }
  }
}
