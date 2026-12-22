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
  isPurpleCharged?: boolean;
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
        holdMs: 90,
        timeoutMs: 8000,
        effect: 'hp_blue',
        color: '#0ea5e9',
        audioVolume: 0.85,
      },
      {
        id: 'hp_step_2',
        gesture: 'middle_up',
        phaseLabel: 'Red (Hách)',
        holdMs: 90,
        timeoutMs: 8000,
        effect: 'hp_red',
        color: '#ef4444',
        audioVolume: 0.85,
      },
      {
        id: 'hp_step_3',
        gesture: 'converge_fingers',
        phaseLabel: 'Purple (Converge)',
        holdMs: 110,
        timeoutMs: 8000,
        effect: 'hp_purple',
        color: '#a855f7',
        audioVolume: 0.9,
      },
      {
        id: 'hp_step_4',
        gesture: 'snap_flick',
        phaseLabel: 'Snap / Push / Space',
        holdMs: 70,
        timeoutMs: 8000,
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
const GRACE_MISS_FRAMES = 3; // Tolerate brief 2-3 frame flicker without dropping a step
const RECENT_BLUE_RED_WINDOW_MS = 1600;

function stepMatchesGesture(
  stepGesture: GestureId,
  currentGesture: GestureId,
  pushDetected: boolean,
  bothRecentBlueRed: boolean,
): boolean {
  if (stepGesture === currentGesture) return true;

  // Forgiving Converge: if Blue & Red were briefly seen within 1.5s, accept victory too
  if (stepGesture === 'converge_fingers') {
    if (bothRecentBlueRed && (currentGesture === 'victory' || currentGesture === 'converge_fingers')) {
      return true;
    }
    return false;
  }

  // Forgiving Detonate / Fire: snap, fist, pinch, open_palm, pointing_up, OR quick hand push
  if (stepGesture === 'snap_flick') {
    return (
      pushDetected ||
      currentGesture === 'fist' ||
      currentGesture === 'open_palm' ||
      currentGesture === 'pointing_up' ||
      currentGesture === 'pinch'
    );
  }

  return false;
}

export class ComboEngine {
  private trackers = new Map<string, InternalTracker>();
  private prevPalm: { x: number; y: number; size: number; time: number } | null = null;
  private lastBlueAt = 0;
  private lastRedAt = 0;
  private activeHud: ComboProgressState | null = null;

  reset(): void {
    this.trackers.clear();
    this.prevPalm = null;
    this.lastBlueAt = 0;
    this.lastRedAt = 0;
    this.activeHud = null;
  }

  getActiveHud(): ComboProgressState | null {
    return this.activeHud;
  }

  isPurpleCharged(combos: ComboDef[]): boolean {
    const hp = combos.find((c) => c.id === 'combo_hollow_purple' && c.enabled);
    if (!hp) return false;
    const t = this.trackers.get(hp.id);
    return Boolean(t && t.stepIndex === hp.steps.length - 1 && t.completedUntil === 0);
  }

  forceCompleteHollowPurple(combos: ComboDef[], now: number): ComboStepTrigger | null {
    const hp = combos.find((c) => c.id === 'combo_hollow_purple');
    if (!hp || hp.steps.length === 0) return null;
    const lastIdx = hp.steps.length - 1;
    const finalStep = hp.steps[lastIdx];

    this.trackers.set(hp.id, {
      stepIndex: hp.steps.length,
      holdStartedAt: null,
      matchFrames: 0,
      missFrames: 0,
      expiresAt: now + 2400,
      completedUntil: now + 2400,
    });

    this.activeHud = {
      comboId: hp.id,
      comboName: hp.name,
      currentStepIndex: hp.steps.length,
      totalSteps: hp.steps.length,
      stepLabels: hp.steps.map((s) => s.phaseLabel),
      expiresAt: now + 2400,
      completedAt: now,
    };

    return {
      comboId: hp.id,
      stepIndex: lastIdx,
      step: finalStep,
      vx: 0,
      vy: -2,
      isFinal: true,
    };
  }

  update(
    combos: ComboDef[],
    gesture: GestureId,
    palmX: number,
    palmY: number,
    palmSizePx: number,
    now: number,
  ): { triggered: ComboStepTrigger[]; hud: ComboProgressState | null } {
    const triggered: ComboStepTrigger[] = [];

    if (gesture === 'pointing_up') this.lastBlueAt = now;
    if (gesture === 'middle_up') this.lastRedAt = now;

    const bothRecentBlueRed =
      this.lastBlueAt > 0 &&
      this.lastRedAt > 0 &&
      now - this.lastBlueAt <= RECENT_BLUE_RED_WINDOW_MS &&
      now - this.lastRedAt <= RECENT_BLUE_RED_WINDOW_MS;

    // Velocity & forward-push (palm size expansion) detection for easy Hollow Purple firing
    let vx = 0;
    let vy = 0;
    let pushDetected = false;
    if (this.prevPalm) {
      const dt = Math.max(16, now - this.prevPalm.time);
      vx = ((palmX - this.prevPalm.x) / dt) * 16;
      vy = ((palmY - this.prevPalm.y) / dt) * 16;
      const speed = Math.hypot(vx, vy);
      const expansion = this.prevPalm.size > 10 ? palmSizePx / this.prevPalm.size : 1;
      if (speed > 13.5 || expansion > 1.18) {
        pushDetected = true;
      }
    }
    if (gesture !== 'none' && palmSizePx > 0) {
      this.prevPalm = { x: palmX, y: palmY, size: palmSizePx, time: now };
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

      if (t.stepIndex > 0 && now > t.expiresAt) {
        t.stepIndex = 0;
        t.holdStartedAt = null;
        t.matchFrames = 0;
        t.missFrames = 0;
        t.expiresAt = 0;
      }

      // Fast-track Hollow Purple to Step 3 (Converge) if user saw Blue & Red recently and fingers meet
      const convergeStepIdx = combo.steps.findIndex((s) => s.effect === 'hp_purple');
      if (
        convergeStepIdx > t.stepIndex &&
        bothRecentBlueRed &&
        (gesture === 'converge_fingers' || gesture === 'victory')
      ) {
        t.stepIndex = convergeStepIdx;
        t.holdStartedAt = now;
        t.matchFrames = 1;
        t.missFrames = 0;
        t.expiresAt = now + (combo.steps[convergeStepIdx]?.timeoutMs ?? 8000);
      }

      const expectedStep = combo.steps[t.stepIndex];
      const matches =
        expectedStep &&
        (gesture !== 'none' || pushDetected) &&
        stepMatchesGesture(expectedStep.gesture, gesture, pushDetected, bothRecentBlueRed);

      if (matches && expectedStep) {
        t.missFrames = 0;
        t.matchFrames += 1;
        if (t.holdStartedAt === null) {
          t.holdStartedAt = now;
        }

        const heldMs = now - t.holdStartedAt;
        const requiredHold =
          expectedStep.effect === 'hp_detonate' && pushDetected
            ? 0
            : Math.max(0, expectedStep.holdMs);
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
            const nextTimeout = combo.steps[t.stepIndex]?.timeoutMs ?? 8000;
            t.expiresAt = now + nextTimeout;
          }
        }
      } else if (t.holdStartedAt !== null) {
        t.missFrames += 1;
        if (t.missFrames > GRACE_MISS_FRAMES) {
          t.holdStartedAt = null;
          t.matchFrames = 0;
          t.missFrames = 0;
        }
      }

      if (t.stepIndex > 0) {
        const isPurpleReady =
          combo.id === 'combo_hollow_purple' && t.stepIndex === combo.steps.length - 1;
        const candidate: ComboProgressState = {
          comboId: combo.id,
          comboName: combo.name,
          currentStepIndex: Math.min(t.stepIndex, combo.steps.length),
          totalSteps: combo.steps.length,
          stepLabels: combo.steps.map((s) => s.phaseLabel),
          expiresAt: t.completedUntil > 0 ? t.completedUntil : t.expiresAt,
          completedAt: t.completedUntil > 0 ? now : undefined,
          isPurpleCharged: isPurpleReady,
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
