import { ORGAN_MEDICAL_DATA, ZONE_MEDICAL_DATA } from '../data/medicalData';
import { computeBallisticsAtDistance, WEAPON_LIST, WEAPONS } from '../data/weapons';
import type { BallisticsSceneManager } from '../scene/BallisticsSceneManager';
import type {
  BackgroundPreset,
  CalibrationConfig,
  CameraPreset,
  DebugTelemetry,
  InteractionMode,
  OrganId,
  ShotReport,
  WeaponId,
} from '../types';

const ORGAN_ORDER: OrganId[] = [
  'brain',
  'heart',
  'lungs',
  'aorta',
  'esophagus',
  'stomach',
  'liver',
  'gallbladder',
  'spleen',
  'pancreas',
  'duodenum',
  'smallIntestine',
  'largeIntestine',
  'kidneys',
  'spine',
  'ribcage',
];

export class BallisticsHudController {
  private readonly root: HTMLElement;
  private readonly sceneManager: BallisticsSceneManager;

  // Mode & Crosshair
  private modeOrbitBtn!: HTMLButtonElement;
  private modeAimBtn!: HTMLButtonElement;
  private crosshairEl!: HTMLElement;
  private aimBannerEl!: HTMLElement;
  private hitPulseEl!: HTMLElement;

  // Quick action buttons
  private xrayBtn!: HTMLButtonElement;
  private skeletonBtn!: HTMLButtonElement;
  private slowMoBtn!: HTMLButtonElement;
  private replayBtn!: HTMLButtonElement;
  private muteBtn!: HTMLButtonElement;
  private resetBtn!: HTMLButtonElement;
  private bgBtn!: HTMLButtonElement;

  // Weapon & Distance & Opacity controls
  private weaponSpecBarEl!: HTMLElement;
  private distSlider!: HTMLInputElement;
  private distValEl!: HTMLElement;
  private xraySlider!: HTMLInputElement;
  private xrayValEl!: HTMLElement;

  // Medical Report Bottom Sheet
  private reportSheetEl!: HTMLElement;
  private reportHeaderBadgeEl!: HTMLElement;
  private reportHeaderSubEl!: HTMLElement;
  private reportToggleBtn!: HTMLButtonElement;
  private reportBodyEl!: HTMLElement;
  private reportExpanded = false;

  // Drawers & Debug & Toast
  private toolsDrawerEl!: HTMLElement;
  private calibDrawerEl!: HTMLElement;
  private landmarksCheckbox!: HTMLInputElement;
  private debugPanelEl!: HTMLElement;
  private debugContentEl!: HTMLElement;
  private toastEl!: HTMLElement;

  private selectedCalibOrgan: OrganId = 'heart';
  private toastTimer: number | null = null;

  constructor(root: HTMLElement, sceneManager: BallisticsSceneManager) {
    this.root = root;
    this.sceneManager = sceneManager;
    this.renderShell();
    this.bindEvents();
    this.updateWeaponSpecReadout();
    this.syncModeUi(this.sceneManager.getInteractionMode());
  }

