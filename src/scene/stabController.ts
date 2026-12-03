import {
  AbstractMesh,
  Color3,
  Mesh,
  MeshBuilder,
  Observer,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import {
  alignNodeToBladeBasis,
  buildBladeAssembly,
  type BuiltBladeAssembly,
  buildWoundChannelMesh,
  createWoundDecalMesh,
  disposeStabMeshSafely,
} from './bladeBuilder';
import { type BladePresetId, getBladePreset } from './bladePresets';
import type { BuiltOrgansRig } from './organBuilder';
import {
  type BladeBasis,
  buildBladeBasis,
  CM_TO_WORLD,
  isFiniteVector3,
  simulateStab,
  type StabSimulationResult,
  type StabTraumaReport,
} from './stabEngine';

export type StabAimDirectionMode = 'camera' | 'normal';

export interface StabAimTarget {
  readonly entryPoint: Vector3;
  readonly surfaceNormal: Vector3;
  readonly cameraDirection: Vector3;
  readonly pickedMesh: AbstractMesh;
}

export interface StabControllerCallbacks {
  readonly onAimChanged?: (hasTarget: boolean) => void;
  readonly onStabCompleted?: (report: StabTraumaReport) => void;
  readonly onAnimationStateChanged?: (isAnimating: boolean) => void;
  readonly onAutoXRayRequest?: () => void;
}

/** Max pointer travel (px) for a mobile/desktop tap to place the stab aim target */
const TAP_DRAG_THRESHOLD_PX = 8;
/** Ghost blade hover distance outside skin (m) */
const GHOST_HOVER_OFFSET_WORLD = 0.018;
/** Blade approach pullback distance before thrust starts (m) */
const THRUST_PULLBACK_WORLD = 0.12;
/** Damped recoil/vibration duration upon cortical bone arrest (s) */
const BONE_RECOIL_DURATION_SEC = 0.06;

/**
 * Owns all runtime meshes, decals, wound channel, ghost preview, and observables
 * for a single stab session. Calling `dispose()` cleanly releases all GPU resources.
 */
export class StabSession {
  private readonly scene: Scene;
  public readonly rootNode: TransformNode;
  private ghostAssembly: BuiltBladeAssembly | null = null;
  private aimDotMesh: Mesh | null = null;
  private activeBladeAssembly: BuiltBladeAssembly | null = null;
  private woundChannelMesh: Mesh | null = null;
  private entryDecalMesh: Mesh | null = null;
  private exitDecalMesh: Mesh | null = null;
  private readonly observers: Observer<Scene>[] = [];
  private disposed = false;

  constructor(scene: Scene, parentRig: TransformNode | null) {
    this.scene = scene;
    this.rootNode = new TransformNode('stab_session_root', scene);
    if (parentRig) {
      this.rootNode.parent = parentRig;
    }
  }

  addObserver(observer: Observer<Scene>): void {
    if (this.disposed) {
      this.scene.onBeforeRenderObservable.remove(observer);
      return;
    }
    this.observers.push(observer);
  }

  removeObserver(observer: Observer<Scene>): void {
    this.scene.onBeforeRenderObservable.remove(observer);
    const idx = this.observers.indexOf(observer);
    if (idx >= 0) this.observers.splice(idx, 1);
  }

  clearObservers(): void {
    for (const obs of this.observers) {
      this.scene.onBeforeRenderObservable.remove(obs);
    }
    this.observers.length = 0;
  }

  setGhostAssembly(assembly: BuiltBladeAssembly | null): void {
    this.disposeGhostOnly();
    this.ghostAssembly = assembly;
    if (assembly) {
      assembly.root.parent = this.rootNode;
    }
  }

  getGhostAssembly(): BuiltBladeAssembly | null {
    return this.ghostAssembly;
  }

  setAimDot(mesh: Mesh | null): void {
    disposeStabMeshSafely(this.aimDotMesh);
    this.aimDotMesh = mesh;
    if (mesh) {
      mesh.parent = this.rootNode;
    }
  }

  setActiveBladeAssembly(assembly: BuiltBladeAssembly | null): void {
    this.disposeActiveBladeOnly();
    this.activeBladeAssembly = assembly;
    if (assembly) {
      assembly.root.parent = this.rootNode;
    }
  }

  getActiveBladeAssembly(): BuiltBladeAssembly | null {
    return this.activeBladeAssembly;
  }

  setWoundChannel(mesh: Mesh | null): void {
    disposeStabMeshSafely(this.woundChannelMesh);
    this.woundChannelMesh = mesh;
    if (mesh) {
      mesh.parent = this.rootNode;
    }
  }

  getWoundChannel(): Mesh | null {
    return this.woundChannelMesh;
  }

  setEntryDecal(mesh: Mesh | null): void {
    disposeStabMeshSafely(this.entryDecalMesh);
    this.entryDecalMesh = mesh;
    if (mesh) {
      mesh.setParent(this.rootNode);
    }
  }

  getEntryDecal(): Mesh | null {
    return this.entryDecalMesh;
  }

  setExitDecal(mesh: Mesh | null): void {
    disposeStabMeshSafely(this.exitDecalMesh);
    this.exitDecalMesh = mesh;
    if (mesh) {
      mesh.setParent(this.rootNode);
    }
  }

  getExitDecal(): Mesh | null {
    return this.exitDecalMesh;
  }

  disposeGhostOnly(): void {
    if (this.ghostAssembly) {
      for (const m of this.ghostAssembly.meshes) {
        disposeStabMeshSafely(m);
      }
      this.ghostAssembly.root.dispose(false, false);
      this.ghostAssembly = null;
    }
    if (this.aimDotMesh) {
      disposeStabMeshSafely(this.aimDotMesh);
      this.aimDotMesh = null;
    }
  }

  private disposeActiveBladeOnly(): void {
    if (this.activeBladeAssembly) {
      for (const m of this.activeBladeAssembly.meshes) {
        disposeStabMeshSafely(m);
      }
      this.activeBladeAssembly.root.dispose(false, false);
      this.activeBladeAssembly = null;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearObservers();
    this.disposeGhostOnly();
    this.disposeActiveBladeOnly();
    disposeStabMeshSafely(this.woundChannelMesh);
    this.woundChannelMesh = null;
    disposeStabMeshSafely(this.entryDecalMesh);
    this.entryDecalMesh = null;
    disposeStabMeshSafely(this.exitDecalMesh);
    this.exitDecalMesh = null;
    if (!this.rootNode.isDisposed()) {
      this.rootNode.dispose(false, false);
    }
  }
}

export class StabController {
  private readonly scene: Scene;
  private readonly canvas: HTMLCanvasElement;
  private readonly organsRig: BuiltOrgansRig | null;
  private readonly subjectRig: TransformNode | null;
  private readonly callbacks: StabControllerCallbacks;

  private enabled = false;
  private presetId: BladePresetId = 'chef_knife';
  private thrustForceN = 260;
  private rollAngleDeg = 0;
  private aimDirectionMode: StabAimDirectionMode = 'camera';
  private withdrawAfterImpact = false;

  private isAnimating = false;
  private stabCounter = 0;
  private xrayEnabled = false;

  private session: StabSession | null = null;
  private aimTarget: StabAimTarget | null = null;
  private latestResult: StabSimulationResult | null = null;

  // Mobile Tap vs. Drag pointer state
  private readonly activePointers = new Map<number, { x: number; y: number }>();
  private pointerDownX = 0;
  private pointerDownY = 0;
  private hadMultiTouch = false;

  private readonly onPointerDownBound: (ev: PointerEvent) => void;
  private readonly onPointerMoveBound: (ev: PointerEvent) => void;
  private readonly onPointerUpBound: (ev: PointerEvent) => void;
  private readonly onPointerCancelBound: (ev: PointerEvent) => void;

  constructor(
    scene: Scene,
    canvas: HTMLCanvasElement,
    organsRig: BuiltOrgansRig | null,
    subjectRig: TransformNode | null,
    callbacks: StabControllerCallbacks = {}
  ) {
    this.scene = scene;
    this.canvas = canvas;
    this.organsRig = organsRig;
    this.subjectRig = subjectRig;
    this.callbacks = callbacks;

    this.onPointerDownBound = (ev) => this.handlePointerDown(ev);
    this.onPointerMoveBound = (ev) => this.handlePointerMove(ev);
    this.onPointerUpBound = (ev) => this.handlePointerEnd(ev, false);
    this.onPointerCancelBound = (ev) => this.handlePointerEnd(ev, true);

    this.canvas.addEventListener('pointerdown', this.onPointerDownBound);
    this.canvas.addEventListener('pointermove', this.onPointerMoveBound);
    this.canvas.addEventListener('pointerup', this.onPointerUpBound);
    this.canvas.addEventListener('pointercancel', this.onPointerCancelBound);
  }

  private ensureSession(): StabSession {
    if (!this.session) {
      this.session = new StabSession(this.scene, this.subjectRig);
    }
    return this.session;
  }

  private disposeSession(): void {
    this.isAnimating = false;
    this.callbacks.onAnimationStateChanged?.(false);
    if (this.session) {
      this.session.dispose();
      this.session = null;
    }
    this.organsRig?.clearAllDamageHighlights();
  }

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    this.activePointers.clear();
    this.hadMultiTouch = false;

    if (!enabled) {
      this.aimTarget = null;
      this.latestResult = null;
      this.disposeSession();
      this.callbacks.onAimChanged?.(false);
    } else {
      this.ensureSession();
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  getIsAnimating(): boolean {
    return this.isAnimating;
  }

  hasAimTarget(): boolean {
    return this.aimTarget !== null;
  }

  getPresetId(): BladePresetId {
    return this.presetId;
  }

  setPresetId(presetId: BladePresetId): void {
    if (this.presetId === presetId) return;
    this.presetId = presetId;
    if (this.enabled && this.aimTarget && !this.isAnimating) {
      this.rebuildGhostPreview();
    }
  }

  getThrustForceN(): number {
    return this.thrustForceN;
  }

  setThrustForceN(forceN: number): void {
    if (!Number.isFinite(forceN)) return;
    this.thrustForceN = Math.max(50, Math.min(600, Math.round(forceN)));
  }

  getRollAngleDeg(): number {
    return this.rollAngleDeg;
  }

  setRollAngleDeg(deg: number): void {
    if (!Number.isFinite(deg)) return;
    this.rollAngleDeg = Math.max(-180, Math.min(180, Math.round(deg)));
    if (this.enabled && this.aimTarget && !this.isAnimating) {
      this.updateGhostTransform();
    }
  }

  getAimDirectionMode(): StabAimDirectionMode {
    return this.aimDirectionMode;
  }

  setAimDirectionMode(mode: StabAimDirectionMode): void {
    if (this.aimDirectionMode === mode) return;
    this.aimDirectionMode = mode;
    if (this.enabled && this.aimTarget && !this.isAnimating) {
      this.updateGhostTransform();
    }
  }

  isWithdrawMode(): boolean {
    return this.withdrawAfterImpact;
  }

  setWithdrawMode(withdraw: boolean): void {
    this.withdrawAfterImpact = withdraw;
    if (!this.enabled || this.isAnimating || !this.latestResult || !this.session) {
      return;
    }
    const blade = this.session.getActiveBladeAssembly();
    if (!blade) return;

    if (withdraw) {
      this.animateWithdrawOnly(this.latestResult, blade);
    } else {
      // Restore blade smoothly back into embedded state
      for (const m of blade.meshes) {
        m.isVisible = true;
      }
      const embeddedTip = this.latestResult.entryPoint.add(
        this.latestResult.basis.forward.scale(this.latestResult.actualDepthCm * CM_TO_WORLD)
      );
      alignNodeToBladeBasis(blade.root, embeddedTip, this.latestResult.basis);
    }
  }

  /** Syncs internal X-Ray wound channel visibility and alpha with the app's X-Ray toggle */
  setXRayState(enabled: boolean, _opacity?: number): void {
    this.xrayEnabled = enabled;
    const channel = this.session?.getWoundChannel();
    if (channel && !channel.isDisposed()) {
      channel.isVisible = enabled;
      if (channel.material instanceof StandardMaterial) {
        channel.material.alpha = enabled ? 0.72 : 0.0;
      }
    }
  }

  getLatestReport(): StabTraumaReport | null {
    return this.latestResult?.report ?? null;
  }

  resetSession(): void {
    this.aimTarget = null;
    this.latestResult = null;
    this.disposeSession();
    if (this.enabled) {
      this.ensureSession();
    }
    this.callbacks.onAimChanged?.(false);
  }

  private handlePointerDown(ev: PointerEvent): void {
    if (!this.enabled) return;
    if (this.activePointers.size === 0) {
      this.pointerDownX = ev.clientX;
      this.pointerDownY = ev.clientY;
      this.hadMultiTouch = false;
    }
    this.activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (this.activePointers.size >= 2) {
      this.hadMultiTouch = true;
    }
  }

  private handlePointerMove(ev: PointerEvent): void {
    if (!this.enabled || !this.activePointers.has(ev.pointerId)) return;
    this.activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  }

  private handlePointerEnd(ev: PointerEvent, isCancel: boolean): void {
    if (!this.enabled) return;
    const wasActive = this.activePointers.delete(ev.pointerId);
    if (this.activePointers.size > 0) {
      return;
    }

    const allowTap = !isCancel && wasActive && !this.hadMultiTouch;
    this.hadMultiTouch = false;
    if (!allowTap || this.isAnimating) return;

    // Mobile Tap vs. Drag guard: ignore aim placement if drag distance exceeds 8px
    const movedPx = Math.hypot(ev.clientX - this.pointerDownX, ev.clientY - this.pointerDownY);
    if (movedPx > TAP_DRAG_THRESHOLD_PX) {
      return;
    }

    this.placeAimAtScreenPoint(ev.clientX, ev.clientY);
  }

  private resolveAimDirection(target: StabAimTarget): Vector3 {
    if (this.aimDirectionMode === 'normal') {
      return target.surfaceNormal.scale(-1).normalize();
    }
    return target.cameraDirection.clone().normalize();
  }

  private resolveCurrentBasis(): BladeBasis | null {
    if (!this.aimTarget) return null;
    const dir = this.resolveAimDirection(this.aimTarget);
    const rollRad = (this.rollAngleDeg * Math.PI) / 180;
    return buildBladeBasis(dir, rollRad);
  }

  /** Picks character skin at screen coords (strictly ignoring non-pickable stab visuals) */
  placeAimAtScreenPoint(clientX: number, clientY: number): boolean {
    if (!this.enabled || this.isAnimating) return false;
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    const camera = this.scene.activeCamera;
    if (!camera) return false;

    const pickRay = this.scene.createPickingRay(x, y, null, camera, false);
    if (!isFiniteVector3(pickRay.direction) || pickRay.direction.lengthSquared() < 1e-8) {
      return false;
    }

    const bodyPredicate = (mesh: AbstractMesh): boolean => {
      if (!mesh.isVisible || !mesh.isPickable || mesh.getTotalVertices() <= 0) return false;
      const meta = mesh.metadata as { isCharacterBody?: boolean; isStabVisual?: boolean } | null;
      if (!meta || meta.isStabVisual) return false;
      return Boolean(meta.isCharacterBody);
    };

    const pickInfo = this.scene.pickWithRay(pickRay, bodyPredicate, false);
    if (!pickInfo || !pickInfo.hit || !pickInfo.pickedMesh || !isFiniteVector3(pickInfo.pickedPoint)) {
      return false;
    }

    const worldNormRaw = pickInfo.getNormal(true);
    const surfaceNormal =
      isFiniteVector3(worldNormRaw) && worldNormRaw.lengthSquared() > 1e-6
        ? worldNormRaw.normalize()
        : pickRay.direction.scale(-1).normalize();

    const cameraDirection = pickRay.direction.clone().normalize();

    this.aimTarget = {
      entryPoint: pickInfo.pickedPoint.clone(),
      surfaceNormal,
      cameraDirection,
      pickedMesh: pickInfo.pickedMesh,
    };

    this.rebuildGhostPreview();
    this.callbacks.onAimChanged?.(true);
    return true;
  }

  private rebuildGhostPreview(): void {
    if (!this.aimTarget) return;
    const session = this.ensureSession();
    const preset = getBladePreset(this.presetId);
    const ghost = buildBladeAssembly(this.scene, preset, true, `stab_ghost_${preset.id}`);
    session.setGhostAssembly(ghost);

    const aimDot = MeshBuilder.CreateSphere('stab_aim_dot', { diameter: 0.011, segments: 10 }, this.scene);
    const dotMat = new StandardMaterial('mat_stab_aim_dot', this.scene);
    dotMat.emissiveColor = new Color3(0.18, 0.92, 0.84);
    dotMat.diffuseColor = new Color3(0.18, 0.92, 0.84);
    dotMat.disableLighting = true;
    dotMat.alpha = 0.9;
    aimDot.material = dotMat;
    aimDot.isPickable = false;
    aimDot.metadata = { isStabVisual: true };
    aimDot.renderingGroupId = 1;
    aimDot.position.copyFrom(this.aimTarget.entryPoint);
    session.setAimDot(aimDot);

    this.updateGhostTransform();
  }

  private updateGhostTransform(): void {
    if (!this.aimTarget || !this.session) return;
    const ghost = this.session.getGhostAssembly();
    if (!ghost) return;
    const basis = this.resolveCurrentBasis();
    if (!basis) return;

    const hoverTip = this.aimTarget.entryPoint.subtract(
      basis.forward.scale(GHOST_HOVER_OFFSET_WORLD)
    );
    alignNodeToBladeBasis(ghost.root, hoverTip, basis);
  }

  /**
   * Executes a full forensic stab simulation and runs frame-rate independent slow-motion
   * animation. Disposes previous stab session cleanly before creating new visuals.
   */
  executeStab(): StabTraumaReport | null {
    if (!this.enabled || this.isAnimating || !this.aimTarget) {
      return null;
    }

    const direction = this.resolveAimDirection(this.aimTarget);
    const rollRad = (this.rollAngleDeg * Math.PI) / 180;
    const preset = getBladePreset(this.presetId);

    // Cleanly dispose all previous runtime stab meshes, decals, channels, and observables
    this.disposeSession();
    const session = this.ensureSession();

    this.stabCounter += 1;
    const result = simulateStab({
      scene: this.scene,
      organsRig: this.organsRig,
      entryPoint: this.aimTarget.entryPoint,
      entryNormal: this.aimTarget.surfaceNormal,
      entryMesh: this.aimTarget.pickedMesh,
      direction,
      rollAngleRad: rollRad,
      thrustForceN: this.thrustForceN,
      preset,
      stabNumber: this.stabCounter,
    });

    if (!result) {
      // Restore ghost preview if simulation rejected invalid geometry
      this.rebuildGhostPreview();
      return null;
    }

    this.latestResult = result;
    this.isAnimating = true;
    this.callbacks.onAnimationStateChanged?.(true);

    // Build active solid 3D blade
    const blade = buildBladeAssembly(this.scene, preset, false, `stab_active_${this.stabCounter}`);
    session.setActiveBladeAssembly(blade);

    // Build X-Ray wound channel (initially scaled near-zero along Z and revealed progressively)
    const channel = buildWoundChannelMesh(
      this.scene,
      preset,
      result.entryPoint,
      result.basis,
      result.channelLengthCm,
      this.xrayEnabled,
      `stab_channel_${this.stabCounter}`
    );
    if (channel) {
      channel.scaling.z = 0.01;
      session.setWoundChannel(channel);
    }

    // Pre-create decals (hidden until blade tip actually breaches entry/exit skin)
    const entryDecal = createWoundDecalMesh({
      scene: this.scene,
      sourceMesh: result.entryMesh,
      position: result.entryPoint,
      worldNormal: result.entryNormal,
      basis: result.basis,
      slitWidthCm: result.report.entrySlitWidthCm,
      edgeType: preset.edgeType,
      hiltBruise: result.hiltBruise,
      isExit: false,
      name: `stab_decal_entry_${this.stabCounter}`,
    });
    if (entryDecal) {
      entryDecal.isVisible = false;
      session.setEntryDecal(entryDecal);
    }

    let exitDecal: Mesh | null = null;
    if (result.isPerforating && result.exitPoint && result.exitNormal && result.exitMesh) {
      exitDecal = createWoundDecalMesh({
        scene: this.scene,
        sourceMesh: result.exitMesh,
        position: result.exitPoint,
        worldNormal: result.exitNormal,
        basis: result.basis,
        slitWidthCm: result.report.exitSlitWidthCm ?? result.report.entrySlitWidthCm * 0.75,
        edgeType: preset.edgeType,
        hiltBruise: false,
        isExit: true,
        name: `stab_decal_exit_${this.stabCounter}`,
      });
      if (exitDecal) {
        exitDecal.isVisible = false;
        session.setExitDecal(exitDecal);
      }
    }

    this.callbacks.onAutoXRayRequest?.();
    this.startThrustAnimation(session, result, blade, channel, entryDecal, exitDecal);
    return result.report;
  }

  private startThrustAnimation(
    session: StabSession,
    result: StabSimulationResult,
    blade: BuiltBladeAssembly,
    channel: Mesh | null,
    entryDecal: Mesh | null,
    exitDecal: Mesh | null
  ): void {
    const targetDepthWorld = result.actualDepthCm * CM_TO_WORLD;
    const channelLenWorld = Math.max(0.004, result.channelLengthCm * CM_TO_WORLD);
    const bodyThickWorld =
      result.bodyThicknessCm !== null ? result.bodyThicknessCm * CM_TO_WORLD : Infinity;

    const approachDuration = 0.16;
    const thrustDuration = Math.max(0.32, Math.min(0.75, 0.24 + result.actualDepthCm * 0.015));
    const recoilDuration = result.boneStop ? BONE_RECOIL_DURATION_SEC : 0;
    const holdBeforeWithdraw = this.withdrawAfterImpact ? 0.22 : 0;
    const withdrawDuration = this.withdrawAfterImpact ? 0.42 : 0;

    let elapsed = 0;
    let entryShown = false;
    let exitShown = false;
    let organsHighlighted = false;

    const placeTip = (depthWorld: number, lateralJitterWorld = 0) => {
      const tipPos = result.entryPoint
        .add(result.basis.forward.scale(depthWorld))
        .add(result.basis.thicknessAxis.scale(lateralJitterWorld));
      alignNodeToBladeBasis(blade.root, tipPos, result.basis);
    };

    placeTip(-THRUST_PULLBACK_WORLD);

    const observer = this.scene.onBeforeRenderObservable.add(() => {
      // Frame-rate independent delta time (clamped to prevent huge jumps after tab switch)
      const dtSec = Math.min(this.scene.getEngine().getDeltaTime() / 1000, 0.05);
      elapsed += dtSec;

      if (elapsed < approachDuration) {
        // Phase 1: Fast approach to skin surface (ease-in)
        const t = elapsed / approachDuration;
        const eased = t * t;
        const depth = -THRUST_PULLBACK_WORLD * (1 - eased);
        placeTip(depth);
        return;
      }

      const thrustT = elapsed - approachDuration;
      if (thrustT < thrustDuration) {
        // Phase 2: Fast entry -> progressive tissue drag slowdown (ease-out)
        const u = thrustT / thrustDuration;
        const eased = 1 - Math.pow(1 - u, 2.6);
        const depth = targetDepthWorld * eased;
        placeTip(depth);

        if (!entryShown && depth >= 0.002) {
          entryShown = true;
          if (entryDecal && !entryDecal.isDisposed()) entryDecal.isVisible = true;
        }
        if (channel && !channel.isDisposed()) {
          channel.scaling.z = Math.max(0.02, Math.min(1, depth / channelLenWorld));
        }
        if (!exitShown && result.isPerforating && depth >= bodyThickWorld) {
          exitShown = true;
          if (exitDecal && !exitDecal.isDisposed()) exitDecal.isVisible = true;
        }
        return;
      }

      // Ensure impact state is fully applied at end of thrust
      if (!entryShown) {
        entryShown = true;
        if (entryDecal && !entryDecal.isDisposed()) entryDecal.isVisible = true;
      }
      if (!exitShown && result.isPerforating && exitDecal && !exitDecal.isDisposed()) {
        exitShown = true;
        exitDecal.isVisible = true;
      }
      if (channel && !channel.isDisposed()) {
        channel.scaling.z = 1;
      }
      if (!organsHighlighted) {
        organsHighlighted = true;
        this.highlightPenetratedOrgans(result);
      }

      // Phase 3: Instant halt + 60 ms damped recoil/vibration on cortical bone arrest
      const recoilT = thrustT - thrustDuration;
      if (recoilDuration > 0 && recoilT < recoilDuration) {
        const decay = Math.exp(-recoilT / 0.022);
        const bounceBack = -0.0045 * decay * Math.sin((recoilT / recoilDuration) * Math.PI * 2.5);
        const lateralVib = 0.0018 * decay * Math.sin(recoilT * 310);
        placeTip(Math.max(0, targetDepthWorld + bounceBack), lateralVib);
        return;
      }

      // Phase 4: Optional smooth post-impact withdrawal
      const postT = recoilT - recoilDuration;
      if (this.withdrawAfterImpact) {
        if (postT < holdBeforeWithdraw) {
          placeTip(targetDepthWorld);
          return;
        }
        const wT = postT - holdBeforeWithdraw;
        if (wT < withdrawDuration) {
          const u = wT / withdrawDuration;
          const eased = u * u * (3 - 2 * u);
          const depth = targetDepthWorld * (1 - eased) - THRUST_PULLBACK_WORLD * eased;
          placeTip(depth);
          return;
        }
        for (const m of blade.meshes) {
          if (!m.isDisposed()) m.isVisible = false;
        }
      } else {
        placeTip(targetDepthWorld);
      }

      // Animation complete
      session.removeObserver(observer);
      this.isAnimating = false;
      this.callbacks.onAnimationStateChanged?.(false);
      this.callbacks.onStabCompleted?.(result.report);
    });

    session.addObserver(observer);
  }

  private animateWithdrawOnly(result: StabSimulationResult, blade: BuiltBladeAssembly): void {
    const session = this.session;
    if (!session) return;

    this.isAnimating = true;
    this.callbacks.onAnimationStateChanged?.(true);

    const startDepth = result.actualDepthCm * CM_TO_WORLD;
    const duration = 0.38;
    let elapsed = 0;

    const observer = this.scene.onBeforeRenderObservable.add(() => {
      const dtSec = Math.min(this.scene.getEngine().getDeltaTime() / 1000, 0.05);
      elapsed += dtSec;
      const u = Math.min(1, elapsed / duration);
      const eased = u * u * (3 - 2 * u);
      const depth = startDepth * (1 - eased) - THRUST_PULLBACK_WORLD * eased;
      const tipPos = result.entryPoint.add(result.basis.forward.scale(depth));
      alignNodeToBladeBasis(blade.root, tipPos, result.basis);

      if (u >= 1) {
        for (const m of blade.meshes) {
          if (!m.isDisposed()) m.isVisible = false;
        }
        session.removeObserver(observer);
        this.isAnimating = false;
        this.callbacks.onAnimationStateChanged?.(false);
      }
    });

    session.addObserver(observer);
  }

  private highlightPenetratedOrgans(result: StabSimulationResult): void {
    if (!this.organsRig) return;
    this.organsRig.clearAllDamageHighlights();
    for (const s of result.report.penetratedStructures) {
      if (s.organId) {
        this.organsRig.setOrganDamageState(s.organId, s.isBoneStopImpact ? 'shockwave' : 'direct');
      }
    }
  }

  dispose(): void {
    this.canvas.removeEventListener('pointerdown', this.onPointerDownBound);
    this.canvas.removeEventListener('pointermove', this.onPointerMoveBound);
    this.canvas.removeEventListener('pointerup', this.onPointerUpBound);
    this.canvas.removeEventListener('pointercancel', this.onPointerCancelBound);
    this.disposeSession();
  }
}
