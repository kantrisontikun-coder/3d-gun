import defaultChar1Calib from './calibration.json';
import type { CalibrationConfig, CharacterId, CharacterProfileConfig } from '../types';

const char1Calibration = JSON.parse(JSON.stringify(defaultChar1Calib)) as CalibrationConfig;
char1Calibration.brainScale = { x: 1, y: 1, z: 1 };

export const CHARACTER_PROFILES: Record<CharacterId, CharacterProfileConfig> = {
  char1: {
    id: 'char1',
    nameTh: 'ตัวละคร 1 (มาตรฐาน)',
    nameEn: 'Subject 1 (Standard)',
    modelFile: 'character.glb',
    storageKey: 'ballistics_cal_char1',
    normalize: {
      targetHeight: 1.623,
      rotateYRad: 0,
      boundsExcludePatterns: ['hair_back', 'cloth_sleeve', 'cloth_legring'],
    },
    ignoreMeshes: ['描边', 'outline', 'edge', 'rigidbody', 'shadow', 'collider'],
    toggleableLayers: [
      { id: 'Object_556', labelTh: 'ผมด้านหลัง (Hair_Back)', defaultVisible: false },
      { id: 'Object_560', labelTh: 'แขนเสื้อ/ผ้าคลุม (Cloth_Sleeve)', defaultVisible: false },
      { id: 'Object_561', labelTh: 'สายรัด (Cloth_LegRing)', defaultVisible: false },
    ],
    surfaceTypes: {
      skinMeshes: ['up_nail', 'down_skin', 'face_nevus', 'face', 'facial'],
      clothMeshes: ['down_nail', 'cloth_sleeve', 'cloth_legring', 'star'],
    },
    calibration: char1Calibration,
  },
  lynae: {
    id: 'lynae',
    nameTh: 'Lynae',
    nameEn: 'Lynae (High-Detail)',
    modelFile: 'lynae.glb',
    storageKey: 'ballistics_cal_lynae',
    normalize: {
      targetHeight: 1.62,
      rotateYRad: 0,
      boundsExcludePatterns: ['hair back', 'cloth sleeve', 'cloth', 'glass shirt'],
    },
    ignoreMeshes: ['描边', 'outline', 'edge', 'rigidbody', 'shadow', 'collider'],
    toggleableLayers: [
      { id: 'Hair Back', labelTh: 'ผมด้านหลัง (Hair Back)', defaultVisible: false },
      { id: 'Glass Shirt', labelTh: 'เสื้อคลุมใส (Glass Shirt)', defaultVisible: false },
      { id: 'Cloth Sleeve', labelTh: 'แขนเสื้อ/ผ้าคลุม (Cloth Sleeve)', defaultVisible: false },
      { id: 'Cloth', labelTh: 'ผ้าคลุมหลัง (Cloth)', defaultVisible: false },
      { id: 'Down Bag', labelTh: 'กระเป๋าหลัง (Backpack)', defaultVisible: false },
    ],
    surfaceTypes: {
      skinMeshes: ['up skin', 'down skin', 'face', 'face+', 'up nail', 'down nail'],
      clothMeshes: [
        'up',
        'up belt',
        'up glove',
        'up pants',
        'down',
        'down pants',
        'down belt',
        'down band',
        'down shoe',
        'cloth',
        'cloth sleeve',
        'glass shirt',
        'glass belt',
        'glass shoe',
      ],
    },
    calibration: {
      version: 3,
      notes:
        'Visually verified across Front, Side, and Back Normal + X-Ray views: brain tucked cleanly inside posterior cranium, lumbar spine inside lower back curve, and detached outer jacket/bag straps hidden by default.',
      spineReferenceBone: '上半身',
      organRoot: {
        position: { x: 0, y: 1.06, z: 0.012 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 0.65, y: 0.96, z: 0.76 },
      },
      brainScale: { x: 0.78, y: 0.8, z: 0.72 },
      landmarksNormalizedY: {
        xiphoid: 1.215,
        costalMargin: 1.145,
        transpyloric: 1.11,
        umbilicus: 1.045,
      },
      perOrganOffsets: {
        brain: { x: 0, y: 0.048, z: 0.042 },
        heart: { x: 0, y: 0, z: 0 },
        lungs: { x: 0, y: 0, z: 0 },
        aorta: { x: 0, y: 0, z: 0 },
        esophagus: { x: 0, y: 0, z: 0 },
        stomach: { x: 0, y: 0, z: 0 },
        liver: { x: 0, y: 0, z: 0 },
        gallbladder: { x: 0, y: 0, z: 0 },
        spleen: { x: 0, y: 0, z: 0 },
        pancreas: { x: 0, y: 0, z: 0 },
        duodenum: { x: 0, y: 0, z: 0 },
        smallIntestine: { x: 0, y: 0, z: 0 },
        largeIntestine: { x: 0, y: 0, z: 0 },
        kidneys: { x: 0, y: 0, z: 0 },
        spine: { x: 0, y: 0, z: 0 },
        ribcage: { x: 0, y: 0, z: 0 },
      },
      hiddenMeshesByDefault: [
        'Hair Back',
        'Glass Shirt',
        'Glass Belt',
        'Cloth Sleeve',
        'Cloth',
        'Up Belt',
        'Down',
        'Down Bag',
        'Down Belt',
        'Down Sticker',
        'Star',
      ],
    },
  },
};

export const CHARACTER_LIST: CharacterProfileConfig[] = [
  CHARACTER_PROFILES.char1,
  CHARACTER_PROFILES.lynae,
];
