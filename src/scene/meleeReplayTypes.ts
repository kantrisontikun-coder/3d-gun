import type { Quaternion, Vector3 } from '@babylonjs/core';
import type { SlowMoSpeed } from '../types';
import type { BladePresetId } from './bladePresets';
import type { SlashWeaponId } from './slashWeapons';

/** Shared slow-motion replay durations (matches Firearm mode speed selector, melee defaults to 'ultra' = 4.0s) */
export const MELEE_REPLAY_DURATIONS_SEC: Readonly<Record<SlowMoSpeed, number>> = {
  normal: 0.4,
  slow: 2.0,
  ultra: 4.0,
};

export interface MeleeReplayPhaseLabels {
  readonly phase1: string;
  readonly phase2: string;
  readonly phase3: string;
}

export const STAB_REPLAY_PHASES: MeleeReplayPhaseLabels = {
  phase1: '1/3 แทงเข้าผิวหนัง',
  phase2: '2/3 ทะลุเนื้อเยื่อ / อวัยวะ',
  phase3: '3/3 สุดด้าม / ปักคา',
};

export const SLASH_REPLAY_PHASES: MeleeReplayPhaseLabels = {
  phase1: '1/3 เงื้ออาวุธ',
  phase2: '2/3 คมมีดกรีดผ่านเนื้อเยื่อ',
  phase3: '3/3 สิ้นสุดแรงเหวี่ยง',
};

/**
 * Lightweight immutable snapshot recorded once at stab impact commit time.
 * Drives pure visual/kinematic playback without re-running trauma, blood, or audio.
 */
export interface StabReplaySnapshot {
  readonly kind: 'stab';
  readonly woundId: string;
  readonly weaponId: BladePresetId;
  readonly entryPoint: Vector3;
  readonly forward: Vector3;
  readonly orientation: Quaternion;
  readonly bladeLengthWorld: number;
  /** Strictly clamped <= bladeLengthWorld so guard/ricasso z = 0 never passes entryPoint */
  readonly clampedEmbedDepthWorld: number;
  readonly approachPullbackWorld: number;
  readonly severed: false;
  readonly phases: MeleeReplayPhaseLabels;
}

/**
 * Lightweight immutable snapshot recorded once at slash impact commit time.
 * Drives pure visual/kinematic playback along the exact recorded cut path & blade pitch.
 */
export interface SlashReplaySnapshot {
  readonly kind: 'slash';
  readonly woundId: string;
  readonly weaponId: SlashWeaponId;
  readonly bladeLengthWorld: number;
  readonly bladePitchRad: number;
  readonly cutDir: Vector3;
  readonly startLeadTip: Vector3;
  readonly endFollowTip: Vector3;
  readonly arcPoints: readonly Vector3[];
  readonly bottomPoints: readonly Vector3[];
  readonly tangents: readonly Vector3[];
  readonly stainIntensity: number;
  readonly stainContactRatio: number;
  readonly severed: boolean;
  readonly phases: MeleeReplayPhaseLabels;
}

export type MeleeReplaySnapshot = StabReplaySnapshot | SlashReplaySnapshot;

export function getMeleePhaseLabel(
  phases: MeleeReplayPhaseLabels,
  progress01: number
): string {
  if (progress01 < 0.25) return phases.phase1;
  if (progress01 < 0.75) return phases.phase2;
  return phases.phase3;
}
