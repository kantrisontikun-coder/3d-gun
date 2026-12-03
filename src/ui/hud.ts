import { GiPhysiologyEngine } from '../physiology/engine';
import { MEAL_LIST, MEAL_PRESETS } from '../physiology/meals';
import { ORGANS_DATA } from '../physiology/organsData';
import type { GiSceneManager } from '../scene/GiSceneManager';
import type {
  BackgroundPreset,
  CalibrationConfig,
  CameraPreset,
  MealPresetId,
  OrganId,
  PhysiologyState,
} from '../types';

const ORGAN_ORDER: OrganId[] = [
  'esophagus',
  'stomach',
  'liver',
  'gallbladder',
  'pancreas',
  'duodenum',
  'smallIntestine',
  'largeIntestine',
];

export class GiHudController {
  private readonly root: HTMLElement;
  private readonly sceneManager: GiSceneManager;
  private readonly engine: GiPhysiologyEngine;

  // Dynamic DOM references for zero-thrash 60fps updates
  private statusTitleEl!: HTMLElement;
  private statusDetailEl!: HTMLElement;
  private phBadgeEl!: HTMLElement;
  private phPathEl!: SVGPathElement;
  private phCursorEl!: SVGCircleElement;
  private phDotEls: Record<string, SVGCircleElement> = {};
  private phLabelValEls: Record<string, SVGTextElement> = {};

  private gastrinBarEl!: HTMLElement;
  private gastrinValEl!: HTMLElement;
  private cckBarEl!: HTMLElement;
  private cckValEl!: HTMLElement;
  private secretinBarEl!: HTMLElement;
  private secretinValEl!: HTMLElement;

  private carbDigEl!: HTMLElement;
  private carbAbsEl!: HTMLElement;
  private carbValEl!: HTMLElement;
  private protDigEl!: HTMLElement;
  private protAbsEl!: HTMLElement;
  private protValEl!: HTMLElement;
  private fatDigEl!: HTMLElement;
  private fatAbsEl!: HTMLElement;
  private fatValEl!: HTMLElement;
  private waterAbsEl!: HTMLElement;
  private waterValEl!: HTMLElement;

  private playPauseBtn!: HTMLButtonElement;
  private timelineSlider!: HTMLInputElement;
  private timeReadoutEl!: HTMLElement;
  private phaseTickEls: Record<string, HTMLElement> = {};

  private telemetryPanelEl!: HTMLElement;
  private organCardEl!: HTMLElement;
  private layersDrawerEl!: HTMLElement;
  private calibDrawerEl!: HTMLElement;
  private toastEl!: HTMLElement;

  private xrayToggleBtn!: HTMLButtonElement;
  private bgSwitcherBtn!: HTMLButtonElement;
  private xrayOpacitySlider!: HTMLInputElement;
  private xrayOpacityNum!: HTMLElement;
  private landmarksCheckbox!: HTMLInputElement;

  private selectedCalibOrgan: OrganId = 'stomach';
  private toastTimer: number | null = null;
  private lastUiUpdateMs = 0;

  constructor(root: HTMLElement, sceneManager: GiSceneManager, engine: GiPhysiologyEngine) {
    this.root = root;
    this.sceneManager = sceneManager;
    this.engine = engine;
    this.renderShell();
    this.bindEvents();
  }

