import type {
  AnatomicalZoneId,
  DistanceBallistics,
  ForensicDistanceAssessment,
  OrganId,
  OrganMedicalSpec,
  ProjectileResult,
  ShotReport,
  TriageLevel,
  Vec3Config,
  WeaponSpec,
  ZoneMedicalSpec,
} from '../types';

export const ORGAN_MEDICAL_DATA: Record<OrganId, OrganMedicalSpec> = {
  brain: {
    id: 'brain',
    nameTh: 'สมอง (เนื้อสมองและก้านสมอง)',
    nameEn: 'Brain (Cerebrum & Brainstem)',
    regionTh: 'โพรงกะโหลกศีรษะ (Cranial Cavity)',
    tissueResistance: 1.55, // includes calvarium entry/exit resistance
    directTriage: 'black',
    shockwaveTriage: 'red',
    directPathophysiologyTh: [
      'การบาดเจ็บสมองทะลุทะลวง (Penetrating Traumatic Brain Injury) และเลือดออกในกะโหลกศีรษะเฉียบพลัน',
      'ความดันในกะโหลกศีรษะพุ่งสูง (Elevated ICP) นำไปสู่ภาวะสมองเคลื่อนกดก้านสมอง (Brain Herniation) และหยุดหายใจ',
    ],
    shockwavePathophysiologyTh: [
      'คลื่นกระแทกในโพรงกะโหลกปิดทำให้เกิด Diffuse Axonal Injury และสมองบวมเฉียบพลัน (Cerebral Edema)',
    ],
    survivalWindowDirectTh: 'วิกฤตสูงสุด: มักเสียชีวิตทันทีหรือภายในไม่กี่นาที (อัตราเสียชีวิต >90%)',
    survivalWindowShockwaveTh: 'วิกฤตมาก: 15 – 45 นาที ต้องลดความดันในกะโหลกเร่งด่วน',
    firstAidAtlsTh: [
      'Airway & Breathing: เปิดทางเดินหายใจและช่วยหายใจควบคุมค่าออกซิเจน (SpO₂ > 95%) ป้องกันภาวะสมองขาดออกซิเจนซ้ำซ้อน',
      'ห้ามกดแผลกะโหลกเปิดแรงเกินไป ให้ปิดแผลด้วยผ้าก๊อซสะอาดแบบหลวมๆ และยกศีรษะสูง 30° หากไม่มีการบาดเจ็บกระดูกสันหลัง',
      'นำส่งศูนย์ประสาทศัลยกรรม (Neurosurgical Trauma Center) ทันที',
    ],
    accentColor: '#f472b6',
  },
  heart: {
    id: 'heart',
    nameTh: 'หัวใจ',
    nameEn: 'Heart (Myocardium & Pericardium)',
    regionTh: 'ช่องอกกลาง (Middle Mediastinum)',
    tissueResistance: 1.35,
    directTriage: 'black',
    shockwaveTriage: 'red',
    directPathophysiologyTh: [
      'ภาวะบีบรัดหัวใจเฉียบพลัน (Acute Cardiac Tamponade) จากเลือดคั่งในถุงหุ้มหัวใจ ทำให้หัวใจสูบฉีดเลือดไม่ได้',
      'ภาวะช็อกจากการเสียเลือดรุนแรงเฉียบพลัน (Exsanguinating Hemorrhagic Shock) และหัวใจเต้นผิดจังหวะถึงชีวิต (VF/Asystole)',
    ],
    shockwavePathophysiologyTh: [
      'กล้ามเนื้อหัวใจฟกช้ำรุนแรง (Myocardial Contusion) เสี่ยงหัวใจเต้นผิดจังหวะเฉียบพลัน (Commotio Cordis / Arrhythmia)',
    ],
    survivalWindowDirectTh: 'วิกฤตสูงสุด: 1 – 5 นาที (ต้องผ่าตัดเปิดทรวงอกฉุกเฉิน Resuscitative Thoracotomy)',
    survivalWindowShockwaveTh: 'เร่งด่วนมาก: 15 – 30 นาที เฝ้าระวังคลื่นไฟฟ้าหัวใจใกล้ชิด',
    firstAidAtlsTh: [
      'ATLS / TCCC: ปิดบาดแผลทรวงอกด้วย Vented Chest Seal และรีบนำส่งห้องผ่าตัดศัลยกรรมทรวงอก (Load-and-Go)',
      'เตรียมการเจาะระบายถุงหุ้มหัวใจ (Pericardiocentesis) หรือ Emergency Thoracotomy โดยทีมแพทย์ฉุกเฉิน',
      'เปิดหลอดเลือดดำขนาดใหญ่ 2 เส้น ให้เลือดทดแทนแบบ Balanced Transfusion (1:1:1)',
    ],
    accentColor: '#ef4444',
  },
  aorta: {
    id: 'aorta',
    nameTh: 'หลอดเลือดแดงใหญ่เอออร์ตา',
    nameEn: 'Thoracic & Abdominal Aorta',
    regionTh: 'แนวกลางลำตัวด้านหน้ากระดูกสันหลัง',
    tissueResistance: 1.25,
    directTriage: 'black',
    shockwaveTriage: 'red',
    directPathophysiologyTh: [
      'หลอดเลือดแดงใหญ่ฉีกขาด (Aortic Transection/Rupture) สูญเสียเลือดความดันสูงอย่างมหาศาล (Exsanguination)',
      'เลือดออกเข้าช่องอกหรือหลังเยื่อบุช่องท้อง (Massive Hemothorax / Retroperitoneal Hematoma) ความดันตกเฉียบพลัน',
    ],
    shockwavePathophysiologyTh: [
      'แรงอัดคลื่นกระแทกเสี่ยงทำให้ผนังหลอดเลือดแดงใหญ่ฉีกเซาะ (Traumatic Aortic Dissection / Pseudoaneurysm)',
    ],
    survivalWindowDirectTh: 'วิกฤตสูงสุด: 30 วินาที – 3 นาที หากหลอดเลือดแตกสมบูรณ์',
    survivalWindowShockwaveTh: 'เร่งด่วนมาก: 10 – 30 นาที เสี่ยงแตกซ้ำฉับพลัน',
    firstAidAtlsTh: [
      'TCCC: นี่คือภาวะเลือดออกภายในที่ไม่สามารถกดห้ามเลือดจากภายนอกได้ (Non-Compressible Torso Hemorrhage)',
      'ประคองความดันแบบ Permissive Hypotension (SBP ~80–90 mmHg) เพื่อไม่ให้ลิ่มเลือดหลุด และรีบส่งห้องผ่าตัดทันที',
      'พิจารณาใช้ REBOA (Resuscitative Endovascular Balloon Occlusion of the Aorta) ในระดับโรงพยาบาล',
    ],
    accentColor: '#dc2626',
  },
  lungs: {
    id: 'lungs',
    nameTh: 'ปอด',
    nameEn: 'Lungs (Pleural Cavity)',
    regionTh: 'ช่องอกซ้าย–ขวา (Thoracic Cavity)',
    tissueResistance: 0.45, // air-filled parenchyma offers low ballistic drag
    directTriage: 'red',
    shockwaveTriage: 'red',
    directPathophysiologyTh: [
      'ภาวะลมและเลือดในช่องเยื่อหุ้มปอด (Hemopneumothorax) ทำให้ปอดแฟบและแลกเปลี่ยนก๊าซไม่ได้',
      'เสี่ยงภาวะลมรั่วชนิดมีแรงดัน (Tension Pneumothorax) กดเบียดหัวใจและหลอดเลือดดำใหญ่จนช็อก (Obstructive Shock)',
    ],
    shockwavePathophysiologyTh: [
      'เนื้อปอดช้ำจากคลื่นกระแทก (Pulmonary Contusion) เกิดเลือดออกในถุงลมและภาวะพร่องออกซิเจน (Hypoxemia)',
    ],
    survivalWindowDirectTh: 'วิกฤต: 5 – 20 นาที หากเกิด Tension Pneumothorax โดยไม่ได้ระบายลม',
    survivalWindowShockwaveTh: 'เร่งด่วน: 30 – 60 นาที เฝ้าระวังระบบหายใจล้มเหลว',
    firstAidAtlsTh: [
      'TCCC (MARCH - R): ปิดปากแผลช่องอกทั้งด้านเข้าและออกทันทีด้วยแผ่นปิดแผลมีวาล์ว (Vented Chest Seal)',
      'หากผู้บาดเจ็บหายใจลำบากมาก หลอดลมเอียง หรือช็อก ให้ทำ Needle Decompression ที่ช่องซี่โครงที่ 2 แนวกลางไหปลาร้า หรือช่องที่ 4–5 แนวรักแร้หน้า',
      'ในโรงพยาบาล: ใส่สายระบายทรวงอก (Intercostal Drainage / Tube Thoracostomy) และให้ออกซิเจนความเข้มข้นสูง',
    ],
    accentColor: '#fb7185',
  },
  liver: {
    id: 'liver',
    nameTh: 'ตับ',
    nameEn: 'Liver',
    regionTh: 'ช่องท้องส่วนบนขวา (RUQ)',
    tissueResistance: 1.32,
    directTriage: 'red',
    shockwaveTriage: 'red',
    directPathophysiologyTh: [
      'เนื้อตับเป็นอวัยวะตันที่มีเลือดมาเลี้ยงมหาศาล เมื่อถูกยิงจะฉีกแตกและตกเลือดในช่องท้องรุนแรง (Massive Hemoperitoneum)',
      'นำไปสู่ภาวะช็อกจากการเสียเลือด (Hypovolemic Shock) และอาจมีการรั่วของน้ำดีร่วมด้วย',
    ],
    shockwavePathophysiologyTh: [
      'Temporary Cavity ในเนื้อตับที่ไม่ยืดหยุ่นทำให้เกิดการแตกกระจายภายใน (Stellate Hepatic Laceration / Subcapsular Hematoma)',
    ],
    survivalWindowDirectTh: 'วิกฤต: 10 – 40 นาที ขึ้นกับว่าโดนหลอดเลือด Hepatic/Portal Vein หรือไม่',
    survivalWindowShockwaveTh: 'เร่งด่วน: 30 – 90 นาที เสี่ยงตกเลือดช้าในช่องท้อง',
    firstAidAtlsTh: [
      'ATLS: ประเมิน ABCs เปิดเส้นเลือดดำขนาดใหญ่ 2 เส้น ให้ Tranexamic Acid (TXA) ภายใน 3 ชั่วโมง และเลือดทดแทน',
      'ห้ามดึงวัตถุหรือพยายามยัดผ้าลึกเข้าไปในช่องท้อง ให้ปิดคลุมแผลภายนอกด้วยผ้าสะอาดและรักษาความอบอุ่นร่างกาย',
      'นำส่งห้องผ่าตัดฉุกเฉินเพื่อทำ Damage Control Laparotomy / Perihepatic Packing',
    ],
    accentColor: '#9d4343',
  },
  spleen: {
    id: 'spleen',
    nameTh: 'ม้าม',
    nameEn: 'Spleen',
    regionTh: 'ช่องท้องส่วนบนซ้าย (LUQ)',
    tissueResistance: 1.25,
    directTriage: 'red',
    shockwaveTriage: 'red',
    directPathophysiologyTh: [
      'ม้ามแตกฉีกขาด (Splenic Rupture) ทำให้ตกเลือดในช่องท้องอย่างรวดเร็ว (Hemoperitoneum) และช็อกจากการเสียเลือด (Hypovolemic Shock)',
    ],
    shockwavePathophysiologyTh: [
      'เนื้อเยื่อม้ามเปราะมาก แรงอัดช็อกเวฟทำให้เปลือกหุ้มม้ามแตกหรือเกิดเลือดคั่งใต้เยื่อหุ้มที่แตกภายหลัง (Delayed Splenic Rupture)',
    ],
    survivalWindowDirectTh: 'วิกฤต: 15 – 45 นาที หากตกเลือดรุนแรง',
    survivalWindowShockwaveTh: 'เร่งด่วน: 30 – 120 นาที ต้องตรวจ FAST Ultrasound ต่อเนื่อง',
    firstAidAtlsTh: [
      'ATLS: รีบส่งโรงพยาบาลเพื่อทำ FAST Ultrasound / CT และเตรียมผ่าตัดตัดม้ามฉุกเฉิน (Emergency Splenectomy)',
      'ให้สารน้ำ/เลือดแบบ Balanced Resuscitation และป้องกันภาวะตัวเย็น (Hypothermia)',
    ],
    accentColor: '#9333ea',
  },
  kidneys: {
    id: 'kidneys',
    nameTh: 'ไต',
    nameEn: 'Kidneys (Retroperitoneal)',
    regionTh: 'หลังเยื่อบุช่องท้องซ้าย–ขวา',
    tissueResistance: 1.28,
    directTriage: 'red',
    shockwaveTriage: 'yellow',
    directPathophysiologyTh: [
      'ไตฉีกขาดและเลือดออกหลังเยื่อบุช่องท้อง (Retroperitoneal Hemorrhage) เสี่ยงเสียเลือดมากหากโดน Renal Pedicle',
      'พบปัสสาวะเป็นเลือด (Gross Hematuria) และปัสสาวะรั่วเข้าช่องหลังเยื่อบุช่องท้อง (Urinoma)',
    ],
    shockwavePathophysiologyTh: [
      'เนื้อไตฟกช้ำ (Renal Contusion) เลือดซึมใต้เปลือกไตและปัสสาวะปนเลือด',
    ],
    survivalWindowDirectTh: 'เร่งด่วนมาก: 20 – 60 นาที หากโดนหลอดเลือดขั้วไต',
    survivalWindowShockwaveTh: 'เฝ้าระวังใกล้ชิด: 1 – 4 ชั่วโมง',
    firstAidAtlsTh: [
      'ประเมินสัญญาณชีพและอาการช็อก เปิดหลอดเลือดดำเตรียมให้เลือดทดแทน',
      'นำส่งโรงพยาบาลเพื่อตรวจ CT Abdomen with Contrast และประเมินการอุดหลอดเลือด (Angioembolization) หรือผ่าตัด',
    ],
    accentColor: '#b45309',
  },
  spine: {
    id: 'spine',
    nameTh: 'กระดูกสันหลังและไขสันหลัง',
    nameEn: 'Vertebral Column & Spinal Cord',
    regionTh: 'แนวแกนกลางด้านหลังลำตัว',
    tissueResistance: 3.4, // dense cortical bone dramatically decelerates bullets
    directTriage: 'red',
    shockwaveTriage: 'red',
    directPathophysiologyTh: [
      'กระดูกสันหลังแตกหักและเศษกระดูกกดทับ/ตัดขาดไขสันหลัง (Spinal Cord Injury) ทำให้เป็นอัมพาตต่ำกว่าระดับแผล',
      'เสี่ยงภาวะช็อกระบบประสาท (Neurogenic Shock — ความดันตกและหัวใจเต้นช้า) หากโดนระดับอกบนหรือคออาจหยุดหายใจ',
    ],
    shockwavePathophysiologyTh: [
      'แรงสั่นสะเทือนความเร็วสูงทำให้ไขสันหลังบวมช้ำ (Spinal Cord Concussion / Edema) เกิดอาการอ่อนแรงหรือชาเฉียบพลัน',
    ],
    survivalWindowDirectTh: 'วิกฤต (ระดับคอ/อกบน: 5–15 นาที จากภาวะหยุดหายใจ) / ระดับเอว: พิการถาวรหากไม่ตรึงแนวกระดูก',
    survivalWindowShockwaveTh: 'เร่งด่วน: 1 – 3 ชั่วโมง ต้องตรึงกระดูกสันหลังทันที',
    firstAidAtlsTh: [
      'ATLS: ตรึงแนวกระดูกสันหลัง (Spinal Motion Restriction) ทันที ห้ามพลิกหรือดึงคอ/หลังโดยไม่จำเป็น',
      'เฝ้าระวังการหายใจและความดันโลหิต (Neurogenic Shock อาจต้องใช้ยากระตุ้นความดันในโรงพยาบาล)',
    ],
    accentColor: '#e2e8f0',
  },
  ribcage: {
    id: 'ribcage',
    nameTh: 'กระดูกซี่โครงและกระดูกอก',
    nameEn: 'Ribcage & Sternum',
    regionTh: 'ผนังทรวงอก (Thoracic Cage)',
    tissueResistance: 2.5,
    directTriage: 'yellow',
    shockwaveTriage: 'green',
    directPathophysiologyTh: [
      'กระดูกซี่โครง/กระดูกอกแตกหัก เศษกระดูกคมอาจทิ่มปอดหรือหลอดเลือดระหว่างซี่โครง (Intercostal Vessels) ทำให้เกิด Hemothorax',
      'หากแตกหลายซี่อาจเกิดภาวะอกรวน (Flail Chest) ทำให้หายใจลำบากและเจ็บปวดรุนแรง',
    ],
    shockwavePathophysiologyTh: [
      'กระดูกซี่โครงร้าวและกล้ามเนื้อผนังทรวงอกฟกช้ำ ทำให้หายใจเข้าลึกได้ลำบาก',
    ],
    survivalWindowDirectTh: 'ปานกลาง–เร่งด่วน: 30 – 120 นาที (วิกฤตทันทีหากมีเลือดออกในช่องอกร่วมด้วย)',
    survivalWindowShockwaveTh: 'ไม่วิกฤตทันที: สังเกตอาการหายใจเหนื่อยภายใน 24 ชม.',
    firstAidAtlsTh: [
      'ประเมินการหายใจและฟังเสียงปอด 2 ข้าง หากมีแผลทะลุช่องอกให้ติด Vented Chest Seal',
      'ห้ามพันรัดหน้าอกแน่นเกินไปเพราะจะจำกัดการขยายตัวของปอด ให้ยาแก้ปวดและนำส่งเอกซเรย์ทรวงอก',
    ],
    accentColor: '#cbd5e1',
  },
  esophagus: {
    id: 'esophagus',
    nameTh: 'หลอดอาหาร',
    nameEn: 'Esophagus',
    regionTh: 'ลำคอและช่องอกหลัง (Posterior Mediastinum)',
    tissueResistance: 0.95,
    directTriage: 'red',
    shockwaveTriage: 'yellow',
    directPathophysiologyTh: [
      'หลอดอาหารทะลุ ทำให้อาหาร น้ำลาย และแบคทีเรียรั่วเข้าช่องกลางทรวงอก เกิดการอักเสบติดเชื้อรุนแรง (Mediastinitis & Sepsis)',
      'อยู่ชิดหลอดลมและหลอดเลือดแดงใหญ่ เสี่ยงการบาดเจ็บร่วมของทางเดินหายใจ',
    ],
    shockwavePathophysiologyTh: [
      'ผนังหลอดอาหารช้ำและบวม เสี่ยงทะลุภายหลัง (Delayed Perforation)',
    ],
    survivalWindowDirectTh: 'เร่งด่วน: 1 – 6 ชั่วโมง (เสี่ยงติดเชื้อในกระแสเลือดรุนแรงหากซ่อมช้า)',
    survivalWindowShockwaveTh: 'เฝ้าระวัง: 6 – 24 ชั่วโมง',
    firstAidAtlsTh: [
      'งดน้ำและอาหารทางปากทันที (NPO) และเฝ้าระวังทางเดินหายใจอย่างใกล้ชิด',
      'นำส่งโรงพยาบาลเพื่อให้ยาปฏิชีวนะทางหลอดเลือดดำและผ่าตัดซ่อมแซม',
    ],
    accentColor: '#e08b79',
  },
  stomach: {
    id: 'stomach',
    nameTh: 'กระเพาะอาหาร',
    nameEn: 'Stomach',
    regionTh: 'ช่องท้องส่วนบนซ้าย (LUQ)',
    tissueResistance: 0.95,
    directTriage: 'red',
    shockwaveTriage: 'yellow',
    directPathophysiologyTh: [
      'กระเพาะอาหารทะลุ (Gastric Perforation) กรด HCl และอาหารรั่วเข้าช่องท้อง เกิดเยื่อบุช่องท้องอักเสบเฉียบพลัน (Chemical Peritonitis)',
      'เลือดออกจากหลอดเลือดผนังกระเพาะและอาจอาเจียนเป็นเลือด',
    ],
    shockwavePathophysiologyTh: [
      'ผนังกระเพาะช้ำและมีเลือดออกในชั้นเยื่อเมือก (Gastric Wall Hematoma)',
    ],
    survivalWindowDirectTh: 'เร่งด่วน: 1 – 4 ชั่วโมง ก่อนเกิดภาวะช็อกติดเชื้อ/เยื่อบุช่องท้องอักเสบรุนแรง',
    survivalWindowShockwaveTh: 'เฝ้าระวัง: 2 – 12 ชั่วโมง',
    firstAidAtlsTh: [
      'ATLS: งดน้ำและอาหารทางปาก ปิดแผลหน้าท้องด้วยผ้าก๊อซสะอาดชุบน้ำเกลือ',
      'นำส่งโรงพยาบาลเพื่อใส่สาย NG Tube ให้ยาปฏิชีวนะและผ่าตัดเปิดช่องท้อง (Exploratory Laparotomy)',
    ],
    accentColor: '#d96b6b',
  },
  gallbladder: {
    id: 'gallbladder',
    nameTh: 'ถุงน้ำดีและท่อน้ำดีรวม',
    nameEn: 'Gallbladder & Common Bile Duct',
    regionTh: 'ใต้ตับกลีบขวา (RUQ)',
    tissueResistance: 0.9,
    directTriage: 'yellow',
    shockwaveTriage: 'yellow',
    directPathophysiologyTh: [
      'ถุงน้ำดีหรือท่อน้ำดีฉีกขาด ทำให้น้ำดีรั่วเข้าช่องท้อง เกิดเยื่อบุช่องท้องอักเสบจากน้ำดี (Bile Peritonitis)',
    ],
    shockwavePathophysiologyTh: [
      'ถุงน้ำดีฟกช้ำและมีเลือดออกในทางเดินน้ำดี (Hemobilia)',
    ],
    survivalWindowDirectTh: 'เร่งด่วน: 2 – 6 ชั่วโมง (มักพบร่วมกับการบาดเจ็บตับที่วิกฤตกว่า)',
    survivalWindowShockwaveTh: 'เฝ้าระวัง: 6 – 24 ชั่วโมง',
    firstAidAtlsTh: [
      'งดน้ำและอาหาร เปิดหลอดเลือดดำให้สารน้ำ และนำส่งผ่าตัดตรวจช่องท้อง',
    ],
    accentColor: '#10b981',
  },
  pancreas: {
    id: 'pancreas',
    nameTh: 'ตับอ่อน',
    nameEn: 'Pancreas',
    regionTh: 'หลังกระเพาะอาหาร (Retroperitoneal)',
    tissueResistance: 1.15,
    directTriage: 'red',
    shockwaveTriage: 'yellow',
    directPathophysiologyTh: [
      'ตับอ่อนฉีกขาด เอนไซม์ย่อยอาหารรั่วออกมาย่อยเนื้อเยื่อรอบข้าง เกิดตับอ่อนอักเสบเฉียบพลันรุนแรง (Traumatic Pancreatitis) และเลือดออกหลังเยื่อบุช่องท้อง',
    ],
    shockwavePathophysiologyTh: [
      'ท่อตับอ่อนฟกช้ำ เสี่ยงภาวะตับอ่อนอักเสบและถุงน้ำเทียมภายหลัง',
    ],
    survivalWindowDirectTh: 'เร่งด่วนมาก: 1 – 4 ชั่วโมง (อยู่ใกล้หลอดเลือดแดงใหญ่และ Portal Vein)',
    survivalWindowShockwaveTh: 'เฝ้าระวัง: 4 – 24 ชั่วโมง',
    firstAidAtlsTh: [
      'งดน้ำ/อาหาร ให้สารน้ำทางหลอดเลือดดำ และส่งต่อศัลยแพทย์อุบัติเหตุทันที',
    ],
    accentColor: '#eab354',
  },
  duodenum: {
    id: 'duodenum',
    nameTh: 'ลำไส้เล็กส่วนต้น (ดูโอดินัม)',
    nameEn: 'Duodenum',
    regionTh: 'ช่องท้องส่วนบนกลาง (Retroperitoneal)',
    tissueResistance: 0.95,
    directTriage: 'red',
    shockwaveTriage: 'yellow',
    directPathophysiologyTh: [
      'ลำไส้เล็กส่วนต้นทะลุ น้ำย่อยจากตับอ่อนและน้ำดีรั่วเข้าด้านหลังเยื่อบุช่องท้อง เกิดการติดเชื้อและเนื้อตายรุนแรง',
    ],
    shockwavePathophysiologyTh: [
      'เลือดคั่งในผนังลำไส้ส่วนต้น (Duodenal Wall Hematoma) อาจทำให้เกิดภาวะลำไส้อุดตัน',
    ],
    survivalWindowDirectTh: 'เร่งด่วน: 1 – 6 ชั่วโมง',
    survivalWindowShockwaveTh: 'เฝ้าระวัง: 6 – 24 ชั่วโมง',
    firstAidAtlsTh: [
      'งดน้ำ/อาหาร เปิดหลอดเลือดดำให้สารน้ำและยาปฏิชีวนะ เตรียมผ่าตัดซ่อมแซม',
    ],
    accentColor: '#e29e74',
  },
  smallIntestine: {
    id: 'smallIntestine',
    nameTh: 'ลำไส้เล็ก (เจจูนัมและไอเลียม)',
    nameEn: 'Small Intestine & Mesentery',
    regionTh: 'ช่องท้องส่วนกลางรอบสะดือ',
    tissueResistance: 0.85,
    directTriage: 'red',
    shockwaveTriage: 'yellow',
    directPathophysiologyTh: [
      'ลำไส้เล็กทะลุหลายรู (Multiple Enterotomies) และเยื่อแขวนลำไส้ (Mesentery) ฉีกขาด ทำให้ตกเลือดในช่องท้อง',
      'สารคัดหลั่งและแบคทีเรียรั่วเข้าช่องท้อง ก่อให้เกิดเยื่อบุช่องท้องอักเสบ (Peritonitis) และภาวะติดเชื้อในกระแสเลือด (Sepsis)',
    ],
    shockwavePathophysiologyTh: [
      'ผนังลำไส้ฟกช้ำและหลอดเลือดเยื่อแขวนลำไส้ฉีกเล็กน้อย เสี่ยงลำไส้ขาดเลือดหรือทะลุภายหลัง',
    ],
    survivalWindowDirectTh: 'เร่งด่วน: 1 – 4 ชั่วโมง (เร็วกว่านี้หากหลอดเลือด Mesenteric ฉีกขาด)',
    survivalWindowShockwaveTh: 'เฝ้าระวัง: 6 – 24 ชั่วโมง',
    firstAidAtlsTh: [
      'หากมีลำไส้โผล่ออกมานอกแผล (Evisceration) ห้ามดันกลับเข้าไป ให้คลุมด้วยผ้าก๊อซชุบน้ำเกลือสะอาดที่ชุ่มชื้น',
      'งดน้ำ/อาหาร ให้สารน้ำทางหลอดเลือดดำ และนำส่งผ่าตัดเปิดช่องท้อง',
    ],
    accentColor: '#d98878',
  },
  largeIntestine: {
    id: 'largeIntestine',
    nameTh: 'ลำไส้ใหญ่ (โคลอนและไส้ตรง)',
    nameEn: 'Large Intestine (Colon & Rectum)',
    regionTh: 'ขอบช่องท้องและอุ้งเชิงกราน',
    tissueResistance: 0.9,
    directTriage: 'red',
    shockwaveTriage: 'yellow',
    directPathophysiologyTh: [
      'ลำไส้ใหญ่ทะลุ อุจจาระและเชื้อแบคทีเรียชนิดไม่ใช้ออกซิเจนปนเปื้อนช่องท้องอย่างรุนแรง (Fecal Peritonitis)',
      'เสี่ยงภาวะช็อกจากการติดเชื้อ (Septic Shock) และเลือดออกในช่องท้องหรืออุ้งเชิงกราน',
    ],
    shockwavePathophysiologyTh: [
      'ผนังลำไส้ใหญ่ช้ำ เสี่ยงภาวะทะลุล่าช้า (Delayed Colonic Perforation)',
    ],
    survivalWindowDirectTh: 'เร่งด่วน: 1 – 6 ชั่วโมง ต้องล้างช่องท้องและให้ยาปฏิชีวนะครอบคลุมกว้างทันที',
    survivalWindowShockwaveTh: 'เฝ้าระวัง: 6 – 24 ชั่วโมง',
    firstAidAtlsTh: [
      'งดน้ำและอาหารทางปาก คลุมแผลภายนอกด้วยผ้าปลอดเชื้อ',
      'นำส่งโรงพยาบาลเพื่อรับยาปฏิชีวนะทางหลอดเลือดดำและผ่าตัดเปิดช่องท้อง',
    ],
    accentColor: '#b87066',
  },
};

