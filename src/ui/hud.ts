import { CHARACTER_LIST, CHARACTER_PROFILES } from '../config/characters';
import { AMMO_TYPES, getCompatibleAmmoForCategory } from '../data/ammoTypes';
import { ORGAN_MEDICAL_DATA, ZONE_MEDICAL_DATA } from '../data/medicalData';
import { computeBallisticsAtDistance, WEAPON_LIST, WEAPONS } from '../data/weapons';
import { BLADE_PRESET_LIST, type BladePresetId } from '../scene/bladePresets';
import type { BallisticsSceneManager } from '../scene/BallisticsSceneManager';
import type { StabAimDirectionMode } from '../scene/stabController';
import type { StabTraumaReport } from '../scene/stabEngine';
import type { QuickArcOrientation, SlashUiState } from '../scene/slashController';
import type { SlashTraumaReport } from '../scene/slashEngine';
import { SLASH_WEAPON_LIST, type SlashWeaponId } from '../scene/slashWeapons';
import type {
  AmmoTypeId,
  BackgroundPreset,
  CalibrationConfig,
  CameraPreset,
  CharacterId,
  DebugTelemetry,
  GraphicsQualityMode,
  InteractionMode,
  OrganId,
  ReplayScrubberState,
  ShotReport,
  SimulatorMode,
  SlowMoSpeed,
  TimeLapseState,
  VitalsTimeframeMin,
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

const SPEED_CYCLE: SlowMoSpeed[] = ['normal', 'slow', 'ultra'];
const SPEED_SHORT_LABEL: Record<SlowMoSpeed, string> = {
  normal: '0.4s',
  slow: '2.0s',
  ultra: '4.0s',
};

const TIMELAPSE_SNAPS: VitalsTimeframeMin[] = [0, 5, 15, 30];

const FEATURED_LAYER_ORDER = ['Object_556', 'Object_560', 'Object_561'];

export class BallisticsHudController {
  private readonly root: HTMLElement;
  private readonly sceneManager: BallisticsSceneManager;

  // Mode & Crosshair
  private simFirearmBtn!: HTMLButtonElement;
  private simStabBtn!: HTMLButtonElement;
  private simSlashBtn!: HTMLButtonElement;
  private firearmModeSwitcherEl!: HTMLElement;
  private modeOrbitBtn!: HTMLButtonElement;
  private modeAimBtn!: HTMLButtonElement;
  private crosshairEl!: HTMLElement;
  private hitPulseEl!: HTMLElement;

  // Standalone Stab Mode Controls
  private stabControlsPanelEl!: HTMLElement;
  private stabForceSlider!: HTMLInputElement;
  private stabForceValEl!: HTMLElement;
  private stabRollSlider!: HTMLInputElement;
  private stabRollValEl!: HTMLElement;
  private stabAimCameraBtn!: HTMLButtonElement;
  private stabAimNormalBtn!: HTMLButtonElement;
  private stabWithdrawBtn!: HTMLButtonElement;
  private stabExecuteBtn!: HTMLButtonElement;

  // Standalone Slash Mode Controls
  private slashControlsPanelEl!: HTMLElement;
  private slashDrawBtn!: HTMLButtonElement;
  private slashClearBtn!: HTMLButtonElement;
  private slashForceSlider!: HTMLInputElement;
  private slashForceValEl!: HTMLElement;
  private slashPitchSlider!: HTMLInputElement;
  private slashPitchValEl!: HTMLElement;
  private slashExecuteBtn!: HTMLButtonElement;

  // Minimal Top Bar
  private resetBtn!: HTMLButtonElement;
  private menuBtn!: HTMLButtonElement;

  // Collapsible Dual-Mode Replay Scrubber & Time-Lapse Bar (Single Bar!)
  private scrubberWrapEl!: HTMLElement;
  private scrubberExpandedEl!: HTMLElement;
  private scrubberCollapsedBtn!: HTMLButtonElement;
  private scrubberModeBtn!: HTMLButtonElement;
  private scrubberPlayBtn!: HTMLButtonElement;
  private scrubberSlider!: HTMLInputElement;
  private scrubberPhaseEl!: HTMLElement;
  private scrubberSpeedBtn!: HTMLButtonElement;
  private scrubberCollapsed = false;
  private scrubberMode: 'slowmo' | 'timelapse' = 'slowmo';

  // Compact Bottom Bar
  private weaponPillBtn!: HTMLButtonElement;
  private weaponPillLabelEl!: HTMLElement;
  private xrayBtn!: HTMLButtonElement;
  private xraySlider!: HTMLInputElement;
  private reportTriggerBtn!: HTMLButtonElement;

  // Pop-up Sheets (Weapon, Report, Menu, Calibration, Debug)
  private weaponSheetEl!: HTMLElement;
  private ammoGridEl!: HTMLElement;
  private weaponSpecBarEl!: HTMLElement;
  private distSlider!: HTMLInputElement;
  private distValEl!: HTMLElement;

  private reportSheetEl!: HTMLElement;
  private reportHeaderBadgeEl!: HTMLElement;
  private reportHeaderSubEl!: HTMLElement;
  private reportBodyEl!: HTMLElement;

  private menuDrawerEl!: HTMLElement;
  private autoXRayCheckbox!: HTMLInputElement;
  private skeletonCheckbox!: HTMLInputElement;
  private landmarksCheckbox!: HTMLInputElement;
  private pinsCheckbox!: HTMLInputElement;
  private soundCheckbox!: HTMLInputElement;
  private bgBtn!: HTMLButtonElement;

  private calibDrawerEl!: HTMLElement;
  private debugPanelEl!: HTMLElement;
  private debugContentEl!: HTMLElement;
  private toastEl!: HTMLElement;

  private selectedCalibOrgan: OrganId = 'heart';
  private selectedVitalsTime: VitalsTimeframeMin = 0;
  private toastTimer: number | null = null;
  private latestReport: ShotReport | null = null;
  private latestStabReport: StabTraumaReport | null = null;
  private latestSlashReport: SlashTraumaReport | null = null;

  constructor(root: HTMLElement, sceneManager: BallisticsSceneManager) {
    this.root = root;
    this.sceneManager = sceneManager;
    this.renderShell();
    this.bindEvents();
    this.renderAmmoGrid();
    this.updateWeaponReadouts();
    this.syncModeUi(this.sceneManager.getInteractionMode());
  }

  private renderShell(): void {
    const xray = this.sceneManager.getXRayState();
    const layers = this.sceneManager.getMeshLayers();
    const activeWeaponId = this.sceneManager.getWeaponId();
    const dist = this.sceneManager.getFiringDistance();

    this.root.innerHTML = `
      <!-- Tactical Aim Reticle & Tap Pulse (behind HUD panels) -->
      <div id="aim-crosshair" class="aim-crosshair hidden" aria-hidden="true">
        <div class="crosshair-ring"></div>
        <div class="crosshair-dot"></div>
      </div>
      <div id="hit-pulse" class="hit-pulse" aria-hidden="true"></div>

      <!-- Minimal Single-Row Floating Top Bar -->
      <header class="hud-topbar glass-panel hud-interactive">
        <div class="topbar-left-group">
          <div class="mode-switcher sim-mode-switcher" role="group" aria-label="Simulator Mode">
            <button type="button" id="btn-sim-firearm" class="mode-btn active">🔫 Firearm</button>
            <button type="button" id="btn-sim-stab" class="mode-btn mode-stab">🗡 Stab</button>
            <button type="button" id="btn-sim-slash" class="mode-btn mode-slash">⚔ Slash</button>
          </div>

          <div id="firearm-mode-switcher" class="mode-switcher" role="group" aria-label="โหมดการควบคุม">
            <button type="button" id="btn-mode-orbit" class="mode-btn active">🔄 หมุนดู</button>
            <button type="button" id="btn-mode-aim" class="mode-btn mode-aim">🎯 เล็งยิง</button>
          </div>
        </div>

        <div class="topbar-actions">
          <button type="button" id="btn-reset-shots" class="btn btn-danger" title="ล้างรอยแผลทั้งหมด">🗑 ล้าง</button>
          <button type="button" id="btn-menu" class="btn" title="เมนูตั้งค่าฉาก มุมกล้อง และเครื่องมือ">☰ เมนู</button>
        </div>
      </header>

      <!-- Middle Floating Drawers (Hidden by default -> unobstructed 3D viewport) -->
      <main class="hud-middle">
        <!-- Unified Menu Drawer (Secondary controls moved here) -->
        <section id="menu-drawer" class="floating-drawer glass-panel hud-interactive hidden">
          <div class="card-header">
            <div>
              <h2>เมนูควบคุมและตั้งค่าฉาก</h2>
              <div class="en-sub">Camera, Display, Audio &amp; Layers</div>
            </div>
            <button type="button" id="btn-close-menu" class="close-btn" aria-label="ปิดเมนู">×</button>
          </div>

          <div class="control-group">
            <span class="section-label">ตัวละคร 3D (Subject Model)</span>
            <div class="segmented-group char-group" role="group" aria-label="เลือกตัวละคร">
              ${CHARACTER_LIST.map(
                (ch) => `
                <button
                  type="button"
                  class="btn char-btn ${ch.id === this.sceneManager.getCharacterId() ? 'active' : ''}"
                  data-char="${ch.id}"
                >${ch.nameTh}</button>`
              ).join('')}
            </div>
          </div>

          <div class="control-group">
            <span class="section-label">มุมกล้อง (Camera Presets)</span>
            <div class="segmented-group full-width" role="group" aria-label="มุมกล้อง">
              <button type="button" class="btn cam-btn active" data-cam="front">หน้า</button>
              <button type="button" class="btn cam-btn" data-cam="right">ขวา</button>
              <button type="button" class="btn cam-btn" data-cam="back">หลัง</button>
              <button type="button" class="btn cam-btn" data-cam="iso">3D</button>
            </div>
          </div>

          <div class="control-group">
            <span class="section-label">ความเร็วภาพช้า (Slow-Motion Speed)</span>
            <div class="segmented-group speed-group" role="group" aria-label="ความเร็วภาพช้า">
              <button type="button" class="btn speed-btn" data-speed="normal">ปกติ 0.4s</button>
              <button type="button" class="btn speed-btn active" data-speed="slow">Slow 2.0s</button>
              <button type="button" class="btn speed-btn" data-speed="ultra">Ultra 4.0s</button>
            </div>
          </div>

          <div class="control-group">
            <span class="section-label">โหมดกราฟิก (Graphics Mode)</span>
            <div class="segmented-group char-group" role="group" aria-label="โหมดกราฟิก">
              <button type="button" class="btn gfx-btn active" data-gfx="high">✨ สมจริง (High)</button>
              <button type="button" class="btn gfx-btn" data-gfx="smooth">⚡ ลื่นไหล (Smooth)</button>
            </div>
          </div>

          <div class="control-group">
            <span class="section-label">การแสดงผลและเสียง</span>
            <label class="layer-item">
              <span>ยิงปุ๊บเปลี่ยนเป็นโหมด X-Ray ทันที</span>
              <input type="checkbox" id="chk-auto-xray" ${this.sceneManager.isAutoXRayOnShotEnabled() ? 'checked' : ''} />
            </label>
            <label class="layer-item">
              <span>แสดงป้ายจุดเข้า / จุดออก / ฝังใน</span>
              <input type="checkbox" id="chk-pins" checked />
            </label>
            <label class="layer-item">
              <span>แสดงโครงกระดูก (ซี่โครงและสันหลัง)</span>
              <input type="checkbox" id="chk-skeleton" checked />
            </label>
            <label class="layer-item">
              <span>แสดงป้ายระนาบกายวิภาค (Landmarks)</span>
              <input type="checkbox" id="chk-landmarks" />
            </label>
            <label class="layer-item">
              <span>เสียงยิงปืนสังเคราะห์ (Web Audio)</span>
              <input type="checkbox" id="chk-sound" checked />
            </label>
          </div>

          <div class="control-group">
            <span class="section-label">เครื่องมือด่วน</span>
            <div class="menu-btn-grid">
              <button type="button" id="btn-replay" class="btn">▶ ดูซ้ำนัดล่าสุด</button>
              <button type="button" id="btn-bg-mode" class="btn"><span class="bg-swatch bg-swatch-dark"></span>พื้นหลัง: Dark</button>
              <button type="button" id="btn-open-calib" class="btn">⚙ Calibration</button>
              <button type="button" id="btn-toggle-debug" class="btn">🐞 Debug</button>
            </div>
          </div>

          <div class="control-group" style="margin-bottom:0;">
            <div class="panel-header-row">
              <span id="layers-count-label" class="section-label">ชิ้นส่วนตัวละคร (Layers • ${layers.length})</span>
              <div style="display:flex;gap:4px;">
                <button type="button" id="btn-hide-outer" class="btn btn-xs">ซ่อนผม/ผ้า</button>
                <button type="button" id="btn-show-all-layers" class="btn btn-xs">ทั้งหมด</button>
              </div>
            </div>
            <div id="layer-list" class="layer-list"></div>
          </div>
        </section>

        <!-- Calibration Drawer -->
        <section id="calib-drawer" class="floating-drawer glass-panel hud-interactive hidden">
          <div class="card-header">
            <div>
              <h2>Calibration Mode</h2>
              <div class="en-sub">Organ Alignment &amp; Fine Offsets</div>
            </div>
            <button type="button" id="btn-close-calib" class="close-btn" aria-label="ปิด">×</button>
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

        <!-- Debug Overlay (Only shown when toggled from Menu) -->
        <section id="debug-panel" class="debug-panel glass-panel hud-interactive hidden">
          <div class="panel-header-row" style="margin-bottom:4px;">
            <span class="section-label">Mobile Debug</span>
            <button type="button" id="btn-close-debug" class="close-btn">×</button>
          </div>
          <pre id="debug-content" class="debug-pre">Ready</pre>
        </section>
      </main>

      <!-- Bottom Area: Pop-up Sheets (Hidden by default) + Replay Scrubber + Compact Dock -->
      <div class="hud-bottom-stack">
        <!-- Pop-up Sheet 1: Weapon, Ammo & Firing Distance Selector -->
        <section id="weapon-sheet" class="popup-sheet glass-panel hud-interactive hidden">
          <div class="sheet-top-header">
            <div>
              <strong>เลือกปืน กระสุน และระยะยิง</strong>
              <span class="sheet-sub">Weapons, Ammo Types &amp; Distance (0.05m – 50m)</span>
            </div>
            <button type="button" id="btn-close-weapon-sheet" class="close-btn" aria-label="ปิด">×</button>
          </div>

          <div class="weapon-grid" role="radiogroup" aria-label="เลือกชนิดปืน">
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

          <div class="ammo-section-label">ชนิดกระสุน (Ammunition Type)</div>
          <div id="ammo-grid" class="ammo-grid" role="radiogroup" aria-label="เลือกชนิดกระสุน"></div>

          <div id="weapon-spec-bar" class="weapon-spec-bar"></div>

          <div class="distance-slider-box">
            <label for="slider-distance">ระยะยิง (Distance)</label>
            <input id="slider-distance" type="range" min="0.05" max="50" step="0.05" value="${dist}" />
            <span id="val-distance" class="slider-num">${dist}m</span>
          </div>
        </section>

        <!-- Pop-up Sheet 2: Forensic & Medical Report Bottom Sheet -->
        <section id="report-sheet" class="popup-sheet report-sheet glass-panel hud-interactive hidden">
          <div class="report-sheet-top">
            <div class="report-drag-pill"></div>
            <div class="report-header-row">
              <div class="report-header-left">
                <span id="report-triage-pill" class="triage-pill triage-idle">รายงานการแพทย์</span>
                <span id="report-header-sub" class="report-header-sub">ยังไม่มีข้อมูลการยิง</span>
              </div>
              <button type="button" id="btn-close-report" class="close-btn" aria-label="พับรายงาน">×</button>
            </div>
          </div>
          <div id="report-body" class="report-body"></div>
        </section>

        <!-- Collapsible Dual-Mode Replay Scrubber & Blood Time-Lapse Bar (Single Bar) -->
        <div id="replay-scrubber-wrap" class="replay-scrubber-wrap hidden">
          <div id="replay-scrubber-bar" class="replay-scrubber glass-panel hud-interactive">
            <button type="button" id="btn-scrubber-mode" class="scrubber-mode-btn" title="สลับระหว่าง ภาพช้าวิถีกระสุน กับ ไทม์แลปส์เลือด/ชีพจร (+เวลา)">⏱ วิถี</button>
            <button type="button" id="btn-scrubber-play" class="scrubber-icon-btn" title="เล่น / หยุด">▶</button>
            <div class="scrubber-track-col">
              <div class="scrubber-meta-row">
                <span id="scrubber-phase" class="scrubber-phase">1/3 พุ่งผ่านอากาศ</span>
              </div>
              <input
                id="slider-scrubber"
                class="scrubber-slider"
                type="range"
                min="0"
                max="1000"
                step="1"
                value="0"
                aria-label="เลื่อนดูวิถีกระสุนหรือไทม์แลปส์การเสียเลือด"
              />
            </div>
            <button type="button" id="btn-scrubber-speed" class="scrubber-speed-btn" title="สลับความเร็วภาพช้า / ข้ามเวลา">2.0s</button>
            <button type="button" id="btn-scrubber-collapse" class="scrubber-collapse-btn" title="พับแถบเวลา">▾</button>
          </div>
          <button type="button" id="btn-scrubber-expand" class="scrubber-expand-pill glass-panel hud-interactive hidden" title="เปิดแถบ Replay &amp; Time-Lapse">
            ⏱ ไทม์ไลน์ ▴
          </button>
        </div>

        <!-- Standalone Stab Mode Controls (shown ONLY in Stab Mode) -->
        <section id="stab-controls-panel" class="stab-controls-panel glass-panel hud-interactive hidden" aria-label="Stab Mode Controls">
          <div class="stab-preset-grid" role="radiogroup" aria-label="Blade Weapon Preset">
            ${BLADE_PRESET_LIST.map(
              (b) => `
              <button
                type="button"
                class="stab-preset-btn ${b.id === 'chef_knife' ? 'active' : ''}"
                data-blade="${b.id}"
                title="${b.name} (${b.bladeLengthCm} cm)"
              >
                <span class="stab-preset-name">${b.shortName}</span>
                <span class="stab-preset-len">${b.bladeLengthCm}cm</span>
              </button>`
            ).join('')}
          </div>

          <div class="stab-sliders-row">
            <div class="stab-slider-cell">
              <div class="stab-slider-hdr">
                <label for="slider-stab-force">Thrust Force</label>
                <span id="val-stab-force" class="slider-num">260 N</span>
              </div>
              <input id="slider-stab-force" type="range" min="50" max="600" step="5" value="260" />
            </div>
            <div class="stab-slider-cell">
              <div class="stab-slider-hdr">
                <label for="slider-stab-roll">Blade Roll</label>
                <span id="val-stab-roll" class="slider-num">0°</span>
              </div>
              <input id="slider-stab-roll" type="range" min="-180" max="180" step="1" value="0" />
            </div>
          </div>

          <div class="stab-actions-row">
            <div class="segmented-group stab-aim-group" role="group" aria-label="Aim Direction">
              <button type="button" id="btn-stab-aim-camera" class="btn btn-xs active">Camera Angle</button>
              <button type="button" id="btn-stab-aim-normal" class="btn btn-xs">Surface Normal</button>
            </div>
            <button type="button" id="btn-stab-withdraw" class="btn btn-xs stab-withdraw-btn" title="Toggle Leave Embedded vs. Withdraw Blade">Embedded</button>
            <button type="button" id="btn-stab-execute" class="btn stab-execute-btn" disabled>🗡 Execute Stab</button>
          </div>
        </section>

        <!-- Standalone Slash Mode Controls (shown ONLY in Slash Mode) -->
        <section id="slash-controls-panel" class="stab-controls-panel slash-controls-panel glass-panel hud-interactive hidden" aria-label="Slash Mode Controls">
          <div class="stab-preset-grid" role="radiogroup" aria-label="Slash Weapon Preset">
            ${SLASH_WEAPON_LIST.map(
              (w) => `
              <button
                type="button"
                class="stab-preset-btn slash-preset-btn ${w.id === 'katana' ? 'active' : ''}"
                data-slash-weapon="${w.id}"
                title="${w.name} (${w.woundClass}, max ${w.maxContactLengthCm} cm)"
              >
                <span class="stab-preset-name">${w.shortName}</span>
                <span class="stab-preset-len">${w.woundClass === 'chop' ? `Chop ≤${w.maxContactLengthCm}cm` : `${w.maxBaseCutDepthCm}cm`}</span>
              </button>`
            ).join('')}
          </div>

          <div class="stab-sliders-row">
            <div class="stab-slider-cell">
              <div class="stab-slider-hdr">
                <label for="slider-slash-force">Swing Force</label>
                <span id="val-slash-force" class="slider-num">320 N</span>
              </div>
              <input id="slider-slash-force" type="range" min="80" max="700" step="10" value="320" />
            </div>
            <div class="stab-slider-cell">
              <div class="stab-slider-hdr">
                <label for="slider-slash-pitch">Blade Pitch</label>
                <span id="val-slash-pitch" class="slider-num">0°</span>
              </div>
              <input id="slider-slash-pitch" type="range" min="-45" max="45" step="1" value="0" />
            </div>
          </div>

          <div class="stab-actions-row">
            <button type="button" id="btn-slash-draw" class="btn btn-xs slash-draw-btn">✏️ Draw Slash</button>
            <button type="button" id="btn-slash-clear" class="btn btn-xs">Clear Arc</button>
            <div class="segmented-group slash-quick-group" role="group" aria-label="Quick Preset Arc">
              <button type="button" class="btn btn-xs slash-quick-btn active" data-quick-arc="horizontal">Horizontal</button>
              <button type="button" class="btn btn-xs slash-quick-btn" data-quick-arc="diag_down">Diag Down</button>
              <button type="button" class="btn btn-xs slash-quick-btn" data-quick-arc="diag_up">Diag Up</button>
            </div>
            <button type="button" id="btn-slash-execute" class="btn stab-execute-btn slash-execute-btn" disabled>⚔ Execute Slash</button>
          </div>
        </section>

        <!-- Minimal Single-Row Bottom Floating Bar -->
        <footer class="bottom-compact-bar glass-panel hud-interactive">
          <button type="button" id="btn-weapon-sheet" class="compact-weapon-btn" title="แตะเพื่อเปลี่ยนปืนและปรับระยะยิง">
            <span id="weapon-pill-label">G19 FMJ · 5m</span>
            <span class="pill-caret">▾</span>
          </button>

          <div class="compact-xray-wrap">
            <button type="button" id="btn-xray" class="btn btn-xray-pill ${xray.enabled ? 'active' : ''}" title="เปิด/ปิดโหมด X-Ray">X-Ray</button>
            <input
              id="slider-xray"
              class="mini-xray-slider"
              type="range"
              min="0"
              max="100"
              step="1"
              value="${Math.round(xray.opacity * 100)}"
              aria-label="ความโปร่งใสผิว X-Ray"
            />
          </div>

          <button type="button" id="btn-report-trigger" class="report-trigger-btn hidden" title="เปิดอ่านรายงานการแพทย์และนิติเวช">
            📋 รายงาน ▲
          </button>
        </footer>
      </div>

      <div id="hud-toast" class="toast"></div>
    `;

    this.simFirearmBtn = this.root.querySelector('#btn-sim-firearm')!;
    this.simStabBtn = this.root.querySelector('#btn-sim-stab')!;
    this.simSlashBtn = this.root.querySelector('#btn-sim-slash')!;
    this.firearmModeSwitcherEl = this.root.querySelector('#firearm-mode-switcher')!;
    this.modeOrbitBtn = this.root.querySelector('#btn-mode-orbit')!;
    this.modeAimBtn = this.root.querySelector('#btn-mode-aim')!;
    this.crosshairEl = this.root.querySelector('#aim-crosshair')!;
    this.hitPulseEl = this.root.querySelector('#hit-pulse')!;

    this.stabControlsPanelEl = this.root.querySelector('#stab-controls-panel')!;
    this.stabForceSlider = this.root.querySelector('#slider-stab-force')!;
    this.stabForceValEl = this.root.querySelector('#val-stab-force')!;
    this.stabRollSlider = this.root.querySelector('#slider-stab-roll')!;
    this.stabRollValEl = this.root.querySelector('#val-stab-roll')!;
    this.stabAimCameraBtn = this.root.querySelector('#btn-stab-aim-camera')!;
    this.stabAimNormalBtn = this.root.querySelector('#btn-stab-aim-normal')!;
    this.stabWithdrawBtn = this.root.querySelector('#btn-stab-withdraw')!;
    this.stabExecuteBtn = this.root.querySelector('#btn-stab-execute')!;

    this.slashControlsPanelEl = this.root.querySelector('#slash-controls-panel')!;
    this.slashDrawBtn = this.root.querySelector('#btn-slash-draw')!;
    this.slashClearBtn = this.root.querySelector('#btn-slash-clear')!;
    this.slashForceSlider = this.root.querySelector('#slider-slash-force')!;
    this.slashForceValEl = this.root.querySelector('#val-slash-force')!;
    this.slashPitchSlider = this.root.querySelector('#slider-slash-pitch')!;
    this.slashPitchValEl = this.root.querySelector('#val-slash-pitch')!;
    this.slashExecuteBtn = this.root.querySelector('#btn-slash-execute')!;

    this.resetBtn = this.root.querySelector('#btn-reset-shots')!;
    this.menuBtn = this.root.querySelector('#btn-menu')!;

    this.scrubberWrapEl = this.root.querySelector('#replay-scrubber-wrap')!;
    this.scrubberExpandedEl = this.root.querySelector('#replay-scrubber-bar')!;
    this.scrubberCollapsedBtn = this.root.querySelector('#btn-scrubber-expand')!;
    this.scrubberModeBtn = this.root.querySelector('#btn-scrubber-mode')!;
    this.scrubberPlayBtn = this.root.querySelector('#btn-scrubber-play')!;
    this.scrubberSlider = this.root.querySelector('#slider-scrubber')!;
    this.scrubberPhaseEl = this.root.querySelector('#scrubber-phase')!;
    this.scrubberSpeedBtn = this.root.querySelector('#btn-scrubber-speed')!;

    this.weaponPillBtn = this.root.querySelector('#btn-weapon-sheet')!;
    this.weaponPillLabelEl = this.root.querySelector('#weapon-pill-label')!;
    this.xrayBtn = this.root.querySelector('#btn-xray')!;
    this.xraySlider = this.root.querySelector('#slider-xray')!;
    this.reportTriggerBtn = this.root.querySelector('#btn-report-trigger')!;

    this.weaponSheetEl = this.root.querySelector('#weapon-sheet')!;
    this.ammoGridEl = this.root.querySelector('#ammo-grid')!;
    this.weaponSpecBarEl = this.root.querySelector('#weapon-spec-bar')!;
    this.distSlider = this.root.querySelector('#slider-distance')!;
    this.distValEl = this.root.querySelector('#val-distance')!;

    this.reportSheetEl = this.root.querySelector('#report-sheet')!;
    this.reportHeaderBadgeEl = this.root.querySelector('#report-triage-pill')!;
    this.reportHeaderSubEl = this.root.querySelector('#report-header-sub')!;
    this.reportBodyEl = this.root.querySelector('#report-body')!;

    this.menuDrawerEl = this.root.querySelector('#menu-drawer')!;
    this.autoXRayCheckbox = this.root.querySelector('#chk-auto-xray')!;
    this.skeletonCheckbox = this.root.querySelector('#chk-skeleton')!;
    this.landmarksCheckbox = this.root.querySelector('#chk-landmarks')!;
    this.pinsCheckbox = this.root.querySelector('#chk-pins')!;
    this.soundCheckbox = this.root.querySelector('#chk-sound')!;
    this.bgBtn = this.root.querySelector('#btn-bg-mode')!;

    this.calibDrawerEl = this.root.querySelector('#calib-drawer')!;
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

  private closeAllPopups(except?: HTMLElement): void {
    const panels = [this.menuDrawerEl, this.calibDrawerEl, this.weaponSheetEl, this.reportSheetEl];
    for (const p of panels) {
      if (p !== except) p.classList.add('hidden');
    }
    if (except !== this.menuDrawerEl) this.menuBtn.classList.remove('active');
    if (except !== this.weaponSheetEl) this.weaponPillBtn.classList.remove('active');
  }

  private bindEvents(): void {
    // Simulator Mode switcher (Firearm vs Standalone Stab Mode)
    this.simFirearmBtn.addEventListener('click', () => {
      this.closeAllPopups();
      this.sceneManager.setSimulatorMode('firearm');
      this.showToast('โหมดอาวุธปืน (Firearm Ballistics)');
    });
    this.simStabBtn.addEventListener('click', () => {
      this.closeAllPopups();
      this.sceneManager.setSimulatorMode('stab');
      this.showToast('โหมดอาวุธมีคม (Stab Mode): หมุนมุมกล้องแล้วแตะบนร่างกายเพื่อเล็งจุดแทง');
    });
    this.simSlashBtn.addEventListener('click', () => {
      this.closeAllPopups();
      this.sceneManager.setSimulatorMode('slash');
      this.showToast('โหมดฟัน/สับ (Slash Mode): แตะร่างกายเพื่อวางแนวฟันด่วน หรือกด Draw Slash เพื่อลากเส้นฟัน');
    });

    // Standalone Slash Mode controls
    this.root.querySelectorAll<HTMLButtonElement>('.slash-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const wId = btn.dataset.slashWeapon as SlashWeaponId;
        this.sceneManager.getSlashController()?.setPresetId(wId);
        this.root.querySelectorAll('.slash-preset-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    this.slashDrawBtn.addEventListener('click', () => {
      const ctrl = this.sceneManager.getSlashController();
      if (!ctrl) return;
      const next = !ctrl.isDrawMode();
      ctrl.setDrawMode(next);
      if (next) {
        this.showToast('Draw Slash: ลากนิ้วข้ามตัวละครเพื่อกำหนดแนวฟัน (ปล่อยนิ้วเพื่อกลับสู่หมุนมุมกล้อง)');
      }
    });

    this.slashClearBtn.addEventListener('click', () => {
      this.sceneManager.getSlashController()?.clearArc();
    });

    this.root.querySelectorAll<HTMLButtonElement>('.slash-quick-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const orient = btn.dataset.quickArc as QuickArcOrientation;
        this.sceneManager.getSlashController()?.setQuickArcOrientation(orient);
        this.root.querySelectorAll('.slash-quick-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.showToast(`Quick Arc (${btn.textContent?.trim() ?? orient}): แตะ 1 จุดบนร่างกายเพื่อวางแนวฟัน`);
      });
    });

    this.slashForceSlider.addEventListener('input', () => {
      const val = Number(this.slashForceSlider.value);
      this.slashForceValEl.textContent = `${val} N`;
      this.sceneManager.getSlashController()?.setSwingForceN(val);
    });

    this.slashPitchSlider.addEventListener('input', () => {
      const val = Number(this.slashPitchSlider.value);
      this.slashPitchValEl.textContent = `${val}°`;
      this.sceneManager.getSlashController()?.setBladePitchDeg(val);
    });

    this.slashExecuteBtn.addEventListener('click', () => {
      const ctrl = this.sceneManager.getSlashController();
      if (!ctrl) return;
      if (!ctrl.hasValidArc()) {
        this.showToast('ลากเส้นฟันด้วย Draw Slash หรือแตะร่างกายเพื่อวาง Quick Arc ก่อน');
        return;
      }
      ctrl.executeSlash();
    });

    // Standalone Stab Mode controls
    this.root.querySelectorAll<HTMLButtonElement>('.stab-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bladeId = btn.dataset.blade as BladePresetId;
        this.sceneManager.getStabController()?.setPresetId(bladeId);
        this.root.querySelectorAll('.stab-preset-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    this.stabForceSlider.addEventListener('input', () => {
      const val = Number(this.stabForceSlider.value);
      this.stabForceValEl.textContent = `${val} N`;
      this.sceneManager.getStabController()?.setThrustForceN(val);
    });

    this.stabRollSlider.addEventListener('input', () => {
      const val = Number(this.stabRollSlider.value);
      this.stabRollValEl.textContent = `${val}°`;
      this.sceneManager.getStabController()?.setRollAngleDeg(val);
    });

    const setStabAim = (mode: StabAimDirectionMode) => {
      this.sceneManager.getStabController()?.setAimDirectionMode(mode);
      this.stabAimCameraBtn.classList.toggle('active', mode === 'camera');
      this.stabAimNormalBtn.classList.toggle('active', mode === 'normal');
    };
    this.stabAimCameraBtn.addEventListener('click', () => setStabAim('camera'));
    this.stabAimNormalBtn.addEventListener('click', () => setStabAim('normal'));

    this.stabWithdrawBtn.addEventListener('click', () => {
      const ctrl = this.sceneManager.getStabController();
      if (!ctrl) return;
      const next = !ctrl.isWithdrawMode();
      ctrl.setWithdrawMode(next);
      this.stabWithdrawBtn.classList.toggle('active', next);
      this.stabWithdrawBtn.textContent = next ? 'Withdraw' : 'Embedded';
    });

    this.stabExecuteBtn.addEventListener('click', () => {
      const ctrl = this.sceneManager.getStabController();
      if (!ctrl) return;
      if (!ctrl.hasAimTarget()) {
        this.showToast('แตะบนร่างกายตัวละครเพื่อเลือกจุดแทงก่อน');
        return;
      }
      ctrl.executeStab();
    });

    // Mode switcher
    this.modeOrbitBtn.addEventListener('click', () => {
      this.sceneManager.setInteractionMode('orbit');
      this.showToast('โหมดหมุนดู: ลากเพื่อหมุน • ถ่างนิ้วเพื่อซูม');
    });
    this.modeAimBtn.addEventListener('click', () => {
      this.closeAllPopups();
      this.sceneManager.setInteractionMode('aim');
      this.showToast('โหมดเล็งยิง: 1 นิ้วแตะยิง • 2 นิ้วหมุน/ซูม');
    });

    // Crosshair tracking (desktop mouse) & tap pulse
    window.addEventListener('pointermove', (ev) => {
      if (this.sceneManager.getSimulatorMode() !== 'firearm') return;
      if (this.sceneManager.getInteractionMode() !== 'aim') return;
      if (ev.pointerType === 'mouse') {
        this.crosshairEl.style.left = `${ev.clientX}px`;
        this.crosshairEl.style.top = `${ev.clientY}px`;
      }
    });
    window.addEventListener('pointerdown', (ev) => {
      const target = ev.target as HTMLElement | null;
      if (target && target.id === 'render-canvas') {
        // Auto-close pop-up drawers when interacting with 3D viewport
        if (!this.weaponSheetEl.classList.contains('hidden')) {
          this.weaponSheetEl.classList.add('hidden');
          this.weaponPillBtn.classList.remove('active');
        }
        if (!this.menuDrawerEl.classList.contains('hidden')) {
          this.menuDrawerEl.classList.add('hidden');
          this.menuBtn.classList.remove('active');
        }
        if (
          this.sceneManager.getSimulatorMode() === 'firearm' &&
          this.sceneManager.getInteractionMode() === 'aim'
        ) {
          this.triggerHitPulse(ev.clientX, ev.clientY);
        }
      }
    });

    // Reset all shots
    this.resetBtn.addEventListener('click', () => {
      this.sceneManager.resetAllShots();
      this.sceneManager.setXRayMode(false);
      this.resetReportUi();
      const simMode = this.sceneManager.getSimulatorMode();
      this.showToast(
        simMode === 'slash'
          ? 'ล้างรอยแผลฟันและรีเซ็ตแล้ว'
          : simMode === 'stab'
            ? 'ล้างรอยแผลแทงและรีเซ็ตแล้ว'
            : 'ล้างรอยกระสุนทั้งหมดแล้ว'
      );
    });

    // Menu Drawer toggle
    this.menuBtn.addEventListener('click', () => {
      const willOpen = this.menuDrawerEl.classList.contains('hidden');
      this.closeAllPopups(willOpen ? this.menuDrawerEl : undefined);
      this.menuDrawerEl.classList.toggle('hidden', !willOpen);
      this.menuBtn.classList.toggle('active', willOpen);
    });
    this.root.querySelector('#btn-close-menu')?.addEventListener('click', () => {
      this.menuDrawerEl.classList.add('hidden');
      this.menuBtn.classList.remove('active');
    });

    // Weapon Pop-up Sheet toggle
    this.weaponPillBtn.addEventListener('click', () => {
      const willOpen = this.weaponSheetEl.classList.contains('hidden');
      this.closeAllPopups(willOpen ? this.weaponSheetEl : undefined);
      this.weaponSheetEl.classList.toggle('hidden', !willOpen);
      this.weaponPillBtn.classList.toggle('active', willOpen);
    });
    this.root.querySelector('#btn-close-weapon-sheet')?.addEventListener('click', () => {
      this.weaponSheetEl.classList.add('hidden');
      this.weaponPillBtn.classList.remove('active');
    });

    // Report Bottom Sheet toggle
    this.reportTriggerBtn.addEventListener('click', () => {
      if (!this.latestReport && !this.latestStabReport && !this.latestSlashReport) return;
      const willOpen = this.reportSheetEl.classList.contains('hidden');
      this.closeAllPopups(willOpen ? this.reportSheetEl : undefined);
      this.reportSheetEl.classList.toggle('hidden', !willOpen);
    });
    this.root.querySelector('#btn-close-report')?.addEventListener('click', () => {
      this.reportSheetEl.classList.add('hidden');
    });

    // X-Ray button & compact opacity slider
    this.xrayBtn.addEventListener('click', () => {
      const cur = this.sceneManager.getXRayState();
      this.sceneManager.setXRayMode(!cur.enabled);
    });
    this.xraySlider.addEventListener('input', () => {
      const pct = Number(this.xraySlider.value);
      this.sceneManager.setXRayMode(true, pct / 100);
    });

    // Weapon cards inside pop-up sheet
    this.root.querySelectorAll<HTMLButtonElement>('.weapon-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const wId = btn.dataset.weapon as WeaponId;
        this.selectWeapon(wId);
      });
    });

    // Firing distance slider (0.2m - 50m)
    this.distSlider.addEventListener('input', () => {
      const m = Number(this.distSlider.value);
      this.sceneManager.setFiringDistance(m);
      this.updateWeaponReadouts();
    });

    // Dual-Mode Replay Scrubber & Blood Time-Lapse Bar events
    this.scrubberModeBtn.addEventListener('click', () => {
      const next = this.scrubberMode === 'slowmo' ? 'timelapse' : 'slowmo';
      this.setScrubberMode(next);
      this.showToast(
        next === 'timelapse'
          ? 'โหมดไทม์แลปส์เลือด (+0 ถึง +30 นาที) — กด ▶ หรือเลื่อนสไลเดอร์'
          : 'โหมดภาพช้าวิถีกระสุน (Slow-Mo Replay)'
      );
    });
    this.scrubberPlayBtn.addEventListener('click', () => {
      if (this.scrubberMode === 'timelapse') {
        const tl = this.sceneManager.getTimeLapseState();
        this.sceneManager.setTimeLapsePlaying(!tl.playing);
        return;
      }
      const st = this.sceneManager.getScrubberState();
      if (!st.hasShot) return;
      if (!st.playing && st.progress >= 0.995) {
        this.sceneManager.replayLastShot();
      } else {
        this.sceneManager.setPlaybackPlaying(!st.playing);
      }
    });
    this.scrubberSlider.addEventListener('input', () => {
      const u01 = Number(this.scrubberSlider.value) / 1000;
      if (this.scrubberMode === 'timelapse') {
        this.sceneManager.setTimeLapsePlaying(false);
        this.sceneManager.setTimeLapseMinutes(u01 * 30);
      } else {
        this.sceneManager.setPlaybackProgress(u01);
      }
    });
    this.scrubberSpeedBtn.addEventListener('click', () => {
      if (this.scrubberMode === 'timelapse') {
        const curMin = this.sceneManager.getTimeLapseState().minutes;
        const nextSnap = TIMELAPSE_SNAPS.find((m) => m > curMin + 0.4) ?? 0;
        this.sceneManager.setTimeLapsePlaying(false);
        this.sceneManager.setTimeLapseMinutes(nextSnap);
        this.showToast(nextSnap === 0 ? 'ไทม์แลปส์: ทันที (0 นาที)' : `ไทม์แลปส์: +${nextSnap} นาที`);
        return;
      }
      const cur = this.sceneManager.getSlowMoSpeed();
      const next = SPEED_CYCLE[(SPEED_CYCLE.indexOf(cur) + 1) % SPEED_CYCLE.length];
      this.sceneManager.setSlowMoSpeed(next);
      this.showToast(`ความเร็วภาพช้า: ${SPEED_SHORT_LABEL[next]}`);
    });
    this.root.querySelector('#btn-scrubber-collapse')?.addEventListener('click', () => {
      this.scrubberCollapsed = true;
      this.scrubberExpandedEl.classList.add('hidden');
      this.scrubberCollapsedBtn.classList.remove('hidden');
    });
    this.scrubberCollapsedBtn.addEventListener('click', () => {
      this.scrubberCollapsed = false;
      this.scrubberExpandedEl.classList.remove('hidden');
      this.scrubberCollapsedBtn.classList.add('hidden');
    });

    // Camera presets inside Menu
    this.root.querySelectorAll<HTMLButtonElement>('.cam-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.cam as CameraPreset;
        this.sceneManager.setCameraPreset(preset, false);
        this.root.querySelectorAll('.cam-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    // Slow-Mo 3-speed selector inside Menu
    this.root.querySelectorAll<HTMLButtonElement>('.speed-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const speed = btn.dataset.speed as SlowMoSpeed;
        this.sceneManager.setSlowMoSpeed(speed);
        this.showToast(`ความเร็วภาพช้า: ${SPEED_SHORT_LABEL[speed]}`);
      });
    });

    // Graphics Mode selector inside Menu (สมจริง / ลื่นไหล)
    this.root.querySelectorAll<HTMLButtonElement>('.gfx-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.gfx as GraphicsQualityMode;
        this.sceneManager.setGraphicsQuality(mode);
        this.showToast(
          mode === 'high'
            ? 'โหมดกราฟิก: สมจริง (High — เอฟเฟกต์ครบ)'
            : 'โหมดกราฟิก: ลื่นไหล (Smooth — ประหยัด GPU มือถือ)'
        );
      });
    });

    // Menu checkboxes: Auto X-Ray on Shot, Pins, Skeleton, Landmarks, Sound
    this.autoXRayCheckbox.addEventListener('change', () => {
      const next = this.autoXRayCheckbox.checked;
      this.sceneManager.setAutoXRayOnShot(next);
      this.showToast(
        next
          ? 'เปิด: ยิงปุ๊บเปลี่ยนเป็นโหมด X-Ray ทันที'
          : 'ปิด: คงมุมมองปกติเมื่อยิง (ไม่สลับ X-Ray อัตโนมัติ)'
      );
    });
    this.pinsCheckbox.addEventListener('change', () => {
      this.sceneManager.setPinsVisible(this.pinsCheckbox.checked);
    });
    this.skeletonCheckbox.addEventListener('change', () => {
      const next = this.skeletonCheckbox.checked;
      this.sceneManager.setSkeletonVisible(next);
      this.showToast(next ? 'แสดงโครงกระดูก' : 'ซ่อนโครงกระดูก');
    });
    this.landmarksCheckbox.addEventListener('change', () => {
      this.sceneManager.setLandmarksVisible(this.landmarksCheckbox.checked);
    });
    this.soundCheckbox.addEventListener('change', () => {
      this.sceneManager.audio.setMuted(!this.soundCheckbox.checked);
    });

    // Replay last shot inside Menu
    this.root.querySelector('#btn-replay')?.addEventListener('click', () => {
      this.closeAllPopups();
      const ok = this.sceneManager.replayLastShot();
      if (!ok) {
        this.showToast('ยังไม่มีนัดที่ยิงให้ดูซ้ำ');
      }
    });

    // Background switcher inside Menu
    const bgCycle: BackgroundPreset[] = ['dark', 'neutral', 'light'];
    this.bgBtn.addEventListener('click', () => {
      const cur = this.sceneManager.getBackgroundPreset();
      const next = bgCycle[(bgCycle.indexOf(cur) + 1) % bgCycle.length];
      this.sceneManager.setBackgroundPreset(next);
    });

    // Character Model Switcher inside Menu
    this.root.querySelectorAll<HTMLButtonElement>('.char-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const charId = btn.dataset.char as CharacterId;
        if (charId === this.sceneManager.getCharacterId()) return;
        this.showToast(`กำลังโหลด ${CHARACTER_PROFILES[charId].nameTh}...`);
        btn.disabled = true;
        try {
          await this.sceneManager.setCharacter(charId);
          this.showToast(`เปลี่ยนตัวละคร: ${CHARACTER_PROFILES[charId].nameTh}`);
        } catch (err) {
          this.showToast(`โหลดตัวละครไม่สำเร็จ: ${err instanceof Error ? err.message : String(err)}`);
        } finally {
          btn.disabled = false;
        }
      });
    });

    // Dynamic character mesh layer list
    this.renderLayerList();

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

    // Calibration Drawer opened from Menu or key 'C'
    const openCalib = () => {
      const willOpen = this.calibDrawerEl.classList.contains('hidden');
      this.closeAllPopups(willOpen ? this.calibDrawerEl : undefined);
      this.calibDrawerEl.classList.toggle('hidden', !willOpen);
    };
    this.root.querySelector('#btn-open-calib')?.addEventListener('click', openCalib);
    this.root.querySelector('#btn-close-calib')?.addEventListener('click', () => {
      this.calibDrawerEl.classList.add('hidden');
    });

    // Debug panel toggled from Menu only (no floating DBG button!)
    this.root.querySelector('#btn-toggle-debug')?.addEventListener('click', () => {
      const hidden = this.debugPanelEl.classList.toggle('hidden');
      if (!hidden) {
        this.menuDrawerEl.classList.add('hidden');
        this.menuBtn.classList.remove('active');
        this.updateDebugPanel(this.sceneManager.getDebugTelemetry());
      }
    });
    this.root.querySelector('#btn-close-debug')?.addEventListener('click', () => {
      this.debugPanelEl.classList.add('hidden');
    });

    // Keyboard shortcuts (desktop)
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key.toLowerCase() === 'c') {
        openCalib();
      } else if (e.key.toLowerCase() === 'r') {
        this.sceneManager.resetAllShots();
        this.resetReportUi();
      } else if (e.key === ' ') {
        if (this.sceneManager.getSimulatorMode() !== 'firearm') return;
        e.preventDefault();
        const nextMode = this.sceneManager.getInteractionMode() === 'aim' ? 'orbit' : 'aim';
        this.sceneManager.setInteractionMode(nextMode);
      }
    });

    this.bindCalibrationControls();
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
    void this.hitPulseEl.offsetWidth;
    this.hitPulseEl.classList.add('active');
  }

  selectWeapon(weaponId: WeaponId): void {
    this.sceneManager.setWeapon(weaponId);
    this.root.querySelectorAll<HTMLButtonElement>('.weapon-card').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.weapon === weaponId);
    });
    this.renderAmmoGrid();
    this.updateWeaponReadouts();
    const eff = this.sceneManager.getEffectiveWeaponSpec();
    this.showToast(`เปลี่ยนปืน: ${eff.shortName}`);
  }

  selectAmmo(ammoId: AmmoTypeId): void {
    const baseWeapon = WEAPONS[this.sceneManager.getWeaponId()];
    const compatible = getCompatibleAmmoForCategory(baseWeapon.category);
    if (!compatible.some((a) => a.id === ammoId)) return;
    this.sceneManager.setAmmo(ammoId);
    this.ammoGridEl.querySelectorAll<HTMLButtonElement>('.ammo-card').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.ammo === ammoId);
    });
    this.updateWeaponReadouts();
    const ammo = AMMO_TYPES[ammoId];
    this.showToast(`เปลี่ยนกระสุน: ${ammo.nameTh}`);
  }

  private renderAmmoGrid(): void {
    const baseWeapon = WEAPONS[this.sceneManager.getWeaponId()];
    const activeAmmoId = this.sceneManager.getAmmoId();
    const compatible = getCompatibleAmmoForCategory(baseWeapon.category);

    this.ammoGridEl.innerHTML = compatible
      .map(
        (ammo) => `
        <button
          type="button"
          class="ammo-card ${ammo.id === activeAmmoId ? 'active' : ''}"
          data-ammo="${ammo.id}"
          title="${ammo.summaryTh}"
        >
          <span class="ammo-tag" style="color:${ammo.accentHex}">${ammo.shortTag}</span>
          <span class="ammo-badge">${ammo.badgeTh}</span>
        </button>`
      )
      .join('');

    this.ammoGridEl.querySelectorAll<HTMLButtonElement>('.ammo-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectAmmo(btn.dataset.ammo as AmmoTypeId);
      });
    });
  }

  private formatDistance(meters: number): string {
    if (meters < 0.2) return `${meters.toFixed(2)}m`;
    if (meters < 2 || !Number.isInteger(meters)) return `${meters.toFixed(1)}m`;
    return `${meters}m`;
  }

  private updateWeaponReadouts(): void {
    const weapon = this.sceneManager.getEffectiveWeaponSpec();
    const dist = this.sceneManager.getFiringDistance();
    const b = computeBallisticsAtDistance(weapon, dist);
    const distLabel = this.formatDistance(dist);

    // Compact bottom pill label
    this.weaponPillLabelEl.textContent = `${weapon.shortName} · ${distLabel}`;
    this.distSlider.value = String(dist);
    this.distValEl.textContent = distLabel;

    const closeBadge =
      dist <= 0.1
        ? '<span class="spec-badge spec-hot">จ่อติดผิว (Stellate แก๊สฉีก)</span>'
        : dist <= 0.5
          ? '<span class="spec-badge spec-hot">ประชิด (เขม่า + รอยไหม้)</span>'
          : dist <= 1.5
            ? '<span class="spec-badge spec-warn">ระยะกลาง (Tattooing/Stippling)</span>'
            : '';

    const extraBadges: string[] = [];
    if (weapon.pelletCount > 1) {
      extraBadges.push(`<span class="spec-badge">กระจาย ±${b.effectiveSpreadDeg}° (×${weapon.pelletCount})</span>`);
    } else if (weapon.isSlug) {
      extraBadges.push(`<span class="spec-badge spec-hot">12G Slug พลังชนสูง</span>`);
    }
    if (weapon.highVelocityYaw) {
      extraBadges.push(`<span class="spec-badge spec-hot">Yaw @${weapon.yawDepthCm ?? 10}cm · Cav ⌀${(b.effectiveTempCavityCm * 2).toFixed(1)}cm</span>`);
    }
    if (weapon.fragmentsOnImpact) {
      extraBadges.push(`<span class="spec-badge spec-warn">Lead Snowstorm แตกสะเก็ด</span>`);
    } else if (weapon.expandsOnImpact) {
      extraBadges.push(`<span class="spec-badge spec-warn">หัวขยายตัว (Expand)</span>`);
    } else if ((weapon.boneResistanceMult ?? 1) < 0.5) {
      extraBadges.push(`<span class="spec-badge">เจาะเกราะ/กระดูก AP</span>`);
    }

    this.weaponSpecBarEl.innerHTML = `
      <span class="spec-title" style="color:${weapon.accentHex}">${weapon.name}</span>
      <span class="spec-mono">${b.impactVelocityMs} m/s</span>
      <span class="spec-mono">${b.impactEnergyJ.toLocaleString()} J</span>
      <span class="spec-mono">ทะลุ ~${b.effectivePenetrationCm} cm</span>
      ${extraBadges.join('')}
      ${closeBadge}
    `;
  }

  // --- Sync UI from Scene Callbacks ---
  syncModeUi(mode: InteractionMode): void {
    const isFirearm = this.sceneManager.getSimulatorMode() === 'firearm';
    const isAim = isFirearm && mode === 'aim';
    this.modeOrbitBtn.classList.toggle('active', !isAim);
    this.modeAimBtn.classList.toggle('active', isAim);
    this.crosshairEl.classList.toggle('hidden', !isAim);
    document.body.classList.toggle('mode-aim-cursor', isAim);
    if (isAim) {
      this.crosshairEl.style.left = `${window.innerWidth * 0.5}px`;
      this.crosshairEl.style.top = `${window.innerHeight * 0.48}px`;
    }
  }

  syncSimulatorModeUi(mode: SimulatorMode): void {
    const isFirearm = mode === 'firearm';
    const isStab = mode === 'stab';
    const isSlash = mode === 'slash';

    this.simFirearmBtn.classList.toggle('active', isFirearm);
    this.simStabBtn.classList.toggle('active', isStab);
    this.simSlashBtn.classList.toggle('active', isSlash);

    // Hide firearm & stab controls cleanly when in Slash Mode; restore cleanly on switch back
    this.firearmModeSwitcherEl.classList.toggle('hidden', !isFirearm);
    this.weaponPillBtn.classList.toggle('hidden', !isFirearm);
    this.weaponSheetEl.classList.add('hidden');
    this.weaponPillBtn.classList.remove('active');
    this.scrubberWrapEl.classList.toggle('hidden', !isFirearm || !this.sceneManager.getScrubberState().hasShot);
    this.stabControlsPanelEl.classList.toggle('hidden', !isStab);
    this.slashControlsPanelEl.classList.toggle('hidden', !isSlash);

    if (isStab) {
      this.crosshairEl.classList.add('hidden');
      document.body.classList.remove('mode-aim-cursor');
      this.reportSheetEl.classList.add('hidden');
      this.reportTriggerBtn.classList.toggle('hidden', !this.latestStabReport);
      this.syncStabAimUi(this.sceneManager.getStabController()?.hasAimTarget() ?? false);
    } else if (isSlash) {
      this.crosshairEl.classList.add('hidden');
      document.body.classList.remove('mode-aim-cursor');
      this.reportSheetEl.classList.add('hidden');
      this.reportTriggerBtn.classList.toggle('hidden', !this.latestSlashReport);
      if (this.latestSlashReport) {
        this.showSlashReport(this.latestSlashReport);
      }
      const ctrl = this.sceneManager.getSlashController();
      if (ctrl) {
        this.syncSlashStateUi({
          drawMode: ctrl.isDrawMode(),
          hasArc: ctrl.hasValidArc(),
          arcLengthCm: 0,
          isAnimating: ctrl.getIsAnimating(),
          activeQuickArc: ctrl.getActiveQuickArc(),
          presetId: ctrl.getPresetId(),
        });
      }
    } else {
      this.syncModeUi(this.sceneManager.getInteractionMode());
      this.reportSheetEl.classList.add('hidden');
      this.reportTriggerBtn.classList.toggle('hidden', !this.latestReport);
      if (this.latestReport) {
        this.showShotReport(this.latestReport);
      }
    }
  }

  syncStabAimUi(hasTarget: boolean): void {
    const anim = this.sceneManager.getStabController()?.getIsAnimating() ?? false;
    this.stabExecuteBtn.disabled = !hasTarget || anim;
  }

  syncStabAnimatingUi(isAnimating: boolean): void {
    const hasTarget = this.sceneManager.getStabController()?.hasAimTarget() ?? false;
    this.stabExecuteBtn.disabled = isAnimating || !hasTarget;
    this.stabExecuteBtn.textContent = isAnimating ? '⏳ Thrusting...' : '🗡 Execute Stab';
  }

  syncSlashStateUi(state: SlashUiState): void {
    this.slashDrawBtn.classList.toggle('active', state.drawMode);
    this.slashDrawBtn.textContent = state.drawMode ? '✏️ Drawing...' : '✏️ Draw Slash';
    this.slashExecuteBtn.disabled = !state.hasArc || state.isAnimating;
    this.root.querySelectorAll<HTMLButtonElement>('.slash-quick-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.quickArc === state.activeQuickArc);
    });
    this.root.querySelectorAll<HTMLButtonElement>('.slash-preset-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.slashWeapon === state.presetId);
    });
  }

  syncSlashAnimatingUi(isAnimating: boolean): void {
    const hasArc = this.sceneManager.getSlashController()?.hasValidArc() ?? false;
    this.slashExecuteBtn.disabled = isAnimating || !hasArc;
    this.slashExecuteBtn.textContent = isAnimating ? '⏳ Slashing...' : '⚔ Execute Slash';
  }

  syncXRayUi(enabled: boolean, opacity: number): void {
    this.xrayBtn.classList.toggle('active', enabled);
    this.xraySlider.value = String(Math.round(opacity * 100));
  }

  syncSkeletonUi(visible: boolean): void {
    this.skeletonCheckbox.checked = visible;
  }

  syncLandmarksUi(visible: boolean): void {
    this.landmarksCheckbox.checked = visible;
  }

  syncPinsUi(visible: boolean): void {
    this.pinsCheckbox.checked = visible;
  }

  private renderLayerList(): void {
    const listEl = this.root.querySelector<HTMLElement>('#layer-list');
    const countLabelEl = this.root.querySelector<HTMLElement>('#layers-count-label');
    if (!listEl) return;

    const profile = this.sceneManager.getCharacterProfile();
    const featuredIds = [
      ...profile.toggleableLayers.map((t) => t.id),
      ...FEATURED_LAYER_ORDER,
    ];
    const layers = [...this.sceneManager.getMeshLayers()].sort((a, b) => {
      const ia = featuredIds.indexOf(a.id);
      const ib = featuredIds.indexOf(b.id);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return 0;
    });

    if (countLabelEl) {
      countLabelEl.textContent = `ชิ้นส่วนตัวละคร (Layers • ${layers.length})`;
    }

    listEl.innerHTML = layers
      .map(
        (l) => `
      <label class="layer-item">
        <span>${l.labelTh}</span>
        <input type="checkbox" class="layer-checkbox" data-layer-id="${l.id}" ${l.visible ? 'checked' : ''} />
      </label>`
      )
      .join('');

    listEl.querySelectorAll<HTMLInputElement>('.layer-checkbox').forEach((chk) => {
      chk.addEventListener('change', () => {
        const id = chk.dataset.layerId!;
        this.sceneManager.setMeshLayerVisible(id, chk.checked);
      });
    });
  }

  syncCharacterUi(charId: CharacterId): void {
    this.root.querySelectorAll<HTMLButtonElement>('.char-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.char === charId);
    });
    this.resetReportUi();
    this.renderLayerList();
    this.syncCalibrationInputs(this.sceneManager.getCalibration());
  }

  private setScrubberMode(mode: 'slowmo' | 'timelapse'): void {
    this.scrubberMode = mode;
    const isTl = mode === 'timelapse';
    this.scrubberModeBtn.classList.toggle('mode-timelapse', isTl);
    this.scrubberModeBtn.textContent = isTl ? '🩸 +เวลา' : '⏱ วิถี';
    this.scrubberExpandedEl.classList.toggle('is-timelapse', isTl);

    if (isTl) {
      this.syncTimeLapseUi(this.sceneManager.getTimeLapseState());
    } else {
      this.sceneManager.setTimeLapsePlaying(false);
      this.syncScrubberUi(this.sceneManager.getScrubberState());
    }
  }

  syncScrubberUi(state: ReplayScrubberState): void {
    // Sync Menu speed buttons
    this.root.querySelectorAll<HTMLButtonElement>('.speed-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.speed === state.speed);
    });

    if (!state.hasShot) {
      this.scrubberWrapEl.classList.add('hidden');
      return;
    }

    this.scrubberWrapEl.classList.remove('hidden');
    this.scrubberExpandedEl.classList.toggle('hidden', this.scrubberCollapsed);
    this.scrubberCollapsedBtn.classList.toggle('hidden', !this.scrubberCollapsed);

    // Only overwrite slider/phase when in Slow-Mo mode
    if (this.scrubberMode !== 'slowmo') return;

    this.scrubberSpeedBtn.textContent = SPEED_SHORT_LABEL[state.speed];
    const pct = Math.round(state.progress * 100);
    this.scrubberSlider.value = String(Math.round(state.progress * 1000));
    this.scrubberPlayBtn.textContent = state.playing ? '⏸' : '▶';
    this.scrubberPhaseEl.textContent = `${pct}% • ${state.phaseLabelTh}`;
  }

  syncTimeLapseUi(state: TimeLapseState): void {
    const roundedMin = Math.round(state.minutes);
    const snapLabel =
      roundedMin === 0 ? 'ทันที' : `+${roundedMin}m`;

    if (this.scrubberMode === 'timelapse' && state.vitals.totalShotsAccumulated > 0) {
      this.scrubberSlider.value = String(Math.round((state.minutes / 30) * 1000));
      this.scrubberPlayBtn.textContent = state.playing ? '⏸' : '▶';
      this.scrubberSpeedBtn.textContent = snapLabel;
      this.scrubberPhaseEl.textContent = `🩸 ${snapLabel} • เสียเลือด ${state.vitals.bloodLossMl.toLocaleString()} mL (HR ${state.vitals.hrBpm})`;
    }

    // Live-sync Trauma Monitor inside Medical Report sheet if currently mounted
    const monEl = this.reportBodyEl.querySelector<HTMLElement>('#trauma-monitor-card');
    if (monEl && this.latestReport) {
      this.selectedVitalsTime = state.vitals.timeframeMin;
      monEl.innerHTML = this.renderTraumaMonitorHtml(state.vitals.timeframeMin, state.minutes);
      this.bindTraumaMonitorButtons();
    }
  }

  syncGraphicsQualityUi(mode: GraphicsQualityMode): void {
    this.root.querySelectorAll<HTMLButtonElement>('.gfx-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.gfx === mode);
    });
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

  private resetReportUi(): void {
    this.latestReport = null;
    this.latestStabReport = null;
    this.latestSlashReport = null;
    this.selectedVitalsTime = 0;
    this.scrubberMode = 'slowmo';
    this.scrubberModeBtn.classList.remove('mode-timelapse');
    this.scrubberModeBtn.textContent = '⏱ วิถี';
    this.scrubberExpandedEl.classList.remove('is-timelapse');
    this.reportSheetEl.classList.add('hidden');
    this.reportTriggerBtn.classList.add('hidden');
    this.scrubberWrapEl.classList.add('hidden');
    this.reportBodyEl.innerHTML = '';
  }

  private renderFbiWoundProfileSvg(report: ShotReport): string {
    const W = 340;
    const H = 114;
    const padL = 22;
    const padR = 14;
    const plotW = W - padL - padR;
    const midY = 50;
    const maxScaleCm = 50;
    const xOf = (cm: number) => padL + (Math.min(maxScaleCm, Math.max(0, cm)) / maxScaleCm) * plotW;

    const w = report.weapon;
    const b = report.ballistics;
    const isThrough = report.throughAndThroughCount > 0;
    const bodyDepthCm = Math.max(2, Math.min(maxScaleCm, report.maxDepthCm));
    const gelPenCm = Math.max(bodyDepthCm, Math.min(maxScaleCm, b.effectivePenetrationCm));
    const plotEndCm = isThrough ? bodyDepthCm : Math.min(bodyDepthCm, gelPenCm);

    const yawCm = w.highVelocityYaw ? Math.min(plotEndCm * 0.72, w.yawDepthCm ?? 10) : 0;
    const maxTempRadiusPx = Math.max(5, Math.min(34, b.effectiveTempCavityCm * 3.1));
    const basePermRadiusPx = Math.max(1.8, Math.min(11, (w.permanentCavityMm / 2) * 0.75));

    // Build smooth upper & lower envelopes for Temporary Cavity & Permanent Channel
    const steps = 28;
    const tempTop: string[] = [];
    const tempBot: string[] = [];
    const permTop: string[] = [];
    const permBot: string[] = [];

    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const cm = f * plotEndCm;
      const x = xOf(cm);

      let tempFactor = 0.25;
      let permFactor = 1.0;

      if (w.highVelocityYaw && yawCm > 0) {
        if (cm < yawCm) {
          // Narrow "neck" before rifle bullet yaws
          tempFactor = 0.16 + 0.18 * (cm / yawCm);
          permFactor = 0.78;
        } else {
          // Explosive cavitation dome after yaw
          const postU = Math.min(1, (cm - yawCm) / Math.max(4, plotEndCm - yawCm));
          tempFactor = 0.34 + 0.66 * Math.sin(Math.min(1, postU * 1.15) * Math.PI);
          permFactor = 1.0 + 0.9 * Math.sin(Math.min(1, postU * 1.1) * Math.PI);
        }
      } else if (w.expandsOnImpact || w.fragmentsOnImpact) {
        // JHP / SP / Frangible: early rapid expansion peak
        tempFactor = 0.22 + 0.78 * Math.sin(Math.pow(f, 0.72) * Math.PI);
        permFactor = 0.85 + 0.85 * Math.sin(Math.pow(f, 0.65) * Math.PI);
      } else if (w.isSlug) {
        // 12G Slug: massive wide blunt crush channel throughout
        tempFactor = 0.52 + 0.48 * Math.sin(f * Math.PI);
        permFactor = 1.35 * (1 - f * 0.18);
      } else {
        // Standard FMJ / AP / Buckshot: modest smooth swell
        tempFactor = 0.25 + 0.55 * Math.sin(f * Math.PI);
        permFactor = 0.92 + 0.18 * Math.sin(f * Math.PI);
      }

      // Taper near retained stop
      if (!isThrough && f > 0.85) {
        const taper = 1 - (f - 0.85) / 0.15;
        tempFactor *= 0.25 + 0.75 * taper;
      }

      const tR = Math.max(2.5, maxTempRadiusPx * tempFactor);
      const pR = Math.max(1.4, Math.min(14, basePermRadiusPx * permFactor));
      tempTop.push(`${x.toFixed(1)},${(midY - tR).toFixed(1)}`);
      tempBot.unshift(`${x.toFixed(1)},${(midY + tR).toFixed(1)}`);
      permTop.push(`${x.toFixed(1)},${(midY - pR).toFixed(1)}`);
      permBot.unshift(`${x.toFixed(1)},${(midY + pR).toFixed(1)}`);
    }

    const tempPoly = [...tempTop, ...tempBot].join(' ');
    const permPoly = [...permTop, ...permBot].join(' ');

    // Depth grid ticks 0..50 cm
    const ticks = [0, 10, 20, 30, 40, 50]
      .map((cm) => {
        const tx = xOf(cm);
        return `
          <line x1="${tx.toFixed(1)}" y1="10" x2="${tx.toFixed(1)}" y2="90" stroke="rgba(148,179,198,0.16)" stroke-dasharray="${cm === 0 ? 'none' : '2,3'}" />
          <text x="${tx.toFixed(1)}" y="105" text-anchor="middle" fill="#94b3c6" font-size="8.5" font-family="monospace">${cm}</text>`;
      })
      .join('');

    // Yaw marker line
    const yawMarker =
      w.highVelocityYaw && yawCm > 1 && yawCm < plotEndCm
        ? `<line x1="${xOf(yawCm).toFixed(1)}" y1="14" x2="${xOf(yawCm).toFixed(1)}" y2="86" stroke="#fbbf24" stroke-width="1" stroke-dasharray="3,2" />
           <text x="${(xOf(yawCm) + 3).toFixed(1)}" y="21" fill="#fde68a" font-size="7.5" font-weight="600">Yaw ~${yawCm.toFixed(0)}cm</text>`
        : '';

    // Lead Snowstorm / Bone fragmentation flecks
    let flecksSvg = '';
    if (w.fragmentsOnImpact || report.boneFragmentCount > 0) {
      const startCm = w.highVelocityYaw ? Math.max(yawCm, plotEndCm * 0.28) : plotEndCm * 0.18;
      const count = w.fragmentsOnImpact ? 12 : 6;
      const dots: string[] = [];
      for (let i = 0; i < count; i++) {
        const u = (i + 0.5) / count;
        const fCm = Math.min(plotEndCm - 0.5, startCm + u * (plotEndCm - startCm) * 0.85);
        const angle = (i * 2.39996) % (Math.PI * 2);
        const dy = Math.sin(angle) * (4 + (i % 4) * 4.5);
        dots.push(
          `<circle cx="${xOf(fCm).toFixed(1)}" cy="${(midY + dy).toFixed(1)}" r="${i % 3 === 0 ? 1.7 : 1.15}" fill="${w.fragmentsOnImpact ? '#e2e8f0' : '#f8fafc'}" opacity="0.88" />`
        );
      }
      flecksSvg = dots.join('');
    }

    // Exit boundary or Retained bullet marker
    const endX = xOf(plotEndCm);
    const endMarker = isThrough
      ? `<line x1="${endX.toFixed(1)}" y1="10" x2="${endX.toFixed(1)}" y2="90" stroke="#fb7185" stroke-width="1.6" stroke-dasharray="4,2" />
         <text x="${Math.min(W - 44, endX + 3).toFixed(1)}" y="86" fill="#fda4af" font-size="7.5" font-weight="700">EXIT ${bodyDepthCm.toFixed(0)}cm (${report.exitToEntryRatio.toFixed(1)}×)</text>`
      : `<circle cx="${endX.toFixed(1)}" cy="${midY}" r="4.2" fill="#facc15" stroke="#1e293b" stroke-width="1.2" />
         <text x="${Math.min(W - 56, endX + 6).toFixed(1)}" y="${midY + 3}" fill="#fde047" font-size="7.5" font-weight="700">STOP ${bodyDepthCm.toFixed(1)}cm</text>`;

    return `
      <div class="fbi-profile-card">
        <svg class="fbi-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="FBI Wound Ballistics Profile 0 to 50 cm">
          <defs>
            <linearGradient id="fbiTempGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#f97316" stop-opacity="0.45" />
              <stop offset="60%" stop-color="#ef4444" stop-opacity="0.34" />
              <stop offset="100%" stop-color="#fb7185" stop-opacity="0.24" />
            </linearGradient>
            <linearGradient id="fbiPermGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#be123c" stop-opacity="0.92" />
              <stop offset="100%" stop-color="#881337" stop-opacity="0.95" />
            </linearGradient>
          </defs>
          ${ticks}
          <line x1="${padL}" y1="${midY}" x2="${W - padR}" y2="${midY}" stroke="rgba(226,232,240,0.22)" stroke-width="0.9" />
          <polygon points="${tempPoly}" fill="url(#fbiTempGrad)" stroke="rgba(251,146,60,0.65)" stroke-width="1" />
          <polygon points="${permPoly}" fill="url(#fbiPermGrad)" stroke="rgba(251,113,133,0.75)" stroke-width="0.8" />
          ${yawMarker}
          ${flecksSvg}
          <circle cx="${padL}" cy="${midY}" r="3.4" fill="#fb923c" stroke="#0f172a" stroke-width="1" />
          ${endMarker}
          <text x="${W - padR}" y="105" text-anchor="end" fill="#64748b" font-size="7.5">cm</text>
        </svg>
        <div class="fbi-legend">
          <span class="fbi-legend-item"><i class="fbi-dot" style="background:#be123c"></i>โพรงถาวร (Permanent ⌀${w.permanentCavityMm}mm)</span>
          <span class="fbi-legend-item"><i class="fbi-dot" style="background:#f97316"></i>โพรงชั่วคราว (Temp ⌀${(b.effectiveTempCavityCm * 2).toFixed(1)}cm)</span>
          ${w.fragmentsOnImpact ? `<span class="fbi-legend-item"><i class="fbi-dot" style="background:#e2e8f0"></i>Lead Snowstorm</span>` : ''}
          ${report.boneDeflectionDeg > 0 ? `<span class="fbi-legend-item"><i class="fbi-dot" style="background:#facc15"></i>แฉลบกระดูก ~${report.boneDeflectionDeg.toFixed(0)}°</span>` : ''}
        </div>
      </div>
    `;
  }

  private renderTraumaMonitorHtml(minutes: VitalsTimeframeMin, continuousMinutes?: number): string {
    const v =
      continuousMinutes !== undefined
        ? this.sceneManager.getVitalsAtContinuousMinutes(continuousMinutes)
        : this.sceneManager.getVitalsSnapshot(minutes);
    const timeOptions: { min: VitalsTimeframeMin; label: string }[] = [
      { min: 0, label: 'ทันที' },
      { min: 5, label: '+5 นาที' },
      { min: 15, label: '+15 นาที' },
      { min: 30, label: '+30 นาที' },
    ];
    const barPct = Math.min(100, Math.round((v.bloodLossPct / 50) * 100));
    const bpText = v.bpSys === 0 ? '0/0' : `${v.bpSys}/${v.bpDia}`;

    return `
      <div class="trauma-mon-top">
        <span class="atls-badge atls-${v.statusColor}">${v.atlsLabelTh}</span>
        <span class="vitals-shots-tag">สะสม ${v.totalShotsAccumulated} นัด</span>
      </div>

      <div class="vitals-time-tabs" role="tablist" aria-label="ช่วงเวลาหลังถูกยิง">
        ${timeOptions
          .map(
            (opt) => `
          <button
            type="button"
            class="vitals-time-btn ${opt.min === minutes ? 'active' : ''}"
            data-vitals-min="${opt.min}"
          >${opt.label}</button>`
          )
          .join('')}
      </div>

      <div class="vitals-grid">
        <div class="vital-cell">
          <span class="vital-label">HR</span>
          <span class="vital-val vital-hr">${v.hrBpm}</span>
          <span class="vital-unit">bpm</span>
        </div>
        <div class="vital-cell">
          <span class="vital-label">BP</span>
          <span class="vital-val vital-bp">${bpText}</span>
          <span class="vital-unit">mmHg</span>
        </div>
        <div class="vital-cell">
          <span class="vital-label">SpO₂</span>
          <span class="vital-val vital-spo2">${v.spo2Pct}%</span>
          <span class="vital-unit">O₂ Sat</span>
        </div>
        <div class="vital-cell">
          <span class="vital-label">RR</span>
          <span class="vital-val vital-rr">${v.rrPerMin}</span>
          <span class="vital-unit">/นาที</span>
        </div>
      </div>

      <div class="blood-loss-box">
        <div class="blood-loss-row">
          <span>🩸 เสียเลือดสะสม: <strong>${v.bloodLossMl.toLocaleString()} mL (${v.bloodLossPct}%)</strong></span>
          <span>อัตรา ~${v.bleedRateMlPerMin.toLocaleString()} mL/นาที</span>
        </div>
        <div class="blood-loss-bar-bg">
          <div class="blood-loss-bar-fill" style="width:${barPct}%"></div>
        </div>
      </div>

      <div class="vitals-summary">
        <strong>ระดับความรู้สึกตัว:</strong> ${v.consciousnessTh}<br />
        ${v.clinicalSummaryTh}
      </div>

      <div class="vitals-edu-note">
        * ค่าสัญญาณชีพและอัตราเสียเลือดเป็นการจำลองตามเกณฑ์ ATLS (หากไม่ได้รับการห้ามเลือด/กู้ชีพ) เพื่อการศึกษาเท่านั้น
      </div>
    `;
  }

  private bindTraumaMonitorButtons(): void {
    const monEl = this.reportBodyEl.querySelector<HTMLElement>('#trauma-monitor-card');
    if (!monEl) return;
    monEl.querySelectorAll<HTMLButtonElement>('.vitals-time-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const min = Number(btn.dataset.vitalsMin) as VitalsTimeframeMin;
        this.selectedVitalsTime = min;
        this.sceneManager.setTimeLapsePlaying(false);
        this.sceneManager.setTimeLapseMinutes(min);
      });
    });
  }

  showShotReport(report: ShotReport): void {
    this.latestReport = report;
    this.updateWeaponReadouts();

    const triageShortMap = {
      green: 'เขียว',
      yellow: 'เหลือง',
      red: 'แดง',
      black: 'ดำ',
    };
    const triageDotMap = {
      green: '🟢',
      yellow: '🟡',
      red: '🔴',
      black: '⚫',
    };

    // Pop the compact report button into the bottom bar with attention pulse (without blocking the 3D view!)
    this.reportTriggerBtn.className = `report-trigger-btn report-btn-${report.triageLevel} pop-in`;
    this.reportTriggerBtn.textContent = `${triageDotMap[report.triageLevel]} รายงาน #${report.shotNumber} ▲`;

    this.reportHeaderBadgeEl.className = `triage-pill triage-${report.triageLevel}`;
    this.reportHeaderBadgeEl.textContent = `นัด #${report.shotNumber} • Triage ${triageShortMap[report.triageLevel]}`;

    const hitTargetsSummary =
      report.directOrgans.length > 0
        ? report.directOrgans.map((id) => ORGAN_MEDICAL_DATA[id].nameTh.split(' (')[0]).join(', ')
        : report.zonesHit.map((z) => ZONE_MEDICAL_DATA[z].nameTh).join(', ');
    this.reportHeaderSubEl.textContent = `${report.weapon.shortName} (${this.formatDistance(report.ballistics.distanceMeters)}) → ${hitTargetsSummary || 'บาดเจ็บเนื้อเยื่ออ่อน'}`;

    const statusText =
      report.weapon.pelletCount > 1
        ? `เข้าเป้า ${report.pelletsHitCount}/${report.weapon.pelletCount} เม็ด (ทะลุออก ${report.throughAndThroughCount} • ฝังใน ${report.retainedCount})`
        : report.throughAndThroughCount > 0
          ? 'ทะลุออก (Through-and-Through — พบแผลเข้า + แผลออก)'
          : 'กระสุนฝังค้างในร่างกาย (Retained Bullet — ไม่มีแผลออก)';

    // Build Ballistic Path Flowchart HTML
    const pathStepsHtml =
      report.organPathSteps.length > 0
        ? report.organPathSteps
            .map((step, idx) => {
              const badge =
                step.hitType === 'direct'
                  ? 'โดนตรง'
                  : step.hitType === 'fragment'
                    ? 'สะเก็ดกระดูก'
                    : 'ช็อกเวฟ';
              const cls =
                step.hitType === 'direct'
                  ? 'flow-step-direct'
                  : step.hitType === 'fragment'
                    ? 'flow-step-fragment'
                    : 'flow-step-shock';
              return `
                <div class="flow-organ-pill ${cls}">
                  <span class="flow-step-idx">${idx + 1}</span>
                  <span>${step.nameTh}</span>
                  <span class="flow-step-meta">ลึก ${step.depthCm.toFixed(1)} ซม. · ${badge}</span>
                </div>`;
            })
            .join('')
        : `<div class="flow-organ-pill flow-step-soft">ชั้นกล้ามเนื้อและเนื้อเยื่ออ่อน (${report.zonesHit.map((z) => ZONE_MEDICAL_DATA[z].nameTh).join(', ') || 'ไม่ถูกอวัยวะหลัก'})</div>`;

    const boneDeflectBanner =
      report.boneDeflectionDeg > 0
        ? `<div class="flow-bone-note">🦴 ชนกระดูกแฉลบเปลี่ยนทิศ ~${report.boneDeflectionDeg.toFixed(0)}°${report.boneFragmentCount > 0 ? ` • แตกสะเก็ดกระดูก ${report.boneFragmentCount} ชิ้น` : ''}</div>`
        : '';

    const isThrough = report.throughAndThroughCount > 0;
    const outcomeNodeHtml = isThrough
      ? `
        <div class="flow-node flow-node-exit">
          <div class="flow-node-title">🔴 ทะลุออกที่: ${report.exitLocationTh || 'ด้านตรงข้ามลำตัว'}</div>
          <div class="flow-node-sub">
            แผลทางออกฉีกขาดกว้างกว่าทางเข้า ~${report.exitToEntryRatio.toFixed(1)}× • ความเร็วคงเหลือ ~${report.residualVelocityMs} m/s • ระยะทางในร่างกาย ${report.maxDepthCm.toFixed(1)} ซม.
          </div>
        </div>`
      : `
        <div class="flow-node flow-node-retained">
          <div class="flow-node-title">🟡 หยุดฝังในที่: ${report.stoppedLocationTh || 'เนื้อเยื่อภายใน'}</div>
          <div class="flow-node-sub">
            ความลึกรวม ${report.maxDepthCm.toFixed(1)} ซม. • ถ่ายเทพลังงานจลน์เข้าสู่ร่างกาย 100% (ไม่มีแผลทางออก)
          </div>
        </div>`;

    const directChips = report.directOrgans
      .map((id) => `<span class="injury-chip chip-direct">🔴 โดนตรง: ${ORGAN_MEDICAL_DATA[id].nameTh}</span>`)
      .join('');

    const fragmentChips = report.fragmentOrgans
      .map((id) => `<span class="injury-chip chip-fragment">🦴 สะเก็ดกระดูก: ${ORGAN_MEDICAL_DATA[id].nameTh}</span>`)
      .join('');

    const shockChips = report.shockwaveOrgans
      .map((id) => `<span class="injury-chip chip-shock">🟠 แรงอัดช็อกเวฟ: ${ORGAN_MEDICAL_DATA[id].nameTh}</span>`)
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

    const sensationCards = report.sensationEntries
      .map(
        (entry) => `
        <div class="sensation-card">
          <div class="sensation-target">🩺 ${entry.targetLabelTh}</div>
          <div class="sensation-row">
            <span class="sensation-tag tag-immediate">⚡ ทันที (0–30 วินาทีแรก)</span>
            <p>${entry.sensation.immediateTh}</p>
          </div>
          <div class="sensation-row">
            <span class="sensation-tag tag-subsequent">⏱ นาทีถัดมา</span>
            <p>${entry.sensation.subsequentTh}</p>
          </div>
          <div class="sensation-row">
            <span class="sensation-tag tag-why">🧠 เหตุผลทางสรีรวิทยา</span>
            <p>${entry.sensation.physiologicalWhyTh}</p>
          </div>
        </div>`
      )
      .join('');

    this.reportBodyEl.innerHTML = `
      <!-- Triage & Survival Banner -->
      <div class="triage-banner triage-banner-${report.triageLevel}">
        <div class="triage-banner-title">${report.triageLabelTh}</div>
        <div class="triage-banner-window">⏱ หน้าต่างเวลาวิกฤต (Survival Window): ${report.survivalWindowTh}</div>
      </div>

      <!-- Ballistic Path Flowchart -->
      <div class="report-section">
        <h3>🧭 แผนผังเส้นทางกระสุน (Ballistic Path Flowchart)</h3>
        <div class="ballistic-flowchart">
          <div class="flow-node flow-node-entry">
            <div class="flow-node-title">🟠 จุดเข้า: ${report.entryLocationTh}</div>
            <div class="flow-node-sub">${report.entryWoundBriefTh}</div>
          </div>
          <div class="flow-arrow" aria-hidden="true">↓</div>
          <div class="flow-node flow-node-path">
            <div class="flow-node-title">🧬 โครงสร้างตามแนววิถีกระสุน</div>
            <div class="flow-organ-list">${pathStepsHtml}</div>
            ${boneDeflectBanner}
          </div>
          <div class="flow-arrow" aria-hidden="true">↓</div>
          ${outcomeNodeHtml}
        </div>
      </div>

      <!-- 2D SVG FBI Wound Ballistics Profile (0 -> 50 cm) -->
      <div class="report-section">
        <h3>📊 โปรไฟล์บาดแผลมาตรฐาน FBI (Wound Profile 0 → 50 ซม.)</h3>
        ${this.renderFbiWoundProfileSvg(report)}
      </div>

      <!-- Cumulative ATLS Trauma & Vitals Monitor -->
      <div class="report-section">
        <h3>📟 มอนิเตอร์สัญญาณชีพจำลอง &amp; อัตราเสียเลือด (Trauma Monitor)</h3>
        <div id="trauma-monitor-card" class="trauma-monitor">
          ${this.renderTraumaMonitorHtml(this.selectedVitalsTime)}
        </div>
      </div>

      <!-- 1. Ballistic & Forensic Summary -->
      <div class="report-section">
        <h3>1. สรุปวิถีกระสุนและนิติเวชศาสตร์</h3>
        <div class="forensic-grid">
          <div><span>อาวุธ / กระสุน</span><strong>${report.weapon.name}</strong></div>
          <div><span>ระยะยิง</span><strong>${this.formatDistance(report.ballistics.distanceMeters)} (${report.forensic.rangeClassTh.split(' (')[0]})</strong></div>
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
        ${directChips || fragmentChips || shockChips ? `<div class="injury-chip-list">${directChips}${fragmentChips}${shockChips}</div>` : ''}
        ${zoneCards}
      </div>

      <!-- 3. Sensation & Acute Symptoms -->
      <div class="report-section">
        <h3>3. ความรู้สึกและอาการที่ผู้ถูกยิงเผชิญ (Sensation &amp; Acute Symptoms)</h3>
        <div class="sensation-stack">
          ${sensationCards}
        </div>
      </div>

      <!-- 4. Pathophysiology -->
      <div class="report-section">
        <h3>4. กลไกพยาธิสรีรวิทยา (Pathophysiology)</h3>
        <ul class="medical-list">
          ${report.pathophysiologyTh.map((item) => `<li>${item}</li>`).join('')}
        </ul>
      </div>

      <!-- 5. ATLS / TCCC First Aid -->
      <div class="report-section">
        <h3>5. แนวทางการกู้ชีพและปฐมพยาบาลเบื้องต้น (ATLS / TCCC)</h3>
        <ul class="medical-list list-atls">
          ${report.firstAidAtlsTh.map((item) => `<li>${item}</li>`).join('')}
        </ul>
      </div>

      <p class="disclaimer-note">
        ⚠️ ข้อจำกัดความรับผิดชอบ (Educational Disclaimer): ข้อมูลและแบบจำลองวิถีกระสุนนี้จัดทำขึ้นเพื่อการศึกษาทางกายวิภาคศาสตร์ สรีรวิทยา และนิติวิทยาศาสตร์เท่านั้น ไม่สามารถใช้แทนการวินิจฉัยหรือการรักษาทางการแพทย์จริงได้
      </p>
    `;

    this.bindTraumaMonitorButtons();

    // Show brief toast summarizing what was hit; user taps the glowing Report button to open full sheet
    this.showToast(`โดน: ${hitTargetsSummary || 'เนื้อเยื่ออ่อน'} — แตะปุ่ม "รายงาน" ด้านล่าง`);
  }

  showStabReport(report: StabTraumaReport): void {
    this.latestStabReport = report;

    const triageShortMap = { green: 'เขียว', yellow: 'เหลือง', red: 'แดง', black: 'ดำ' };
    const triageDotMap = { green: '🟢', yellow: '🟡', red: '🔴', black: '⚫' };

    this.reportTriggerBtn.className = `report-trigger-btn report-btn-${report.triageLevel} pop-in`;
    this.reportTriggerBtn.textContent = `${triageDotMap[report.triageLevel]} Stab #${report.stabNumber} ▲`;

    this.reportHeaderBadgeEl.className = `triage-pill triage-${report.triageLevel}`;
    this.reportHeaderBadgeEl.textContent = `Stab #${report.stabNumber} • ${report.woundType} • Triage ${triageShortMap[report.triageLevel]}`;

    const hitSummary =
      report.penetratedStructures.length > 0
        ? report.penetratedStructures.map((s) => s.name).join(' → ')
        : 'Soft Tissue Only';
    this.reportHeaderSubEl.textContent = `${report.weaponName} (${report.actualDepthCm.toFixed(1)} cm) → ${hitSummary}`;

    const edgeMorphologyLabel: Record<StabTraumaReport['edgeType'], string> = {
      single: 'Single-Edge (Sharp + Blunt/Fishtail corner)',
      double: 'Double-Edge (Both ends sharply tapered)',
      serrated: 'Serrated Spine (Sharp + Abraded blunt corner)',
      round: 'Round Shaft (Pinpoint circular puncture)',
    };

    const structuresHtml =
      report.penetratedStructures.length > 0
        ? report.penetratedStructures
            .map(
              (s, idx) => `
              <div class="flow-organ-pill ${s.isBoneStopImpact ? 'flow-step-shock' : 'flow-step-direct'}">
                <span class="flow-step-idx">${idx + 1}</span>
                <span>${s.name} (${s.nameTh})</span>
                <span class="flow-step-meta">
                  ${s.isBoneStopImpact ? `Bone Arrest @ ${s.entryDepthCm.toFixed(1)} cm` : `Depth ${s.entryDepthCm.toFixed(1)}–${s.exitDepthCm.toFixed(1)} cm · Thick ${s.thicknessCm.toFixed(1)} cm`}
                </span>
              </div>`
            )
            .join('')
        : `<div class="flow-organ-pill flow-step-soft">Subcutaneous Fat &amp; Skeletal Muscle (${report.actualDepthCm.toFixed(1)} cm tract)</div>`;

    const boneBanner = report.boneStop
      ? `<div class="flow-bone-note">🦴 Cortical Bone Stop: arrested at <strong>${report.boneImpactName ?? 'Bone'}</strong> (${report.boneImpactMesh ?? '-'}) @ ${report.actualDepthCm.toFixed(1)} cm</div>`
      : '';

    const hiltBanner = report.hiltBruise
      ? `<div class="forensic-note" style="margin-top:6px;"><strong>Hilt / Guard Contusion:</strong> Full blade immersion (${report.bladeLengthCm} cm) + ${report.tissueCompressionCm.toFixed(1)} cm tissue compression produced a guard bruise ring around the entry slit.</div>`
      : '';

    this.reportBodyEl.innerHTML = `
      <div class="triage-banner triage-banner-${report.triageLevel}">
        <div class="triage-banner-title">${report.triageLabelTh}</div>
        <div class="triage-banner-window">⏱ Survival Window: ${report.survivalWindowTh}</div>
      </div>

      <div class="report-section">
        <h3>🗡 Forensic Sharp-Force Wound Summary</h3>
        <div class="forensic-grid">
          <div><span>Wound Type</span><strong>${report.woundType} Wound${report.exitSlitWidthCm !== null ? ' (Entry + Exit)' : ''}</strong></div>
          <div><span>Weapon</span><strong>${report.weaponName}</strong></div>
          <div><span>Penetration Depth</span><strong>${report.actualDepthCm.toFixed(1)} cm / ${report.bladeLengthCm} cm${report.tissueCompressionCm > 0 ? ` (+${report.tissueCompressionCm.toFixed(1)} cm comp.)` : ''}</strong></div>
          <div><span>Entry Slit Width</span><strong>${report.entrySlitWidthCm.toFixed(2)} cm${report.exitSlitWidthCm !== null ? ` • Exit ${report.exitSlitWidthCm.toFixed(2)} cm` : ''}</strong></div>
          <div><span>Edge Morphology</span><strong>${edgeMorphologyLabel[report.edgeType]}</strong></div>
          <div><span>Thrust / Roll</span><strong>${report.thrustForceN} N • ${report.rollAngleDeg}°</strong></div>
          <div><span>Hilt Bruise</span><strong>${report.hiltBruise ? 'Present (Guard Impact)' : 'Absent'}</strong></div>
          <div><span>Bone Stop</span><strong>${report.boneStop ? `Yes (${report.boneImpactName ?? 'Bone'})` : 'No'}</strong></div>
        </div>
        ${hiltBanner}
      </div>

      <div class="report-section">
        <h3>🧬 Ordered Penetrated Structures (Depth &amp; True Thickness)</h3>
        <div class="flow-organ-list">${structuresHtml}</div>
        ${boneBanner}
      </div>

      <div class="report-section">
        <h3>🩸 Estimated Hemorrhage Severity: ${report.hemorrhageSeverity}</h3>
        <ul class="medical-list">
          ${report.hemorrhageNotes.map((n) => `<li>${n}</li>`).join('')}
        </ul>
      </div>

      <div class="report-section">
        <h3>🚑 ATLS Sharp-Force First Aid &amp; Management</h3>
        <ul class="medical-list list-atls">
          ${report.firstAidAtlsTh.map((a) => `<li>${a}</li>`).join('')}
        </ul>
      </div>

      <p class="disclaimer-note">
        ⚠️ Sharp-force forensic simulation for medical &amp; anatomical education only. No ballistic temporary cavitation is modeled in Stab Mode.
      </p>
    `;

    this.showToast(
      `${report.woundType}: ${report.actualDepthCm.toFixed(1)} cm${report.boneStop ? ' (Bone Stop)' : ''} — แตะปุ่ม "Stab #${report.stabNumber}" ด้านล่าง`
    );
  }

  showSlashReport(report: SlashTraumaReport): void {
    this.latestSlashReport = report;

    const triageShortMap = { green: 'เขียว', yellow: 'เหลือง', red: 'แดง', black: 'ดำ' };
    const triageDotMap = { green: '🟢', yellow: '🟡', red: '🔴', black: '⚫' };

    this.reportTriggerBtn.className = `report-trigger-btn report-btn-${report.triageLevel} pop-in`;
    this.reportTriggerBtn.textContent = `${triageDotMap[report.triageLevel]} Slash #${report.slashNumber} ▲`;

    this.reportHeaderBadgeEl.className = `triage-pill triage-${report.triageLevel}`;
    this.reportHeaderBadgeEl.textContent = `Slash #${report.slashNumber} • ${report.woundType} • Triage ${triageShortMap[report.triageLevel]}`;

    const hitSummary =
      report.damagedStructures.length > 0
        ? report.damagedStructures.map((s) => s.organName).join(', ')
        : 'Soft Tissue Only';
    this.reportHeaderSubEl.textContent = `${report.weaponName} (${report.incisionLengthCm.toFixed(1)}×${report.maxDepthCm.toFixed(1)} cm) → ${hitSummary}`;

    const structuresHtml =
      report.damagedStructures.length > 0
        ? report.damagedStructures
            .map((s, idx) => {
              const boneTag =
                s.worstBoneDamageTier !== 'none' ? ` · Bone: ${s.worstBoneDamageTier.toUpperCase()}` : '';
              const cls =
                s.worstBoneDamageTier === 'fracture'
                  ? 'flow-step-fragment'
                  : s.worstBoneDamageTier === 'kerf' || s.worstBoneDamageTier === 'score'
                    ? 'flow-step-shock'
                    : 'flow-step-direct';
              return `
                <div class="flow-organ-pill ${cls}">
                  <span class="flow-step-idx">${idx + 1}</span>
                  <span>${s.organName} (${s.nameTh})</span>
                  <span class="flow-step-meta">Cut ${s.cutLengthCm.toFixed(1)} cm · Max ${s.maxDepthCm.toFixed(1)} cm${boneTag}</span>
                </div>`;
            })
            .join('')
        : `<div class="flow-organ-pill flow-step-soft">Skin, Subcutaneous Fat &amp; Skeletal Muscle (no internal organ meshes intersected)</div>`;

    const boneHtml =
      report.boneFindings.length > 0
        ? report.boneFindings
            .map(
              (b) =>
                `<div class="flow-bone-note">🦴 <strong>${b.structureName}</strong> [${b.tier.toUpperCase()}]: ${b.note}</div>`
            )
            .join('')
        : '';

    const regionalNoteHtml = report.regionalNote
      ? `<div class="forensic-note" style="margin-top:6px;"><strong>Anatomical Zone Note:</strong> ${report.regionalNote}</div>`
      : '';

    this.reportBodyEl.innerHTML = `
      <div class="triage-banner triage-banner-${report.triageLevel}">
        <div class="triage-banner-title">${report.triageLabelTh}</div>
        <div class="triage-banner-window">⏱ Survival Window: ${report.survivalWindowTh}</div>
      </div>

      <div class="report-section">
        <h3>⚔ Forensic Incised / Chop Wound Summary</h3>
        <div class="forensic-grid">
          <div><span>Wound Type</span><strong>${report.woundType}</strong></div>
          <div><span>Weapon</span><strong>${report.weaponName}</strong></div>
          <div><span>Incision Length</span><strong>${report.incisionLengthCm.toFixed(1)} cm</strong></div>
          <div><span>Max Depth</span><strong>${report.maxDepthCm.toFixed(1)} cm</strong></div>
          <div><span>Swing Force / Pitch</span><strong>${report.swingForceN} N • ${report.bladePitchDeg}°</strong></div>
          <div><span>Tailing Direction</span><strong>${report.tailingDirection}</strong></div>
        </div>
        ${regionalNoteHtml}
      </div>

      <div class="report-section">
        <h3>🧬 Grounded Damaged Structures (Intersected Meshes)</h3>
        <div class="flow-organ-list">${structuresHtml}</div>
        ${boneHtml}
      </div>

      <div class="report-section">
        <h3>🩸 Hemorrhage Severity: ${report.hemorrhageSeverity}</h3>
        <ul class="medical-list">
          ${report.hemorrhageNotes.map((n) => `<li>${n}</li>`).join('')}
        </ul>
      </div>

      <div class="report-section">
        <h3>🚑 ATLS Sharp-Force / Chop Management</h3>
        <ul class="medical-list list-atls">
          ${report.firstAidAtlsTh.map((a) => `<li>${a}</li>`).join('')}
        </ul>
      </div>

      <p class="disclaimer-note">
        ⚠️ Grounded forensic slash/chop simulation for anatomical education only. Reported structures reflect strictly intersected 3D organ/bone meshes.
      </p>
    `;

    this.showToast(
      `${report.woundType}: ${report.incisionLengthCm.toFixed(1)} cm × ${report.maxDepthCm.toFixed(1)} cm — แตะปุ่ม "Slash #${report.slashNumber}" ด้านล่าง`
    );
  }

  showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('visible');
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('visible');
    }, 2400);
  }
}