  private renderShell(): void {
    const isMobile = window.innerWidth <= 900;
    const xray = this.sceneManager.getXRayState();
    const layers = this.sceneManager.getMeshLayers();

    this.root.innerHTML = `
      <!-- Top Bar -->
      <header class="hud-topbar glass-panel hud-interactive">
        <div class="brand-block">
          <div class="brand-mark">GI</div>
          <div class="brand-titles">
            <h1>3D GI Physiology Simulator</h1>
            <p>จำลองสรีรวิทยาระบบทางเดินอาหารแบบอินเทอร์แอกทีฟ</p>
          </div>
        </div>

        <div class="topbar-controls">
          <div class="segmented-group" role="group" aria-label="เลือกมื้ออาหาร">
            ${MEAL_LIST.map(
              (m) => `
              <button
                type="button"
                class="btn meal-btn ${m.id === this.engine.getMealId() ? 'active' : ''}"
                data-meal="${m.id}"
                title="${m.nameEn}"
              >${m.nameTh}</button>`
            ).join('')}
          </div>

          <div class="segmented-group" role="group" aria-label="มุมกล้อง">
            <button type="button" class="btn cam-btn" data-cam="front">หน้า</button>
            <button type="button" class="btn cam-btn" data-cam="right">ขวา</button>
            <button type="button" class="btn cam-btn" data-cam="back">หลัง</button>
            <button type="button" class="btn cam-btn active" data-cam="iso">3D</button>
          </div>

          <button type="button" id="btn-xray" class="btn ${xray.enabled ? 'active' : ''}" title="เปิด/ปิดโหมด X-Ray">X-Ray</button>
          <button type="button" id="btn-bg-mode" class="btn" title="สลับสีพื้นหลัง (Dark / Neutral / Light)"><span class="bg-swatch bg-swatch-dark"></span>Dark</button>
          <button type="button" id="btn-cutaway" class="btn" title="ผ่าดูกระเพาะอาหาร (Rugae & Chyme)">ผ่ากระเพาะ</button>
          <button type="button" id="btn-liver-alpha" class="btn" title="ทำให้ตับโปร่งใสเพื่อเห็นถุงน้ำดี">ตับโปร่งใส</button>
          <button type="button" id="btn-telemetry-toggle" class="btn ${!isMobile ? 'active' : ''}" title="แสดง/ซ่อนแผงสรีรวิทยา">กราฟ</button>
          <button type="button" id="btn-layers" class="btn" title="จัดการเลเยอร์โมเดล 3D">Layers</button>
          <button type="button" id="btn-calib" class="btn btn-icon" title="โหมดปรับเทียบตำแหน่งอวัยวะ (คีย์ C)">⚙</button>
        </div>
      </header>

      <!-- Middle Area -->
      <main class="hud-middle">
        <!-- Left Physiology Telemetry Panel -->
        <aside id="telemetry-panel" class="telemetry-panel glass-panel hud-interactive ${isMobile ? 'collapsed' : ''}">
          <div class="panel-header-row">
            <span class="section-label">สถานะสรีรวิทยาเรียลไทม์ • Live Physiology</span>
            <button type="button" id="btn-close-telemetry" class="close-btn" aria-label="ซ่อนแผง">×</button>
          </div>

          <div class="status-box">
            <div class="status-phase-row">
              <span id="status-title" class="status-title">กำลังเริ่มต้น...</span>
              <span id="ph-badge" class="ph-badge">pH 7.0</span>
            </div>
            <p id="status-detail" class="status-detail"></p>
          </div>

          <!-- Real-time pH Graph -->
          <div>
            <div class="panel-header-row" style="margin-bottom: 5px;">
              <span class="section-label">กราฟค่า pH ตามส่วนของทางเดินอาหาร</span>
              <span style="font-size:0.68rem;color:var(--text-muted);font-family:var(--font-mono);">pH 1 – 9</span>
            </div>
            <div class="ph-chart-wrap">
              <svg class="ph-chart-svg" viewBox="0 0 280 96" aria-label="GI Luminal pH Graph">
                <!-- Reference lines pH 7 (neutral) and pH 2 (acidic) -->
                <line x1="22" y1="26" x2="272" y2="26" stroke="rgba(45,212,191,0.22)" stroke-dasharray="3 3" stroke-width="1" />
                <text x="4" y="29" fill="#6e8598" font-size="8" font-family="JetBrains Mono">7</text>
                <line x1="22" y1="71" x2="272" y2="71" stroke="rgba(244,63,94,0.25)" stroke-dasharray="3 3" stroke-width="1" />
                <text x="4" y="74" fill="#6e8598" font-size="8" font-family="JetBrains Mono">2</text>

                <!-- Dynamic curve -->
                <path id="ph-curve-path" d="" fill="none" stroke="#2dd4bf" stroke-width="2.2" stroke-linecap="round" />

                <!-- Segment Nodes -->
                <g id="ph-nodes">
                  ${[
                    { id: 'esophagus', x: 38, lbl: 'หลอด' },
                    { id: 'stomach', x: 92, lbl: 'กระเพาะ' },
                    { id: 'duodenum', x: 148, lbl: 'ดูโอฯ' },
                    { id: 'smallIntestine', x: 204, lbl: 'ลำไส้เล็ก' },
                    { id: 'largeIntestine', x: 256, lbl: 'ลำไส้ใหญ่' },
                  ]
                    .map(
                      (n) => `
                    <circle id="ph-dot-${n.id}" cx="${n.x}" cy="30" r="3" fill="#0f1720" stroke="#2dd4bf" stroke-width="1.5" />
                    <text id="ph-val-${n.id}" x="${n.x}" y="16" text-anchor="middle" fill="#cbd5e1" font-size="7.5" font-family="JetBrains Mono">7.0</text>
                    <text x="${n.x}" y="91" text-anchor="middle" fill="#7f95a8" font-size="7.5">${n.lbl}</text>
                  `
                    )
                    .join('')}
                </g>

                <!-- Active Bolus pH Cursor -->
                <circle id="ph-live-cursor" cx="38" cy="26" r="5" fill="#fbbf24" stroke="#0b1116" stroke-width="1.8" />
              </svg>
            </div>
          </div>

          <!-- Hormone & Secretion Meters -->
          <div>
            <span class="section-label" style="display:block;margin-bottom:6px;">ฮอร์โมนและสารคัดหลั่ง • Hormones &amp; Secretions</span>
            <div class="meters-stack">
              <div class="meter-row">
                <div class="meter-meta"><span>Gastrin &amp; HCl (กระเพาะ)</span><span id="val-gastrin" class="meter-val">0%</span></div>
                <div class="meter-track"><div id="bar-gastrin" class="meter-fill gastrin" style="width:0%"></div></div>
              </div>
              <div class="meter-row">
                <div class="meter-meta"><span>CCK &amp; น้ำดี/Bile (ถุงน้ำดีหดตัว)</span><span id="val-cck" class="meter-val">0%</span></div>
                <div class="meter-track"><div id="bar-cck" class="meter-fill cck" style="width:0%"></div></div>
              </div>
              <div class="meter-row">
                <div class="meter-meta"><span>Secretin &amp; HCO₃⁻ (สะเทินกรด)</span><span id="val-secretin" class="meter-val">0%</span></div>
                <div class="meter-track"><div id="bar-secretin" class="meter-fill secretin" style="width:0%"></div></div>
              </div>
            </div>
          </div>

          <!-- Macronutrient Digestion & Absorption -->
          <div>
            <div class="panel-header-row" style="margin-bottom:6px;">
              <span class="section-label">การย่อยและดูดซึม • Digestion / Absorption</span>
            </div>
            <div class="meters-stack">
              <div class="meter-row">
                <div class="meter-meta"><span>คาร์โบไฮเดรต (Carbs)</span><span id="val-carb" class="meter-val">0%</span></div>
                <div class="nutrient-dual-track">
                  <div id="dig-carb" class="nutrient-digested carb" style="width:0%"></div>
                  <div id="abs-carb" class="nutrient-absorbed carb" style="width:0%"></div>
                </div>
              </div>
              <div class="meter-row">
                <div class="meter-meta"><span>โปรตีน (Protein)</span><span id="val-prot" class="meter-val">0%</span></div>
                <div class="nutrient-dual-track">
                  <div id="dig-prot" class="nutrient-digested protein" style="width:0%"></div>
                  <div id="abs-prot" class="nutrient-absorbed protein" style="width:0%"></div>
                </div>
              </div>
              <div class="meter-row">
                <div class="meter-meta"><span>ไขมัน (Lipids)</span><span id="val-fat" class="meter-val">0%</span></div>
                <div class="nutrient-dual-track">
                  <div id="dig-fat" class="nutrient-digested fat" style="width:0%"></div>
                  <div id="abs-fat" class="nutrient-absorbed fat" style="width:0%"></div>
                </div>
              </div>
              <div class="meter-row">
                <div class="meter-meta"><span>น้ำ (Water Absorption)</span><span id="val-water" class="meter-val">0%</span></div>
                <div class="nutrient-dual-track">
                  <div id="abs-water" class="nutrient-absorbed water" style="width:0%"></div>
                </div>
              </div>
            </div>
          </div>
        </aside>

        <!-- Right Side Drawers -->
        <div class="right-drawers">
          <!-- Organ Physiology Summary Card -->
          <section id="organ-info-card" class="side-card glass-panel hidden" aria-live="polite"></section>

          <!-- Mesh Layer & X-Ray Drawer -->
          <section id="layers-drawer" class="side-card glass-panel hidden">
            <div class="organ-card-header">
              <div class="organ-title-wrap">
                <h2>X-Ray &amp; เลเยอร์โมเดล 3D</h2>
                <div class="en-sub">Character Opacity &amp; Mesh Layers</div>
              </div>
              <button type="button" id="btn-close-layers" class="close-btn">×</button>
            </div>

            <div class="control-group">
              <div class="slider-row">
                <span>X-Ray α</span>
                <input id="slider-xray-opacity" type="range" min="0" max="100" step="1" value="${Math.round(xray.opacity * 100)}" />
                <span id="num-xray-opacity" class="slider-num">${Math.round(xray.opacity * 100)}%</span>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" id="btn-hide-outer" class="btn">ซ่อนผม/แขนเสื้อ</button>
                <button type="button" id="btn-show-all-layers" class="btn">แสดงทั้งหมด</button>
                ${
                  this.sceneManager.hasAnimations()
                    ? `<button type="button" id="btn-anim-pause" class="btn">หยุดแอนิเมชันตัวละคร</button>`
                    : `<span style="font-size:0.7rem;color:var(--text-muted);align-self:center;">โมเดลนี้เป็นท่ามาตรฐาน (Static Rig)</span>`
                }
              </div>
            </div>

            <span class="section-label" style="display:block;margin-bottom:6px;">รายการเมชจาก character.glb (${layers.length})</span>
            <div id="layer-list" class="layer-list">
              ${layers
                .map(
                  (l) => `
                <label class="layer-item">
                  <span>${l.labelTh}</span>
                  <input type="checkbox" class="layer-checkbox" data-layer-id="${l.id}" ${l.visible ? 'checked' : ''} />
                </label>
              `
                )
                .join('')}
            </div>
          </section>

          <!-- Calibration Drawer (Hidden by default, toggle via Gear / C) -->
          <section id="calib-drawer" class="side-card glass-panel hidden">
            <div class="organ-card-header">
              <div class="organ-title-wrap">
                <h2>Calibration Mode (ปรับเทียบอวัยวะ)</h2>
                <div class="en-sub">Precision Transform &amp; Anatomical Landmarks</div>
              </div>
              <button type="button" id="btn-close-calib" class="close-btn">×</button>
            </div>

            <label class="layer-item" style="margin-bottom:10px;">
              <span>แสดงระนาบอ้างอิงกายวิภาค (Landmark Planes)</span>
              <input type="checkbox" id="chk-landmarks" />
            </label>

            <div class="control-group">
              <span class="section-label">Organ Root Position (m)</span>
              ${this.makeSliderHtml('calib-pos-x', 'Pos X', -0.25, 0.25, 0.002)}
              ${this.makeSliderHtml('calib-pos-y', 'Pos Y', 0.75, 1.35, 0.002)}
              ${this.makeSliderHtml('calib-pos-z', 'Pos Z', -0.20, 0.20, 0.002)}
            </div>

            <div class="control-group">
              <span class="section-label">Organ Root Rotation (deg)</span>
              ${this.makeSliderHtml('calib-rot-x', 'Rot X', -30, 30, 0.5)}
              ${this.makeSliderHtml('calib-rot-y', 'Rot Y', -180, 180, 1)}
              ${this.makeSliderHtml('calib-rot-z', 'Rot Z', -30, 30, 0.5)}
            </div>

            <div class="control-group">
              <span class="section-label">Organ Root Scale (Independent X / Y / Z)</span>
              ${this.makeSliderHtml('calib-scl-x', 'Scale X', 0.3, 1.5, 0.01)}
              ${this.makeSliderHtml('calib-scl-y', 'Scale Y', 0.4, 1.5, 0.01)}
              ${this.makeSliderHtml('calib-scl-z', 'Scale Z', 0.3, 1.5, 0.01)}
            </div>

            <div class="control-group">
              <span class="section-label">Per-Organ Fine Offset</span>
              <select id="calib-organ-select" class="select-input">
                ${ORGAN_ORDER.map(
                  (id) => `<option value="${id}">${ORGANS_DATA[id].nameTh} (${ORGANS_DATA[id].nameEn})</option>`
                ).join('')}
              </select>
              ${this.makeSliderHtml('calib-org-x', 'Offset X', -0.06, 0.06, 0.001)}
              ${this.makeSliderHtml('calib-org-y', 'Offset Y', -0.06, 0.06, 0.001)}
              ${this.makeSliderHtml('calib-org-z', 'Offset Z', -0.06, 0.06, 0.001)}
            </div>

            <div class="calib-actions">
              <button type="button" id="btn-calib-reset" class="btn" style="justify-content:center;">รีเซ็ตค่าเริ่มต้น</button>
              <button type="button" id="btn-calib-copy" class="btn active" style="justify-content:center;">คัดลอก JSON</button>
            </div>
          </section>
        </div>
      </main>

      <div class="tap-hint">แตะที่อวัยวะ 3 มิติ เพื่ออ่านสรีรวิทยา • กด C เพื่อปรับเทียบ</div>

      <!-- Bottom Timeline Bar -->
      <footer class="hud-bottom glass-panel hud-interactive">
        <div class="timeline-top-row">
          <div class="playback-controls">
            <button type="button" id="btn-play-pause" class="btn active">⏸ หยุดชั่วคราว</button>
            <button type="button" id="btn-reset-sim" class="btn">↺ เริ่มใหม่</button>
            <div class="segmented-group" role="group" aria-label="ความเร็วการจำลอง">
              <button type="button" class="btn speed-btn" data-speed="0.5">0.5×</button>
              <button type="button" class="btn speed-btn active" data-speed="1">1×</button>
              <button type="button" class="btn speed-btn" data-speed="2">2×</button>
            </div>
          </div>
          <div id="time-readout" class="time-readout">เวลาหลังรับประทาน: <strong>0 นาที</strong> / 360 นาที</div>
        </div>

        <div class="scrubber-wrap">
          <input
            id="timeline-slider"
            class="timeline-slider"
            type="range"
            min="0"
            max="1000"
            step="1"
            value="240"
            aria-label="Timeline Scrubber"
          />
          <div class="phase-ticks">
            <span class="phase-tick" data-seg="esophagus">หลอดอาหาร</span>
            <span class="phase-tick" data-seg="stomach">กระเพาะอาหาร</span>
            <span class="phase-tick" data-seg="duodenum">ดูโอดินัม</span>
            <span class="phase-tick" data-seg="smallIntestine">ลำไส้เล็ก</span>
            <span class="phase-tick" data-seg="largeIntestine">ลำไส้ใหญ่</span>
          </div>
        </div>
      </footer>

      <div id="hud-toast" class="toast"></div>
    `;

    // Cache live telemetry elements
    this.statusTitleEl = this.root.querySelector('#status-title')!;
    this.statusDetailEl = this.root.querySelector('#status-detail')!;
    this.phBadgeEl = this.root.querySelector('#ph-badge')!;
    this.phPathEl = this.root.querySelector('#ph-curve-path')!;
    this.phCursorEl = this.root.querySelector('#ph-live-cursor')!;

    for (const seg of ['esophagus', 'stomach', 'duodenum', 'smallIntestine', 'largeIntestine']) {
      this.phDotEls[seg] = this.root.querySelector(`#ph-dot-${seg}`)!;
      this.phLabelValEls[seg] = this.root.querySelector(`#ph-val-${seg}`)!;
      this.phaseTickEls[seg] = this.root.querySelector(`.phase-tick[data-seg="${seg}"]`)!;
    }

    this.gastrinBarEl = this.root.querySelector('#bar-gastrin')!;
    this.gastrinValEl = this.root.querySelector('#val-gastrin')!;
    this.cckBarEl = this.root.querySelector('#bar-cck')!;
    this.cckValEl = this.root.querySelector('#val-cck')!;
    this.secretinBarEl = this.root.querySelector('#bar-secretin')!;
    this.secretinValEl = this.root.querySelector('#val-secretin')!;

    this.carbDigEl = this.root.querySelector('#dig-carb')!;
    this.carbAbsEl = this.root.querySelector('#abs-carb')!;
    this.carbValEl = this.root.querySelector('#val-carb')!;
    this.protDigEl = this.root.querySelector('#dig-prot')!;
    this.protAbsEl = this.root.querySelector('#abs-prot')!;
    this.protValEl = this.root.querySelector('#val-prot')!;
    this.fatDigEl = this.root.querySelector('#dig-fat')!;
    this.fatAbsEl = this.root.querySelector('#abs-fat')!;
    this.fatValEl = this.root.querySelector('#val-fat')!;
    this.waterAbsEl = this.root.querySelector('#abs-water')!;
    this.waterValEl = this.root.querySelector('#val-water')!;

    this.playPauseBtn = this.root.querySelector('#btn-play-pause')!;
    this.timelineSlider = this.root.querySelector('#timeline-slider')!;
    this.timeReadoutEl = this.root.querySelector('#time-readout')!;

    this.telemetryPanelEl = this.root.querySelector('#telemetry-panel')!;
    this.organCardEl = this.root.querySelector('#organ-info-card')!;
    this.layersDrawerEl = this.root.querySelector('#layers-drawer')!;
    this.calibDrawerEl = this.root.querySelector('#calib-drawer')!;
    this.toastEl = this.root.querySelector('#hud-toast')!;

    this.xrayToggleBtn = this.root.querySelector('#btn-xray')!;
    this.bgSwitcherBtn = this.root.querySelector('#btn-bg-mode')!;
    this.xrayOpacitySlider = this.root.querySelector('#slider-xray-opacity')!;
    this.xrayOpacityNum = this.root.querySelector('#num-xray-opacity')!;
    this.landmarksCheckbox = this.root.querySelector('#chk-landmarks')!;

    this.syncCalibrationInputs(this.sceneManager.getCalibration());
  }

