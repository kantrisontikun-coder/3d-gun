import type { OrganHitType, OrganId, SimulatorMode } from '../types';
import type { BuiltOrgansRig } from './organBuilder';

export const MAX_COMMITTED_WOUNDS = 30;

export interface CommittedOrganDamage {
  readonly organId: OrganId;
  readonly hitType: OrganHitType;
}

export interface CommittedWoundEntry {
  readonly id: string;
  readonly sequenceNumber: number;
  readonly mode: SimulatorMode;
  readonly modeWoundNumber: number;
  readonly timestampIso: string;
  readonly labelTh: string;
  readonly weaponNameTh: string;
  readonly zOffset: number;
  readonly normalLiftSlot: number;
  readonly damagedOrgans: readonly CommittedOrganDamage[];
  readonly isArterial: boolean;
  readonly summaryTh: string;
  readonly disposeVisuals?: () => void;
  readonly setXRayVisible?: (enabled: boolean) => void;
}

export interface WoundModeCounts {
  readonly firearm: number;
  readonly stab: number;
  readonly slash: number;
  readonly total: number;
}

const DAMAGE_PRIORITY: Record<OrganHitType, number> = {
  shockwave: 1,
  fragment: 2,
  direct: 3,
};

/**
 * Unified persistent wound registry shared across Firearm, Stab, and Slash modes.
 * - Enforces a strict 30-wound FIFO cap (evicting and disposing only the oldest wound when > 30).
 * - Allocates monotonic incremental zOffset & surface lift slots so stacked or criss-crossing
 *   slashes, stabs, and gunshots render cleanly with zero Z-fighting.
 * - Preserves committed wounds across mode switches until explicit user reset.
 */
export class TraumaRegistry {
  private readonly entries: CommittedWoundEntry[] = [];
  private sequenceCounter = 0;
  private firearmCounter = 0;
  private stabCounter = 0;
  private slashCounter = 0;

  /** Allocates the next wound sequence number, mode number, and incremental zOffset */
  allocateSlot(mode: SimulatorMode): {
    sequenceNumber: number;
    modeWoundNumber: number;
    zOffset: number;
    normalLiftSlot: number;
  } {
    this.sequenceCounter += 1;
    let modeWoundNumber = 0;
    if (mode === 'firearm') {
      this.firearmCounter += 1;
      modeWoundNumber = this.firearmCounter;
    } else if (mode === 'stab') {
      this.stabCounter += 1;
      modeWoundNumber = this.stabCounter;
    } else {
      this.slashCounter += 1;
      modeWoundNumber = this.slashCounter;
    }

    // More negative zOffset renders cleanly in front of earlier wounds (Babylon polygon offset)
    const cycleSlot = (this.sequenceCounter - 1) % MAX_COMMITTED_WOUNDS;
    const zOffset = -2.0 - cycleSlot * 0.18;
    const normalLiftSlot = cycleSlot;

    return {
      sequenceNumber: this.sequenceCounter,
      modeWoundNumber,
      zOffset,
      normalLiftSlot,
    };
  }

  /** Registers a committed wound and enforces the 30-wound FIFO cap */
  registerWound(entry: CommittedWoundEntry): void {
    this.entries.push(entry);
    while (this.entries.length > MAX_COMMITTED_WOUNDS) {
      const oldest = this.entries.shift();
      if (oldest) {
        oldest.disposeVisuals?.();
      }
    }
  }

  getEntries(): readonly CommittedWoundEntry[] {
    return this.entries;
  }

  getLatestEntry(): CommittedWoundEntry | null {
    return this.entries.length > 0 ? this.entries[this.entries.length - 1] : null;
  }

  getTotalWoundCount(): number {
    return this.entries.length;
  }

  getCountsByMode(): WoundModeCounts {
    let firearm = 0;
    let stab = 0;
    let slash = 0;
    for (const entry of this.entries) {
      if (entry.mode === 'firearm') firearm += 1;
      else if (entry.mode === 'stab') stab += 1;
      else slash += 1;
    }
    return { firearm, stab, slash, total: this.entries.length };
  }

  /**
   * Re-applies accumulated organ damage highlights across all committed wounds
   * from Firearm, Stab, and Slash modes without wiping out other modes.
   */
  syncAllOrganHighlights(organsRig: BuiltOrgansRig | null, skipMode?: SimulatorMode): void {
    if (!organsRig) return;

    const bestByOrgan = new Map<OrganId, OrganHitType>();
    for (const entry of this.entries) {
      if (skipMode && entry.mode === skipMode) continue;
      for (const dmg of entry.damagedOrgans) {
        const prev = bestByOrgan.get(dmg.organId);
        if (!prev || DAMAGE_PRIORITY[dmg.hitType] > DAMAGE_PRIORITY[prev]) {
          bestByOrgan.set(dmg.organId, dmg.hitType);
        }
      }
    }

    if (!skipMode) {
      organsRig.clearAllDamageHighlights();
    }
    for (const [organId, hitType] of bestByOrgan.entries()) {
      organsRig.setOrganDamageState(organId, hitType);
    }
  }

  /** Toggles X-Ray visibility of internal channels/slice planes/bone markers across all committed wounds */
  setXRayVisible(enabled: boolean): void {
    for (const entry of this.entries) {
      entry.setXRayVisible?.(enabled);
    }
  }

  /** Explicit full session reset: disposes all committed wound visuals and clears counters */
  resetAll(): void {
    for (const entry of this.entries) {
      entry.disposeVisuals?.();
    }
    this.entries.length = 0;
    this.sequenceCounter = 0;
    this.firearmCounter = 0;
    this.stabCounter = 0;
    this.slashCounter = 0;
  }
}
