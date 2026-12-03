import './styles/main.css';
import { GiPhysiologyEngine } from './physiology/engine';
import { GiSceneManager } from './scene/GiSceneManager';
import { GiHudController } from './ui/hud';

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('render-canvas') as HTMLCanvasElement | null;
  const hudRoot = document.getElementById('hud-root') as HTMLElement | null;
  const loadingOverlay = document.getElementById('loading-overlay') as HTMLElement | null;
  const loadingStatus = document.getElementById('loading-status') as HTMLElement | null;

  if (!canvas || !hudRoot) {
    throw new Error('Missing required DOM elements (#render-canvas or #hud-root)');
  }

  const physiologyEngine = new GiPhysiologyEngine();
  let hud: GiHudController | null = null;

  const sceneManager = new GiSceneManager(canvas, {
    onOrganSelect: (organId) => {
      hud?.showOrganCard(organId);
    },
    onLoadProgress: (pct) => {
      if (loadingStatus) {
        loadingStatus.textContent = `Loading character.glb... ${pct}%`;
      }
    },
    onXRayChanged: (enabled, opacity) => {
      hud?.syncXRayUi(enabled, opacity);
    },
    onLandmarksChanged: (visible) => {
      hud?.syncLandmarksUi(visible);
    },
    onBackgroundChanged: (preset) => {
      hud?.syncBackgroundUi(preset);
    },
  });

  try {
    await sceneManager.initialize();
    hud = new GiHudController(hudRoot, sceneManager, physiologyEngine);

    // Expose global debug helper for automated 3-angle visual verification & inspection
    window.__GI_DEBUG__ = {
      setCameraPreset: (preset) => {
        sceneManager.setCameraPreset(preset, true);
        sceneManager.scene.render();
      },
      setBackgroundPreset: (preset) => {
        sceneManager.setBackgroundPreset(preset);
        sceneManager.scene.render();
      },
      setXRayMode: (enabled, opacity) => {
        sceneManager.setXRayMode(enabled, opacity);
        sceneManager.scene.render();
      },
      setLandmarksVisible: (visible) => {
        sceneManager.setLandmarksVisible(visible);
        sceneManager.scene.render();
      },
      setStomachCutaway: (enabled) => {
        sceneManager.setStomachCutaway(enabled);
        sceneManager.scene.render();
      },
      setLiverTransparent: (enabled) => {
        sceneManager.setLiverTransparent(enabled);
        sceneManager.scene.render();
      },
      setMeal: (mealId) => {
        hud?.selectMeal(mealId);
      },
      setProgress: (progress) => {
        physiologyEngine.setProgress(progress);
      },
      getOrganBoundsReport: () => sceneManager.getOrganBoundsReport(),
    };

    // Start unified render + simulation loop
    sceneManager.startRenderLoop((dt) => {
      const state = physiologyEngine.step(dt);
      hud?.updateTelemetry(state);
      return state;
    });

    if (loadingOverlay) {
      loadingOverlay.classList.add('hidden');
    }
  } catch (err) {
    console.error('[GI Simulator] Initialization failed:', err);
    if (loadingStatus) {
      loadingStatus.textContent = `เกิดข้อผิดพลาดในการโหลดโมเดล: ${
        err instanceof Error ? err.message : String(err)
      }`;
    }
  }
}

void bootstrap();
