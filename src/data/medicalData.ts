import type {
  AnatomicalZoneId,
  DistanceBallistics,
  ForensicDistanceAssessment,
  OrganId,
  OrganMedicalSpec,
  OrganPathStep,
  ProjectileResult,
  SensationSymptomsSpec,
  ShotReport,
  ShotSensationEntry,
  TriageLevel,
  Vec3Config,
  WeaponSpec,
  ZoneMedicalSpec,
} from '../types';

const RAW_ORGAN_MEDICAL_DATA: Record<OrganId, Omit<OrganMedicalSpec, 'sensation'>> = {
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

const RAW_ZONE_MEDICAL_DATA: Record<AnatomicalZoneId, Omit<ZoneMedicalSpec, 'sensation'>> = {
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

const ORGAN_SENSATION_DATA: Record<OrganId, SensationSymptomsSpec> = {
  brain: {
    immediateTh:
      'ส่วนใหญ่สูญเสียสติทันที (Instant Loss of Consciousness) หรือรู้สึกเหมือนศีรษะถูกกระแทกอย่างรุนแรงจนมืดดับ สับสน ไม่สามารถควบคุมร่างกายได้ (บางรายอาจไม่ทันรับรู้ความเจ็บปวด)',
    subsequentTh:
      'หากยังรู้สึกตัว จะมีอาการปวดศีรษะรุนแรงระดับสูงสุด คลื่นไส้อาเจียนพุ่ง ตามัว ชัก เกร็ง แขนขาอ่อนแรงครึ่งซีก หายใจผิดปกติ และซึมลงจนหมดสติอย่างรวดเร็ว',
    physiologicalWhyTh:
      'เนื้อสมองเองไม่มีตัวรับความเจ็บปวด (No Nociceptors) แต่หนังศีรษะ เยื่อหุ้มกะโหลก และเยื่อหุ้มสมอง (Meninges) มีปลายประสาทหนาแน่น เมื่อคลื่นแรงดันและเลือดออกในกะโหลกปิดพุ่งสูงจะกดทับก้านสมองและศูนย์รู้สึกตัวทันที',
  },
  heart: {
    immediateTh:
      'รู้สึกเหมือนถูกของแข็งกระแทกอย่างแรงกลางหน้าอก (Blunt Impact) จุกแน่นและแสบร้อนลึกๆ ช่วงวินาทีแรกอาจยังไม่เจ็บแหลมมากเพราะอะดรีนาลีนพุ่งสูง',
    subsequentTh:
      'หน้ามืด วิงเวียน เหมือนจะเป็นลม ตัวเย็นเฉียบ เหงื่อกาฬแตก ใจสั่น กระสับกระส่ายอย่างรุนแรง รู้สึกเหมือนขาดอากาศ (Air Hunger) และหมดสติภายในไม่กี่สิบวินาทีถึงไม่กี่นาที',
    physiologicalWhyTh:
      'เลือดที่คั่งในถุงหุ้มหัวใจ (Cardiac Tamponade) หรือไหลออกจากห้องหัวใจทำให้ปริมาณเลือดไปเลี้ยงสมองตกฮวบทันที (Cerebral Hypoperfusion) กระตุ้นระบบประสาทซิมพาเทติกสูงสุดก่อนสมองขาดออกซิเจน',
  },
  lungs: {
    immediateTh:
      'รู้สึกจุกเสียดและเจ็บแปลบแหลมคมที่หน้าอกทุกครั้งที่พยายามสูดลมหายใจ เหมือนถูกแทงด้วยเหล็กร้อน หายใจไม่เต็มปอดทันที',
    subsequentTh:
      'หอบเหนื่อยรุนแรง รู้สึกอึดอัดเหมือนจมน้ำหรือมีของหนักทับหน้าอก อาจไอเป็นฟองเลือดสด แผลมีเสียงฟู่ดูดลมเข้าออก ริมฝีปากเริ่มเขียว หน้ามืดและกระวนกระวาย',
    physiologicalWhyTh:
      'เนื้อปอดเองไม่มีปลายประสาทรับเจ็บแบบแหลมคม แต่เยื่อหุ้มปอดชั้นนอก (Parietal Pleura) ไวต่อความเจ็บปวดแบบ Somatic มาก เมื่อลม/เลือดแทรกเข้าช่องเยื่อหุ้มปอด ปอดจะแฟบจนระดับออกซิเจนในเลือดตกและ CO₂ คั่งกระตุ้นศูนย์หายใจให้หอบอย่างรุนแรง',
  },
  aorta: {
    immediateTh:
      'รู้สึกเหมือนถูกกระชากหรือฉีกขาดลึกๆ กลางอกหรือกลางท้องร้าวทะลุไปถึงกลางหลัง ร่วมกับอาการจุกแน่นฉับพลัน',
    subsequentTh:
      'วิงเวียนหูอื้อ ตาพร่ามืด ตัวเย็นซีด เหงื่อแตกท่วมตัว หมดแรงทรุดลงทันที กระหายน้ำและหมดสติอย่างรวดเร็วมาก',
    physiologicalWhyTh:
      'หลอดเลือดแดงใหญ่มีแรงดันโลหิตสูงที่สุดในร่างกาย เมื่อฉีกขาดความดันเลือดจะดิ่งลงอย่างเฉียบพลันจนอวัยวะและสมองขาดเลือดทันที ผนังหลอดเลือดที่ฉีกยังกระตุ้นปลายประสาทซิมพาเทติกรอบเอออร์ตาทำให้ปวดร้าวทะลุหลัง',
  },
  esophagus: {
    immediateTh:
      'รู้สึกเจ็บแสบลึกๆ หลังกระดูกอกหรือช่วงลำคอ กลืนน้ำลายลำบากและจุกแน่นกลางอก',
    subsequentTh:
      'ปวดแน่นกลางอกมากขึ้นเรื่อยๆ โดยเฉพาะตอนกลืนหรือหายใจเข้าลึก มีอาการคลื่นไส้ อาเจียนปนเลือด และต่อมาอาจมีไข้หนาวสั่น ใจเต้นเร็ว',
    physiologicalWhyTh:
      'หลอดอาหารรับความรู้สึกผ่านเส้นประสาท Visceral (Vagus & Sympathetic) ทำให้เกิดอาการปวดตื้อแสบร้อนลึกกลางอก เมื่อน้ำลายและเชื้อโรครั่วเข้าช่องกลางทรวงอกจะกระตุ้นการอักเสบของเยื่อบุรอบหัวใจและปอด',
  },
  stomach: {
    immediateTh:
      'รู้สึกเหมือนถูกต่อยเข้าลิ้นปี่อย่างแรง จุกจนตัวงอ แสบร้อนบริเวณช่องท้องส่วนบนซ้าย (ช่วง 10–30 วินาทีแรกบางรายรู้สึกแค่จุกตื้อจากอะดรีนาลีนก่อนจะเริ่มแสบจัด)',
    subsequentTh:
      'ปวดแสบปวดร้อนในท้องรุนแรงขึ้นอย่างรวดเร็วเหมือนโดนไฟลวก คลื่นไส้ อาเจียน (อาจปนเลือด) หน้าท้องแข็งเกร็งเป็นกระดาน ขยับตัวหรือไอเพียงนิดเดียวจะเจ็บสะท้าน',
    physiologicalWhyTh:
      'กรดไฮโดรคลอริก (HCl pH ~1.5–2) และน้ำย่อยที่รั่วจากกระเพาะจะกัดกร่อนเยื่อบุช่องท้องชั้นนอก (Parietal Peritoneum) ที่มีปลายประสาท Somatic หนาแน่น ทำให้เกิด Chemical Peritonitis และกล้ามเนื้อหน้าท้องหดเกร็งอัตโนมัติ (Guarding / Rigidity)',
  },
  liver: {
    immediateTh:
      'รู้สึกกระแทกหนักๆ จุกแน่นใต้ชายโครงขวา ลมหายใจสะดุด ช่วงแรกมักเป็นอาการปวดตื้อหนักๆ มากกว่าเจ็บแหลม',
    subsequentTh:
      'ปวดตื้อแน่นใต้ชายโครงขวาเพิ่มขึ้นและอาจปวดร้าวขึ้นไปที่หัวไหล่ขวา ท้องเริ่มอืดตึง ตัวเย็นซีด เหงื่อแตก วิงเวียน หน้ามืด อ่อนแรงจากภาวะเสียเลือดในช่องท้อง',
    physiologicalWhyTh:
      'เนื้อตับด้านในแทบไม่มีปลายประสาทรับเจ็บ แต่เปลือกหุ้มตับ (Glisson’s Capsule) ไวต่อแรงตึงยืดและฉีกขาด เลือดที่คั่งใต้กะบังลมด้านขวายังระคายเคืองเส้นประสาท Phrenic Nerve (C3–C5) ส่งความปวดร้าวไปหัวไหล่ขวา',
  },
  gallbladder: {
    immediateTh:
      'รู้สึกจุกเสียดและปวดบิดใต้ชายโครงขวา คล้ายถูกแทงลึกๆ ในช่องท้องส่วนบน',
    subsequentTh:
      'ปวดแสบและปวดเกร็งกระจายทั่วท้องส่วนบนขวา คลื่นไส้ อาเจียน ท้องแข็งตึงเมื่อกด',
    physiologicalWhyTh:
      'น้ำดีที่มีเกลือน้ำดีเข้มข้นเมื่อรั่วออกนอกถุงน้ำดีจะระคายเคืองเยื่อบุช่องท้องอย่างแรง ก่อให้เกิดเยื่อบุช่องท้องอักเสบจากน้ำดี (Bile Peritonitis)',
  },
  spleen: {
    immediateTh:
      'รู้สึกถูกกระแทกจุกแน่นใต้ชายโครงซ้าย ช่วงวินาทีแรกอาจยังพอขยับตัวได้เนื่องจากอะดรีนาลีนหลั่งสูงและเนื้อเยื่อม้ามรับเจ็บแบบ Visceral ตื้อๆ',
    subsequentTh:
      'เริ่มปวดตื้อแน่นท้องส่วนบนซ้ายและมีอาการ "ปวดร้าวไปที่หัวไหล่ซ้าย (Kehr’s Sign)" โดยเฉพาะเวลานอนราบ ร่วมกับหน้ามืด ตาลาย ใจเต้นเร็ว ตัวเย็นเหงื่อแตกจากภาวะช็อกเสียเลือด',
    physiologicalWhyTh:
      'เลือดที่ไหลออกจากม้ามสะสมใต้กะบังลมซ้ายไประคายเคืองเส้นประสาท Phrenic Nerve (รากประสาท C3–C5) ซึ่งใช้เส้นทางประสาทร่วมกับผิวหนังหัวไหล่ซ้าย สมองจึงแปลผลเป็นอาการปวดร้าวที่ไหล่ซ้าย (Referred Pain)',
  },
  pancreas: {
    immediateTh:
      'รู้สึกจุกลึกลงไปกลางช่องท้องส่วนบนเหมือนถูกอัดทะลุเข้าด้านหลัง',
    subsequentTh:
      'ปวดบิดและปวดแสบลึกกลางลิ้นปี่ร้าวทะลุไปกลางหลังอย่างรุนแรง คลื่นไส้อาเจียนไม่หยุด เหงื่อแตกและอ่อนแรงจากภาวะช็อก',
    physiologicalWhyTh:
      'ตับอ่อนวางอยู่หลังเยื่อบุช่องท้อง (Retroperitoneal) ชิดปมประสาท Celiac Plexus เมื่อเอนไซม์ย่อยอาหารรั่วออกมาย่อยเนื้อเยื่อรอบข้างจะกระตุ้นปมประสาทนี้โดยตรงทำให้ปวดร้าวทะลุหลังรุนแรง',
  },
  duodenum: {
    immediateTh:
      'รู้สึกจุกแน่นกลางช่องท้องส่วนบนและแสบร้อนลึกๆ',
    subsequentTh:
      'ปวดลึกกลางท้องร้าวไปหลัง คลื่นไส้อาเจียน หน้าท้องเกร็งแข็งและเจ็บมากเมื่อขยับตัว',
    physiologicalWhyTh:
      'น้ำย่อยตับอ่อนและน้ำดีที่มีฤทธิ์กัดกร่อนสูงรั่วเข้าช่องหลังเยื่อบุช่องท้อง กระตุ้นปลายประสาท Somatic และ Visceral อย่างรุนแรง',
  },
  smallIntestine: {
    immediateTh:
      'รู้สึกเหมือนถูกตีหรือแสบวาบกลางหน้าท้อง รอบสะดือ ช่วง 10–30 วินาทีแรกบางรายอาจยังไม่รู้สึกเจ็บสุดขีดเพราะอะดรีนาลีน (Stress-Induced Analgesia) และผนังลำไส้ไวต่อแรงบิดมากกว่าแรงตัด',
    subsequentTh:
      'ปวดบิดเป็นพักๆ และปวดแสบทั่วช่องท้องมากขึ้นเรื่อยๆ หน้าท้องแข็งเกร็งเป็นกระดาน คลื่นไส้อาเจียน ใจเต้นเร็ว หน้ามืดหากหลอดเลือดเยื่อแขวนลำไส้ฉีกขาด',
    physiologicalWhyTh:
      'ผนังลำไส้เล็กมีปลายประสาทแบบ Visceral pain ที่รับความเจ็บแบบปวดบิดตื้อๆ (Cramping) แต่เมื่อน้ำย่อยและเลือดรั่วสัมผัสเยื่อบุช่องท้องชั้นนอก (Parietal Peritoneum) ความเจ็บจะเปลี่ยนเป็นปวดแหลมรุนแรงทั่วท้อง',
  },
  largeIntestine: {
    immediateTh:
      'รู้สึกจุกแน่น แสบร้อนบริเวณท้องน้อยหรือสีข้าง ร่วมกับแรงกระแทกที่ทำให้กล้ามเนื้อหน้าท้องหดเกร็ง',
    subsequentTh:
      'ปวดบิดลึกทั่วช่องท้องและท้องน้อย ปวดเบ่ง คลื่นไส้ หน้าท้องแข็งตึง ต่อมาจะเริ่มมีไข้หนาวสั่น ใจเต้นเร็ว อ่อนแรงจากการติดเชื้อในช่องท้อง',
    physiologicalWhyTh:
      'ของเสียและแบคทีเรียจากลำไส้ใหญ่ที่รั่วเข้าช่องท้องจะกระตุ้นการอักเสบเฉียบพลันของเยื่อบุช่องท้อง (Fecal Peritonitis) และกระตุ้นปลายประสาท Somatic รอบผนังช่องท้อง',
  },
  kidneys: {
    immediateTh:
      'รู้สึกจุกเสียดลึกบริเวณบั้นเอวหรือสีข้างด้านหลัง เหมือนถูกเตะเข้าเอวอย่างแรง',
    subsequentTh:
      'ปวดหน่วงบีบคั้นลึกที่สีข้างร้าวลงมาที่ท้องน้อยหรือขาหนีบ คลื่นไส้ ปัสสาวะเป็นเลือดสด และหากเสียเลือดหลังช่องท้องมากจะหน้ามืดตัวเย็นเหงื่อแตก',
    physiologicalWhyTh:
      'เลือดและปัสสาวะที่คั่งใต้เปลือกหุ้มไต (Renal Capsule) และช่องหลังเยื่อบุช่องท้องทำให้เกิดแรงดันยืดตึงสูง กระตุ้นเส้นประสาท Renal Plexus (T10–L1) ส่งความปวดร้าวลงขาหนีบ',
  },
  spine: {
    immediateTh:
      'รู้สึกเหมือนถูกไฟช็อตแรงสูงแล่นแปลบตลอดแนวสันหลังหรือลงแขนขา ตามด้วยอาการ "ขาอ่อนแรงล้มพับทันที" และสูญเสียความรู้สึกต่ำกว่าระดับที่ถูกยิง',
    subsequentTh:
      'ขยับขา (หรือแขนขาหากโดนช่วงอกบน/คอ) ไม่ได้เลย รู้สึกชาไร้ความรู้สึกหรือปวดแสบปวดร้อนบริเวณรอยต่อเหนือจุดบาดเจ็บ หายใจลำบากหากโดนระดับสูง และหน้ามืดจากความดันตก',
    physiologicalWhyTh:
      'การตัดขาดหรือแรงกระแทกต่อไขสันหลังหยุดการส่งสัญญาณประสาทสั่งการ (Motor) และรับความรู้สึก (Sensory) ทันที (Spinal Shock) พร้อมตัดวงจรประสาทซิมพาเทติกทำให้หลอดเลือดขยายตัวจนเกิด Neurogenic Shock',
  },
  ribcage: {
    immediateTh:
      'เจ็บแปลบแหลมคมทันทีตรงจุดที่ถูกยิง (Sharp Localized Pain) เหมือนถูกทุบด้วยเหล็กแข็ง รู้สึกเหมือนกระดูกร้าวหรือขยับกร๊อบแกร๊บเวลาหายใจ',
    subsequentTh:
      'เจ็บเสียวแปลบทุกครั้งที่หายใจเข้าลึก ไอ หรือขยับลำตัว ทำให้ผู้บาดเจ็บต้องหายใจสั้นและตื้น (Splinting) อาจแน่นหน้าอกหากมีเลือดหรือลมรั่วร่วมด้วย',
    physiologicalWhyTh:
      'เยื่อหุ้มกระดูกซี่โครง (Periosteum) และเส้นประสาทระหว่างซี่โครง (Intercostal Nerves) มีปลายประสาท Somatic หนาแน่นมาก ทุกจังหวะที่ทรวงอกขยายตัวปลายกระดูกที่แตกจะเสียดสีและกระตุ้นปลายประสาทโดยตรง',
  },
};

const ZONE_SENSATION_DATA: Record<AnatomicalZoneId, SensationSymptomsSpec> = {
  head_face: {
    immediateTh: 'เจ็บแปลบแสบวาบและรู้สึกถึงแรงกระแทกอย่างแรงที่ใบหน้า/กราม เลือดไหลทะลักเข้าปากและจมูกทันที',
    subsequentTh: 'ปวดตุบๆ รุนแรง ขยับกรามหรือพูดไม่ได้ สำลักเลือด หายใจติดขัดและตื่นตระหนกอย่างมาก',
    physiologicalWhyTh: 'ใบหน้ามีแขนงเส้นประสาท Trigeminal Nerve (CN V) และหลอดเลือดเลี้ยงหนาแน่นมาก จึงไวต่อความเจ็บปวด Somatic และเลือดออกเร็ว',
  },
  neck: {
    immediateTh: 'เจ็บแสบแปลบและจุกแน่นที่ลำคอทันที รู้สึกอุ่นชื้นจากเลือดที่พุ่งไหลหรือบวมตึงใต้ผิวหนังอย่างรวดเร็ว',
    subsequentTh: 'หายใจติดขัด เสียงแหบหรือพูดไม่ออก กลืนลำบาก เวียนศีรษะ ตาพร่ามืด เหงื่อแตกและหมดสติเร็วหากโดนหลอดเลือดใหญ่',
    physiologicalWhyTh: 'ลำคอเป็นพื้นที่แคบที่รวมหลอดลมและหลอดเลือด Carotid เลือดที่คั่งจะกดหลอดลมทันทีและลดเลือดไปเลี้ยงสมองโดยตรง',
  },
  shoulder_left: {
    immediateTh: 'รู้สึกเหมือนถูกฟาดอย่างแรงที่หัวไหล่ซ้าย แขนซ้ายตกหมดแรงหรือชาแปลบลงปลายนิ้วทันที',
    subsequentTh: 'ปวดลึกตุบๆ รุนแรงทุกครั้งที่ขยับไหล่หรือหายใจลึก หากโดนหลอดเลือดใต้ไหปลาร้าจะเริ่มหน้ามืดตัวเย็นเหงื่อแตกเร็ว',
    physiologicalWhyTh: 'เยื่อหุ้มกระดูกไหปลาร้า/หัวไหล่และกลุ่มเส้นประสาท Brachial Plexus อยู่ตื้นใต้ผิว แรงกระแทกจึงกระตุ้นทั้งความเจ็บแหลมและอาการชาร้าวลงแขน',
  },
  shoulder_right: {
    immediateTh: 'รู้สึกเหมือนถูกฟาดอย่างแรงที่หัวไหล่ขวา แขนขวาอ่อนแรงหรือชาร้าวลงแขนทันที',
    subsequentTh: 'ปวดลึกตุบๆ รุนแรงเมื่อขยับไหล่ หากโดนหลอดเลือด Subclavian/Axillary จะหน้ามืดใจสั่นตัวเย็นจากภาวะเสียเลือด',
    physiologicalWhyTh: 'เยื่อหุ้มกระดูกและกลุ่มเส้นประสาท Brachial Plexus ไวต่อแรงฉีกขาดและแรงอัด ทำให้เกิดทั้งปวด Somatic แหลมคมและอาการชา',
  },
  upper_arm_left: {
    immediateTh: 'เจ็บแสบเหมือนถูกเหล็กร้อนเจาะทะลุต้นแขนซ้าย ร่วมกับแรงสะบัดที่อาจทำให้รู้สึกแขนหักหรือข้อมือตกทันที',
    subsequentTh: 'ปวดตุบๆ ร้าวตลอดแขน ขยับแขนไม่ได้ หากหลอดเลือด Brachial ขาดจะเห็นเลือดพุ่งและเริ่มวิงเวียนหน้ามืดภายในไม่กี่นาที',
    physiologicalWhyTh: 'ผิวหนัง กล้ามเนื้อ และเยื่อหุ้มกระดูกต้นแขน (Humerus Periosteum) มีปลายประสาท Somatic สูง และเส้นประสาท Radial Nerve พาดชิดกระดูกต้นแขน',
  },
  upper_arm_right: {
    immediateTh: 'เจ็บแสบแปลบเหมือนถูกไฟลวกทะลุต้นแขนขวา อาจรู้สึกคล้ายไฟช็อตลงปลายมือหากเฉียดเส้นประสาท',
    subsequentTh: 'ปวดลึกตุบๆ มาก ขยับแขนลำบาก แขนบวมตึง และเสี่ยงหน้ามืดเหงื่อแตกหากเสียเลือดจาก Brachial Artery',
    physiologicalWhyTh: 'ปลายประสาท Somatic ในผิวหนัง/เยื่อหุ้มกระดูกส่งสัญญาณเจ็บเร็ว (A-delta fibers) ตามด้วยอาการปวดตุบช้าๆ (C fibers) จากการอักเสบและเลือดคั่ง',
  },
  forearm_left: {
    immediateTh: 'เจ็บแปลบแสบจัดเฉพาะจุดที่แขนท่อนล่าง/มือซ้าย นิ้วมืออาจกระตุกหรือกำมือไม่ได้ทันที',
    subsequentTh: 'ปวดแสบปวดร้อนตุบๆ มาก (ปลายแขนและมือมีปลายประสาทหนาแน่น) แขนบวมตึงและชาปลายนิ้ว',
    physiologicalWhyTh: 'แขนท่อนล่างและมือมีความหนาแน่นของตัวรับความเจ็บปวดสูงกว่าลำตัวหลายเท่า ทำให้รับรู้ความเจ็บแหลมได้ชัดเจนทันทีแม้มีอะดรีนาลีน',
  },
  forearm_right: {
    immediateTh: 'เจ็บแปลบแสบจัดเฉพาะจุดที่แขนท่อนล่าง/มือขวา ขยับข้อมือหรือนิ้วได้ลำบากทันที',
    subsequentTh: 'ปวดแสบตุบๆ รุนแรง แขนบวมตึงและอาจมีเลือดพุ่งจากหลอดเลือด Radial/Ulnar',
    physiologicalWhyTh: 'ความหนาแน่นของปลายประสาทรับความรู้สึกในปลายแขนและมือสูงมาก รวมถึงกระดูก Radius/Ulna อยู่ตื้นใต้ผิวหนัง',
  },
  thorax_wall: {
    immediateTh: 'เจ็บแสบแปลบและจุกบริเวณผิวหนัง/กล้ามเนื้อหน้าอก คล้ายถูกฟาดด้วยของร้อน',
    subsequentTh: 'เจ็บเสียวเวลาขยับแขน บิดตัว หรือหายใจเข้าลึก มีอาการปวดตึงและช้ำรอบบาดแผล',
    physiologicalWhyTh: 'เป็นอาการปวดแบบ Somatic จากผิวหนังและกล้ามเนื้อผนังทรวงอก จึงระบุตำแหน่งเจ็บได้แม่นยำและเจ็บมากขึ้นเมื่อกล้ามเนื้อถูกยืด',
  },
  abdomen_wall: {
    immediateTh: 'เจ็บแสบแปลบและกล้ามเนื้อหน้าท้องกระตุกเกร็งทันทีตรงจุดที่ถูกยิง',
    subsequentTh: 'ปวดแสบตุบๆ บริเวณผนังหน้าท้อง เจ็บมากขึ้นเมื่อลุกนั่ง ไอ หรือเกร็งหน้าท้อง',
    physiologicalWhyTh: 'ผิวหนังและชั้นกล้ามเนื้อหน้าท้องรับความรู้สึกผ่านเส้นประสาท Thoracoabdominal (Somatic) จึงรู้สึกแสบและเจ็บเฉพาะจุดชัดเจน',
  },
  pelvis_hip: {
    immediateTh: 'รู้สึกถูกกระแทกหนักบริเวณสะโพก/อุ้งเชิงกราน ขาทรุดลงน้ำหนักไม่ได้ทันทีพร้อมอาการเจ็บลึก',
    subsequentTh: 'ปวดร้าวลึกบริเวณสะโพก ขาหนีบ และหลังส่วนล่างอย่างรุนแรง ตัวเย็นซีด หน้ามืด ใจสั่นจากเลือดที่คั่งในอุ้งเชิงกราน',
    physiologicalWhyTh: 'กระดูกเชิงกรานมีเยื่อหุ้มกระดูกหนาและโพรงเลือดขนาดใหญ่ เมื่อแตกหักจะปวดกระดูกลึกและเสียเลือดภายในได้หลายลิตรโดยอาจเห็นเลือดภายนอกไม่มาก',
  },
  thigh_left: {
    immediateTh: 'รู้สึกเหมือนถูกตีด้วยไม้หน้าสามเข้าต้นขาซ้ายจนขาทรุดทันที แสบร้อนลึกและอาจรู้สึกกระดูกต้นขาสะเทือนแตก',
    subsequentTh: 'ปวดลึกตุบๆ รุนแรง ต้นขาบวมตึงอย่างรวดเร็ว หากโดน Femoral Artery จะหน้ามืด หูอื้อ ตัวเย็นเหงื่อแตกและหมดสติได้ภายในไม่กี่นาที',
    physiologicalWhyTh: 'กล้ามเนื้อต้นขาและเยื่อหุ้มกระดูก Femur มีแรงดึงรั้งสูงเมื่อหัก และ Femoral Artery มีอัตราการไหลของเลือดมหาศาลทำให้เข้าสู่ภาวะช็อกได้เร็วมาก',
  },
  thigh_right: {
    immediateTh: 'แรงกระแทกหนักจนขาขวาพับทรุด เจ็บแสบลึกทะลุกล้ามเนื้อต้นขาและอาจปวดร้าวถึงกระดูก',
    subsequentTh: 'ปวดตุบๆ รุนแรง ขยับขาไม่ได้ ต้นขาบวมแข็ง และเสี่ยงวิงเวียนหน้ามืดช็อกเฉียบพลันหากหลอดเลือดแดงใหญ่ต้นขาฉีกขาด',
    physiologicalWhyTh: 'การหดเกร็งของกล้ามเนื้อ Quadriceps ดึงปลายกระดูก Femur ที่แตกเข้าหากันทำให้ปวดรุนแรง ร่วมกับการสูญเสียเลือดปริมาณมากในต้นขา',
  },
  lower_leg_left: {
    immediateTh: 'เจ็บแปลบแหลมคมทันทีที่หน้าแข้ง/น่องซ้าย ยืนลงน้ำหนักไม่ได้ทันที',
    subsequentTh: 'ปวดตุบๆ รุนแรง หน้าแข้งบวมตึงแข็งและปวดมากขึ้นเรื่อยๆ หากมีเลือดคั่งในช่องกล้ามเนื้อ (Compartment Syndrome)',
    physiologicalWhyTh: 'กระดูกหน้าแข้ง (Tibia) อยู่ชิดผิวหนังด้านหน้าเกือบไม่มีชั้นกล้ามเนื้อรองรับ เยื่อหุ้มกระดูกที่ฉีกจึงก่ออาการเจ็บแหลมชัดเจนมาก',
  },
  lower_leg_right: {
    immediateTh: 'เจ็บแปลบแหลมคมทันทีที่หน้าแข้ง/น่องขวา ขาทรุดลงน้ำหนักไม่ได้',
    subsequentTh: 'ปวดตุบๆ รุนแรง ขาบวมตึงและชาปลายเท้าหากความดันในช่องกล้ามเนื้อสูงขึ้นหรือหลอดเลือด Tibial/Popliteal บาดเจ็บ',
    physiologicalWhyTh: 'ปลายประสาทเยื่อหุ้มกระดูกหน้าแข้งและช่องกล้ามเนื้อที่หุ้มด้วยพังผืดหนาแน่นเมื่อมีเลือดคั่งจะกดเบียดเส้นประสาทและหลอดเลือดทำให้ปวดมาก',
  },
};

export const ORGAN_MEDICAL_DATA: Record<OrganId, OrganMedicalSpec> = (
  Object.keys(RAW_ORGAN_MEDICAL_DATA) as OrganId[]
).reduce(
  (acc, id) => {
    acc[id] = { ...RAW_ORGAN_MEDICAL_DATA[id], sensation: ORGAN_SENSATION_DATA[id] };
    return acc;
  },
  {} as Record<OrganId, OrganMedicalSpec>
);

export const ZONE_MEDICAL_DATA: Record<AnatomicalZoneId, ZoneMedicalSpec> = (
  Object.keys(RAW_ZONE_MEDICAL_DATA) as AnatomicalZoneId[]
).reduce(
  (acc, id) => {
    acc[id] = { ...RAW_ZONE_MEDICAL_DATA[id], sensation: ZONE_SENSATION_DATA[id] };
    return acc;
  },
  {} as Record<AnatomicalZoneId, ZoneMedicalSpec>
);

/**
 * Classifies any hit world coordinate on the ground-normalized character (~1.62m tall)
 * into a medically meaningful anatomical region.
 * Remember Babylon LH convention: +X = anatomical RIGHT, -X = anatomical LEFT, +Y = UP.
 */
export function classifyBodyZone(point: Vec3Config, characterHeight = 1.62): AnatomicalZoneId {
  const { x } = point;
  const y = (point.y / Math.max(0.5, characterHeight)) * 1.62;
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

/**
 * Maps any 3D surface point + outward normal on a normalized character to a precise
 * Thai forensic anatomical location string (e.g., "หน้าอกซ้ายส่วนบน", "กลางหลังระดับบั้นเอว (Lumbar)").
 * Babylon LH convention: +X = anatomical RIGHT, -X = anatomical LEFT, +Z = anterior, -Z = posterior.
 */
export function describeAnatomicalPoint(
  point: Vec3Config,
  normal?: Vec3Config | null,
  characterHeight = 1.62
): string {
  const { x, z } = point;
  const y = (point.y / Math.max(0.5, characterHeight)) * 1.62;
  const absX = Math.abs(x);
  const side = absX < 0.022 ? 'กลาง' : x > 0 ? 'ขวา' : 'ซ้าย';
  const sideAdj = absX < 0.022 ? 'กึ่งกลาง' : x > 0 ? 'ขวา' : 'ซ้าย';

  // Determine anterior / posterior / lateral aspect using surface normal (fallback to Z)
  let aspect: 'front' | 'back' | 'side' = 'front';
  if (normal) {
    if (Math.abs(normal.x) > 0.62 && Math.abs(normal.z) < 0.55) {
      aspect = 'side';
    } else if (normal.z < -0.15) {
      aspect = 'back';
    } else {
      aspect = 'front';
    }
  } else {
    aspect = z < -0.015 ? 'back' : 'front';
  }

  // 1. Head & Face (y >= 1.38)
  if (y >= 1.38) {
    if (aspect === 'back') return y >= 1.48 ? 'ศีรษะส่วนหลัง / ท้ายทอย' : 'ฐานกะโหลกด้านหลัง';
    if (aspect === 'side') return `ขมับ${sideAdj}`;
    return y >= 1.48 ? `หน้าผาก / ศีรษะด้านหน้า (${sideAdj})` : `ใบหน้า / ขากรรไกร (${sideAdj})`;
  }

  // 2. Neck (1.32 .. 1.38)
  if (y >= 1.32 && absX <= 0.085) {
    if (aspect === 'back') return 'ต้นคอด้านหลัง (Cervical)';
    if (aspect === 'side') return `ลำคอด้านข้าง${sideAdj}`;
    return 'ลำคอด้านหน้า';
  }

  // 3. Shoulders & Arms
  if ((y >= 1.24 && absX > 0.105) || (y >= 0.96 && absX > 0.145)) {
    const faceStr = aspect === 'back' ? 'ด้านหลัง' : aspect === 'side' ? 'ด้านข้าง' : 'ด้านหน้า';
    if (absX <= 0.18) return `หัวไหล่${sideAdj}${faceStr}`;
    if (absX <= 0.34) return `ต้นแขน${sideAdj}${faceStr}`;
    return `แขนท่อนล่าง${sideAdj}${faceStr}`;
  }

  // 4. Thorax (1.16 .. 1.32)
  if (y >= 1.16) {
    if (aspect === 'back') {
      if (y >= 1.24) return absX < 0.025 ? 'กลางหลังส่วนบน (Upper Thoracic)' : `สะบัก${sideAdj}`;
      return absX < 0.025 ? 'กลางหลังระดับอกล่าง (Lower Thoracic)' : `หลังส่วนกลาง${sideAdj}`;
    }
    if (aspect === 'side') return `สีข้างทรวงอก${sideAdj}`;
    if (y >= 1.24) return absX < 0.024 ? 'กลางอกส่วนบน (Sternum)' : `หน้าอก${sideAdj}ส่วนบน`;
    return absX < 0.024 ? 'ลิ้นปี่ / กลางอกล่าง' : `หน้าอก${sideAdj}ส่วนล่าง`;
  }

  // 5. Upper Abdomen (1.05 .. 1.16)
  if (y >= 1.05) {
    if (aspect === 'back') {
      return absX < 0.025 ? 'กลางหลังระดับบั้นเอวบน (Thoracolumbar)' : `บั้นเอวด้านหลัง${sideAdj}`;
    }
    if (aspect === 'side') return `สีข้าง${sideAdj}`;
    if (absX < 0.025) return 'ลิ้นปี่ / หน้าท้องส่วนบนกลาง';
    return `หน้าท้อง${sideAdj}ใต้ชายโครง`;
  }

  // 6. Mid/Lower Abdomen (0.93 .. 1.05)
  if (y >= 0.93) {
    if (aspect === 'back') {
      return absX < 0.028 ? 'กลางหลังระดับบั้นเอว (Lumbar)' : `เอวด้านหลัง${sideAdj}`;
    }
    if (aspect === 'side') return `เอว / สีข้างล่าง${sideAdj}`;
    if (absX < 0.025) return 'หน้าท้องส่วนกลางรอบสะดือ';
    return y >= 0.99 ? `หน้าท้องส่วนกลาง${sideAdj}` : `ท้องน้อย${sideAdj}`;
  }

  // 7. Pelvis & Hip (0.80 .. 0.93)
  if (y >= 0.80) {
    if (aspect === 'back') return absX < 0.03 ? 'กระเบนเหน็บ (Sacrum)' : `สะโพก / แก้มก้น${sideAdj}`;
    if (aspect === 'side') return `สะโพกด้านข้าง${sideAdj}`;
    return absX < 0.03 ? 'หัวหน่าว / อุ้งเชิงกรานด้านหน้า' : `ขาหนีบ / อุ้งเชิงกราน${sideAdj}`;
  }

  // 8. Thighs & Lower Legs
  const limbAspect = aspect === 'back' ? 'ด้านหลัง' : aspect === 'side' ? 'ด้านข้าง' : 'ด้านหน้า';
  if (y >= 0.48) {
    return `ต้นขา${side === 'กลาง' ? '' : side}${limbAspect}`;
  }
  return `ขาช่วงล่าง${side === 'กลาง' ? '' : side}${limbAspect}`;
}

export function analyzeForensicDistance(
  distanceMeters: number,
  weapon: WeaponSpec
): ForensicDistanceAssessment {
  if (distanceMeters <= 0.1) {
    return {
      rangeTier: 'contact',
      rangeClassTh: 'ระยะจ่อติดผิว (Contact Range ≤ 0.1m)',
      entryWoundCharacteristicsTh:
        'ปากลำกล้องแนบผิวหนัง แรงดันแก๊สระเบิดใต้ชั้นผิวทำให้ปากแผลทางเข้าฉีกเป็นแฉกรูปดาว (Stellate Gas-Torn Entry) พร้อมรอยกดทับปากลำกล้อง (Muzzle Imprint), ควันและเขม่าดินปืนอัดลึกในแผล',
      hasSootOrBurns: true,
      isContactRange: true,
    };
  }
  if (distanceMeters <= 0.5) {
    return {
      rangeTier: 'close',
      rangeClassTh: 'ระยะประชิด (Close Range 0.1–0.5m)',
      entryWoundCharacteristicsTh:
        weapon.category === 'shotgun' && !weapon.isSlug
          ? 'พบเขม่าดำหนา (Dense Soot), รอยไหม้รอบปากแผล (Singing), หมอนกระสุน (Wadding) และกลุ่มลูกปรายรวมเป็นก้อนเดียวทำลายเนื้อเยื่อรุนแรง'
          : 'พบเขม่าดินปืนสีดำเกาะผิว (Dense Soot/Smudging), รอยไหม้ความร้อน และจุดดินปืนฝังใต้ผิวหนังหนาแน่น (Heavy Powder Stippling) รอบปากแผลเข้า',
      hasSootOrBurns: true,
      isContactRange: false,
    };
  }
  if (distanceMeters <= 1.5) {
    return {
      rangeTier: 'intermediate',
      rangeClassTh: 'ระยะกลาง (Intermediate Range 0.5–1.5m)',
      entryWoundCharacteristicsTh:
        weapon.category === 'shotgun' && !weapon.isSlug
          ? 'ไม่พบเขม่าดำหนา แต่พบจุดรอยสักดินปืน (Powder Stippling/Tattooing) และกลุ่มลูกปรายเริ่มแตกขอบรูปกลีบดอกไม้ (Scalloped Margin)'
          : 'ไม่พบเขม่าดำเกาะผิว แต่พบจุดรอยสักดินปืน (Powder Stippling/Tattooing) กระจายรอบวงช้ำถลอก (Abrasion Collar)',
      hasSootOrBurns: true,
      isContactRange: false,
    };
  }
  return {
    rangeTier: 'distant',
    rangeClassTh: 'ระยะไกล (Distant Range > 1.5m)',
    entryWoundCharacteristicsTh:
      weapon.category === 'shotgun' && !weapon.isSlug
        ? 'ไม่พบเขม่าหรือรอยสักดินปืน ลูกปรายกระจายแยกเป็นหลายรูแผลอิสระ (Independent Pellet Wounds) พร้อมวงช้ำถลอก (Abrasion Collar)'
        : 'ไม่พบเขม่าหรือรอยสักดินปืน พบเพียงรูกลมขอบเรียบพร้อมวงช้ำถลอก (Abrasion Collar) และคราบเช็ดหัวกระสุน (Bullet Wipe)',
    hasSootOrBurns: false,
    isContactRange: false,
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
  const fragmentSet = new Set<OrganId>();
  const shockwaveSet = new Set<OrganId>();
  const zoneSet = new Set<AnatomicalZoneId>();
  const meshNameSet = new Set<string>();

  let pelletsHitCount = 0;
  let throughAndThroughCount = 0;
  let retainedCount = 0;
  let primaryHitWorldPos: Vec3Config | null = null;
  let primaryProj: ProjectileResult | null = null;
  let maxDepthCm = 0;
  let maxExitRatio = 1.6;
  let maxResidualVel = 0;
  let maxDeflectionDeg = 0;
  let totalBoneFragments = 0;

  const pathStepMap = new Map<OrganId, OrganPathStep>();
  const HIT_RANK = { shockwave: 1, fragment: 2, direct: 3 } as const;

  for (const proj of projectiles) {
    if (!proj.hitCharacter) continue;
    pelletsHitCount++;
    if (!primaryProj) {
      primaryProj = proj;
      if (proj.entryPoint) primaryHitWorldPos = proj.entryPoint;
    }
    if (proj.isThroughAndThrough) {
      throughAndThroughCount++;
      maxExitRatio = Math.max(maxExitRatio, proj.exitToEntryRatio);
      maxResidualVel = Math.max(maxResidualVel, proj.residualVelocityMs);
    }
    if (proj.isRetained) retainedCount++;
    if (proj.trackLengthCm > maxDepthCm) maxDepthCm = proj.trackLengthCm;
    if (proj.deflectionAngleDeg > maxDeflectionDeg) maxDeflectionDeg = proj.deflectionAngleDeg;
    totalBoneFragments += proj.boneFragments.length;
    for (const mn of proj.hitMeshNames) meshNameSet.add(mn);

    for (const oh of proj.organHits) {
      if (oh.hitType === 'direct') {
        directSet.add(oh.organId);
      } else if (oh.hitType === 'fragment') {
        fragmentSet.add(oh.organId);
      } else {
        shockwaveSet.add(oh.organId);
      }
      const existing = pathStepMap.get(oh.organId);
      if (
        !existing ||
        HIT_RANK[oh.hitType] > HIT_RANK[existing.hitType] ||
        (existing.hitType === oh.hitType && oh.depthFromEntryCm < existing.depthCm)
      ) {
        pathStepMap.set(oh.organId, {
          organId: oh.organId,
          nameTh: ORGAN_MEDICAL_DATA[oh.organId].nameTh.split(' (')[0],
          depthCm: oh.depthFromEntryCm,
          normalizedDepth: oh.normalizedTrackT,
          hitType: oh.hitType,
        });
      }
    }
    if (proj.fallbackZone) {
      zoneSet.add(proj.fallbackZone);
    }
  }

  // Deduplicate by severity rank: direct > fragment > shockwave
  for (const d of directSet) {
    fragmentSet.delete(d);
    shockwaveSet.delete(d);
  }
  for (const f of fragmentSet) {
    shockwaveSet.delete(f);
  }

  const directOrgans = Array.from(directSet);
  const fragmentOrgans = Array.from(fragmentSet);
  const shockwaveOrgans = Array.from(shockwaveSet);
  const zonesHit = Array.from(zoneSet);
  const organPathSteps = Array.from(pathStepMap.values()).sort((a, b) => a.depthCm - b.depthCm);

  // Entry, Exit, and Retained anatomical location descriptions
  const entryLocationTh = primaryProj?.entryPoint
    ? describeAnatomicalPoint(primaryProj.entryPoint, primaryProj.entryNormal)
    : 'ไม่ระบุตำแหน่ง';

  const entryCaliberMm = Math.round(weapon.permanentCavityMm);
  const entryWoundBriefTh = forensic.isContactRange
    ? `แผลฉีกเป็นแฉกจากแก๊ส Ø ~${entryCaliberMm}mm + เขม่า/รอยไหม้ประชิดผิว`
    : forensic.hasSootOrBurns
      ? `รูกลม Ø ~${entryCaliberMm}mm + วงช้ำถลอกและเขม่าดินปืน`
      : `รูกลมขอบเรียบ Ø ~${entryCaliberMm}mm มีวงช้ำถลอก (Abrasion Collar)`;

  const throughProj = projectiles.find((p) => p.hitCharacter && p.isThroughAndThrough && p.exitPoint);
  const retainedProj = projectiles.find((p) => p.hitCharacter && p.isRetained && p.endPoint);

  const exitLocationTh = throughProj?.exitPoint
    ? describeAnatomicalPoint(throughProj.exitPoint, throughProj.exitNormal)
    : null;

  let stoppedLocationTh: string | null = null;
  if (retainedProj) {
    const directHitsSorted = retainedProj.organHits
      .filter((h) => h.hitType === 'direct')
      .sort((a, b) => b.depthFromEntryCm - a.depthFromEntryCm);
    if (directHitsSorted.length > 0) {
      const stopOrgan = ORGAN_MEDICAL_DATA[directHitsSorted[0].organId];
      stoppedLocationTh = `เนื้อเยื่อ${stopOrgan.nameTh.split(' (')[0]} (${stopOrgan.nameEn})`;
    } else if (retainedProj.endPoint) {
      stoppedLocationTh = `ชั้นกล้ามเนื้อ/เนื้อเยื่อลึกบริเวณ${describeAnatomicalPoint(retainedProj.endPoint)}`;
    }
  }

  const triageState: { level: TriageLevel; windowText: string } = {
    level: 'green',
    windowText: 'ไม่วิกฤตทันที — เฝ้าระวังและทำแผลมาตรฐาน',
  };
  const pathophysiologyTh: string[] = [];
  const firstAidAtlsTh: string[] = [];
  const sensationEntries: ShotSensationEntry[] = [];
  const addedSensationLabels = new Set<string>();

  const addSensation = (targetLabelTh: string, sensation: SensationSymptomsSpec) => {
    if (addedSensationLabels.has(targetLabelTh)) return;
    addedSensationLabels.add(targetLabelTh);
    sensationEntries.push({ targetLabelTh, sensation });
  };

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
    addSensation(spec.nameTh, spec.sensation);
  }

  for (const id of fragmentOrgans) {
    const spec = ORGAN_MEDICAL_DATA[id];
    updateTriage(spec.directTriage, spec.survivalWindowDirectTh);
    pushUnique(pathophysiologyTh, [
      `สะเก็ดกระดูกที่แตกกระจาย (Secondary Bone Missiles) ทิ่มแทงและกรีดฉีกเนื้อเยื่อ${spec.nameTh.split(' (')[0]}เพิ่มเติมนอกแนวกระสุนหลัก`,
    ]);
    pushUnique(firstAidAtlsTh, spec.firstAidAtlsTh);
    addSensation(`${spec.nameTh} (สะเก็ดกระดูก)`, spec.sensation);
  }

  for (const id of shockwaveOrgans) {
    const spec = ORGAN_MEDICAL_DATA[id];
    updateTriage(spec.shockwaveTriage, spec.survivalWindowShockwaveTh);
    pushUnique(pathophysiologyTh, spec.shockwavePathophysiologyTh);
    pushUnique(firstAidAtlsTh, spec.firstAidAtlsTh);
    addSensation(`${spec.nameTh} (แรงอัดช็อกเวฟ)`, spec.sensation);
  }

  for (const z of zonesHit) {
    const spec = ZONE_MEDICAL_DATA[z];
    updateTriage(spec.triage, spec.survivalWindowTh);
    pushUnique(pathophysiologyTh, spec.pathophysiologyTh);
    pushUnique(firstAidAtlsTh, spec.firstAidAtlsTh);
    addSensation(spec.nameTh, spec.sensation);
  }

  // Multi-pellet / multi-organ escalation
  if (directOrgans.length + fragmentOrgans.length >= 3 && triageState.level === 'red') {
    triageState.windowText = 'วิกฤตสูงสุด (Multi-Organ Polytrauma): 5 – 15 นาที เสี่ยงภาวะช็อกเสียเลือดหลายระบบพร้อมกัน';
  }

  const worstTriage = triageState.level;
  const survivalWindowTh = triageState.windowText;

  if (maxDeflectionDeg > 0) {
    pushUnique(pathophysiologyTh, [
      `กระสุนชนกระดูกและแฉลบเปลี่ยนทิศทาง ~${maxDeflectionDeg.toFixed(0)}° (Bone Deflection) พร้อมแตกสะเก็ดกระดูก ${totalBoneFragments} ชิ้น ทำให้แนวบาดแผลภายในไม่เป็นเส้นตรงและขยายขนาดแผลทางออกกว้างขึ้น`,
    ]);
  }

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
    fragmentOrgans,
    shockwaveOrgans,
    zonesHit,
    boneDeflectionDeg: Number(maxDeflectionDeg.toFixed(1)),
    boneFragmentCount: totalBoneFragments,
    entryLocationTh,
    entryWoundBriefTh,
    exitLocationTh,
    stoppedLocationTh,
    exitToEntryRatio: Number(maxExitRatio.toFixed(1)),
    residualVelocityMs: Math.round(maxResidualVel),
    maxDepthCm: Number(maxDepthCm.toFixed(1)),
    organPathSteps,
    sensationEntries,
    pathophysiologyTh,
    triageLevel: worstTriage,
    triageLabelTh: TRIAGE_LABELS_TH[worstTriage],
    survivalWindowTh,
    firstAidAtlsTh,
    hitMeshNames: Array.from(meshNameSet),
    primaryHitWorldPos,
  };
}
