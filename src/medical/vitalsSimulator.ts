import type {
  AnatomicalZoneId,
  OrganId,
  ShotReport,
  VitalsSnapshot,
  VitalsTimeframeMin,
} from '../types';

const TOTAL_BLOOD_VOLUME_ML = 5000;

/** Estimated baseline bleeding rate (mL/min) for direct penetrating injury per organ */
const ORGAN_BLEED_RATE_ML_MIN: Record<OrganId, number> = {
  aorta: 1250,
  heart: 980,
  liver: 260,
  spleen: 230,
  lungs: 185,
  kidneys: 165,
  brain: 140,
  pancreas: 115,
  duodenum: 85,
  stomach: 75,
  smallIntestine: 70,
  largeIntestine: 65,
  esophagus: 60,
  gallbladder: 45,
  spine: 55,
  ribcage: 40,
};

/** Estimated bleeding rate (mL/min) for non-organ anatomical zones */
const ZONE_BLEED_RATE_ML_MIN: Record<AnatomicalZoneId, number> = {
  neck: 340,
  pelvis_hip: 220,
  thigh_left: 190,
  thigh_right: 190,
  shoulder_left: 130,
  shoulder_right: 130,
  head_face: 110,
  upper_arm_left: 90,
  upper_arm_right: 90,
  lower_leg_left: 65,
  lower_leg_right: 65,
  forearm_left: 55,
  forearm_right: 55,
  thorax_wall: 35,
  abdomen_wall: 32,
};

/**
 * Cumulative ATLS Hemorrhagic Shock & Physiological Vitals Simulator.
 * Accumulates injuries across multiple shots until reset() is invoked.
 */
export class CumulativeVitalsSimulator {
  private totalShots = 0;
  private bleedRateMlPerMin = 0;
  private immediateBurstLossMl = 0;
  private pulmonaryImpairment = 0; // 0..1 (pneumothorax/hemothorax/airway)
  private cnsFailureSeverity = 0; // 0..1 (brainstem/high-spine catastrophic hit)
  private cardiacCollapseSeverity = 0; // 0..1 (direct heart/aorta)
  private readonly organHitCounts = new Map<OrganId, number>();
  private readonly zoneHitCounts = new Map<AnatomicalZoneId, number>();

  reset(): void {
    this.totalShots = 0;
    this.bleedRateMlPerMin = 0;
    this.immediateBurstLossMl = 0;
    this.pulmonaryImpairment = 0;
    this.cnsFailureSeverity = 0;
    this.cardiacCollapseSeverity = 0;
    this.organHitCounts.clear();
    this.zoneHitCounts.clear();
  }

