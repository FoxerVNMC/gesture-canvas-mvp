import type { GestureId } from './handTracker';
import type { EffectType } from './effects';

export interface ComboStep {
  id: string;
  gesture: GestureId;
  phaseLabel: string;
  holdMs: number;
  timeoutMs: number;
  effect: EffectType;
  color: string;
  audioAssetId?: string;
  audioName?: string;
  audioVolume?: number;
}

export interface ComboDef {
  id: string;
  name: string;
  enabled: boolean;
  steps: ComboStep[];
}

export interface ComboProgressState {
  comboId: string;
  comboName: string;
  currentStepIndex: number; // 0-based next step, or steps.length when completed
  totalSteps: number;
  stepLabels: string[];
  expiresAt: number;
  completedAt?: number;
}

export interface ComboStepTrigger {
  comboId: string;
  stepIndex: number;
  step: ComboStep;
  vx: number;
  vy: number;
  isFinal: boolean;
}

export const COMBOS_STORAGE_KEY = 'gesture-canvas-combos-v1';

export function createHollowPurplePreset(): ComboDef {
  return {
    id: 'combo_hollow_purple',
    name: 'Hư Thức Tử (Hollow Purple)',
    enabled: true,
    steps: [
      {
        id: 'hp_step_1',
        gesture: 'pointing_up',
        phaseLabel: 'Blue (Thương)',
        holdMs: 120,
        timeoutMs: 7000,
        effect: 'hp_blue',
        color: '#0ea5e9',
        audioVolume: 0.85,
      },
      {
        id: 'hp_step_2',
        gesture: 'middle_up',
        phaseLabel: 'Red (Hách)',
        holdMs: 120,
        timeoutMs: 7000,
        effect: 'hp_red',
        color: '#ef4444',
        audioVolume: 0.85,
      },
      {
        id: 'hp_step_3',
        gesture: 'converge_fingers',
        phaseLabel: 'Purple (Converge)',
        holdMs: 120,
        timeoutMs: 7000,
        effect: 'hp_purple',
        color: '#a855f7',
        audioVolume: 0.9,
      },
      {
        id: 'hp_step_4',
        gesture: 'snap_flick',
        phaseLabel: 'Snap & Detonate',
        holdMs: 90,
        timeoutMs: 6000,
        effect: 'hp_detonate',
        color: '#c084fc',
        audioVolume: 1,
      },
    ],
  };
}

export function loadCombos(): ComboDef[] {
  try {
    const raw = window.localStorage.getItem(COMBOS_STORAGE_KEY);
    if (!raw) return [createHollowPurplePreset()];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [createHollowPurplePreset()];
    return parsed.filter(
      (c): c is ComboDef =>
        c &&
        typeof c.id === 'string' &&
        typeof c.name === 'string' &&
        typeof c.enabled === 'boolean' &&
        Array.isArray(c.steps) &&
        c.steps.length > 0,
    );
  } catch {
    return [createHollowPurplePreset()];
  }
}

export function saveCombos(combos: ComboDef[]): void {
  try {
    window.localStorage.setItem(COMBOS_STORAGE_KEY, JSON.stringify(combos));
  } catch {
    // Ignore quota errors
  }
}

interface InternalTracker {
  stepIndex: number;
  holdStartedAt: number | null;
  matchFrames: number;
  missFrames: number;
  expiresAt: number;
  completedUntil: number;
}

const MIN_MATCH_FRAMES = 2;
const GRACE_MISS_FRAMES = 2; // Tolerate brief 1-2 frame flicker without dropping hold progress

function stepMatchesGesture(stepGesture: GestureId, currentGesture: GestureId): boolean {
  if (stepGesture === currentGesture) return true;
  // Step 4 (snap_flick): curling middle finger / fist / open release triggers detonation cleanly
  if (stepGesture === 'snap_flick') {
    return (
      currentGesture === 'fist' ||
      currentGesture === 'pointing_up' ||
      currentGesture === 'pinch' ||
      currentGesture === 'open_palm'
    );
  }
  return false;
}

export class ComboEngine {
  private trackers = new Map<string, InternalTracker>();
  private prevPalm: { x: number; y: number; time: number } | null = null;
  private activeHud: ComboProgressState | null = null;

  reset(): void {
    this.trackers.clear();
    this.prevPalm = null;
    this.activeHud = null;
  }

  getActiveHud(): ComboProgressState | null {
    return this.activeHud;
  }

