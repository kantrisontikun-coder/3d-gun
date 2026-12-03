import {
  Color3,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import type { CalibrationConfig } from '../types';

interface LandmarkSpec {
  key: keyof CalibrationConfig['landmarksNormalizedY'];
  label: string;
  color: Color3;
}

const LANDMARKS: LandmarkSpec[] = [
  { key: 'xiphoid', label: 'ลิ้นปี่ / Xiphoid', color: new Color3(0.22, 0.85, 0.96) },
  { key: 'costalMargin', label: 'ชายโครงล่าง / Costal Margin', color: new Color3(0.24, 0.92, 0.64) },
  { key: 'transpyloric', label: 'ทรานส์ไพโลริก / Transpyloric', color: new Color3(0.98, 0.78, 0.25) },
  { key: 'umbilicus', label: 'สะดือ / Umbilicus', color: new Color3(0.96, 0.48, 0.42) },
];

export class AnatomicalLandmarksRig {
  private readonly root: TransformNode;
  private readonly planeNodes: Record<string, TransformNode> = {};
  private visible = false;

  constructor(scene: Scene, landmarksY: CalibrationConfig['landmarksNormalizedY'], centerZ: number) {
    this.root = new TransformNode('anatomical_landmarks_root', scene);

    for (const spec of LANDMARKS) {
      const node = new TransformNode(`landmark_${spec.key}`, scene);
      node.parent = this.root;
      node.position = new Vector3(0, landmarksY[spec.key], centerZ);

      // Horizontal reference ring framing torso
      const ring = MeshBuilder.CreateTorus(
        `landmark_ring_${spec.key}`,
        { diameter: 0.28, thickness: 0.0024, tessellation: 48 },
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
        { radius: 0.14, tessellation: 48 },
        scene
      );
      disc.rotation.x = Math.PI / 2;
      disc.parent = node;
      disc.isPickable = false;

      const discMat = new StandardMaterial(`mat_lm_disc_${spec.key}`, scene);
      discMat.emissiveColor = spec.color;
      discMat.diffuseColor = spec.color;
      discMat.alpha = 0.1;
      discMat.backFaceCulling = false;
      discMat.disableDepthWrite = true;
      disc.material = discMat;

      // Crisp billboarded label badge to the right of the plane
      const badge = MeshBuilder.CreatePlane(
        `landmark_label_${spec.key}`,
        { width: 0.24, height: 0.042 },
        scene
      );
      badge.position = new Vector3(-0.25, 0.0, 0.0);
      badge.billboardMode = Mesh.BILLBOARDMODE_ALL;
      badge.parent = node;
      badge.isPickable = false;

      const dt = new DynamicTexture(`dt_lm_${spec.key}`, { width: 512, height: 96 }, scene, true);
      dt.hasAlpha = true;
      const ctx = dt.getContext() as CanvasRenderingContext2D;
      ctx.clearRect(0, 0, 512, 96);

      // Rounded dark pill background
      ctx.fillStyle = 'rgba(11, 17, 22, 0.84)';
      ctx.strokeStyle = spec.color.toHexString();
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(6, 8, 500, 80, 18);
      ctx.fill();
      ctx.stroke();

      ctx.font = '600 28px "IBM Plex Sans Thai", "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = '#f1f5f9';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(spec.label, 256, 49);
      dt.update();

      const badgeMat = new StandardMaterial(`mat_lm_label_${spec.key}`, scene);
      badgeMat.diffuseTexture = dt;
      badgeMat.emissiveTexture = dt;
      badgeMat.useAlphaFromDiffuseTexture = true;
      badgeMat.backFaceCulling = false;
      badge.material = badgeMat;

      this.planeNodes[spec.key] = node;
    }

    this.setVisible(false);
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.root.setEnabled(visible);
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
}
