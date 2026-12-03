import type { MealPreset, MealPresetId } from '../types';

export const MEAL_PRESETS: Record<MealPresetId, MealPreset> = {
  pork_leg_rice: {
    id: 'pork_leg_rice',
    nameTh: 'ข้าวขาหมู',
    nameEn: 'Braised Pork Leg Rice (High Fat + Protein + Carb)',
    subtitleTh: 'ไขมันสูง • โปรตีนสูง • คาร์โบไฮเดรต',
    caloriesKcal: 690,
    composition: {
      carbs: 38,
      protein: 24,
      fat: 30,
      water: 8,
    },
    gastricEmptyingRate: 0.62,
    totalDurationMin: 360,
    hormoneProfile: {
      gastrinPeak: 0.92,
      hclPeak: 0.95,
      cckPeak: 1.0,
      secretinPeak: 0.9,
    },
    peakAcidPh: 1.7,
    initialGastricPh: 4.3,
    bolusColorHex: '#c98842',
    summaryTh:
      'ไขมันและกรดอะมิโนกระตุ้น Gastrin และ CCK อย่างแรง ทำให้ถุงน้ำดีหดตัวหลั่งน้ำดี (Bile) และชะลอ Gastric Emptying เพื่อย่อยไขมันให้สมบูรณ์',
  },
  sticky_rice_sweet: {
    id: 'sticky_rice_sweet',
    nameTh: 'ข้าวเหนียว / น้ำหวาน',
    nameEn: 'Sticky Rice & Sweet Drink (High Carb)',
    subtitleTh: 'คาร์โบไฮเดรตสูง • ไขมันต่ำ • ย่อยเร็วปานกลาง',
    caloriesKcal: 420,
    composition: {
      carbs: 72,
      protein: 8,
      fat: 4,
      water: 16,
    },
    gastricEmptyingRate: 1.15,
    totalDurationMin: 210,
    hormoneProfile: {
      gastrinPeak: 0.52,
      hclPeak: 0.58,
      cckPeak: 0.28,
      secretinPeak: 0.55,
    },
    peakAcidPh: 2.3,
    initialGastricPh: 4.8,
    bolusColorHex: '#e6d39c',
    summaryTh:
      'แป้งเริ่มย่อยตั้งแต่ช่องปากด้วย Salivary Amylase เคลื่อนผ่านกระเพาะได้เร็วกว่าอาหารไขมันสูง แล้วถูกย่อยและดูดซึมกลูโคสอย่างรวดเร็วในลำไส้เล็ก',
  },
  water: {
    id: 'water',
    nameTh: 'น้ำเปล่า',
    nameEn: 'Plain Water (Fast Gastric Emptying)',
    subtitleTh: 'ไม่มีไขมัน/โปรตีน • ผ่านกระเพาะรวดเร็วมาก',
    caloriesKcal: 0,
    composition: {
      carbs: 0,
      protein: 0,
      fat: 0,
      water: 100,
    },
    gastricEmptyingRate: 2.1,
    totalDurationMin: 75,
    hormoneProfile: {
      gastrinPeak: 0.14,
      hclPeak: 0.16,
      cckPeak: 0.06,
      secretinPeak: 0.15,
    },
    peakAcidPh: 3.1,
    initialGastricPh: 5.8,
    bolusColorHex: '#60c8f5',
    summaryTh:
      'น้ำเปล่าแทบไม่กระตุ้น Gastrin หรือ CCK ไหลผ่านกระเพาะ (Fast Gastric Emptying) เข้าสู่ลำไส้เล็กและลำไส้ใหญ่เพื่อดูดซึมแบบ Osmosis อย่างรวดเร็ว',
  },
};

export const MEAL_LIST: MealPreset[] = [
  MEAL_PRESETS.pork_leg_rice,
  MEAL_PRESETS.sticky_rice_sweet,
  MEAL_PRESETS.water,
];