  private renderShell(): void {
    const xray = this.sceneManager.getXRayState();
    const layers = this.sceneManager.getMeshLayers();
    const activeWeaponId = this.sceneManager.getWeaponId();
    const dist = this.sceneManager.getFiringDistance();

    this.root.innerHTML = `
      <!-- Tactical Aim Reticle & Hit Feedback -->
      <div id="aim-crosshair" class="aim-crosshair hidden" aria-hidden="true">
        <div class="crosshair-ring"></div>
        <div class="crosshair-dot"></div>
      </div>
      <div id="hit-pulse" class="hit-pulse" aria-hidden="true"></div>

      <!-- Top Compact Header Bar -->
      <header class="hud-topbar glass-panel hud-interactive">
        <div class="topbar-row-primary">
          <div class="brand-block">
            <div class="brand-mark">WB</div>
            <div class="brand-titles">
              <h1>3D Wound Ballistics</h1>
              <p>Forensic &amp; Medical Trajectory Simulator</p>
            </div>
          </div>

          <!-- Primary Mobile-First Mode Switcher -->
          <div class="mode-switcher" role="group" aria-label="โหมดการควบคุม">
            <button type="button" id="btn-mode-orbit" class="mode-btn active">🔄 หมุนดู</button>
            <button type="button" id="btn-mode-aim" class="mode-btn mode-aim">🎯 เล็งยิง</button>
          </div>
        </div>

        <div class="topbar-row-tools">
          <div class="segmented-group" role="group" aria-label="มุมกล้อง">
            <button type="button" class="btn cam-btn active" data-cam="front">หน้า</button>
            <button type="button" class="btn cam-btn" data-cam="right">ขวา</button>
            <button type="button" class="btn cam-btn" data-cam="back">หลัง</button>
            <button type="button" class="btn cam-btn" data-cam="iso">3D</button>
          </div>

          <button type="button" id="btn-xray" class="btn ${xray.enabled ? 'active' : ''}" title="เปิด/ปิดโหมด X-Ray">X-Ray</button>
          <button type="button" id="btn-skeleton" class="btn active" title="แสดง/ซ่อนโครงกระดูก (ซี่โครงและสันหลัง)">โครงกระดูก</button>
          <button type="button" id="btn-slowmo" class="btn active" title="อนิเมชันกระสุนแบบ Slow-Motion">Slow-Mo</button>
          <button type="button" id="btn-replay" class="btn" title="ดูซ้ำนัดล่าสุด">▶ ดูซ้ำ</button>
          <button type="button" id="btn-mute" class="btn active" title="เปิด/ปิดเสียงปืน">🔊</button>
          <button type="button" id="btn-reset-shots" class="btn btn-danger" title="ล้างรอยกระสุนทั้งหมด">🗑 ล้าง</button>
          <button type="button" id="btn-tools" class="btn btn-icon" title="เลเยอร์ พื้นหลัง และระนาบกายวิภาค">☰</button>
          <button type="button" id="btn-calib" class="btn btn-icon" title="ปรับเทียบตำแหน่งอวัยวะ (คีย์ C)">⚙</button>
        </div>
      </header>

      <!-- Aim Mode Hint Banner -->
      <div id="aim-banner" class="aim-banner hidden">
        🎯 โหมดเล็งยิง: แตะบนตัวละครเพื่อยิงตามมุมกล้อง • กด <strong>หมุนดู</strong> เพื่อหมุนมุมมอง
      </div>

      <!-- Middle Floating Drawers + Corner Debug -->
      <main class="hud-middle">
        <!-- Small Corner Debug Widget for Mobile Troubleshooting -->
        <div class="debug-corner hud-interactive">
          <button type="button" id="btn-debug-toggle" class="debug-pill" title="เปิดหน้าต่าง Debug">DBG</button>
          <div id="debug-panel" class="debug-panel glass-panel hidden">
            <div class="panel-header-row" style="margin-bottom:4px;">
              <span class="section-label">Mobile Debug</span>
              <button type="button" id="btn-close-debug" class="close-btn">×</button>
            </div>
            <pre id="debug-content" class="debug-pre">Loading...</pre>
          </div>
        </div>

        <div class="right-drawers">
          <!-- Tools & Mesh Layers Drawer -->
          <section id="tools-drawer" class="side-card glass-panel hidden">
            <div class="card-header">
              <div>
                <h2>ตั้งค่าฉาก &amp; เลเยอร์ 3D</h2>
                <div class="en-sub">Background, Landmarks &amp; Character Layers</div>
              </div>
              <button type="button" id="btn-close-tools" class="close-btn">×</button>
            </div>

            <div class="control-group">
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" id="btn-bg-mode" class="btn"><span class="bg-swatch bg-swatch-dark"></span>พื้นหลัง: Dark</button>
                <button type="button" id="btn-hide-outer" class="btn">ซ่อนผม/ผ้าคลุม</button>
                <button type="button" id="btn-show-all-layers" class="btn">แสดงทั้งหมด</button>
              </div>
              <label class="layer-item">
                <span>แสดงระนาบกายวิภาค (Landmark Planes)</span>
                <input type="checkbox" id="chk-landmarks" />
              </label>
            </div>

            <span class="section-label" style="display:block;margin-bottom:6px;">เมชใน character.glb (${layers.length})</span>
            <div class="layer-list">
              ${layers
                .map(
                  (l) => `
                <label class="layer-item">
                  <span>${l.labelTh}</span>
                  <input type="checkbox" class="layer-checkbox" data-layer-id="${l.id}" ${l.visible ? 'checked' : ''} />
                </label>`
                )
                .join('')}
            </div>
          </section>

          <!-- Calibration Drawer -->
          <section id="calib-drawer" class="side-card glass-panel hidden">
            <div class="card-header">
              <div>
                <h2>Calibration Mode</h2>
                <div class="en-sub">Organ Alignment &amp; Fine Offsets</div>
              </div>
              <button type="button" id="btn-close-calib" class="close-btn">×</button>
            </div>

            <div class="control-group">
              <span class="section-label">Organ Root Position (m)</span>
              ${this.makeSliderHtml('calib-pos-x', 'Pos X', -0.25, 0.25, 0.002)}
              ${this.makeSliderHtml('calib-pos-y', 'Pos Y', 0.75, 1.35, 0.002)}
              ${this.makeSliderHtml('calib-pos-z', 'Pos Z', -0.20, 0.20, 0.002)}
            </div>

            <div class="control-group">
              <span class="section-label">Organ Root Scale</span>
              ${this.makeSliderHtml('calib-scl-x', 'Scale X', 0.3, 1.5, 0.01)}
              ${this.makeSliderHtml('calib-scl-y', 'Scale Y', 0.4, 1.5, 0.01)}
              ${this.makeSliderHtml('calib-scl-z', 'Scale Z', 0.3, 1.5, 0.01)}
            </div>

            <div class="control-group">
              <span class="section-label">Per-Organ Offset</span>
              <select id="calib-organ-select" class="select-input">
                ${ORGAN_ORDER.map(
                  (id) => `<option value="${id}">${ORGAN_MEDICAL_DATA[id].nameTh}</option>`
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

      <!-- Bottom Stack: Medical Report Bottom Sheet + Weapon/Slider Dock -->
      <div class="hud-bottom-stack">
        <!-- Collapsible Forensic & Medical Report Bottom Sheet -->
        <section id="report-sheet" class="report-sheet glass-panel hud-interactive collapsed">
          <button type="button" id="btn-report-toggle" class="report-sheet-header" aria-expanded="false">
            <div class="report-drag-pill"></div>
            <div class="report-header-row">
              <div class="report-header-left">
                <span id="report-triage-pill" class="triage-pill triage-idle">พร้อมจำลอง</span>
                <span id="report-header-sub" class="report-header-sub">สลับเป็นโหมด "เล็งยิง" แล้วแตะบนตัวละคร</span>
              </div>
              <span class="report-chevron">▲</span>
            </div>
          </button>
          <div id="report-body" class="report-body">
            <div class="report-empty">
              <p>ยังไม่มีข้อมูลการยิง — กดปุ่ม <strong>🎯 เล็งยิง</strong> ด้านบน เลือกชนิดปืนและระยะยิง แล้วแตะตำแหน่งใดก็ได้บนร่างกายเพื่อวิเคราะห์วิถีกระสุนและการบาดเจ็บทางการแพทย์</p>
              <p class="disclaimer-note">หมายเหตุ: แบบจำลองนี้จัดทำขึ้นเพื่อการศึกษาทางกายวิภาคศาสตร์และนิติวิทยาศาสตร์เท่านั้น ไม่ใช่คำแนะนำทางการแพทย์จริง</p>
            </div>
          </div>
        </section>

        <!-- One-Handed Weapon & Distance / Skin X-Ray Control Dock -->
        <footer class="weapon-dock glass-panel hud-interactive">
          <div class="weapon-strip" role="radiogroup" aria-label="เลือกชนิดปืนและกระสุน">
            ${WEAPON_LIST.map(
              (w) => `
              <button
                type="button"
                class="weapon-card ${w.id === activeWeaponId ? 'active' : ''}"
                data-weapon="${w.id}"
              >
                <span class="weapon-name">${w.shortName}</span>
                <span class="weapon-sub">${w.caliber.split(' ')[0]}</span>
              </button>`
            ).join('')}
          </div>

          <div id="weapon-spec-bar" class="weapon-spec-bar"></div>

          <div class="dock-sliders">
            <div class="compact-slider">
              <label for="slider-distance">ระยะยิง</label>
              <input id="slider-distance" type="range" min="1" max="50" step="1" value="${dist}" />
              <span id="val-distance" class="slider-num">${dist}m</span>
            </div>
            <div class="compact-slider">
              <label for="slider-xray">ผิว X-Ray</label>
              <input id="slider-xray" type="range" min="0" max="100" step="1" value="${Math.round(xray.opacity * 100)}" />
              <span id="val-xray" class="slider-num">${Math.round(xray.opacity * 100)}%</span>
            </div>
          </div>
        </footer>
      </div>

      <div id="hud-toast" class="toast"></div>
    `;

    this.modeOrbitBtn = this.root.querySelector('#btn-mode-orbit')!;
    this.modeAimBtn = this.root.querySelector('#btn-mode-aim')!;
    this.crosshairEl = this.root.querySelector('#aim-crosshair')!;
    this.aimBannerEl = this.root.querySelector('#aim-banner')!;
    this.hitPulseEl = this.root.querySelector('#hit-pulse')!;

    this.xrayBtn = this.root.querySelector('#btn-xray')!;
    this.skeletonBtn = this.root.querySelector('#btn-skeleton')!;
    this.slowMoBtn = this.root.querySelector('#btn-slowmo')!;
    this.replayBtn = this.root.querySelector('#btn-replay')!;
    this.muteBtn = this.root.querySelector('#btn-mute')!;
    this.resetBtn = this.root.querySelector('#btn-reset-shots')!;
    this.bgBtn = this.root.querySelector('#btn-bg-mode')!;

    this.weaponSpecBarEl = this.root.querySelector('#weapon-spec-bar')!;
    this.distSlider = this.root.querySelector('#slider-distance')!;
    this.distValEl = this.root.querySelector('#val-distance')!;
    this.xraySlider = this.root.querySelector('#slider-xray')!;
    this.xrayValEl = this.root.querySelector('#val-xray')!;

    this.reportSheetEl = this.root.querySelector('#report-sheet')!;
    this.reportHeaderBadgeEl = this.root.querySelector('#report-triage-pill')!;
    this.reportHeaderSubEl = this.root.querySelector('#report-header-sub')!;
    this.reportToggleBtn = this.root.querySelector('#btn-report-toggle')!;
    this.reportBodyEl = this.root.querySelector('#report-body')!;

    this.toolsDrawerEl = this.root.querySelector('#tools-drawer')!;
    this.calibDrawerEl = this.root.querySelector('#calib-drawer')!;
    this.landmarksCheckbox = this.root.querySelector('#chk-landmarks')!;
    this.debugPanelEl = this.root.querySelector('#debug-panel')!;
    this.debugContentEl = this.root.querySelector('#debug-content')!;
    this.toastEl = this.root.querySelector('#hud-toast')!;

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
    // Orbit vs Aim/Fire toggle
    this.modeOrbitBtn.addEventListener('click', () => {
      this.sceneManager.setInteractionMode('orbit');
      this.showToast('โหมดหมุนดู: ลากเพื่อหมุน • ถ่างนิ้วเพื่อซูม');
    });
    this.modeAimBtn.addEventListener('click', () => {
      this.sceneManager.setInteractionMode('aim');
      this.showToast('โหมดเล็งยิง: แตะตำแหน่งบนตัวละครเพื่อยิง');
    });

    // Follow pointer smoothly with tactical crosshair in Aim mode (desktop + touch tap pulse)
    window.addEventListener('pointermove', (ev) => {
      if (this.sceneManager.getInteractionMode() !== 'aim') return;
      if (ev.pointerType === 'mouse') {
        this.crosshairEl.style.left = `${ev.clientX}px`;
        this.crosshairEl.style.top = `${ev.clientY}px`;
      }
    });
    window.addEventListener('pointerdown', (ev) => {
      if (this.sceneManager.getInteractionMode() !== 'aim') return;
      const target = ev.target as HTMLElement | null;
      if (target && target.id === 'render-canvas') {
        this.triggerHitPulse(ev.clientX, ev.clientY);
      }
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

    // X-Ray button & skin opacity slider
    this.xrayBtn.addEventListener('click', () => {
      const cur = this.sceneManager.getXRayState();
      this.sceneManager.setXRayMode(!cur.enabled);
    });
    this.xraySlider.addEventListener('input', () => {
      const pct = Number(this.xraySlider.value);
      this.xrayValEl.textContent = `${pct}%`;
      this.sceneManager.setXRayMode(true, pct / 100);
    });

    // Skeleton toggle
    this.skeletonBtn.addEventListener('click', () => {
      const next = !this.sceneManager.isSkeletonVisible();
      this.sceneManager.setSkeletonVisible(next);
      this.showToast(next ? 'แสดงโครงกระดูก (ซี่โครงและสันหลัง)' : 'ซ่อนโครงกระดูกเพื่อดูอวัยวะภายในชัดเจน');
    });

    // Slow-Mo toggle & Replay
    this.slowMoBtn.addEventListener('click', () => {
      const next = !this.sceneManager.isSlowMoEnabled();
      this.sceneManager.setSlowMoEnabled(next);
      this.slowMoBtn.classList.toggle('active', next);
      this.showToast(next ? 'เปิดอนิเมชัน Slow-Motion' : 'ปิด Slow-Motion (แสดงผลทันที)');
    });
    this.replayBtn.addEventListener('click', () => {
      const ok = this.sceneManager.replayLastShot();
      if (!ok) {
        this.showToast('ยังไม่มีนัดที่ยิงให้ดูซ้ำ');
      }
    });

    // Mute toggle
    this.muteBtn.addEventListener('click', () => {
      const nextMuted = !this.sceneManager.audio.isMuted();
      this.sceneManager.audio.setMuted(nextMuted);
      this.muteBtn.textContent = nextMuted ? '🔇' : '🔊';
      this.muteBtn.classList.toggle('active', !nextMuted);
      this.showToast(nextMuted ? 'ปิดเสียงปืน' : 'เปิดเสียงปืน');
    });

    // Reset all shots
    this.resetBtn.addEventListener('click', () => {
      this.sceneManager.resetAllShots();
      this.sceneManager.setXRayMode(false);
      this.resetReportUi();
      this.showToast('ล้างรอยกระสุนทั้งหมดแล้ว');
    });

    // Weapon selector buttons
    this.root.querySelectorAll<HTMLButtonElement>('.weapon-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const wId = btn.dataset.weapon as WeaponId;
        this.selectWeapon(wId);
      });
    });

