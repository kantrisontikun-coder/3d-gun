import {
  AbstractMesh,
  AnimationGroup,
  DracoCompression,
  Material,
  Mesh,
  Scene,
  SceneLoader,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF';
import type { BackgroundPreset, MeshLayerItem } from '../types';
import { applyXRayTheme, createXRayHologramMaterial, updateXRayOpacity } from './materials';

export interface LoadedCharacter {
  rootNode: TransformNode;
  meshes: AbstractMesh[];
  bodyHitMeshes: AbstractMesh[];
  layers: MeshLayerItem[];
  spineNode: TransformNode | null;
  animationGroups: AnimationGroup[];
  worldBounds: { min: Vector3; max: Vector3; size: Vector3 };
  setXRayMode: (enabled: boolean, opacity?: number) => void;
  setXRayTheme: (theme: BackgroundPreset) => void;
  setLayerVisible: (layerId: string, visible: boolean) => void;
  setAnimationPaused: (paused: boolean) => void;
  getXRayState: () => { enabled: boolean; opacity: number };
}

function classifyMeshLayer(nodeName: string, matName: string): {
  labelTh: string;
  category: MeshLayerItem['category'];
} {
  const m = matName.toLowerCase();
  if (m.includes('hair_back') || nodeName === 'Object_556') {
    return { labelTh: 'ผมด้านหลัง (Hair_Back)', category: 'hair' };
  }
  if (m.includes('hair_bang')) return { labelTh: 'ผมหน้าม้า (Hair_Bangs)', category: 'hair' };
  if (m.includes('cloth_sleeve') || nodeName === 'Object_560') {
    return { labelTh: 'แขนเสื้อ/ผ้าคลุม (Cloth_Sleeve)', category: 'clothing' };
  }
  if (m.includes('cloth_legring') || nodeName === 'Object_561') {
    return { labelTh: 'สายรัด (Cloth_LegRing)', category: 'clothing' };
  }
  if (m.includes('star')) return { labelTh: 'เครื่องประดับดาว (Star Acc.)', category: 'clothing' };
  if (m.includes('up_nail')) return { labelTh: 'ลำตัวส่วนบน & แขน (Upper Body)', category: 'body' };
  if (m.includes('down_nail')) return { labelTh: 'ชุดช่วงล่าง & สะโพก (Lower Outfit)', category: 'body' };
  if (m.includes('down_skin')) return { labelTh: 'ผิวลำตัวช่วงล่าง & ขา (Lower Skin)', category: 'body' };
  if (m.includes('face_nevus')) return { labelTh: 'ใบหน้า (Face)', category: 'face' };
  if (m.includes('eye')) return { labelTh: 'ดวงตา (Eyes)', category: 'face' };
  if (m.includes('facial') || m.includes('face') || m === 'material') {
    return { labelTh: `รายละเอียดใบหน้า (${matName || nodeName})`, category: 'face' };
  }
  return { labelTh: `${nodeName} (${matName})`, category: 'body' };
}

/** Configure Babylon Draco decoder paths cleanly for both compressed and standard glTF/GLB assets */
export function configureDracoSupport(): void {
  DracoCompression.Configuration = {
    decoder: {
      wasmUrl: 'https://cdn.babylonjs.com/draco_wasm_wrapper_gltf.js',
      wasmBinaryUrl: 'https://cdn.babylonjs.com/draco_decoder_gltf.wasm',
      fallbackUrl: 'https://cdn.babylonjs.com/draco_decoder_gltf.js',
    },
  };
}

export async function loadCharacterModel(
  scene: Scene,
  spineBoneName: string | null,
  hiddenMeshesByDefault: string[],
  onProgress?: (pct: number) => void
): Promise<LoadedCharacter> {
  configureDracoSupport();

  const result = await SceneLoader.ImportMeshAsync(
    '',
    './models/',
    'character.glb',
    scene,
    (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    }
  );

  const rootNode = new TransformNode('character_normalized_root', scene);
  const gltfRoot = result.meshes[0];
  if (gltfRoot) {
    gltfRoot.parent = rootNode;
  }

  // Ensure skeletons and world matrices are computed before baking static posed geometry
  for (const sk of result.skeletons) {
    sk.prepare();
  }
  scene.render();

  const renderMeshes = result.meshes.filter(
    (m) => m.getTotalVertices() > 0 && m.name !== '__root__'
  );

  // CRITICAL FOR BALLISTICS RAYCASTING:
  // character.glb is a static rig (0 animations) whose raw bind-space vertices are Z-up
  // and rotated upright into Y-up world space via 540-bone skinning.
  // Baking the static pose on CPU ensures scene.multiPickWithRay() hits the EXACT visual
  // standing body triangles (head, torso, arms, legs) with 100% accuracy AND boosts mobile FPS.
  const isStaticRig = result.animationGroups.length === 0;
  if (isStaticRig) {
    for (const abstractMesh of renderMeshes) {
      if (abstractMesh instanceof Mesh && abstractMesh.skeleton) {
        abstractMesh.computeWorldMatrix(true);
        abstractMesh.applySkeleton(abstractMesh.skeleton);
        abstractMesh.skeleton = null;
        abstractMesh.refreshBoundingInfo(false, false);
      }
    }
  }

  // Compute exact world bounding box to normalize feet to y = 0
  let minY = Infinity;
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  for (const mesh of renderMeshes) {
    mesh.computeWorldMatrix(true);
    mesh.refreshBoundingInfo(!isStaticRig, true);
    const bi = mesh.getBoundingInfo().boundingBox;
    minX = Math.min(minX, bi.minimumWorld.x);
    minY = Math.min(minY, bi.minimumWorld.y);
    minZ = Math.min(minZ, bi.minimumWorld.z);
    maxX = Math.max(maxX, bi.maximumWorld.x);
    maxY = Math.max(maxY, bi.maximumWorld.y);
    maxZ = Math.max(maxZ, bi.maximumWorld.z);
  }

  if (!Number.isFinite(minY) || maxY - minY < 0.8) {
    minY = 0.00266;
    maxY = 1.62543;
    minX = -0.579;
    maxX = 0.579;
    minZ = -0.232;
    maxZ = 0.131;
  }

  rootNode.position.y = -minY;
  rootNode.computeWorldMatrix(true);
  for (const mesh of renderMeshes) {
    mesh.computeWorldMatrix(true);
    mesh.refreshBoundingInfo(false, false);
  }

  const worldBounds = {
    min: new Vector3(minX, 0, minZ),
    max: new Vector3(maxX, maxY - minY, maxZ),
    size: new Vector3(maxX - minX, maxY - minY, maxZ - minZ),
  };

  // Locate spine transform node (if rigged)
  let spineNode: TransformNode | null = null;
  if (spineBoneName) {
    spineNode =
      result.transformNodes.find((n) => n.name === spineBoneName) ||
      result.transformNodes.find((n) => /spine/i.test(n.name)) ||
      null;
  }

  // Store original materials & build X-Ray Fresnel material clones
  const originalMaterials = new Map<AbstractMesh, Material | null>();
  const xrayMat = createXRayHologramMaterial('mat_character_xray', scene, 0.28);
  const xrayHairMat = createXRayHologramMaterial('mat_character_xray_hair', scene, 0.14);

  const layers: MeshLayerItem[] = [];
  const meshesByLayerId = new Map<string, AbstractMesh[]>();
  const bodyHitMeshes: AbstractMesh[] = [];

  renderMeshes.forEach((mesh, idx) => {
    originalMaterials.set(mesh, mesh.material);
    mesh.renderingGroupId = 0;

    const matName = mesh.material?.name || 'default';
    const layerId = mesh.parent?.name?.startsWith('Object_')
      ? mesh.parent.name
      : mesh.name || `mesh_${idx}`;

    const { labelTh, category } = classifyMeshLayer(layerId, matName);
    const shouldHide =
      hiddenMeshesByDefault.includes(layerId) || hiddenMeshesByDefault.includes(mesh.name);
    mesh.isVisible = !shouldHide;

    // Core anatomical body/head meshes are pickable for bullet entry/exit raycasting
    const isCharacterBody = category === 'body' || category === 'face';
    mesh.isPickable = isCharacterBody;
    mesh.metadata = {
      isCharacterMesh: true,
      isCharacterBody,
      layerId,
      category,
      materialName: matName,
    };

    if (isCharacterBody) {
      bodyHitMeshes.push(mesh);
    }

    const list = meshesByLayerId.get(layerId) ?? [];
    list.push(mesh);
    meshesByLayerId.set(layerId, list);

    if (!layers.some((l) => l.id === layerId)) {
      layers.push({
        id: layerId,
        meshName: mesh.name,
        materialName: matName,
        labelTh,
        category,
        visible: mesh.isVisible,
      });
    }
  });

  let xrayEnabled = false;
  let xrayOpacity = 0.28;

  const setXRayMode = (enabled: boolean, opacity?: number) => {
    xrayEnabled = enabled;
    if (opacity !== undefined) {
      xrayOpacity = Math.max(0, Math.min(1, opacity));
    }
    updateXRayOpacity(xrayMat, xrayOpacity);
    updateXRayOpacity(xrayHairMat, xrayOpacity * 0.45);

    for (const mesh of renderMeshes) {
      if (xrayEnabled) {
        const matName = (originalMaterials.get(mesh)?.name || '').toLowerCase();
        const isHairOrOuter =
          matName.includes('hair') || matName.includes('sleeve') || matName.includes('legring');
        mesh.material = isHairOrOuter ? xrayHairMat : xrayMat;
      } else {
        mesh.material = originalMaterials.get(mesh) ?? null;
      }
      mesh.renderingGroupId = 0;
    }
  };

  const setXRayTheme = (theme: BackgroundPreset) => {
    applyXRayTheme(xrayMat, theme);
    applyXRayTheme(xrayHairMat, theme);
  };

  const setLayerVisible = (layerId: string, visible: boolean) => {
    const meshes = meshesByLayerId.get(layerId);
    if (meshes) {
      for (const mesh of meshes) {
        mesh.isVisible = visible;
        // Re-sync X-Ray material if toggled back on while X-Ray is active
        if (visible && xrayEnabled) {
          const matName = (originalMaterials.get(mesh)?.name || '').toLowerCase();
          const isHairOrOuter =
            matName.includes('hair') || matName.includes('sleeve') || matName.includes('legring');
          mesh.material = isHairOrOuter ? xrayHairMat : xrayMat;
        }
      }
    }
    const item = layers.find((l) => l.id === layerId);
    if (item) item.visible = visible;
  };

  const setAnimationPaused = (paused: boolean) => {
    for (const ag of result.animationGroups) {
      if (paused) ag.pause();
      else ag.play(true);
    }
  };

  // Start opaque so the user aims on the external silhouette; switches to X-Ray automatically on shot!
  setXRayMode(false, 0.28);

  return {
    rootNode,
    meshes: renderMeshes,
    bodyHitMeshes,
    layers,
    spineNode,
    animationGroups: result.animationGroups,
    worldBounds,
    setXRayMode,
    setXRayTheme,
    setLayerVisible,
    setAnimationPaused,
    getXRayState: () => ({ enabled: xrayEnabled, opacity: xrayOpacity }),
  };
}