export const ZONE_MEDICAL_DATA: Record<AnatomicalZoneId, ZoneMedicalSpec> = {
  head_face: {
    id: 'head_face',
    nameTh: 'ศีรษะและใบหน้า (เนื้อเยื่ออ่อน/ขากรรไกร)',
    nameEn: 'Maxillofacial & Cranial Soft Tissue',
    majorVesselsTh: 'หลอดเลือดแดง Facial / Maxillary Artery',
    boneRiskTh: 'กระดูกใบหน้า ขากรรไกร (Mandible/Maxilla) และฐานกะโหลก',
    triage: 'red',
    pathophysiologyTh: [
      'เลือดออกมากในช่องปากและลำคอ เสี่ยงการอุดกั้นทางเดินหายใจ (Airway Obstruction) และการสำลักเลือด',
      'กระดูกใบหน้าแตกหักและเสี่ยงการบาดเจ็บเนื้อสมองร่วมด้วย',
    ],
    survivalWindowTh: 'เร่งด่วนมาก: 5 – 20 นาที หากทางเดินหายใจอุดกั้น',
    firstAidAtlsTh: [
      'ATLS (A): จัดท่าให้เลือดไหลออกจากปาก (นั่งโน้มตัวไปข้างหน้าหากรู้สึกตัว) ดูดเสมหะ/เลือด และเตรียมเปิดทางเดินหายใจฉุกเฉิน',
      'กดห้ามเลือดภายนอกด้วยผ้าก๊อซสะอาดอย่างระมัดระวัง',
    ],
  },
  neck: {
    id: 'neck',
    nameTh: 'ลำคอ (Zone I–III Neck)',
    nameEn: 'Cervical Region (Carotid / Trachea)',
    majorVesselsTh: 'หลอดเลือดแดงใหญ่ Carotid Artery และหลอดเลือดดำ Internal Jugular Vein',
    boneRiskTh: 'กระดูกต้นคอ (Cervical Spine C1–C7) และหลอดลม (Trachea)',
    triage: 'red',
    pathophysiologyTh: [
      'เสี่ยงสูงมากต่อการฉีกขาดของหลอดเลือด Carotid/Jugular ทำให้เสียเลือดถึงชีวิตหรือเกิดฟองอากาศอุดตัน (Air Embolism)',
      'ก้อนเลือดในลำคอขยายตัวกดทับหลอดลมจนหายใจไม่ออก (Expanding Neck Hematoma)',
    ],
    survivalWindowTh: 'วิกฤต: 2 – 10 นาที หากโดน Carotid Artery หรือหลอดลม',
    firstAidAtlsTh: [
      'TCCC: กดห้ามเลือดโดยตรงที่แผล (Direct Pressure) หรืออัดผ้าก๊อซห้ามเลือด (Hemostatic Gauze) — ห้ามรัดรอบคอเด็ดขาด',
      'เฝ้าระวังทางเดินหายใจและตรึงกระดูกต้นคอ รีบส่งศัลยแพทย์หลอดเลือดทันที',
    ],
  },
  shoulder_left: {
    id: 'shoulder_left',
    nameTh: 'หัวไหล่และไหปลาร้าซ้าย',
    nameEn: 'Left Shoulder / Clavicular Junction',
    majorVesselsTh: 'หลอดเลือด Subclavian & Axillary Artery (Junctional Hemorrhage)',
    boneRiskTh: 'กระดูกไหปลาร้า (Clavicle), สะบัก และหัวกระดูกต้นแขน',
    triage: 'red',
    pathophysiologyTh: [
      'เลือดออกบริเวณรอยต่อแขน–ลำตัว (Junctional Hemorrhage) จากหลอดเลือด Subclavian/Axillary ซึ่งไม่สามารถใช้สายรัดห้ามเลือดทั่วไปได้',
      'กระดูกหัวไหล่/ไหปลาร้าแตกหัก และเสี่ยงเส้นประสาท Brachial Plexus ฉีกขาด',
    ],
    survivalWindowTh: 'เร่งด่วน: 10 – 30 นาที หากหลอดเลือด Axillary/Subclavian ฉีกขาด',
    firstAidAtlsTh: [
      'TCCC: ทำ Wound Packing อัดผ้าก๊อซห้ามเลือด (Combat Gauze) ลึกถึงจุดเลือดออกแล้วกดแน่นต่อเนื่องอย่างน้อย 3 นาที',
      'ดามแขนให้อยู่นิ่งและรีบนำส่งโรงพยาบาล',
    ],
  },
  shoulder_right: {
    id: 'shoulder_right',
    nameTh: 'หัวไหล่และไหปลาร้าขวา',
    nameEn: 'Right Shoulder / Clavicular Junction',
    majorVesselsTh: 'หลอดเลือด Subclavian & Axillary Artery (Junctional Hemorrhage)',
    boneRiskTh: 'กระดูกไหปลาร้า (Clavicle), สะบัก และหัวกระดูกต้นแขน',
    triage: 'red',
    pathophysiologyTh: [
      'เลือดออกบริเวณรอยต่อแขน–ลำตัว (Junctional Hemorrhage) จากหลอดเลือด Subclavian/Axillary',
      'กระดูกหัวไหล่/ไหปลาร้าแตกหัก และเสี่ยงเส้นประสาท Brachial Plexus ฉีกขาด',
    ],
    survivalWindowTh: 'เร่งด่วน: 10 – 30 นาที หากหลอดเลือด Axillary/Subclavian ฉีกขาด',
    firstAidAtlsTh: [
      'TCCC: ทำ Wound Packing อัดผ้าก๊อซห้ามเลือด (Combat Gauze) แล้วกดแน่นต่อเนื่องอย่างน้อย 3 นาที',
      'ดามแขนให้อยู่นิ่งและรีบนำส่งโรงพยาบาล',
    ],
  },
  upper_arm_left: {
    id: 'upper_arm_left',
    nameTh: 'ต้นแขนซ้าย',
    nameEn: 'Left Upper Arm (Brachial Region)',
    majorVesselsTh: 'หลอดเลือดแดง Brachial Artery',
    boneRiskTh: 'กระดูกต้นแขนหักแบบเปิด (Open Humerus Fracture) & Radial Nerve',
    triage: 'yellow',
    pathophysiologyTh: [
      'เสี่ยงหลอดเลือดแดง Brachial Artery ฉีกขาดทำให้เลือดพุ่งเป็นจังหวะและแขนขาดเลือด',
      'กระดูกต้นแขน (Humerus) แตกหักเป็นเศษคม และเสี่ยงเส้นประสาท Radial Nerve บาดเจ็บ (ข้อมือตก)',
    ],
    survivalWindowTh: 'ปานกลาง–เร่งด่วน: 15 – 45 นาที หากหลอดเลือด Brachial ขาดโดยไม่รัดห้ามเลือด',
    firstAidAtlsTh: [
      'TCCC (MARCH - M): หากเลือดแดงสดพุ่ง ให้รัดสายรัดห้ามเลือด (CAT Tourniquet) เหนือแผล 5–8 ซม. (High & Tight) พร้อมจดเวลาที่รัด',
      'ตรวจชีพจรข้อมือ (Radial Pulse) และดามแขนก่อนเคลื่อนย้าย',
    ],
  },
  upper_arm_right: {
    id: 'upper_arm_right',
    nameTh: 'ต้นแขนขวา',
    nameEn: 'Right Upper Arm (Brachial Region)',
    majorVesselsTh: 'หลอดเลือดแดง Brachial Artery',
    boneRiskTh: 'กระดูกต้นแขนหักแบบเปิด (Open Humerus Fracture) & Radial Nerve',
    triage: 'yellow',
    pathophysiologyTh: [
      'เสี่ยงหลอดเลือดแดง Brachial Artery ฉีกขาดทำให้เสียเลือดรุนแรง',
      'กระดูกต้นแขน (Humerus) แตกหักแบบเปิด และเสี่ยงเส้นประสาท Radial Nerve บาดเจ็บ',
    ],
    survivalWindowTh: 'ปานกลาง–เร่งด่วน: 15 – 45 นาที หากหลอดเลือด Brachial ขาดโดยไม่รัดห้ามเลือด',
    firstAidAtlsTh: [
      'TCCC (MARCH - M): รัดสายรัดห้ามเลือด (CAT Tourniquet) เหนือแผลทันทีหากมีเลือดออกรุนแรง และจดบันทึกเวลา',
      'ปิดแผลด้วยผ้าสะอาดและดามแขน',
    ],
  },
  forearm_left: {
    id: 'forearm_left',
    nameTh: 'แขนท่อนล่างและมือซ้าย',
    nameEn: 'Left Forearm & Hand',
    majorVesselsTh: 'หลอดเลือดแดง Radial & Ulnar Artery',
    boneRiskTh: 'กระดูก Radius / Ulna หักแบบเปิดและเส้นเอ็นฉีกขาด',
    triage: 'green',
    pathophysiologyTh: [
      'บาดแผลเนื้อเยื่ออ่อน เส้นเอ็น และกระดูกแขนท่อนล่างหักแบบเปิด (Open Radius/Ulna Fracture)',
      'อาจมีเลือดออกจากหลอดเลือด Radial หรือ Ulnar Artery และเสี่ยง Compartment Syndrome',
    ],
    survivalWindowTh: 'ไม่วิกฤตทันที (หากห้ามเลือดได้): ควรผ่าตัดทำความสะอาดแผลภายใน 6 ชม.',
    firstAidAtlsTh: [
      'กดห้ามเลือดโดยตรงด้วยผ้าพันแผลกดทับ (Pressure Dressing) หรือใช้ Tourniquet เหนือข้อศอกหากเลือดไม่หยุด',
      'ดามแขนให้อยู่ในท่าพักและยกแขนสูง',
    ],
  },
  forearm_right: {
    id: 'forearm_right',
    nameTh: 'แขนท่อนล่างและมือขวา',
    nameEn: 'Right Forearm & Hand',
    majorVesselsTh: 'หลอดเลือดแดง Radial & Ulnar Artery',
    boneRiskTh: 'กระดูก Radius / Ulna หักแบบเปิดและเส้นเอ็นฉีกขาด',
    triage: 'green',
    pathophysiologyTh: [
      'บาดแผลเนื้อเยื่ออ่อน เส้นเอ็น และกระดูกแขนท่อนล่างหักแบบเปิด',
      'เสี่ยงเลือดออกจากหลอดเลือด Radial/Ulnar Artery และ Compartment Syndrome',
    ],
    survivalWindowTh: 'ไม่วิกฤตทันที (หากห้ามเลือดได้): ควรผ่าตัดทำความสะอาดแผลภายใน 6 ชม.',
    firstAidAtlsTh: [
      'กดห้ามเลือดด้วย Pressure Dressing (ใช้ Tourniquet หากเลือดแดงสดพุ่งไม่หยุด) และดามแขน',
    ],
  },
  thorax_wall: {
    id: 'thorax_wall',
    nameTh: 'ผนังทรวงอก (เนื้อเยื่ออ่อน)',
    nameEn: 'Thoracic Wall Soft Tissue',
    majorVesselsTh: 'หลอดเลือด Intercostal / Internal Mammary Artery',
    boneRiskTh: 'กล้ามเนื้อผนังทรวงอกและกระดูกซี่โครง',
    triage: 'yellow',
    pathophysiologyTh: [
      'บาดแผลทะลุเนื้อเยื่อผนังทรวงอกเฉียดโพรงอก (Tangential Chest Wall Wound) เสี่ยงเลือดออกจากหลอดเลือดระหว่างซี่โครง',
      'ต้องระวังลมรั่วเข้าช่องเยื่อหุ้มปอดแบบแฝง (Occult Pneumothorax)',
    ],
    survivalWindowTh: 'ปานกลาง: 1 – 3 ชั่วโมง เฝ้าระวังอาการหายใจเหนื่อย',
    firstAidAtlsTh: [
      'ปิดแผลด้วย Vented Chest Seal เพื่อความปลอดภัย ฟังเสียงปอด 2 ข้าง และส่งเอกซเรย์ทรวงอก',
    ],
  },
  abdomen_wall: {
    id: 'abdomen_wall',
    nameTh: 'ผนังหน้าท้องและเอว (เนื้อเยื่ออ่อน)',
    nameEn: 'Abdominal Wall / Flank Soft Tissue',
    majorVesselsTh: 'หลอดเลือด Inferior Epigastric Vessels',
    boneRiskTh: 'กล้ามเนื้อหน้าท้อง (Rectus / Obliques)',
    triage: 'yellow',
    pathophysiologyTh: [
      'บาดแผลผนังหน้าท้องเฉียดช่องท้อง (Tangential Abdominal Wound) เสี่ยงเลือดออกใต้กล้ามเนื้อและคลื่นกระแทกส่งถึงลำไส้ภายใน',
    ],
    survivalWindowTh: 'ปานกลาง: 1 – 4 ชั่วโมง ต้องตรวจอัลตราซาวด์ FAST ยืนยันว่าไม่ทะลุเยื่อบุช่องท้อง',
    firstAidAtlsTh: [
      'ห้ามล้วงตรวจแผลด้วยนิ้ว ให้ปิดแผลด้วยผ้าสะอาดและนำส่งโรงพยาบาลประเมินด้วย FAST/CT',
    ],
  },
  pelvis_hip: {
    id: 'pelvis_hip',
    nameTh: 'อุ้งเชิงกรานและสะโพก',
    nameEn: 'Pelvis & Hip Region',
    majorVesselsTh: 'หลอดเลือด Iliac Artery/Vein & Pelvic Venous Plexus',
    boneRiskTh: 'กระดูกเชิงกรานหัก (Pelvic Ring Fracture) และกระเพาะปัสสาวะ',
    triage: 'red',
    pathophysiologyTh: [
      'เลือดออกมหาศาลในอุ้งเชิงกราน (Pelvic Hemorrhage) สามารถสะสมเลือดได้ถึง 2–3 ลิตรจนช็อก (Hypovolemic Shock)',
      'เสี่ยงกระดูกเชิงกรานแตกร้าว, กระเพาะปัสสาวะ หรือลำไส้ตรงฉีกขาดร่วมด้วย',
    ],
    survivalWindowTh: 'วิกฤต: 10 – 40 นาที หากโดนหลอดเลือด Iliac หรือกระดูกเชิงกรานแตกไม่เสถียร',
    firstAidAtlsTh: [
      'ATLS / TCCC: รัดสายรัดตรึงอุ้งเชิงกราน (Pelvic Binder) ระดับปุ่มกระดูกต้นขา (Greater Trochanters) เพื่อลดพื้นที่เลือดออก',
      'ให้สารน้ำ/เลือดทดแทน และรีบนำส่งศูนย์อุบัติเหตุ',
    ],
  },
  thigh_left: {
    id: 'thigh_left',
    nameTh: 'ต้นขาซ้าย',
    nameEn: 'Left Thigh (Femoral Region)',
    majorVesselsTh: 'หลอดเลือดแดงใหญ่ Femoral Artery & Vein',
    boneRiskTh: 'กระดูกต้นขาหักแบบเปิด (Open Femur Fracture)',
    triage: 'red',
    pathophysiologyTh: [
      'ความเสี่ยงสูงสุด: หลอดเลือดแดงใหญ่ Femoral Artery ฉีกขาด ทำให้เสียเลือดถึงชีวิตได้ภายในไม่กี่นาที (Exsanguinating Extremity Hemorrhage)',
      'กระดูกต้นขา (Femur) แตกหักทำให้เสียเลือดในกล้ามเนื้ออีก 1–1.5 ลิตร และเสี่ยง Fat Embolism',
    ],
    survivalWindowTh: 'วิกฤต: 3 – 10 นาที หากหลอดเลือด Femoral Artery ขาดโดยไม่รัดห้ามเลือด',
    firstAidAtlsTh: [
      'TCCC (MARCH - M): รัดสายรัดห้ามเลือด (CAT Tourniquet) บริเวณโคนต้นขาให้แน่นที่สุดจนเลือดหยุดทันทีและจดเวลา',
      'หากแผลสูงใกล้ขาหนีบให้ทำ Wound Packing ด้วย Hemostatic Gauze แล้วกดแน่นต่อเนื่อง',
      'ดามขา (Traction Splint หากไม่มีข้อห้าม) และนำส่งห้องผ่าตัดหลอดเลือด',
    ],
  },
  thigh_right: {
    id: 'thigh_right',
    nameTh: 'ต้นขาขวา',
    nameEn: 'Right Thigh (Femoral Region)',
    majorVesselsTh: 'หลอดเลือดแดงใหญ่ Femoral Artery & Vein',
    boneRiskTh: 'กระดูกต้นขาหักแบบเปิด (Open Femur Fracture)',
    triage: 'red',
    pathophysiologyTh: [
      'ความเสี่ยงสูงสุด: หลอดเลือดแดงใหญ่ Femoral Artery ฉีกขาด ทำให้ช็อกจากการเสียเลือดเฉียบพลัน',
      'กระดูกต้นขา (Femur) แตกหักแบบเปิด เสียเลือดในกล้ามเนื้อต้นขาปริมาณมาก',
    ],
    survivalWindowTh: 'วิกฤต: 3 – 10 นาที หากหลอดเลือด Femoral Artery ขาดโดยไม่รัดห้ามเลือด',
    firstAidAtlsTh: [
      'TCCC (MARCH - M): รัดสายรัดห้ามเลือด (CAT Tourniquet) เหนือแผลทันทีจนเลือดหยุด พร้อมจดบันทึกเวลา',
      'ดามขาและนำส่งโรงพยาบาลทันที',
    ],
  },
  lower_leg_left: {
    id: 'lower_leg_left',
    nameTh: 'ขาช่วงล่างและข้อเท้าซ้าย',
    nameEn: 'Left Lower Leg (Tibia/Fibula)',
    majorVesselsTh: 'หลอดเลือด Popliteal / Anterior & Posterior Tibial Artery',
    boneRiskTh: 'กระดูกหน้าแข้ง (Tibia/Fibula) หักแบบเปิด',
    triage: 'yellow',
    pathophysiologyTh: [
      'กระดูกหน้าแข้ง (Tibia/Fibula) แตกหักแบบเปิด เสี่ยงติดเชื้อในกระดูกและ Compartment Syndrome จากความดันในช่องกล้ามเนื้อสูง',
      'หากโดนบริเวณข้อพับเข่า (Popliteal Artery) เสี่ยงสูญเสียขาหากไม่ได้รับการซ่อมหลอดเลือดภายใน 6 ชั่วโมง',
    ],
    survivalWindowTh: 'ปานกลาง (เร่งด่วนมากหากโดน Popliteal Artery): 30 – 120 นาที',
    firstAidAtlsTh: [
      'กดห้ามเลือดด้วย Pressure Dressing หรือรัด Tourniquet เหนือเข่าหากเลือดแดงพุ่งไม่หยุด',
      'ตรวจชีพจรหลังเท้า (Dorsalis Pedis) และดามขาก่อนเคลื่อนย้าย',
    ],
  },
  lower_leg_right: {
    id: 'lower_leg_right',
    nameTh: 'ขาช่วงล่างและข้อเท้าขวา',
    nameEn: 'Right Lower Leg (Tibia/Fibula)',
    majorVesselsTh: 'หลอดเลือด Popliteal / Anterior & Posterior Tibial Artery',
    boneRiskTh: 'กระดูกหน้าแข้ง (Tibia/Fibula) หักแบบเปิด',
    triage: 'yellow',
    pathophysiologyTh: [
      'กระดูกหน้าแข้ง (Tibia/Fibula) แตกหักแบบเปิด เสี่ยง Compartment Syndrome และการบาดเจ็บหลอดเลือด Tibial/Popliteal',
    ],
    survivalWindowTh: 'ปานกลาง (เร่งด่วนมากหากโดน Popliteal Artery): 30 – 120 นาที',
    firstAidAtlsTh: [
      'กดห้ามเลือดด้วย Pressure Dressing หรือรัด Tourniquet หากเลือดไม่หยุด และดามขา',
    ],
  },
};