    // Firing distance slider (1m - 50m)
    this.distSlider.addEventListener('input', () => {
      const m = Number(this.distSlider.value);
      this.sceneManager.setFiringDistance(m);
      this.distValEl.textContent = `${m}m`;
      this.updateWeaponSpecReadout();
    });

    // Report bottom sheet toggle
    this.reportToggleBtn.addEventListener('click', () => {
      this.setReportExpanded(!this.reportExpanded);
    });

    // Tools & Layers drawer
    const toolsBtn = this.root.querySelector<HTMLButtonElement>('#btn-tools')!;
    toolsBtn.addEventListener('click', () => {
      const hidden = this.toolsDrawerEl.classList.toggle('hidden');
      toolsBtn.classList.toggle('active', !hidden);
      if (!hidden) {
        this.calibDrawerEl.classList.add('hidden');
        this.root.querySelector('#btn-calib')?.classList.remove('active');
      }
    });
    this.root.querySelector('#btn-close-tools')?.addEventListener('click', () => {
      this.toolsDrawerEl.classList.add('hidden');
      toolsBtn.classList.remove('active');
    });

    // Background switcher
    const bgCycle: BackgroundPreset[] = ['dark', 'neutral', 'light'];
    this.bgBtn.addEventListener('click', () => {
      const cur = this.sceneManager.getBackgroundPreset();
      const next = bgCycle[(bgCycle.indexOf(cur) + 1) % bgCycle.length];
      this.sceneManager.setBackgroundPreset(next);
    });

