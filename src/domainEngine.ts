export interface DomainConfig {
  enabled: boolean;
  durationMs: number; // 5000 - 8000ms
  holdMs: number; // 350 - 500ms hand-sign hold
  audioAssetId?: string;
  audioName?: string;
  audioVolume: number; // 0 - 1
}

export interface DomainHudState {
  active: boolean;
  chargeProgress: number; // 0..1 while holding shrine sign
  remainingMs: number;
  elapsedMs: number;
  durationMs: number;
}

export const DOMAIN_STORAGE_KEY = 'gesture-canvas-domain-v1';

export const DEFAULT_DOMAIN_CONFIG: DomainConfig = {
  enabled: true,
  durationMs: 6500,
  holdMs: 400,
  audioVolume: 0.9,
};

export function loadDomainConfig(): DomainConfig {
  try {
    const raw = window.localStorage.getItem(DOMAIN_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DOMAIN_CONFIG };
    const parsed = JSON.parse(raw) as Partial<DomainConfig>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_DOMAIN_CONFIG.enabled,
      durationMs:
        typeof parsed.durationMs === 'number'
          ? Math.min(8000, Math.max(5000, parsed.durationMs))
          : DEFAULT_DOMAIN_CONFIG.durationMs,
      holdMs:
        typeof parsed.holdMs === 'number'
          ? Math.min(1000, Math.max(250, parsed.holdMs))
          : DEFAULT_DOMAIN_CONFIG.holdMs,
      audioAssetId: typeof parsed.audioAssetId === 'string' ? parsed.audioAssetId : undefined,
      audioName: typeof parsed.audioName === 'string' ? parsed.audioName : undefined,
      audioVolume:
        typeof parsed.audioVolume === 'number'
          ? Math.min(1, Math.max(0, parsed.audioVolume))
          : DEFAULT_DOMAIN_CONFIG.audioVolume,
    };
  } catch {
    return { ...DEFAULT_DOMAIN_CONFIG };
  }
}

export function saveDomainConfig(config: DomainConfig): void {
  try {
    window.localStorage.setItem(DOMAIN_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore quota errors
  }
}

const DOMAIN_COOLDOWN_MS = 1500;
const GRACE_MISS_FRAMES = 3;

export class DomainEngine {
  private holdStartedAt: number | null = null;
  private missFrames = 0;
  private activeUntil = 0;
  private activatedAt = 0;
  private cooldownUntil = 0;

  reset(): void {
    this.holdStartedAt = null;
    this.missFrames = 0;
    this.activeUntil = 0;
    this.activatedAt = 0;
    this.cooldownUntil = 0;
  }

  activate(config: DomainConfig, now: number): boolean {
    if (!config.enabled) return false;
    this.activatedAt = now;
    this.activeUntil = now + config.durationMs;
    this.cooldownUntil = this.activeUntil + DOMAIN_COOLDOWN_MS;
    this.holdStartedAt = null;
    this.missFrames = 0;
    return true;
  }

  deactivate(): void {
    this.activeUntil = 0;
    this.holdStartedAt = null;
    this.missFrames = 0;
  }

  isActive(now: number): boolean {
    return now < this.activeUntil;
  }

  update(
    signDetected: boolean,
    config: DomainConfig,
    now: number,
  ): { justActivated: boolean; justEnded: boolean; hud: DomainHudState } {
    if (!config.enabled) {
      this.holdStartedAt = null;
      return {
        justActivated: false,
        justEnded: false,
        hud: { active: false, chargeProgress: 0, remainingMs: 0, elapsedMs: 0, durationMs: config.durationMs },
      };
    }

    if (this.activeUntil > 0 && now >= this.activeUntil) {
      this.activeUntil = 0;
      return {
        justActivated: false,
        justEnded: true,
        hud: { active: false, chargeProgress: 0, remainingMs: 0, elapsedMs: 0, durationMs: config.durationMs },
      };
    }

    if (this.activeUntil > now) {
      return {
        justActivated: false,
        justEnded: false,
        hud: {
          active: true,
          chargeProgress: 1,
          remainingMs: this.activeUntil - now,
          elapsedMs: now - this.activatedAt,
          durationMs: config.durationMs,
        },
      };
    }

    if (now < this.cooldownUntil) {
      return {
        justActivated: false,
        justEnded: false,
        hud: { active: false, chargeProgress: 0, remainingMs: 0, elapsedMs: 0, durationMs: config.durationMs },
      };
    }

    if (signDetected) {
      this.missFrames = 0;
      if (this.holdStartedAt === null) {
        this.holdStartedAt = now;
      }
      const held = now - this.holdStartedAt;
      const progress = Math.min(1, held / Math.max(150, config.holdMs));
      if (held >= config.holdMs) {
        this.activate(config, now);
        return {
          justActivated: true,
          justEnded: false,
          hud: {
            active: true,
            chargeProgress: 1,
            remainingMs: config.durationMs,
            elapsedMs: 0,
            durationMs: config.durationMs,
          },
        };
      }
      return {
        justActivated: false,
        justEnded: false,
        hud: {
          active: false,
          chargeProgress: progress,
          remainingMs: 0,
          elapsedMs: 0,
          durationMs: config.durationMs,
        },
      };
    }

    if (this.holdStartedAt !== null) {
      this.missFrames += 1;
      if (this.missFrames > GRACE_MISS_FRAMES) {
        this.holdStartedAt = null;
        this.missFrames = 0;
      }
    }

    const progress =
      this.holdStartedAt !== null
        ? Math.min(1, (now - this.holdStartedAt) / Math.max(150, config.holdMs))
        : 0;

    return {
      justActivated: false,
      justEnded: false,
      hud: {
        active: false,
        chargeProgress: progress,
        remainingMs: 0,
        elapsedMs: 0,
        durationMs: config.durationMs,
      },
    };
  }
}