/**
 * Classifies any hit world coordinate on the ground-normalized character (~1.62m tall)
 * into a medically meaningful anatomical region.
 * Remember Babylon LH convention: +X = anatomical RIGHT, -X = anatomical LEFT, +Y = UP.
 */
export function classifyBodyZone(point: Vec3Config): AnatomicalZoneId {
  const { x, y } = point;
  const absX = Math.abs(x);
  const isAnatomicalRight = x >= 0;

  if (y >= 1.38) return 'head_face';
  if (y >= 1.32 && absX <= 0.085) return 'neck';

  // Arms & Shoulders (character stands in A/T-pose with shoulders around y=1.31, |x| ~ 0.11..0.58)
  if (y >= 1.24 && absX > 0.105) {
    if (absX <= 0.18) return isAnatomicalRight ? 'shoulder_right' : 'shoulder_left';
    if (absX <= 0.34) return isAnatomicalRight ? 'upper_arm_right' : 'upper_arm_left';
    return isAnatomicalRight ? 'forearm_right' : 'forearm_left';
  }
  if (y >= 0.96 && absX > 0.145) {
    if (absX <= 0.33) return isAnatomicalRight ? 'upper_arm_right' : 'upper_arm_left';
    return isAnatomicalRight ? 'forearm_right' : 'forearm_left';
  }

  // Thorax & Abdomen soft wall
  if (y >= 1.15) return 'thorax_wall';
  if (y >= 0.94) return 'abdomen_wall';
  if (y >= 0.80) return 'pelvis_hip';

  // Thighs (hips ~0.91 down to knee ~0.48)
  if (y >= 0.48) {
    return isAnatomicalRight ? 'thigh_right' : 'thigh_left';
  }

  // Lower legs & feet
  return isAnatomicalRight ? 'lower_leg_right' : 'lower_leg_left';
}