    // Landmarks toggle
    this.landmarksCheckbox.addEventListener('change', () => {
      this.sceneManager.setLandmarksVisible(this.landmarksCheckbox.checked);
    });

    // Character mesh layer checkboxes
    this.root.querySelectorAll<HTMLInputElement>('.layer-checkbox').forEach((chk) => {
      chk.addEventListener('change', () => {
        const id = chk.dataset.layerId!;
        this.sceneManager.setMeshLayerVisible(id, chk.checked);
      });
    });
    this.root.querySelector('#btn-hide-outer')?.addEventListener('click', () => {
      this.sceneManager.getMeshLayers().forEach((l) => {
        if (l.category === 'hair' || l.category === 'clothing') {
          this.sceneManager.setMeshLayerVisible(l.id, false);
          const chk = this.root.querySelector<HTMLInputElement>(`.layer-checkbox[data-layer-id="${l.id}"]`);
          if (chk) chk.checked = false;
        }
      });
    });
    this.root.querySelector('#btn-show-all-layers')?.addEventListener('click', () => {
      this.sceneManager.getMeshLayers().forEach((l) => {
        this.sceneManager.setMeshLayerVisible(l.id, true);
        const chk = this.root.querySelector<HTMLInputElement>(`.layer-checkbox[data-layer-id="${l.id}"]`);
        if (chk) chk.checked = true;
      });
    });