  update(
    combos: ComboDef[],
    gesture: GestureId,
    palmX: number,
    palmY: number,
    now: number,
  ): { triggered: ComboStepTrigger[]; hud: ComboProgressState | null } {
    const triggered: ComboStepTrigger[] = [];

    let vx = 0;
    let vy = 0;
    if (this.prevPalm) {
      const dt = Math.max(16, now - this.prevPalm.time);
      vx = ((palmX - this.prevPalm.x) / dt) * 16;
      vy = ((palmY - this.prevPalm.y) / dt) * 16;
    }
    if (gesture !== 'none') {
      this.prevPalm = { x: palmX, y: palmY, time: now };
    }

    let bestHud: ComboProgressState | null = null;

    for (const combo of combos) {
      if (!combo.enabled || combo.steps.length === 0) {
        this.trackers.delete(combo.id);
        continue;
      }

      let t = this.trackers.get(combo.id);
      if (!t) {
        t = {
          stepIndex: 0,
          holdStartedAt: null,
          matchFrames: 0,
          missFrames: 0,
          expiresAt: 0,
          completedUntil: 0,
        };
        this.trackers.set(combo.id, t);
      }

      // Linger completion HUD briefly before resetting
      if (t.completedUntil > 0) {
        if (now >= t.completedUntil) {
          t.completedUntil = 0;
          t.stepIndex = 0;
          t.holdStartedAt = null;
          t.matchFrames = 0;
          t.missFrames = 0;
          t.expiresAt = 0;
        } else {
          bestHud = {
            comboId: combo.id,
            comboName: combo.name,
            currentStepIndex: combo.steps.length,
            totalSteps: combo.steps.length,
            stepLabels: combo.steps.map((s) => s.phaseLabel),
            expiresAt: t.completedUntil,
            completedAt: now,
          };
          continue;
        }
      }

      // Sequence timeout check
      if (t.stepIndex > 0 && now > t.expiresAt) {
        t.stepIndex = 0;
        t.holdStartedAt = null;
        t.matchFrames = 0;
        t.missFrames = 0;
        t.expiresAt = 0;
      }

      const expectedStep = combo.steps[t.stepIndex];
      const matches =
        expectedStep && gesture !== 'none' && stepMatchesGesture(expectedStep.gesture, gesture);

      if (matches && expectedStep) {
        t.missFrames = 0;
        t.matchFrames += 1;
        if (t.holdStartedAt === null) {
          t.holdStartedAt = now;
        }

        const heldMs = now - t.holdStartedAt;
        const requiredHold = Math.max(0, expectedStep.holdMs);
        const requiredFrames = requiredHold > 0 ? MIN_MATCH_FRAMES : 1;

        if (heldMs >= requiredHold && t.matchFrames >= requiredFrames) {
          const isFinal = t.stepIndex === combo.steps.length - 1;
          triggered.push({
            comboId: combo.id,
            stepIndex: t.stepIndex,
            step: expectedStep,
            vx,
            vy,
            isFinal,
          });

          t.holdStartedAt = null;
          t.matchFrames = 0;
          t.missFrames = 0;

          if (isFinal) {
            t.stepIndex = combo.steps.length;
            t.completedUntil = now + 2400;
          } else {
            t.stepIndex += 1;
            const nextTimeout = combo.steps[t.stepIndex]?.timeoutMs ?? 6500;
            t.expiresAt = now + nextTimeout;
          }
        }
      } else if (t.holdStartedAt !== null) {
        // Hysteresis grace frames prevent single-frame tracking hiccups from dropping a step
        t.missFrames += 1;
        if (t.missFrames > GRACE_MISS_FRAMES) {
          t.holdStartedAt = null;
          t.matchFrames = 0;
          t.missFrames = 0;
        }
      }

      if (t.stepIndex > 0) {
        const candidate: ComboProgressState = {
          comboId: combo.id,
          comboName: combo.name,
          currentStepIndex: Math.min(t.stepIndex, combo.steps.length),
          totalSteps: combo.steps.length,
          stepLabels: combo.steps.map((s) => s.phaseLabel),
          expiresAt: t.completedUntil > 0 ? t.completedUntil : t.expiresAt,
          completedAt: t.completedUntil > 0 ? now : undefined,
        };
        if (!bestHud || candidate.currentStepIndex >= bestHud.currentStepIndex) {
          bestHud = candidate;
        }
      }
    }

    this.activeHud = bestHud;
    return { triggered, hud: bestHud };
  }
}