export function analyzeForensicDistance(
  distanceMeters: number,
  weapon: WeaponSpec
): ForensicDistanceAssessment {
  if (distanceMeters <= 1.5) {
    const isContact = distanceMeters <= 1.05;
    return {
      rangeClassTh: isContact
        ? 'ระยะประชิดมาก (Near-Contact / Close Range ≤ 1m)'
        : 'ระยะประชิด (Close Range ≤ 1.5m)',
      entryWoundCharacteristicsTh:
        weapon.category === 'shotgun'
          ? 'พบเขม่าดินปืน (Soot), รอยไหม้รอบปากแผล (Singing), หมอนกระสุน (Wadding) อาจฝังในแผล และกลุ่มลูกปรายรวมตัวเป็นก้อนเดียวทำลายเนื้อเยื่อรุนแรง'
          : 'พบเขม่าดินปืน (Soot/Smudging), รอยไหม้ความร้อนรอบขอบแผล (Thermal Singing) และจุดดินปืนฝังใต้ผิวหนัง (Dense Powder Stippling) รอบปากแผลเข้า',
      hasSootOrBurns: true,
    };
  }
  if (distanceMeters <= 4.0) {
    return {
      rangeClassTh: 'ระยะปานกลาง (Intermediate Range 1.5–4m)',
      entryWoundCharacteristicsTh:
        weapon.category === 'shotgun'
          ? 'ไม่พบเขม่าดำ แต่พบจุดรอยสักดินปืน (Powder Tattooing) และกลุ่มลูกปรายเริ่มกระจายเป็นรูปกลีบดอกไม้ (Scalloped Margin / Satellite Pellets)'
          : 'ไม่พบเขม่าดินปืนเกาะผิว แต่พบจุดรอยสักดินปืน (Powder Tattooing / Stippling) กระจายรอบวงถลอกปากแผล (Abrasion Collar)',
      hasSootOrBurns: false,
    };
  }
  return {
    rangeClassTh: 'ระยะไกล (Distant / Indeterminate Range > 4m)',
    entryWoundCharacteristicsTh:
      weapon.category === 'shotgun'
        ? 'ไม่พบเขม่าหรือรอยสักดินปืน ลูกปรายกระจายแยกเป็นหลายรูแผลอิสระ (Multiple Independent Pellet Entry Wounds) พร้อมวงถลอก (Abrasion Collar)'
        : 'ไม่พบเขม่าหรือรอยสักดินปืน พบเพียงวงถลอกรอบปากแผล (Abrasion Collar) และคราบเช็ดหัวกระสุน (Bullet Wipe)',
    hasSootOrBurns: false,
  };
}

