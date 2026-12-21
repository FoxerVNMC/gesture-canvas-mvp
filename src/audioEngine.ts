import { getMediaAssetUrl } from './mediaStore';
import type { GestureSettings } from './effects';

export type AudioTriggerMode = 'once' | 'hold' | 'toggle';

export class AudioEngine {
  private elements = new Map<string, HTMLAudioElement>();
  private loading = new Set<string>();
  private activeToggle = new Set<string>();
  private prevActiveGestures = new Set<string>();
  private lastOnceTime = new Map<string, number>();
  private muted = false;

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.elements.forEach((el) => {
      el.muted = muted;
    });
  }

  private async getElement(assetId: string): Promise<HTMLAudioElement | null> {
    const existing = this.elements.get(assetId);
    if (existing) return existing;
    if (this.loading.has(assetId)) return null;

    this.loading.add(assetId);
    try {
      const meta = await getMediaAssetUrl(assetId);
      if (!meta) return null;
      const el = new Audio(meta.url);
      el.preload = 'auto';
      el.muted = this.muted;
      this.elements.set(assetId, el);
      return el;
    } finally {
      this.loading.delete(assetId);
    }
  }

  preload(settings: GestureSettings): void {
    for (const cfg of Object.values(settings)) {
      if (cfg.audioAssetId) {
        void this.getElement(cfg.audioAssetId);
      }
    }
  }

  syncGestures(activeGestures: Set<string>, settings: GestureSettings, now: number): void {
    // Handle gestures that are currently active or were just released
    for (const [gestureId, cfg] of Object.entries(settings)) {
      const assetId = cfg.audioAssetId;
      if (!assetId || !cfg.enabled) {
        this.prevActiveGestures.delete(gestureId);
        continue;
      }

      const mode: AudioTriggerMode = cfg.audioMode ?? 'once';
      const volume = Math.min(1, Math.max(0, cfg.audioVolume ?? 0.8));
      const isNowActive = activeGestures.has(gestureId);
      const wasActive = this.prevActiveGestures.has(gestureId);
      const el = this.elements.get(assetId);

      if (!el) {
        // Trigger lazy load if missing
        void this.getElement(assetId);
        if (isNowActive) this.prevActiveGestures.add(gestureId);
        else this.prevActiveGestures.delete(gestureId);
        continue;
      }

      el.volume = volume;
      el.muted = this.muted;

      if (mode === 'once') {
        if (isNowActive && !wasActive) {
          const last = this.lastOnceTime.get(gestureId) ?? 0;
          const cd = Math.max(180, cfg.cooldownMs);
          if (now - last >= cd) {
            this.lastOnceTime.set(gestureId, now);
            el.loop = false;
            el.currentTime = 0;
            void el.play().catch(() => {});
          }
        }
      } else if (mode === 'hold') {
        el.loop = true;
        if (isNowActive && el.paused) {
          void el.play().catch(() => {});
        } else if (!isNowActive && !el.paused) {
          el.pause();
        }
      } else if (mode === 'toggle') {
        el.loop = true;
        if (isNowActive && !wasActive) {
          if (this.activeToggle.has(gestureId)) {
            this.activeToggle.delete(gestureId);
            el.pause();
          } else {
            this.activeToggle.add(gestureId);
            void el.play().catch(() => {});
          }
        }
      }

      if (isNowActive) this.prevActiveGestures.add(gestureId);
      else this.prevActiveGestures.delete(gestureId);
    }
  }

  async testPlay(assetId: string, volume = 0.8): Promise<void> {
    const el = await this.getElement(assetId);
    if (!el) return;
    el.loop = false;
    el.volume = Math.min(1, Math.max(0, volume));
    el.muted = this.muted;
    el.currentTime = 0;
    void el.play().catch(() => {});
  }

  stopAll(): void {
    this.activeToggle.clear();
    this.prevActiveGestures.clear();
    this.elements.forEach((el) => {
      el.pause();
      el.currentTime = 0;
    });
  }
}
