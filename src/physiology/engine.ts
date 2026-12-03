import { MEAL_PRESETS } from './meals';
import type {
  GiSegmentId,
  MealPresetId,
  OrganId,
  PhysiologyState,
  SegmentPhPoint,
} from '../types';

function clamp(v: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function bell(x: number, center: number, width: number): number {
  const d = (x - center) / width;
  return Math.exp(-0.5 * d * d);
}

/**
 * Pure, framework-agnostic state-driven GI physiology engine.
 * Computes bolus transit, hormone dynamics, luminal pH profile, and macronutrient
 * digestion/absorption solely from (mealId, normalizedProgress 0..1).
 */
export class GiPhysiologyEngine {
  private mealId: MealPresetId = 'pork_leg_rice';
  private progress = 0.24; // Start in active stomach/duodenum transition so visuals feel alive immediately
  private isPlaying = true;
  private speedMultiplier = 1;

  getMealId(): MealPresetId {
    return this.mealId;
  }

  setMeal(mealId: MealPresetId): void {
    this.mealId = mealId;
  }

  getProgress(): number {
    return this.progress;
  }

  setProgress(p: number): void {
    this.progress = clamp(p, 0, 1);
  }

  getIsPlaying(): boolean {
    return this.isPlaying;
  }

  setPlaying(playing: boolean): void {
    this.isPlaying = playing;
  }

  getSpeed(): number {
    return this.speedMultiplier;
  }

  setSpeed(speed: number): void {
    this.speedMultiplier = speed;
  }

  reset(): void {
    this.progress = 0;
  }

  /** Advance simulation by deltaSeconds (real wall time). Full cycle takes ~36s at 1x for pork leg rice. */
  step(deltaSeconds: number): PhysiologyState {
    if (this.isPlaying) {
      const meal = MEAL_PRESETS[this.mealId];
      // Water completes faster visually than a heavy fatty meal!
      const baseCycleSeconds = 40 / Math.pow(meal.gastricEmptyingRate, 0.45);
      this.progress += (deltaSeconds * this.speedMultiplier) / baseCycleSeconds;
      if (this.progress > 1) {
        this.progress -= 1;
      }
    }
    return this.computeState();
  }

  computeState(): PhysiologyState {
    const meal = MEAL_PRESETS[this.mealId];
    const p = this.progress;
    const elapsedMinutes = p * meal.totalDurationMin;

    // Segment breakpoints shift dynamically with gastric emptying rate:
    // High fat (slow emptying) spends longer in stomach; water leaves stomach quickly!
    const esoEnd = 0.08;
    const stomachSpan = clamp(0.32 / Math.pow(meal.gastricEmptyingRate, 0.52), 0.14, 0.42);
    const stomachEnd = esoEnd + stomachSpan;
    const duoEnd = stomachEnd + 0.14;
    const smallEnd = Math.min(0.84, duoEnd + 0.30);

    let activeSegment: GiSegmentId = 'esophagus';
    let activeOrganId: OrganId = 'esophagus';
    let bolusSplineT = 0;

    // Map timeline progress -> 3D spline parameter (0..1 along fixed geometric organ spline)
    // Geometric spline landmarks:
    //   0.00..0.14 = Esophagus
    //   0.14..0.28 = Stomach (cardia -> fundus/body -> antrum -> pylorus)
    //   0.28..0.38 = Duodenum C-loop
    //   0.38..0.72 = Small Intestine (Jejunum & Ileum coils)
    //   0.72..1.00 = Large Intestine (Cecum -> Colon -> Rectum)
    if (p < esoEnd) {
      activeSegment = 'esophagus';
      activeOrganId = 'esophagus';
      bolusSplineT = (p / esoEnd) * 0.14;
    } else if (p < stomachEnd) {
      activeSegment = 'stomach';
      activeOrganId = 'stomach';
      const local = (p - esoEnd) / (stomachEnd - esoEnd);
      bolusSplineT = 0.14 + local * 0.14;
    } else if (p < duoEnd) {
      activeSegment = 'duodenum';
      activeOrganId = 'duodenum';
      const local = (p - stomachEnd) / (duoEnd - stomachEnd);
      bolusSplineT = 0.28 + local * 0.10;
    } else if (p < smallEnd) {
      activeSegment = 'smallIntestine';
      activeOrganId = 'smallIntestine';
      const local = (p - duoEnd) / (smallEnd - duoEnd);
      bolusSplineT = 0.38 + local * 0.34;
    } else {
      activeSegment = 'largeIntestine';
      activeOrganId = 'largeIntestine';
      const local = (p - smallEnd) / Math.max(0.001, 1 - smallEnd);
      bolusSplineT = 0.72 + local * 0.28;
    }

    // --- Hormones & Secretions ---
    const hp = meal.hormoneProfile;
    const gastricMid = esoEnd + stomachSpan * 0.55;
    const duoMid = stomachEnd + 0.08;

    const gastrin = clamp(
      hp.gastrinPeak * bell(p, gastricMid, stomachSpan * 0.65) +
        hp.gastrinPeak * 0.12 * smoothstep(0.03, esoEnd, p) * (1 - smoothstep(stomachEnd, duoEnd, p))
    );
    const hcl = clamp(
      hp.hclPeak * bell(p, gastricMid + 0.04, stomachSpan * 0.72)
    );
    const cck = clamp(
      hp.cckPeak * bell(p, duoMid + 0.05, 0.14)
    );
    const secretin = clamp(
      hp.secretinPeak * bell(p, duoMid + 0.01, 0.11)
    );
    const bileRelease = clamp(cck * 1.05);
    const gallbladderContraction = clamp(cck * 0.92);
    const bicarbonate = clamp(secretin * 1.0);

    // --- Stomach Fill Level (for cutaway chyme visualization) ---
    const fillIn = smoothstep(esoEnd * 0.6, esoEnd + 0.04, p);
    const emptyOut = 1 - smoothstep(stomachEnd - 0.08, duoEnd + 0.08, p);
    const stomachFillLevel = clamp(fillIn * emptyOut);

    // --- Dynamic pH across GI segments ---
    // Gastric pH starts buffered by food, drops to peakAcidPh as HCl rises
    const gastricPhLive =
      meal.initialGastricPh - (meal.initialGastricPh - meal.peakAcidPh) * clamp(hcl * 1.15);
    // Duodenal pH dips briefly as acid enters, then rebounds strongly via Secretin + HCO3-
    const acidLoadDip = 1.6 * bell(p, stomachEnd + 0.015, 0.04) * hp.hclPeak;
    const bicarbRecovery = 1.45 * bicarbonate;
    const duoPhLive = clamp(6.7 - acidLoadDip + bicarbRecovery * 0.55, 5.2, 7.6);
    const smallPhLive = 7.6 + 0.2 * bicarbonate;
    const colonPhLive = 6.8;

    const phProfile: SegmentPhPoint[] = [
      { segment: 'esophagus', labelTh: 'หลอดอาหาร', labelEn: 'Esophagus', normalizedPos: 0.07, ph: 7.0 },
      { segment: 'stomach', labelTh: 'กระเพาะ', labelEn: 'Stomach', normalizedPos: 0.26, ph: Number(gastricPhLive.toFixed(2)) },
      { segment: 'duodenum', labelTh: 'ดูโอดินัม', labelEn: 'Duodenum', normalizedPos: 0.45, ph: Number(duoPhLive.toFixed(2)) },
      { segment: 'smallIntestine', labelTh: 'ลำไส้เล็ก', labelEn: 'Small Int.', normalizedPos: 0.68, ph: Number(smallPhLive.toFixed(2)) },
      { segment: 'largeIntestine', labelTh: 'ลำไส้ใหญ่', labelEn: 'Colon', normalizedPos: 0.92, ph: Number(colonPhLive.toFixed(2)) },
    ];

    // Interpolate current luminal pH at bolus position
    let currentPh = 7.0;
    if (activeSegment === 'esophagus') {
      currentPh = 7.0;
    } else if (activeSegment === 'stomach') {
      const local = (p - esoEnd) / (stomachEnd - esoEnd);
      currentPh = 7.0 * (1 - smoothstep(0, 0.25, local)) + gastricPhLive * smoothstep(0, 0.25, local);
    } else if (activeSegment === 'duodenum') {
      const local = (p - stomachEnd) / (duoEnd - stomachEnd);
      currentPh = gastricPhLive * (1 - smoothstep(0.05, 0.7, local)) + duoPhLive * smoothstep(0.05, 0.7, local);
    } else if (activeSegment === 'smallIntestine') {
      const local = (p - duoEnd) / (smallEnd - duoEnd);
      currentPh = duoPhLive * (1 - local) + smallPhLive * local;
    } else {
      const local = (p - smallEnd) / Math.max(0.001, 1 - smallEnd);
      currentPh = smallPhLive * (1 - local) + colonPhLive * local;
    }

    // --- Macronutrient Digestion & Absorption Curves (0..100%) ---
    const hasCarb = meal.composition.carbs > 0 ? 1 : 0;
    const hasProt = meal.composition.protein > 0 ? 1 : 0;
    const hasFat = meal.composition.fat > 0 ? 1 : 0;

    // Carbs: salivary amylase starts ~12% in esophagus/early stomach, pancreatic amylase finishes in duo/jejunum
    const carbsDigested = hasCarb
      ? Math.round(
          clamp(
            0.12 * smoothstep(0.0, esoEnd, p) +
              0.88 * smoothstep(stomachEnd - 0.02, duoEnd + 0.16, p)
          ) * 100
        )
      : 0;
    const carbsAbsorbed = hasCarb
      ? Math.round(clamp(smoothstep(duoEnd - 0.04, smallEnd - 0.04, p)) * 96)
      : 0;

    // Proteins: pepsin in stomach (~25%), trypsin/chymotrypsin/peptidases in duo + small intestine
    const proteinDigested = hasProt
      ? Math.round(
          clamp(
            0.25 * smoothstep(esoEnd + 0.04, stomachEnd, p) +
              0.75 * smoothstep(stomachEnd, duoEnd + 0.2, p)
          ) * 100
        )
      : 0;
    const proteinAbsorbed = hasProt
      ? Math.round(clamp(smoothstep(duoEnd, smallEnd, p)) * 94)
      : 0;

    // Fats: almost entirely emulsified by bile + pancreatic lipase in duodenum & jejunum
    const fatDigested = hasFat
      ? Math.round(
          clamp(
            0.08 * smoothstep(esoEnd + 0.08, stomachEnd, p) +
              0.92 * smoothstep(stomachEnd + 0.02, smallEnd - 0.06, p)
          ) * 100
        )
      : 0;
    const fatAbsorbed = hasFat
      ? Math.round(clamp(smoothstep(duoEnd + 0.02, smallEnd + 0.02, p)) * 92)
      : 0;

    // Water: absorbed in small intestine (~80%) + large intestine (~18%)
    const waterAbsorbed = Math.round(
      clamp(
        0.78 * smoothstep(stomachEnd, smallEnd, p) +
          0.20 * smoothstep(smallEnd, 0.98, p)
      ) * 100
    );

    // --- Narrative Status ---
    let statusTitleTh = '';
    let statusDetailTh = '';
    if (activeSegment === 'esophagus') {
      statusTitleTh = 'ระยะกลืนและลำเลียงผ่านหลอดอาหาร (Esophageal Phase)';
      statusDetailTh =
        'คลื่นบีบตัว Peristalsis ดัน Bolus ผ่านหลอดอาหารลงสู่หูรูด LES (pH ~7.0)';
    } else if (activeSegment === 'stomach') {
      statusTitleTh = 'ระยะย่อยในกระเพาะอาหาร (Gastric Phase)';
      statusDetailTh =
        meal.id === 'water'
          ? 'น้ำเปล่ากระตุ้นกรดน้อยมาก และไหลผ่านหูรูด Pylorus เข้าสู่ลำไส้เล็กอย่างรวดเร็ว'
          : `Gastrin กระตุ้นการหลั่งกรด HCl (pH ลดลงสู่ ${gastricPhLive.toFixed(1)}) และ Pepsin คลุกเคล้าเป็น Chyme`;
    } else if (activeSegment === 'duodenum') {
      statusTitleTh = 'ระยะดูโอดินัม: สะเทินกรดและหลั่งน้ำดี (Duodenal Phase)';
      statusDetailTh =
        meal.id === 'pork_leg_rice'
          ? 'ไขมันกระตุ้น CCK สูงสุด → ถุงน้ำดีหดตัวปล่อยน้ำดีสีเขียว + Secretin หลั่ง HCO₃⁻ สะเทินกรด'
          : 'Secretin กระตุ้นตับอ่อนหลั่ง HCO₃⁻ ปรับ pH สู่ภาวะเป็นกลางพร้อมย่อยสารอาหาร';
    } else if (activeSegment === 'smallIntestine') {
      statusTitleTh = 'ระยะย่อยสมบูรณ์และดูดซึมในลำไส้เล็ก (Intestinal Phase)';
      statusDetailTh =
        'Segmentation คลุกเคล้า Chyme กับเอนไซม์และดูดซึมสารอาหารผ่าน Villi เข้าสู่กระแสเลือดและน้ำเหลือง';
    } else {
      statusTitleTh = 'ระยะดูดซึมน้ำกลับในลำไส้ใหญ่ (Colonic Phase)';
      statusDetailTh =
        'ลำไส้ใหญ่ดูดซึมน้ำและเกลือแร่กลับ พร้อมการบีบตัวของ Haustra เคลื่อนกากอาหารสู่ไส้ตรง (Rectum)';
    }

    const peristalsisIntensity =
      activeSegment === 'esophagus'
        ? 0.95
        : activeSegment === 'stomach'
          ? 0.75 + 0.2 * gastrin
          : activeSegment === 'duodenum'
            ? 0.7
            : activeSegment === 'smallIntestine'
              ? 0.8
              : 0.45;

    return {
      mealId: this.mealId,
      progress: p,
      elapsedMinutes,
      totalMinutes: meal.totalDurationMin,
      activeSegment,
      bolusSplineT,
      activeOrganId,
      currentPh: Number(currentPh.toFixed(2)),
      phProfile,
      hormones: {
        gastrin,
        hcl,
        cck,
        bileRelease,
        gallbladderContraction,
        secretin,
        bicarbonate,
      },
      peristalsisIntensity,
      stomachFillLevel,
      nutrients: {
        carbsDigested,
        carbsAbsorbed,
        proteinDigested,
        proteinAbsorbed,
        fatDigested,
        fatAbsorbed,
        waterAbsorbed,
      },
      statusTitleTh,
      statusDetailTh,
    };
  }
}