  private makeSliderHtml(id: string, label: string, min: number, max: number, step: number): string {
    return `
      <div class="slider-row">
        <label for="${id}">${label}</label>
        <input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="0" />
        <span id="${id}-num" class="slider-num">0</span>
      </div>
    `;
  }

  private bindEvents(): void {
    // Meal presets
    this.root.querySelectorAll<HTMLButtonElement>('.meal-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mealId = btn.dataset.meal as MealPresetId;
        this.selectMeal(mealId);
      });
    });

    // Camera presets
    this.root.querySelectorAll<HTMLButtonElement>('.cam-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.cam as CameraPreset;
        this.sceneManager.setCameraPreset(preset, false);
        this.root.querySelectorAll('.cam-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    // X-Ray button
    this.xrayToggleBtn.addEventListener('click', () => {
      const cur = this.sceneManager.getXRayState();
      this.sceneManager.setXRayMode(!cur.enabled);
    });

    // Background color switcher (cycles Dark -> Neutral -> Light)
    const bgCycle: BackgroundPreset[] = ['dark', 'neutral', 'light'];
    this.bgSwitcherBtn.addEventListener('click', () => {
      const cur = this.sceneManager.getBackgroundPreset();
      const next = bgCycle[(bgCycle.indexOf(cur) + 1) % bgCycle.length];
      this.sceneManager.setBackgroundPreset(next);
    });

    // Cutaway stomach
    const cutawayBtn = this.root.querySelector<HTMLButtonElement>('#btn-cutaway')!;
    cutawayBtn.addEventListener('click', () => {
      const next = !this.sceneManager.getStomachCutaway();
      this.sceneManager.setStomachCutaway(next);
      cutawayBtn.classList.toggle('active', next);
      this.showToast(next ? 'เปิดมุมมองผ่ากระเพาะ (Rugae & Chyme)' : 'ปิดมุมมองผ่ากระเพาะ');
    });

    // Transparent Liver
    const liverBtn = this.root.querySelector<HTMLButtonElement>('#btn-liver-alpha')!;
    liverBtn.addEventListener('click', () => {
      const next = !this.sceneManager.getLiverTransparent();
      this.sceneManager.setLiverTransparent(next);
      liverBtn.classList.toggle('active', next);
      this.showToast(next ? 'ตับโปร่งใส — มองเห็นถุงน้ำดีชัดเจน' : 'ตับทึบแสงปกติ');
    });

    // Telemetry panel toggle
    const telBtn = this.root.querySelector<HTMLButtonElement>('#btn-telemetry-toggle')!;
    telBtn.addEventListener('click', () => {
      const collapsed = this.telemetryPanelEl.classList.toggle('collapsed');
      telBtn.classList.toggle('active', !collapsed);
    });
    this.root.querySelector('#btn-close-telemetry')?.addEventListener('click', () => {
      this.telemetryPanelEl.classList.add('collapsed');
      telBtn.classList.remove('active');
    });

    // Layers drawer
    const layersBtn = this.root.querySelector<HTMLButtonElement>('#btn-layers')!;
    layersBtn.addEventListener('click', () => {
      const hidden = this.layersDrawerEl.classList.toggle('hidden');
      layersBtn.classList.toggle('active', !hidden);
      if (!hidden) {
        this.calibDrawerEl.classList.add('hidden');
        this.root.querySelector('#btn-calib')?.classList.remove('active');
      }
    });
    this.root.querySelector('#btn-close-layers')?.addEventListener('click', () => {
      this.layersDrawerEl.classList.add('hidden');
      layersBtn.classList.remove('active');
    });

    // X-Ray Opacity slider
    this.xrayOpacitySlider.addEventListener('input', () => {
      const pct = Number(this.xrayOpacitySlider.value);
      this.xrayOpacityNum.textContent = `${pct}%`;
      this.sceneManager.setXRayMode(true, pct / 100);
    });

    // Mesh Layer checkboxes
    this.root.querySelectorAll<HTMLInputElement>('.layer-checkbox').forEach((chk) => {
      chk.addEventListener('change', () => {
        const id = chk.dataset.layerId!;
        this.sceneManager.setMeshLayerVisible(id, chk.checked);
      });
    });

    // Quick hide outerwear / show all
    this.root.querySelector('#btn-hide-outer')?.addEventListener('click', () => {
      this.sceneManager.getMeshLayers().forEach((l) => {
        if (l.category === 'hair' || l.category === 'clothing') {
          this.sceneManager.setMeshLayerVisible(l.id, false);
          const chk = this.root.querySelector<HTMLInputElement>(`.layer-checkbox[data-layer-id="${l.id}"]`);
          if (chk) chk.checked = false;
        }
      });
      this.showToast('ซ่อนผมและเครื่องแต่งกายชั้นนอกแล้ว');
    });
    this.root.querySelector('#btn-show-all-layers')?.addEventListener('click', () => {
      this.sceneManager.getMeshLayers().forEach((l) => {
        this.sceneManager.setMeshLayerVisible(l.id, true);
        const chk = this.root.querySelector<HTMLInputElement>(`.layer-checkbox[data-layer-id="${l.id}"]`);
        if (chk) chk.checked = true;
      });
    });

    // Character animation pause toggle (if present)
    const animBtn = this.root.querySelector<HTMLButtonElement>('#btn-anim-pause');
    if (animBtn) {
      let paused = false;
      animBtn.addEventListener('click', () => {
        paused = !paused;
        this.sceneManager.setAnimationPaused(paused);
        animBtn.classList.toggle('active', paused);
        animBtn.textContent = paused ? 'เล่นแอนิเมชันตัวละคร' : 'หยุดแอนิเมชันตัวละคร';
      });
    }

    // Calibration Drawer toggle (Gear icon + 'C' hotkey)
    const calibBtn = this.root.querySelector<HTMLButtonElement>('#btn-calib')!;
    const toggleCalib = () => {
      const hidden = this.calibDrawerEl.classList.toggle('hidden');
      calibBtn.classList.toggle('active', !hidden);
      if (!hidden) {
        this.layersDrawerEl.classList.add('hidden');
        layersBtn.classList.remove('active');
        this.syncCalibrationInputs(this.sceneManager.getCalibration());
      }
    };
    calibBtn.addEventListener('click', toggleCalib);
    this.root.querySelector('#btn-close-calib')?.addEventListener('click', () => {
      this.calibDrawerEl.classList.add('hidden');
      calibBtn.classList.remove('active');
    });

    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'c' || e.key === 'C') {
        toggleCalib();
      } else if (e.code === 'Space') {
        e.preventDefault();
        this.togglePlayPause();
      }
    });

    // Landmarks toggle
    this.landmarksCheckbox.addEventListener('change', () => {
      this.sceneManager.setLandmarksVisible(this.landmarksCheckbox.checked);
    });

    // Bind Calibration sliders
    const bindCalibSlider = (id: string, onChange: (val: number, cfg: CalibrationConfig) => void) => {
      const el = this.root.querySelector<HTMLInputElement>(`#${id}`)!;
      const numEl = this.root.querySelector<HTMLElement>(`#${id}-num`)!;
      el.addEventListener('input', () => {
        const val = Number(el.value);
        numEl.textContent = id.includes('rot') ? `${val.toFixed(1)}°` : val.toFixed(3);
        const cfg = this.sceneManager.getCalibration();
        onChange(val, cfg);
        this.sceneManager.applyCalibration(cfg, true);
      });
    };

    bindCalibSlider('calib-pos-x', (v, c) => (c.organRoot.position.x = v));
    bindCalibSlider('calib-pos-y', (v, c) => (c.organRoot.position.y = v));
    bindCalibSlider('calib-pos-z', (v, c) => (c.organRoot.position.z = v));
    bindCalibSlider('calib-rot-x', (v, c) => (c.organRoot.rotation.x = (v * Math.PI) / 180));
    bindCalibSlider('calib-rot-y', (v, c) => (c.organRoot.rotation.y = (v * Math.PI) / 180));
    bindCalibSlider('calib-rot-z', (v, c) => (c.organRoot.rotation.z = (v * Math.PI) / 180));
    bindCalibSlider('calib-scl-x', (v, c) => (c.organRoot.scale.x = v));
    bindCalibSlider('calib-scl-y', (v, c) => (c.organRoot.scale.y = v));
    bindCalibSlider('calib-scl-z', (v, c) => (c.organRoot.scale.z = v));

    const organSelect = this.root.querySelector<HTMLSelectElement>('#calib-organ-select')!;
    organSelect.value = this.selectedCalibOrgan;
    organSelect.addEventListener('change', () => {
      this.selectedCalibOrgan = organSelect.value as OrganId;
      this.syncCalibrationInputs(this.sceneManager.getCalibration());
    });

    bindCalibSlider('calib-org-x', (v, c) => (c.perOrganOffsets[this.selectedCalibOrgan].x = v));
    bindCalibSlider('calib-org-y', (v, c) => (c.perOrganOffsets[this.selectedCalibOrgan].y = v));
    bindCalibSlider('calib-org-z', (v, c) => (c.perOrganOffsets[this.selectedCalibOrgan].z = v));

    this.root.querySelector('#btn-calib-reset')?.addEventListener('click', () => {
      const def = this.sceneManager.resetCalibration();
      this.syncCalibrationInputs(def);
      this.showToast('รีเซ็ตค่า Calibration กลับเป็นค่าเริ่มต้นแล้ว');
    });

    this.root.querySelector('#btn-calib-copy')?.addEventListener('click', async () => {
      const json = JSON.stringify(this.sceneManager.getCalibration(), null, 2);
      try {
        await navigator.clipboard.writeText(json);
        this.showToast('คัดลอก Calibration JSON ลงคลิปบอร์ดแล้ว');
      } catch {
        console.info('Calibration JSON:\n', json);
        this.showToast('พิมพ์ Calibration JSON ลงใน Console แล้ว');
      }
    });

    // Timeline playback controls
    this.playPauseBtn.addEventListener('click', () => this.togglePlayPause());
    this.root.querySelector('#btn-reset-sim')?.addEventListener('click', () => {
      this.engine.reset();
      this.timelineSlider.value = '0';
    });

    this.root.querySelectorAll<HTMLButtonElement>('.speed-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sp = Number(btn.dataset.speed);
        this.engine.setSpeed(sp);
        this.root.querySelectorAll('.speed-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    this.timelineSlider.addEventListener('input', () => {
      const p = Number(this.timelineSlider.value) / 1000;
      this.engine.setProgress(p);
    });
  }

  private setSliderVal(id: string, value: number, isDeg = false): void {
    const el = this.root.querySelector<HTMLInputElement>(`#${id}`);
    const numEl = this.root.querySelector<HTMLElement>(`#${id}-num`);
    if (el) el.value = String(value);
    if (numEl) numEl.textContent = isDeg ? `${value.toFixed(1)}°` : value.toFixed(3);
  }

  private syncCalibrationInputs(cfg: CalibrationConfig): void {
    this.setSliderVal('calib-pos-x', cfg.organRoot.position.x);
    this.setSliderVal('calib-pos-y', cfg.organRoot.position.y);
    this.setSliderVal('calib-pos-z', cfg.organRoot.position.z);
    this.setSliderVal('calib-rot-x', (cfg.organRoot.rotation.x * 180) / Math.PI, true);
    this.setSliderVal('calib-rot-y', (cfg.organRoot.rotation.y * 180) / Math.PI, true);
    this.setSliderVal('calib-rot-z', (cfg.organRoot.rotation.z * 180) / Math.PI, true);
    this.setSliderVal('calib-scl-x', cfg.organRoot.scale.x);
    this.setSliderVal('calib-scl-y', cfg.organRoot.scale.y);
    this.setSliderVal('calib-scl-z', cfg.organRoot.scale.z);

    const off = cfg.perOrganOffsets[this.selectedCalibOrgan];
    this.setSliderVal('calib-org-x', off.x);
    this.setSliderVal('calib-org-y', off.y);
    this.setSliderVal('calib-org-z', off.z);
  }

  selectMeal(mealId: MealPresetId): void {
    this.engine.setMeal(mealId);
    this.engine.setProgress(0.06);
    this.root.querySelectorAll<HTMLButtonElement>('.meal-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.meal === mealId);
    });
    const meal = MEAL_PRESETS[mealId];
    this.showToast(`เลือกเมนู: ${meal.nameTh} (${meal.subtitleTh})`);
  }

  private togglePlayPause(): void {
    const next = !this.engine.getIsPlaying();
    this.engine.setPlaying(next);
    this.playPauseBtn.classList.toggle('active', next);
    this.playPauseBtn.textContent = next ? '⏸ หยุดชั่วคราว' : '▶ เล่นต่อ';
  }

  syncXRayUi(enabled: boolean, opacity: number): void {
    this.xrayToggleBtn.classList.toggle('active', enabled);
    const pct = Math.round(opacity * 100);
    this.xrayOpacitySlider.value = String(pct);
    this.xrayOpacityNum.textContent = `${pct}%`;
  }

  syncLandmarksUi(visible: boolean): void {
    this.landmarksCheckbox.checked = visible;
  }

  syncBackgroundUi(preset: BackgroundPreset): void {
    const labelMap: Record<BackgroundPreset, string> = {
      dark: 'Dark',
      neutral: 'Neutral',
      light: 'Light',
    };
    this.bgSwitcherBtn.innerHTML = `<span class="bg-swatch bg-swatch-${preset}"></span>${labelMap[preset]}`;
  }

  showOrganCard(organId: OrganId): void {
    const info = ORGANS_DATA[organId];
    const meal = MEAL_PRESETS[this.engine.getMealId()];

    this.organCardEl.innerHTML = `
      <div class="organ-card-header">
        <div style="display:flex;gap:8px;align-items:flex-start;">
          <span class="organ-dot" style="background:${info.accentColor}"></span>
          <div class="organ-title-wrap">
            <h2>${info.nameTh}</h2>
            <div class="en-sub">${info.nameEn}</div>
          </div>
        </div>
        <button type="button" id="btn-close-organ-card" class="close-btn" aria-label="ปิด">×</button>
      </div>

      <div class="organ-meta-grid">
        <div>
          <div style="color:var(--text-muted);font-size:0.67rem;">ตำแหน่งกายวิภาค (Anatomical Zone)</div>
          <div style="color:var(--text-primary);">${info.anatomicalZoneTh}</div>
          <div style="color:var(--text-muted);font-size:0.68rem;">${info.anatomicalZoneEn}</div>
        </div>
        <div style="text-align:right;">
          <div style="color:var(--text-muted);font-size:0.67rem;">pH ปกติ</div>
          <div style="font-family:var(--font-mono);color:var(--accent-teal);font-weight:600;">${info.phRange}</div>
        </div>
      </div>

      <span class="section-label">หน้าที่หลักทางสรีรวิทยา</span>
      <ul class="organ-list">
        ${info.functionsTh.map((f) => `<li>${f}</li>`).join('')}
      </ul>

      <span class="section-label">สารคัดหลั่งและเอนไซม์สำคัญ</span>
      <div class="tag-row">
        ${info.keySecretions.map((s) => `<span class="chip">${s}</span>`).join('')}
      </div>

      <span class="section-label">ฮอร์โมนและกลไกควบคุม</span>
      <div class="tag-row">
        ${info.hormones.map((h) => `<span class="chip">${h}</span>`).join('')}
      </div>

      <div class="clinical-pearl">
        <strong>ข้อสังเกตทางสรีรวิทยา (${meal.nameTh}):</strong> ${info.clinicalPearlTh}
      </div>
    `;

    this.organCardEl.classList.remove('hidden');
    this.organCardEl.querySelector('#btn-close-organ-card')?.addEventListener('click', () => {
      this.organCardEl.classList.add('hidden');
      this.sceneManager.selectOrgan(null);
    });
  }

  showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('visible');
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('visible');
    }, 2400);
  }

  /** Throttled (~20Hz) smooth DOM telemetry update */
  updateTelemetry(state: PhysiologyState): void {
    const now = performance.now();
    if (now - this.lastUiUpdateMs < 48) return;
    this.lastUiUpdateMs = now;

    this.statusTitleEl.textContent = state.statusTitleTh;
    this.statusDetailEl.textContent = state.statusDetailTh;
    this.phBadgeEl.textContent = `pH ${state.currentPh.toFixed(1)}`;
    this.phBadgeEl.classList.toggle('acidic', state.currentPh < 4.2);

    // Sync timeline scrubber when user isn't dragging it
    if (document.activeElement !== this.timelineSlider) {
      this.timelineSlider.value = String(Math.round(state.progress * 1000));
    }
    this.timeReadoutEl.innerHTML = `เวลาหลังรับประทาน: <strong>${Math.round(
      state.elapsedMinutes
    )} นาที</strong> / ${state.totalMinutes} นาที`;

    for (const [seg, el] of Object.entries(this.phaseTickEls)) {
      el.classList.toggle('active', seg === state.activeSegment);
    }

    // Update SVG pH graph (map pH 1..9 -> SVG y 78..14)
    const phToY = (ph: number) => 78 - ((Math.max(1, Math.min(9, ph)) - 1) / 8) * 64;
    const xs = [38, 92, 148, 204, 256];
    const pts = state.phProfile.map((pt, i) => ({
      x: xs[i],
      y: phToY(pt.ph),
      pt,
    }));

    // Build smooth cubic curve path
    let d = `M ${pts[0].x} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const cx = ((p0.x + p1.x) * 0.5).toFixed(1);
      d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x} ${p1.y.toFixed(1)}`;
    }
    this.phPathEl.setAttribute('d', d);

    for (const item of pts) {
      const dot = this.phDotEls[item.pt.segment];
      const lbl = this.phLabelValEls[item.pt.segment];
      if (dot) dot.setAttribute('cy', item.y.toFixed(1));
      if (lbl) {
        lbl.setAttribute('y', Math.max(10, item.y - 7).toFixed(1));
        lbl.textContent = item.pt.ph.toFixed(1);
      }
    }

    // Live bolus pH cursor position along chart X
    const cursorX = 38 + state.bolusSplineT * (256 - 38);
    const cursorY = phToY(state.currentPh);
    this.phCursorEl.setAttribute('cx', cursorX.toFixed(1));
    this.phCursorEl.setAttribute('cy', cursorY.toFixed(1));

    // Hormone bars
    const gasPct = Math.round(Math.max(state.hormones.gastrin, state.hormones.hcl) * 100);
    const cckPct = Math.round(state.hormones.cck * 100);
    const secPct = Math.round(state.hormones.secretin * 100);

    this.gastrinBarEl.style.width = `${gasPct}%`;
    this.gastrinValEl.textContent = `${gasPct}%`;
    this.cckBarEl.style.width = `${cckPct}%`;
    this.cckValEl.textContent = `${cckPct}%`;
    this.secretinBarEl.style.width = `${secPct}%`;
    this.secretinValEl.textContent = `${secPct}%`;

    // Nutrient bars
    const n = state.nutrients;
    this.carbDigEl.style.width = `${n.carbsDigested}%`;
    this.carbAbsEl.style.width = `${n.carbsAbsorbed}%`;
    this.carbValEl.textContent = `ย่อย ${n.carbsDigested}% / ดูดซึม ${n.carbsAbsorbed}%`;

    this.protDigEl.style.width = `${n.proteinDigested}%`;
    this.protAbsEl.style.width = `${n.proteinAbsorbed}%`;
    this.protValEl.textContent = `ย่อย ${n.proteinDigested}% / ดูดซึม ${n.proteinAbsorbed}%`;

    this.fatDigEl.style.width = `${n.fatDigested}%`;
    this.fatAbsEl.style.width = `${n.fatAbsorbed}%`;
    this.fatValEl.textContent = `ย่อย ${n.fatDigested}% / ดูดซึม ${n.fatAbsorbed}%`;

    this.waterAbsEl.style.width = `${n.waterAbsorbed}%`;
    this.waterValEl.textContent = `ดูดซึม ${n.waterAbsorbed}%`;
  }
}