  recordShot(report: ShotReport): void {
    this.totalShots++;

    // Energy & ammo scaling: expanding/fragmenting/slug rounds cause heavier vascular tearing
    const baseEnergyFactor =
      report.weapon.category === 'rifle'
        ? 1.32
        : report.weapon.category === 'shotgun'
          ? 1.24
          : report.weapon.expandsOnImpact
            ? 1.16
            : 1.0;
    const energyFactor = baseEnergyFactor * (report.weapon.bleedingMult ?? 1.0);

    const addOrganContribution = (organId: OrganId, typeMult: number) => {
      const prevCount = this.organHitCounts.get(organId) ?? 0;
      this.organHitCounts.set(organId, prevCount + 1);
      // Repeated hits to the same organ still increase bleeding, with realistic diminishing factor
      const repeatMult = prevCount === 0 ? 1.0 : Math.pow(0.55, prevCount);
      const rate = ORGAN_BLEED_RATE_ML_MIN[organId] * typeMult * energyFactor * repeatMult;
      this.bleedRateMlPerMin += rate;
      this.immediateBurstLossMl += rate * 0.22;

      if (organId === 'lungs') {
        this.pulmonaryImpairment = Math.min(1, this.pulmonaryImpairment + 0.42 * typeMult);
      } else if (organId === 'ribcage') {
        this.pulmonaryImpairment = Math.min(1, this.pulmonaryImpairment + 0.14 * typeMult);
      } else if (organId === 'brain') {
        this.cnsFailureSeverity = Math.min(1, this.cnsFailureSeverity + 0.92 * typeMult);
      } else if (organId === 'spine') {
        this.cnsFailureSeverity = Math.min(1, this.cnsFailureSeverity + 0.36 * typeMult);
      } else if (organId === 'heart') {
        this.cardiacCollapseSeverity = Math.min(1, this.cardiacCollapseSeverity + 0.95 * typeMult);
      } else if (organId === 'aorta') {
        this.cardiacCollapseSeverity = Math.min(1, this.cardiacCollapseSeverity + 0.9 * typeMult);
      }
    };

    for (const id of report.directOrgans) {
      addOrganContribution(id, 1.0);
    }
    for (const id of report.fragmentOrgans) {
      addOrganContribution(id, 0.62);
    }
    for (const id of report.shockwaveOrgans) {
      addOrganContribution(id, 0.34);
    }

    // Fallback zones when no internal organ was hit directly
    if (report.directOrgans.length === 0 && report.fragmentOrgans.length === 0) {
      for (const z of report.zonesHit) {
        const prev = this.zoneHitCounts.get(z) ?? 0;
        this.zoneHitCounts.set(z, prev + 1);
        const repeatMult = prev === 0 ? 1.0 : Math.pow(0.6, prev);
        const rate = ZONE_BLEED_RATE_ML_MIN[z] * energyFactor * repeatMult;
        this.bleedRateMlPerMin += rate;
        this.immediateBurstLossMl += rate * 0.18;
        if (z === 'neck') {
          this.pulmonaryImpairment = Math.min(1, this.pulmonaryImpairment + 0.45);
        }
      }
    }
  }

  getTotalShots(): number {
    return this.totalShots;
  }

  computeAtTime(timeframeMin: VitalsTimeframeMin): VitalsSnapshot {
    return this.computeAtContinuousMinutes(timeframeMin);
  }