const TRIAGE_PRIORITY: Record<TriageLevel, number> = {
  green: 1,
  yellow: 2,
  red: 3,
  black: 4,
};

export const TRIAGE_LABELS_TH: Record<TriageLevel, string> = {
  green: 'สีเขียว (Minor) — บาดเจ็บเล็กน้อย/ไม่วิกฤตทันที',
  yellow: 'สีเหลือง (Delayed) — บาดเจ็บปานกลาง ต้องรักษาเร่งด่วน',
  red: 'สีแดง (Immediate) — วิกฤตถึงชีวิต ต้องกู้ชีพ/ผ่าตัดทันที',
  black: 'สีดำ (Expectant / Fatal) — บาดเจ็บอวัยวะสำคัญระดับวิกฤตสูงสุด',
};

function pushUnique(target: string[], items: string[]): void {
  for (const item of items) {
    if (!target.includes(item)) {
      target.push(item);
    }
  }
}

export function buildShotReport(
  shotNumber: number,
  weapon: WeaponSpec,
  ballistics: DistanceBallistics,
  projectiles: ProjectileResult[]
): ShotReport {
  const forensic = analyzeForensicDistance(ballistics.distanceMeters, weapon);

  const directSet = new Set<OrganId>();
  const shockwaveSet = new Set<OrganId>();
  const zoneSet = new Set<AnatomicalZoneId>();
  const meshNameSet = new Set<string>();

  let pelletsHitCount = 0;
  let throughAndThroughCount = 0;
  let retainedCount = 0;
  let primaryHitWorldPos: Vec3Config | null = null;

  for (const proj of projectiles) {
    if (!proj.hitCharacter) continue;
    pelletsHitCount++;
    if (!primaryHitWorldPos && proj.entryPoint) {
      primaryHitWorldPos = proj.entryPoint;
    }
    if (proj.isThroughAndThrough) throughAndThroughCount++;
    if (proj.isRetained) retainedCount++;
    for (const mn of proj.hitMeshNames) meshNameSet.add(mn);

    for (const oh of proj.organHits) {
      if (oh.hitType === 'direct') {
        directSet.add(oh.organId);
      } else {
        shockwaveSet.add(oh.organId);
      }
    }
    if (proj.fallbackZone) {
      zoneSet.add(proj.fallbackZone);
    }
  }

  // If an organ was hit directly by one pellet/shot, don't duplicate it under shockwave
  for (const d of directSet) {
    shockwaveSet.delete(d);
  }

  const directOrgans = Array.from(directSet);
  const shockwaveOrgans = Array.from(shockwaveSet);
  const zonesHit = Array.from(zoneSet);

  const triageState: { level: TriageLevel; windowText: string } = {
    level: 'green',
    windowText: 'ไม่วิกฤตทันที — เฝ้าระวังและทำแผลมาตรฐาน',
  };
  const pathophysiologyTh: string[] = [];
  const firstAidAtlsTh: string[] = [];

  const updateTriage = (candidate: TriageLevel, windowText: string) => {
    if (TRIAGE_PRIORITY[candidate] > TRIAGE_PRIORITY[triageState.level]) {
      triageState.level = candidate;
      triageState.windowText = windowText;
    }
  };

  for (const id of directOrgans) {
    const spec = ORGAN_MEDICAL_DATA[id];
    updateTriage(spec.directTriage, spec.survivalWindowDirectTh);
    pushUnique(pathophysiologyTh, spec.directPathophysiologyTh);
    pushUnique(firstAidAtlsTh, spec.firstAidAtlsTh);
  }

  for (const id of shockwaveOrgans) {
    const spec = ORGAN_MEDICAL_DATA[id];
    updateTriage(spec.shockwaveTriage, spec.survivalWindowShockwaveTh);
    pushUnique(pathophysiologyTh, spec.shockwavePathophysiologyTh);
    pushUnique(firstAidAtlsTh, spec.firstAidAtlsTh);
  }

  for (const z of zonesHit) {
    const spec = ZONE_MEDICAL_DATA[z];
    updateTriage(spec.triage, spec.survivalWindowTh);
    pushUnique(pathophysiologyTh, spec.pathophysiologyTh);
    pushUnique(firstAidAtlsTh, spec.firstAidAtlsTh);
  }

  // Multi-pellet / multi-organ escalation
  if (directOrgans.length >= 3 && triageState.level === 'red') {
    triageState.windowText = 'วิกฤตสูงสุด (Multi-Organ Polytrauma): 5 – 15 นาที เสี่ยงภาวะช็อกเสียเลือดหลายระบบพร้อมกัน';
  }

  const worstTriage = triageState.level;
  const survivalWindowTh = triageState.windowText;

  if (weapon.highVelocityYaw && (directOrgans.length > 0 || shockwaveOrgans.length > 0)) {
    pushUnique(pathophysiologyTh, [
      `กระสุนความเร็วสูง (${weapon.caliber}) สร้างโพรงแรงอัดชั่วคราวรัศมี ~${ballistics.effectiveTempCavityCm} ซม. ทำลายเนื้อเยื่อรอบแนวกระสุนกว้างกว่าขนาดหัวกระสุนหลายเท่า`,
    ]);
  }

  if (retainedCount > 0 && throughAndThroughCount === 0) {
    pushUnique(firstAidAtlsTh, [
      'หมายเหตุทางนิติเวช/ผ่าตัด: พบหัวกระสุนฝังค้างในร่างกาย (Retained Bullet) ห้ามคีบออกด้วยอุปกรณ์โลหะที่ทำให้เกิดรอยขูดขีด เพื่อรักษาหลักฐานร่องเกลียวลำกล้อง (Striations)',
    ]);
  }

  return {
    shotNumber,
    timestampIso: new Date().toISOString(),
    weapon,
    ballistics,
    forensic,
    projectiles,
    pelletsHitCount,
    throughAndThroughCount,
    retainedCount,
    directOrgans,
    shockwaveOrgans,
    zonesHit,
    pathophysiologyTh,
    triageLevel: worstTriage,
    triageLabelTh: TRIAGE_LABELS_TH[worstTriage],
    survivalWindowTh,
    firstAidAtlsTh,
    hitMeshNames: Array.from(meshNameSet),
    primaryHitWorldPos,
  };
}