    // Calibration Drawer (gear + shortcut 'C')
    const calibBtn = this.root.querySelector<HTMLButtonElement>('#btn-calib')!;
    const toggleCalib = () => {
      const hidden = this.calibDrawerEl.classList.toggle('hidden');
      calibBtn.classList.toggle('active', !hidden);
      if (!hidden) {
        this.toolsDrawerEl.classList.add('hidden');
        toolsBtn.classList.remove('active');
      }
    };
    calibBtn.addEventListener('click', toggleCalib);
    this.root.querySelector('#btn-close-calib')?.addEventListener('click', () => {
      this.calibDrawerEl.classList.add('hidden');
      calibBtn.classList.remove('active');
    });

    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key.toLowerCase() === 'c') {
        toggleCalib();
      } else if (e.key.toLowerCase() === 'r') {
        this.sceneManager.resetAllShots();
        this.resetReportUi();
      } else if (e.key === ' ') {
        e.preventDefault();
        const nextMode = this.sceneManager.getInteractionMode() === 'aim' ? 'orbit' : 'aim';
        this.sceneManager.setInteractionMode(nextMode);
      }
    });

    this.bindCalibrationControls();

    // Mobile Debug toggle
    const debugBtn = this.root.querySelector<HTMLButtonElement>('#btn-debug-toggle')!;
    debugBtn.addEventListener('click', () => {
      const hidden = this.debugPanelEl.classList.toggle('hidden');
      debugBtn.classList.toggle('active', !hidden);
      if (!hidden) {
        this.updateDebugPanel(this.sceneManager.getDebugTelemetry());
      }
    });
    this.root.querySelector('#btn-close-debug')?.addEventListener('click', () => {
      this.debugPanelEl.classList.add('hidden');
      debugBtn.classList.remove('active');
    });
  }

  private bindCalibrationControls(): void {
    const updateFromSliders = () => {
      const cfg = this.sceneManager.getCalibration();
      const getVal = (id: string) => Number((this.root.querySelector(`#${id}`) as HTMLInputElement).value);

      cfg.organRoot.position = {
        x: getVal('calib-pos-x'),
        y: getVal('calib-pos-y'),
        z: getVal('calib-pos-z'),
      };
      cfg.organRoot.scale = {
        x: getVal('calib-scl-x'),
        y: getVal('calib-scl-y'),
        z: getVal('calib-scl-z'),
      };
      cfg.perOrganOffsets[this.selectedCalibOrgan] = {
        x: getVal('calib-org-x'),
        y: getVal('calib-org-y'),
        z: getVal('calib-org-z'),
      };

      this.sceneManager.applyCalibration(cfg, true);
      this.updateCalibrationLabels(cfg);
    };

    const sliderIds = [
      'calib-pos-x',
      'calib-pos-y',
      'calib-pos-z',
      'calib-scl-x',
      'calib-scl-y',
      'calib-scl-z',
      'calib-org-x',
      'calib-org-y',
      'calib-org-z',
    ];
    for (const id of sliderIds) {
      this.root.querySelector<HTMLInputElement>(`#${id}`)?.addEventListener('input', updateFromSliders);
    }

    const organSelect = this.root.querySelector<HTMLSelectElement>('#calib-organ-select');
    organSelect?.addEventListener('change', () => {
      this.selectedCalibOrgan = organSelect.value as OrganId;
      this.syncCalibrationInputs(this.sceneManager.getCalibration());
    });

    this.root.querySelector('#btn-calib-reset')?.addEventListener('click', () => {
      const defaults = this.sceneManager.resetCalibration();
      this.syncCalibrationInputs(defaults);
      this.showToast('รีเซ็ตค่า Calibration เรียบร้อย');
    });

    this.root.querySelector('#btn-calib-copy')?.addEventListener('click', async () => {
      const json = JSON.stringify(this.sceneManager.getCalibration(), null, 2);
      try {
        await navigator.clipboard.writeText(json);
        this.showToast('คัดลอก Calibration JSON แล้ว');
      } catch {
        this.showToast('ไม่สามารถคัดลอกอัตโนมัติได้');
      }
    });
  }

  private syncCalibrationInputs(cfg: CalibrationConfig): void {
    const setSlider = (id: string, val: number) => {
      const el = this.root.querySelector<HTMLInputElement>(`#${id}`);
      if (el) el.value = String(val);
    };
    setSlider('calib-pos-x', cfg.organRoot.position.x);
    setSlider('calib-pos-y', cfg.organRoot.position.y);
    setSlider('calib-pos-z', cfg.organRoot.position.z);
    setSlider('calib-scl-x', cfg.organRoot.scale.x);
    setSlider('calib-scl-y', cfg.organRoot.scale.y);
    setSlider('calib-scl-z', cfg.organRoot.scale.z);

    const org = cfg.perOrganOffsets[this.selectedCalibOrgan] || { x: 0, y: 0, z: 0 };
    setSlider('calib-org-x', org.x);
    setSlider('calib-org-y', org.y);
    setSlider('calib-org-z', org.z);
    this.updateCalibrationLabels(cfg);
  }

  private updateCalibrationLabels(cfg: CalibrationConfig): void {
    const setNum = (id: string, txt: string) => {
      const el = this.root.querySelector(`#${id}-num`);
      if (el) el.textContent = txt;
    };
    setNum('calib-pos-x', cfg.organRoot.position.x.toFixed(3));
    setNum('calib-pos-y', cfg.organRoot.position.y.toFixed(3));
    setNum('calib-pos-z', cfg.organRoot.position.z.toFixed(3));
    setNum('calib-scl-x', cfg.organRoot.scale.x.toFixed(2));
    setNum('calib-scl-y', cfg.organRoot.scale.y.toFixed(2));
    setNum('calib-scl-z', cfg.organRoot.scale.z.toFixed(2));

    const org = cfg.perOrganOffsets[this.selectedCalibOrgan] || { x: 0, y: 0, z: 0 };
    setNum('calib-org-x', org.x.toFixed(3));
    setNum('calib-org-y', org.y.toFixed(3));
    setNum('calib-org-z', org.z.toFixed(3));
  }

  private triggerHitPulse(x: number, y: number): void {
    this.hitPulseEl.style.left = `${x}px`;
    this.hitPulseEl.style.top = `${y}px`;
    this.hitPulseEl.classList.remove('active');
    void this.hitPulseEl.offsetWidth; // trigger reflow
    this.hitPulseEl.classList.add('active');
  }

  selectWeapon(weaponId: WeaponId): void {
    this.sceneManager.setWeapon(weaponId);
    this.root.querySelectorAll<HTMLButtonElement>('.weapon-card').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.weapon === weaponId);
    });
    this.updateWeaponSpecReadout();
    const w = WEAPONS[weaponId];
    this.showToast(`เปลี่ยนปืน: ${w.name}`);
  }

  private updateWeaponSpecReadout(): void {
    const weapon = WEAPONS[this.sceneManager.getWeaponId()];
    const dist = this.sceneManager.getFiringDistance();
    const b = computeBallisticsAtDistance(weapon, dist);
    const closeBadge =
      dist <= 1.5 ? '<span class="spec-badge spec-warn">ระยะประชิด (เขม่า/รอยไหม้)</span>' : '';
    const extraBadge =
      weapon.category === 'shotgun'
        ? `<span class="spec-badge">กระจาย ±${b.effectiveSpreadDeg}° (×${weapon.pelletCount} เม็ด)</span>`
        : weapon.highVelocityYaw
          ? `<span class="spec-badge spec-hot">Shockwave ⌀${(b.effectiveTempCavityCm * 2).toFixed(1)}cm</span>`
          : weapon.expandsOnImpact
            ? `<span class="spec-badge spec-warn">หัวรูขยายตัว (JHP)</span>`
            : '';

    this.weaponSpecBarEl.innerHTML = `
      <span class="spec-title" style="color:${weapon.accentHex}">${weapon.name}</span>
      <span class="spec-mono">${b.impactVelocityMs} m/s</span>
      <span class="spec-mono">${b.impactEnergyJ.toLocaleString()} J</span>
      <span class="spec-mono">ทะลุ ~${b.effectivePenetrationCm} cm</span>
      ${extraBadge}
      ${closeBadge}
    `;
  }

  // --- Sync UI from Scene Callbacks ---
  syncModeUi(mode: InteractionMode): void {
    const isAim = mode === 'aim';
    this.modeOrbitBtn.classList.toggle('active', !isAim);
    this.modeAimBtn.classList.toggle('active', isAim);
    this.aimBannerEl.classList.toggle('hidden', !isAim);
    this.crosshairEl.classList.toggle('hidden', !isAim);
    document.body.classList.toggle('mode-aim-cursor', isAim);
    if (isAim) {
      this.crosshairEl.style.left = `${window.innerWidth * 0.5}px`;
      this.crosshairEl.style.top = `${window.innerHeight * 0.44}px`;
    }
  }

  syncXRayUi(enabled: boolean, opacity: number): void {
    this.xrayBtn.classList.toggle('active', enabled);
    const pct = Math.round(opacity * 100);
    this.xraySlider.value = String(pct);
    this.xrayValEl.textContent = `${pct}%`;
  }

  syncSkeletonUi(visible: boolean): void {
    this.skeletonBtn.classList.toggle('active', visible);
  }

  syncLandmarksUi(visible: boolean): void {
    this.landmarksCheckbox.checked = visible;
  }

  syncBackgroundUi(preset: BackgroundPreset): void {
    const label = preset === 'light' ? 'Light' : preset === 'neutral' ? 'Neutral' : 'Dark';
    this.bgBtn.innerHTML = `<span class="bg-swatch bg-swatch-${preset}"></span>พื้นหลัง: ${label}`;
  }

  updateDebugPanel(telemetry: DebugTelemetry): void {
    if (this.debugPanelEl.classList.contains('hidden')) return;
    const errText =
      telemetry.errors.length > 0 ? `\nErrors:\n- ${telemetry.errors.join('\n- ')}` : '\nErrors: none';
    this.debugContentEl.textContent =
      `FPS: ${telemetry.fps} | Shots: ${telemetry.totalShots}\n` +
      `Mesh: ${telemetry.lastMeshName}\n` +
      `Organ/Zone: ${telemetry.lastOrganId}\n` +
      `World: ${telemetry.lastWorldPoint}\n` +
      `Info: ${telemetry.lastHitSummary}${errText}`;
  }

  setReportExpanded(expanded: boolean): void {
    this.reportExpanded = expanded;
    this.reportSheetEl.classList.toggle('collapsed', !expanded);
    this.reportSheetEl.classList.toggle('expanded', expanded);
    this.reportToggleBtn.setAttribute('aria-expanded', String(expanded));
  }

  private resetReportUi(): void {
    this.reportHeaderBadgeEl.className = 'triage-pill triage-idle';
    this.reportHeaderBadgeEl.textContent = 'พร้อมจำลอง';
    this.reportHeaderSubEl.textContent = 'สลับเป็นโหมด "เล็งยิง" แล้วแตะบนตัวละคร';
    this.reportBodyEl.innerHTML = `
      <div class="report-empty">
        <p>ล้างรอยกระสุนแล้ว — กด <strong>🎯 เล็งยิง</strong> เพื่อเริ่มจำลองนัดใหม่</p>
        <p class="disclaimer-note">หมายเหตุ: แบบจำลองนี้จัดทำขึ้นเพื่อการศึกษาทางกายวิภาคศาสตร์และนิติวิทยาศาสตร์เท่านั้น ไม่ใช่คำแนะนำทางการแพทย์จริง</p>
      </div>
    `;
    this.setReportExpanded(false);
  }

  showShotReport(report: ShotReport): void {
    const triageShortMap = {
      green: 'Triage เขียว',
      yellow: 'Triage เหลือง',
      red: 'Triage แดง',
      black: 'Triage ดำ',
    };
    this.reportHeaderBadgeEl.className = `triage-pill triage-${report.triageLevel}`;
    this.reportHeaderBadgeEl.textContent = `นัด #${report.shotNumber} • ${triageShortMap[report.triageLevel]}`;

    const hitTargetsSummary =
      report.directOrgans.length > 0
        ? report.directOrgans.map((id) => ORGAN_MEDICAL_DATA[id].nameTh.split(' (')[0]).join(', ')
        : report.zonesHit.map((z) => ZONE_MEDICAL_DATA[z].nameTh).join(', ');
    this.reportHeaderSubEl.textContent = `${report.weapon.shortName} (${report.ballistics.distanceMeters}m) → ${hitTargetsSummary || 'บาดเจ็บเนื้อเยื่ออ่อน'}`;

    const statusText =
      report.weapon.pelletCount > 1
        ? `เข้าเป้า ${report.pelletsHitCount}/${report.weapon.pelletCount} เม็ด (ทะลุออก ${report.throughAndThroughCount} • ฝังใน ${report.retainedCount})`
        : report.throughAndThroughCount > 0
          ? 'ทะลุออก (Through-and-Through — พบแผลเข้า + แผลออก)'
          : 'กระสุนฝังค้างในร่างกาย (Retained Bullet — ไม่มีแผลออก)';

    const directChips = report.directOrgans
      .map(
        (id) =>
          `<span class="injury-chip chip-direct">🔴 โดนตรง: ${ORGAN_MEDICAL_DATA[id].nameTh}</span>`
      )
      .join('');

    const shockChips = report.shockwaveOrgans
      .map(
        (id) =>
          `<span class="injury-chip chip-shock">🟠 แรงอัดช็อกเวฟ: ${ORGAN_MEDICAL_DATA[id].nameTh}</span>`
      )
      .join('');

    const zoneCards = report.zonesHit
      .map((zId) => {
        const z = ZONE_MEDICAL_DATA[zId];
        return `
          <div class="zone-alert-box">
            <div class="zone-alert-title">📍 โซนกายวิภาค: ${z.nameTh} (${z.nameEn})</div>
            <div class="zone-alert-meta"><strong>ความเสี่ยงหลอดเลือด:</strong> ${z.majorVesselsTh}</div>
            <div class="zone-alert-meta"><strong>ความเสี่ยงกระดูก/โครงสร้าง:</strong> ${z.boneRiskTh}</div>
          </div>`;
      })
      .join('');

    this.reportBodyEl.innerHTML = `
      <!-- Triage & Survival Banner -->
      <div class="triage-banner triage-banner-${report.triageLevel}">
        <div class="triage-banner-title">${report.triageLabelTh}</div>
        <div class="triage-banner-window">⏱ หน้าต่างเวลาวิกฤต (Survival Window): ${report.survivalWindowTh}</div>
      </div>

      <!-- 1. Ballistic & Forensic Summary -->
      <div class="report-section">
        <h3>1. สรุปวิถีกระสุนและนิติเวชศาสตร์</h3>
        <div class="forensic-grid">
          <div><span>อาวุธ / กระสุน</span><strong>${report.weapon.name}</strong></div>
          <div><span>ระยะยิง</span><strong>${report.ballistics.distanceMeters} เมตร (${report.forensic.rangeClassTh.split(' (')[0]})</strong></div>
          <div><span>ความเร็ว / พลังงานกระทบ</span><strong>${report.ballistics.impactVelocityMs} m/s • ${report.ballistics.impactEnergyJ.toLocaleString()} J</strong></div>
          <div><span>สถานะการทะลุ</span><strong>${statusText}</strong></div>
        </div>
        <div class="forensic-note">
          <strong>ลักษณะปากแผลทางนิติเวช:</strong> ${report.forensic.entryWoundCharacteristicsTh}
        </div>
      </div>

      <!-- 2. Injured Organs / Zones -->
      <div class="report-section">
        <h3>2. อวัยวะและโครงสร้างที่บาดเจ็บ</h3>
        ${
          directChips || shockChips
            ? `<div class="injury-chip-list">${directChips}${shockChips}</div>`
            : ''
        }
        ${zoneCards}
      </div>

      <!-- 3. Pathophysiology -->
      <div class="report-section">
        <h3>3. กลไกพยาธิสรีรวิทยา (Pathophysiology)</h3>
        <ul class="medical-list">
          ${report.pathophysiologyTh.map((item) => `<li>${item}</li>`).join('')}
        </ul>
      </div>

      <!-- 4. ATLS / TCCC First Aid -->
      <div class="report-section">
        <h3>4. แนวทางการกู้ชีพและปฐมพยาบาลเบื้องต้น (ATLS / TCCC)</h3>
        <ul class="medical-list list-atls">
          ${report.firstAidAtlsTh.map((item) => `<li>${item}</li>`).join('')}
        </ul>
      </div>

      <p class="disclaimer-note">
        ⚠️ ข้อจำกัดความรับผิดชอบ (Educational Disclaimer): ข้อมูลและแบบจำลองวิถีกระสุนนี้จัดทำขึ้นเพื่อการศึกษาทางกายวิภาคศาสตร์ สรีรวิทยา และนิติวิทยาศาสตร์เท่านั้น ไม่สามารถใช้แทนการวินิจฉัยหรือการรักษาทางการแพทย์จริงได้
      </p>
    `;

    // On desktop open immediately; on mobile keep compact pill or open gently so user sees the 3D slow-mo first, then easily tap to expand!
    const isMobile = window.innerWidth <= 900;
    if (!isMobile) {
      this.setReportExpanded(true);
    } else {
      // Auto-expand smoothly after the slow-motion bullet finishes so mobile user watches the impact first!
      const delay = this.sceneManager.isSlowMoEnabled() ? 1350 : 250;
      window.setTimeout(() => {
        if (this.sceneManager.getDebugTelemetry().totalShots === report.shotNumber) {
          this.setReportExpanded(true);
        }
      }, delay);
    }
  }

  showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('visible');
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('visible');
    }, 2200);
  }
}