  computeAtContinuousMinutes(minutesRaw: number): VitalsSnapshot {
    const minutes = Math.max(0, Math.min(30, minutesRaw));
    const nearestDiscrete: VitalsTimeframeMin =
      minutes < 2.5 ? 0 : minutes < 10 ? 5 : minutes < 22.5 ? 15 : 30;

    if (this.totalShots === 0) {
      return {
        timeframeMin: nearestDiscrete,
        totalShotsAccumulated: 0,
        atlsClass: 0,
        atlsLabelTh: 'ปกติ (Baseline)',
        statusColor: 'green',
        hrBpm: 75,
        bpSys: 120,
        bpDia: 80,
        spo2Pct: 99,
        rrPerMin: 14,
        bleedRateMlPerMin: 0,
        bloodLossMl: 0,
        bloodLossPct: 0,
        consciousnessTh: 'รู้สึกตัวดี (Alert, GCS 15)',
        clinicalSummaryTh: 'สัญญาณชีพปกติ ยังไม่มีภาวะเสียเลือดหรือบาดเจ็บสะสม',
      };
    }

    // Non-linear bleeding deceleration as blood pressure falls (severe hypotension slows flow slightly)
    const rawLossMl =
      minutes <= 0.05
        ? this.immediateBurstLossMl
        : this.immediateBurstLossMl +
          this.bleedRateMlPerMin * minutes * (1 - 0.14 * Math.min(1, minutes / 30));

    const bloodLossMl = Math.round(Math.min(TOTAL_BLOOD_VOLUME_ML * 0.65, rawLossMl));
    const bloodLossPct = Number(((bloodLossMl / TOTAL_BLOOD_VOLUME_ML) * 100).toFixed(1));
    const bleedRateRounded = Math.round(this.bleedRateMlPerMin);

    // Check catastrophic arrest / irreversible collapse
    const catastrophicCardiac =
      this.cardiacCollapseSeverity >= 0.85 && (minutes >= 5 || bloodLossPct >= 38);
    const catastrophicBrain = this.cnsFailureSeverity >= 0.85 && minutes >= 5;
    const lethalBloodLoss = bloodLossPct >= 48;

    if (catastrophicCardiac || catastrophicBrain || lethalBloodLoss) {
      const hr = minutes >= 15 ? 0 : Math.max(0, Math.round(38 - minutes * 2.5));
      const bpSys = hr === 0 ? 0 : Math.max(35, Math.round(52 - minutes));
      const bpDia = hr === 0 ? 0 : Math.max(18, Math.round(28 - minutes * 0.5));
      const spo2 = hr === 0 ? 0 : Math.max(48, Math.round(72 - this.pulmonaryImpairment * 18));
      const rr = hr === 0 ? 0 : Math.max(4, Math.round(8 - this.cnsFailureSeverity * 4));
      return {
        timeframeMin: nearestDiscrete,
        totalShotsAccumulated: this.totalShots,
        atlsClass: 4,
        atlsLabelTh: 'ATLS Class IV • วิกฤตหัวใจหยุดเต้น/ช็อกขั้นสุดท้าย',
        statusColor: 'black',
        hrBpm: hr,
        bpSys,
        bpDia,
        spo2Pct: spo2,
        rrPerMin: rr,
        bleedRateMlPerMin: bleedRateRounded,
        bloodLossMl,
        bloodLossPct,
        consciousnessTh: 'หมดสติ ไม่ตอบสนอง (Unresponsive, GCS 3)',
        clinicalSummaryTh:
          catastrophicBrain
            ? 'สมองบาดเจ็บรุนแรงและสูญเสียการควบคุมการหายใจ/ไหลเวียนโลหิต (Agonal / Arrest)'
            : 'เสียเลือดฉับพลันหรือหัวใจ/Aorta ฉีกขาด ความดันโลหิตล้มเหลวไม่สามารถเลี้ยงอวัยวะได้หากไม่ผ่าตัดกู้ชีพทันที',
      };
    }

    // Standard ATLS Hemorrhagic Shock Classes I – IV
    let atlsClass: 1 | 2 | 3 | 4 = 1;
    let atlsLabelTh = 'ATLS Class I (<15% เสียเลือด)';
    let statusColor: VitalsSnapshot['statusColor'] = 'green';
    let hrBpm = 88;
    let bpSys = 118;
    let bpDia = 78;
    let rrPerMin = 17;
    let consciousnessTh = 'รู้สึกตัว ตื่นตกใจเล็กน้อย (Anxious)';
    let clinicalSummaryTh =
      'ร่างกายชดเชยได้ดี ชีพจรเร็วขึ้นเล็กน้อยจากอะดรีนาลีน ความดันโลหิตยังอยู่ในเกณฑ์ปกติ';

    if (bloodLossPct < 15) {
      const f = bloodLossPct / 15;
      atlsClass = 1;
      atlsLabelTh = 'ATLS Class I (<15% เสียเลือด)';
      statusColor = 'green';
      hrBpm = Math.round(82 + f * 16); // 82..98
      bpSys = Math.round(120 - f * 5); // 120..115
      bpDia = Math.round(80 - f * 2);
      rrPerMin = Math.round(16 + f * 4); // 16..20
    } else if (bloodLossPct < 30) {
      const f = (bloodLossPct - 15) / 15;
      atlsClass = 2;
      atlsLabelTh = 'ATLS Class II (15–30% ช็อกระยะชดเชย)';
      statusColor = 'yellow';
      hrBpm = Math.round(102 + f * 18); // 102..120
      bpSys = Math.round(112 - f * 12); // 112..100
      bpDia = Math.round(78 - f * 4); // Narrowed pulse pressure!
      rrPerMin = Math.round(21 + f * 8); // 21..29
      consciousnessTh = 'กระสับกระส่าย เหงื่อแตก ตัวเย็น (Restless)';
      clinicalSummaryTh =
        'เริ่มเข้าสู่ภาวะช็อกระยะชดเชย (Compensated Shock) หัวใจเต้นเร็วเกิน 100 bpm และความต่างความดัน (Pulse Pressure) แคบลง';
    } else if (bloodLossPct < 40) {
      const f = (bloodLossPct - 30) / 10;
      atlsClass = 3;
      atlsLabelTh = 'ATLS Class III (30–40% ช็อกความดันตก)';
      statusColor = 'orange';
      hrBpm = Math.round(122 + f * 18); // 122..140
      bpSys = Math.round(96 - f * 18); // 96..78
      bpDia = Math.round(64 - f * 14); // 64..50
      rrPerMin = Math.round(30 + f * 8); // 30..38
      consciousnessTh = 'สับสน มึนงง พูดไม่ชัด (Confused)';
      clinicalSummaryTh =
        'ภาวะช็อกระยะไม่ชดเชย (Decompensated Shock) ความดันตกชัดเจน อวัยวะขาดเลือด ต้องการเลือดและห้ามเลือดด่วน';
    } else {
      const f = Math.min(1, (bloodLossPct - 40) / 10);
      atlsClass = 4;
      atlsLabelTh = 'ATLS Class IV (>40% ช็อกวิกฤตอันตรายถึงชีวิต)';
      statusColor = 'red';
      hrBpm = Math.round(142 + f * 16); // 142..158
      bpSys = Math.round(74 - f * 18); // 74..56
      bpDia = Math.round(46 - f * 14); // 46..32
      rrPerMin = Math.round(36 + f * 6);
      consciousnessTh = 'ซึมมาก ใกล้หมดสติ (Lethargic / Obtunded)';
      clinicalSummaryTh =
        'เสียเลือดเกิน 40% เสี่ยงหัวใจหยุดเต้นเฉียบพลัน ต้องเติมเลือด Massive Transfusion และผ่าตัดห้ามเลือดทันที';
    }

    // Immediate acute sympathetic spike / spine neurogenic bradycardia modulation
    if (this.cnsFailureSeverity >= 0.3 && this.cnsFailureSeverity < 0.85) {
      // Neurogenic shock from spinal cord injury can blunt tachycardia and drop BP
      hrBpm = Math.max(54, Math.round(hrBpm - 26 * this.cnsFailureSeverity));
      bpSys = Math.max(62, Math.round(bpSys - 18 * this.cnsFailureSeverity));
    }

    // Oxygen saturation drops with pulmonary injury + time + hypoperfusion
    const timeFactor = minutes <= 0.05 ? 0.25 : Math.min(1, minutes / 15);
    const pulmDrop = this.pulmonaryImpairment * (6 + 24 * timeFactor);
    const shockHypoxia = bloodLossPct > 25 ? (bloodLossPct - 25) * 0.42 : 0;
    const spo2Pct = Math.max(58, Math.min(99, Math.round(99 - pulmDrop - shockHypoxia)));

    if (this.pulmonaryImpairment >= 0.35) {
      rrPerMin = Math.min(44, Math.round(rrPerMin + 8 * this.pulmonaryImpairment));
      if (spo2Pct < 88 && statusColor === 'green') {
        statusColor = 'orange';
      }
      if (spo2Pct < 88) {
        clinicalSummaryTh += ' ร่วมกับภาวะออกซิเจนในเลือดต่ำ (Hypoxemia) จากลม/เลือดรั่วในช่องอก';
      }
    }

    return {
      timeframeMin: nearestDiscrete,
      totalShotsAccumulated: this.totalShots,
      atlsClass,
      atlsLabelTh,
      statusColor,
      hrBpm,
      bpSys,
      bpDia,
      spo2Pct,
      rrPerMin,
      bleedRateMlPerMin: bleedRateRounded,
      bloodLossMl,
      bloodLossPct,
      consciousnessTh,
      clinicalSummaryTh,
    };
  }
}
