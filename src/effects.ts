import { BUILTIN_GESTURES, getPalmCenter, type HandDetection } from './handTracker';
import { getMediaAssetUrl } from './mediaStore';
import type { AudioTriggerMode } from './audioEngine';

export type EffectType =
  | 'particles'
  | 'vortex'
  | 'neon_trail'
  | 'shockwave'
  | 'fireworks'
  | 'aurora'
  | 'custom_particle'
  | 'custom_media'
  | 'hp_blue'
  | 'hp_red'
  | 'hp_purple'
  | 'hp_detonate'
  | 'none';

export type ParticleShape = 'circle' | 'star' | 'square' | 'ring';

export const EFFECT_OPTIONS: Array<{ value: EffectType; label: string }> = [
  { value: 'particles', label: 'Hạt sáng (Particles)' },
  { value: 'vortex', label: 'Hút hạt (Vortex/Attract)' },
  { value: 'neon_trail', label: 'Vệt sáng (Neon Trail)' },
  { value: 'shockwave', label: 'Sóng xung kích (Shockwave)' },
  { value: 'fireworks', label: 'Pháo hoa (Fireworks)' },
  { value: 'aurora', label: 'Cực quang (Aurora Burst)' },
  { value: 'hp_blue', label: '🔵 Hollow Purple: Blue (Thương)' },
  { value: 'hp_red', label: '🔴 Hollow Purple: Red (Hách)' },
  { value: 'hp_purple', label: '🟣 Hollow Purple: Converge' },
  { value: 'hp_detonate', label: '💥 Hollow Purple: Detonate' },
  { value: 'custom_particle', label: 'Hạt tùy chỉnh (Shape/Speed)' },
  { value: 'custom_media', label: 'Ảnh / GIF / Video tải lên' },
  { value: 'none', label: 'Không có (None)' },
];

export const PARTICLE_SHAPES: Array<{ value: ParticleShape; label: string }> = [
  { value: 'circle', label: 'Tròn (Circle)' },
  { value: 'star', label: 'Sao (Star)' },
  { value: 'square', label: 'Vuông (Square)' },
  { value: 'ring', label: 'Nhẫn (Ring)' },
];

export interface GestureEffectConfig {
  enabled: boolean;
  effect: EffectType;
  color: string;
  intensity: number; // 0.4 - 2.0
  cooldownMs: number; // 0 - 2000
  // Custom particle preset options
  particleShape?: ParticleShape;
  particleSpeed?: number; // 0.5 - 2.5
  particleSize?: number; // 0.5 - 2.5
  // Custom uploaded visual media (stored in IndexedDB)
  mediaAssetId?: string;
  mediaName?: string;
  mediaMime?: string;
  mediaScale?: number; // 0.4 - 2.2
  // Custom uploaded audio (stored in IndexedDB)
  audioAssetId?: string;
  audioName?: string;
  audioMime?: string;
  audioVolume?: number; // 0 - 1
  audioMode?: AudioTriggerMode;
}

export type GestureSettings = Record<string, GestureEffectConfig>;

export const SETTINGS_STORAGE_KEY = 'gesture-canvas-settings-v2';

export const DEFAULT_BUILTIN_SETTINGS: Record<string, GestureEffectConfig> = {
  open_palm: {
    enabled: true,
    effect: 'particles',
    color: '#38bdf8',
    intensity: 1,
    cooldownMs: 0,
    audioVolume: 0.8,
    audioMode: 'once',
  },
  fist: {
    enabled: true,
    effect: 'vortex',
    color: '#fb923c',
    intensity: 1,
    cooldownMs: 0,
    audioVolume: 0.8,
    audioMode: 'hold',
  },
  pointing_up: {
    enabled: true,
    effect: 'neon_trail',
    color: '#a855f7',
    intensity: 1,
    cooldownMs: 0,
    audioVolume: 0.8,
    audioMode: 'once',
  },
  middle_up: {
    enabled: true,
    effect: 'hp_red',
    color: '#ef4444',
    intensity: 1,
    cooldownMs: 0,
    audioVolume: 0.85,
    audioMode: 'once',
  },
  converge_fingers: {
    enabled: true,
    effect: 'hp_purple',
    color: '#a855f7',
    intensity: 1.2,
    cooldownMs: 0,
    audioVolume: 0.9,
    audioMode: 'once',
  },
  snap_flick: {
    enabled: true,
    effect: 'hp_detonate',
    color: '#c084fc',
    intensity: 1.4,
    cooldownMs: 500,
    audioVolume: 1,
    audioMode: 'once',
  },
  victory: {
    enabled: true,
    effect: 'shockwave',
    color: '#22d3ee',
    intensity: 1,
    cooldownMs: 220,
    audioVolume: 0.8,
    audioMode: 'once',
  },
  thumbs_up: {
    enabled: true,
    effect: 'fireworks',
    color: '#facc15',
    intensity: 1.1,
    cooldownMs: 420,
    audioVolume: 0.8,
    audioMode: 'once',
  },
  pinch: {
    enabled: true,
    effect: 'aurora',
    color: '#34d399',
    intensity: 1,
    cooldownMs: 120,
    audioVolume: 0.8,
    audioMode: 'once',
  },
};

export function createDefaultCustomEffectConfig(): GestureEffectConfig {
  return {
    enabled: true,
    effect: 'fireworks',
    color: '#f472b6',
    intensity: 1.1,
    cooldownMs: 360,
    particleShape: 'star',
    particleSpeed: 1.2,
    particleSize: 1.2,
    mediaScale: 1,
    audioVolume: 0.8,
    audioMode: 'once',
  };
}

export function cloneDefaultSettings(): GestureSettings {
  const out: GestureSettings = {};
  for (const g of BUILTIN_GESTURES) {
    out[g] = { ...DEFAULT_BUILTIN_SETTINGS[g] };
  }
  return out;
}

export function loadSettings(): GestureSettings {
  const out = cloneDefaultSettings();
  try {
    const raw =
      window.localStorage.getItem(SETTINGS_STORAGE_KEY) ??
      window.localStorage.getItem('gesture-canvas-settings-v1');
    if (!raw) return out;
    const parsed = JSON.parse(raw) as Record<string, Partial<GestureEffectConfig>>;
    for (const [key, saved] of Object.entries(parsed)) {
      if (!saved || typeof saved !== 'object') continue;
      const base = out[key] ?? createDefaultCustomEffectConfig();
      const validEffect = EFFECT_OPTIONS.some((o) => o.value === saved.effect)
        ? (saved.effect as EffectType)
        : base.effect;
      out[key] = {
        ...base,
        ...saved,
        enabled: typeof saved.enabled === 'boolean' ? saved.enabled : base.enabled,
        effect: validEffect,
        color: typeof saved.color === 'string' ? saved.color : base.color,
        intensity:
          typeof saved.intensity === 'number'
            ? Math.min(2, Math.max(0.4, saved.intensity))
            : base.intensity,
        cooldownMs:
          typeof saved.cooldownMs === 'number'
            ? Math.min(2000, Math.max(0, saved.cooldownMs))
            : base.cooldownMs,
      };
    }
  } catch {
    // Ignore invalid JSON
  }
  return out;
}

export function saveSettings(settings: GestureSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore quota errors
  }
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  hue: number;
  life: number;
  maxLife: number;
  gravity: number;
  shape: ParticleShape;
  rotation: number;
}

interface TrailPoint {
  x: number;
  y: number;
  life: number;
  hue: number;
  widthScale: number;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  hue: number;
  alpha: number;
  speed: number;
}

interface AuroraOrb {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  hue: number;
  life: number;
}

interface MediaBurst {
  assetId: string;
  x: number;
  y: number;
  vy: number;
  scale: number;
  life: number;
  maxLife: number;
}

interface EnergyOrb {
  kind: 'blue' | 'red' | 'purple' | 'projectile';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  targetRadius: number;
  hue: number;
  life: number;
  maxLife: number;
}

const MAX_PARTICLES = 240;
const MAX_TRAIL = 56;
const MAX_SHOCKWAVES = 18;
const MAX_AURORA = 14;
const MAX_MEDIA_BURSTS = 8;
const MAX_ENERGY_ORBS = 10;

function hexToHue(hex: string): number {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 195;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return 0;
  let h = 0;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  const spikes = 5;
  const innerR = r * 0.48;
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const rad = i % 2 === 0 ? r : innerR;
    const angle = (Math.PI / spikes) * i - Math.PI / 2;
    const px = x + Math.cos(angle) * rad;
    const py = y + Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

export class EffectsEngine {
  private particles: Particle[] = [];
  private trail: TrailPoint[] = [];
  private shockwaves: Shockwave[] = [];
  private auroras: AuroraOrb[] = [];
  private mediaBursts: MediaBurst[] = [];
  private energyOrbs: EnergyOrb[] = [];
  private shakeIntensity = 0;
  private lastTriggerMap = new Map<string, number>();

  // Cached decoded media elements loaded lazily from IndexedDB
  private mediaElements = new Map<string, HTMLImageElement | HTMLVideoElement>();
  private mediaLoading = new Set<string>();

  clear(): void {
    this.particles = [];
    this.trail = [];
    this.shockwaves = [];
    this.auroras = [];
    this.mediaBursts = [];
    this.energyOrbs = [];
    this.shakeIntensity = 0;
    this.lastTriggerMap.clear();
  }

  getScreenShakeOffset(): { x: number; y: number } {
    if (this.shakeIntensity < 0.25) {
      this.shakeIntensity = 0;
      return { x: 0, y: 0 };
    }
    const x = (Math.random() - 0.5) * 2 * this.shakeIntensity;
    const y = (Math.random() - 0.5) * 2 * this.shakeIntensity;
    this.shakeIntensity *= 0.9;
    return { x, y };
  }

  private spawnEnergyOrb(
    kind: EnergyOrb['kind'],
    x: number,
    y: number,
    hue: number,
    targetRadius: number,
    maxLife: number,
    vx = 0,
    vy = 0,
  ): void {
    if (kind === 'blue' || kind === 'red' || kind === 'purple') {
      // Refresh existing charging orb of same kind so it stays locked smoothly
      const existing = this.energyOrbs.find((o) => o.kind === kind);
      if (existing) {
        existing.x += (x - existing.x) * 0.45;
        existing.y += (y - existing.y) * 0.45;
        existing.life = maxLife;
        existing.maxLife = maxLife;
        existing.targetRadius = targetRadius;
        return;
      }
    }
    if (this.energyOrbs.length >= MAX_ENERGY_ORBS) {
      this.energyOrbs.shift();
    }
    this.energyOrbs.push({
      kind,
      x,
      y,
      vx,
      vy,
      radius: targetRadius * 0.35,
      targetRadius,
      hue,
      life: maxLife,
      maxLife,
    });
  }

  /**
   * Trigger a combo step VFX directly (used by ComboEngine and Test button).
   */
  triggerComboStep(
    effect: EffectType,
    color: string,
    px: number,
    py: number,
    vx: number,
    vy: number,
    width: number,
    height: number,
    now: number,
  ): void {
    if (effect === 'none') return;
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = 1;
    tempCanvas.height = 1;
    const dummyCtx = tempCanvas.getContext('2d');
    if (!dummyCtx) return;

    const cfg: GestureEffectConfig = {
      enabled: true,
      effect,
      color,
      intensity: effect === 'hp_detonate' ? 1.5 : 1.15,
      cooldownMs: 0,
    };

    if (effect === 'hp_detonate') {
      // Remove charging orbs and launch a massive Hollow Purple projectile
      this.energyOrbs = this.energyOrbs.filter((o) => o.kind === 'projectile');
      const speed = Math.hypot(vx, vy);
      const launchVx = speed > 0.01 ? (vx / speed) * 20 : 0;
      const launchVy = speed > 0.01 ? (vy / speed) * 20 : -14;
      this.spawnEnergyOrb('projectile', px, py, 275, 68, 22, launchVx, launchVy);
      this.shakeIntensity = Math.max(this.shakeIntensity, 16);
      return;
    }

    this.triggerEffectAt(dummyCtx, width, height, `combo_${effect}`, cfg, px, py, now, true);
  }

  private async ensureMediaElement(assetId: string): Promise<void> {
    if (this.mediaElements.has(assetId) || this.mediaLoading.has(assetId)) return;
    this.mediaLoading.add(assetId);
    try {
      const meta = await getMediaAssetUrl(assetId);
      if (!meta) return;
      if (meta.mimeType.startsWith('video/')) {
        const video = document.createElement('video');
        video.src = meta.url;
        video.loop = true;
        video.muted = true;
        video.playsInline = true;
        void video.play().catch(() => {});
        this.mediaElements.set(assetId, video);
      } else {
        const img = new Image();
        img.src = meta.url;
        this.mediaElements.set(assetId, img);
      }
    } finally {
      this.mediaLoading.delete(assetId);
    }
  }

  private spawnParticle(
    x: number,
    y: number,
    speedMin: number,
    speedMax: number,
    hue: number,
    sizeBase = 2.4,
    gravity = 0,
    maxLifeBase = 48,
    shape: ParticleShape = 'circle',
  ): void {
    if (this.particles.length >= MAX_PARTICLES) {
      this.particles.shift();
    }
    const angle = Math.random() * Math.PI * 2;
    const speed = speedMin + Math.random() * (speedMax - speedMin);
    const maxLife = maxLifeBase + Math.random() * 42;
    this.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: sizeBase + Math.random() * 3.4,
      alpha: 1,
      hue,
      life: maxLife,
      maxLife,
      gravity,
      shape,
      rotation: Math.random() * Math.PI * 2,
    });
  }

  private seedAmbient(width: number, height: number, hue: number, count: number): void {
    if (this.particles.length < 70) {
      for (let i = 0; i < count; i++) {
        this.spawnParticle(
          Math.random() * width,
          Math.random() * height,
          0.3,
          1.2,
          (hue + Math.random() * 75) % 360,
          2.2,
          0,
          55,
        );
      }
    }
  }

  private canTrigger(gestureId: string, cooldownMs: number, now: number): boolean {
    if (cooldownMs <= 0) return true;
    const last = this.lastTriggerMap.get(gestureId) ?? 0;
    if (now - last >= cooldownMs) {
      this.lastTriggerMap.set(gestureId, now);
      return true;
    }
    return false;
  }

  private triggerEffectAt(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    gestureId: string,
    cfg: GestureEffectConfig,
    px: number,
    py: number,
    now: number,
    force = false,
  ): void {
    const baseHue = hexToHue(cfg.color);
    const power = cfg.intensity;

    if (cfg.effect === 'particles') {
      if (force || this.canTrigger(gestureId, cfg.cooldownMs, now)) {
        const count = Math.max(1, Math.round((force ? 22 : 5) * power));
        for (let i = 0; i < count; i++) {
          this.spawnParticle(px, py, 1.8 * power, 5.4 * power, (baseHue + Math.random() * 45) % 360);
        }
      }
      const glow = ctx.createRadialGradient(px, py, 6, px, py, 105 * power);
      glow.addColorStop(0, `hsla(${baseHue}, 95%, 65%, 0.30)`);
      glow.addColorStop(1, `hsla(${baseHue}, 95%, 65%, 0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(px, py, 105 * power, 0, Math.PI * 2);
      ctx.fill();
    } else if (cfg.effect === 'custom_particle') {
      if (force || this.canTrigger(gestureId, cfg.cooldownMs, now)) {
        const speedMul = cfg.particleSpeed ?? 1;
        const sizeMul = cfg.particleSize ?? 1;
        const shape = cfg.particleShape ?? 'star';
        const count = Math.max(1, Math.round((force ? 24 : 5) * power));
        for (let i = 0; i < count; i++) {
          this.spawnParticle(
            px,
            py,
            1.6 * power * speedMul,
            5.2 * power * speedMul,
            (baseHue + Math.random() * 40) % 360,
            2.8 * sizeMul,
            shape === 'star' ? 0.03 : 0,
            50,
            shape,
          );
        }
      }
    } else if (cfg.effect === 'custom_media') {
      if (cfg.mediaAssetId) {
        void this.ensureMediaElement(cfg.mediaAssetId);
        if (force || this.canTrigger(gestureId, Math.max(250, cfg.cooldownMs), now)) {
          if (this.mediaBursts.length >= MAX_MEDIA_BURSTS) {
            this.mediaBursts.shift();
          }
          this.mediaBursts.push({
            assetId: cfg.mediaAssetId,
            x: px,
            y: py,
            vy: -0.9,
            scale: cfg.mediaScale ?? 1,
            life: 95,
            maxLife: 95,
          });
        }
      }
    } else if (cfg.effect === 'vortex') {
      this.seedAmbient(width, height, baseHue, force ? 24 : 5);
      for (const p of this.particles) {
        const dx = px - p.x;
        const dy = py - p.y;
        const d = Math.hypot(dx, dy) + 1;
        const pull = Math.min(3.2 * power, (165 * power) / d);
        p.vx += (dx / d) * pull * 0.44;
        p.vy += (dy / d) * pull * 0.44;
        p.vx *= 0.94;
        p.vy *= 0.94;
        if (p.life < 20) p.life = 20;
      }
      const glow = ctx.createRadialGradient(px, py, 4, px, py, 95 * power);
      glow.addColorStop(0, `hsla(${baseHue}, 95%, 62%, 0.50)`);
      glow.addColorStop(0.5, `hsla(${(baseHue + 320) % 360}, 90%, 55%, 0.22)`);
      glow.addColorStop(1, `hsla(${baseHue}, 90%, 55%, 0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(px, py, 95 * power, 0, Math.PI * 2);
      ctx.fill();
    } else if (cfg.effect === 'neon_trail') {
      if (force) {
        // Draw a quick synthetic swirl when clicking Test
        for (let i = 0; i < 18; i++) {
          const angle = (i / 18) * Math.PI * 2;
          this.trail.push({
            x: px + Math.cos(angle) * 65,
            y: py + Math.sin(angle) * 45,
            life: 1,
            hue: (baseHue + i * 8) % 360,
            widthScale: power,
          });
          if (this.trail.length > MAX_TRAIL) this.trail.shift();
        }
      } else if (this.canTrigger(gestureId, cfg.cooldownMs, now)) {
        this.trail.push({
          x: px,
          y: py,
          life: 1,
          hue: (baseHue + ((now * 0.04) % 35)) % 360,
          widthScale: power,
        });
        if (this.trail.length > MAX_TRAIL) this.trail.shift();
      }
    } else if (cfg.effect === 'shockwave') {
      if (force || this.canTrigger(gestureId, cfg.cooldownMs, now)) {
        if (this.shockwaves.length >= MAX_SHOCKWAVES) this.shockwaves.shift();
        this.shockwaves.push({
          x: px,
          y: py,
          radius: 14,
          maxRadius: Math.min(width, height) * 0.44 * Math.min(1.4, power),
          hue: (baseHue + ((now * 0.12) % 90)) % 360,
          alpha: 1,
          speed: 6.8 * (0.75 + 0.35 * power),
        });
        const sparks = Math.round(5 * power);
        for (let i = 0; i < sparks; i++) {
          this.spawnParticle(px, py, 2, 5 * power, (baseHue + i * 32) % 360);
        }
      }
    } else if (cfg.effect === 'fireworks') {
      if (force || this.canTrigger(gestureId, cfg.cooldownMs, now)) {
        const burstCount = Math.min(36, Math.round(22 * power));
        const burstHue = (baseHue + Math.random() * 50) % 360;
        for (let i = 0; i < burstCount; i++) {
          this.spawnParticle(
            px,
            py,
            2.6 * power,
            7.8 * power,
            (burstHue + (i % 3) * 28) % 360,
            2.8,
            0.09,
            42,
          );
        }
        if (this.shockwaves.length >= MAX_SHOCKWAVES) this.shockwaves.shift();
        this.shockwaves.push({
          x: px,
          y: py,
          radius: 8,
          maxRadius: 110 * power,
          hue: burstHue,
          alpha: 0.9,
          speed: 5.5,
        });
      }
    } else if (cfg.effect === 'aurora') {
      if (force || this.canTrigger(gestureId, cfg.cooldownMs, now)) {
        if (this.auroras.length >= MAX_AURORA) this.auroras.shift();
        this.auroras.push({
          x: px,
          y: py,
          radius: 18,
          maxRadius: 155 * power,
          hue: (baseHue + Math.sin(now * 0.004) * 45 + 360) % 360,
          life: 1,
        });
        this.spawnParticle(px, py, 0.6, 2.2 * power, (baseHue + 30) % 360, 2.6, -0.02, 55);
      }
    } else if (cfg.effect === 'hp_blue') {
      this.spawnEnergyOrb('blue', px, py, 200, 38 * power, 90);
      if (Math.random() < 0.6) {
        this.spawnParticle(px, py, 0.8, 2.6 * power, 196 + Math.random() * 18, 2.2, 0, 32);
      }
    } else if (cfg.effect === 'hp_red') {
      this.spawnEnergyOrb('red', px, py, 4, 38 * power, 90);
      if (Math.random() < 0.6) {
        this.spawnParticle(px, py, 0.8, 2.6 * power, (352 + Math.random() * 18) % 360, 2.2, 0, 32);
      }
    } else if (cfg.effect === 'hp_purple') {
      // Remove separate blue/red charging orbs as they merge into Hollow Purple
      this.energyOrbs = this.energyOrbs.filter((o) => o.kind !== 'blue' && o.kind !== 'red');
      this.spawnEnergyOrb('purple', px, py, 276, 62 * power, 95);
      this.shakeIntensity = Math.max(this.shakeIntensity, 3.8 * power);
      if (Math.random() < 0.85) {
        const hue = Math.random() < 0.5 ? 276 : Math.random() < 0.5 ? 200 : 355;
        this.spawnParticle(px, py, 1.4, 4.2 * power, hue, 2.6, 0, 36);
      }
    } else if (cfg.effect === 'hp_detonate') {
      if (force || this.canTrigger(gestureId, Math.max(400, cfg.cooldownMs), now)) {
        this.energyOrbs = this.energyOrbs.filter((o) => o.kind === 'projectile');
        this.spawnEnergyOrb('projectile', px, py, 276, 72 * power, 18, 0, -13);
        this.shakeIntensity = Math.max(this.shakeIntensity, 16 * power);
      }
    }
  }

  /**
   * Immediately trigger a gesture's visual effect at canvas center (used by the Test button).
   */
  triggerTest(
    gestureId: string,
    cfg: GestureEffectConfig,
    width: number,
    height: number,
    now: number,
  ): void {
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = 1;
    tempCanvas.height = 1;
    const dummyCtx = tempCanvas.getContext('2d');
    if (!dummyCtx) return;
    this.triggerEffectAt(dummyCtx, width, height, gestureId, cfg, width / 2, height / 2, now, true);
  }

  updateAndRender(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    hands: HandDetection[],
    now: number,
    settings: GestureSettings,
    mirrored = true,
  ): void {
    const toX = (nx: number) => (mirrored ? (1 - nx) * width : nx * width);
    const toY = (ny: number) => ny * height;

    for (const hand of hands) {
      if (hand.gesture === 'none') continue;
      const cfg = settings[hand.gesture];
      if (!cfg || !cfg.enabled || cfg.effect === 'none') continue;

      let px: number;
      let py: number;
      if (cfg.effect === 'neon_trail' || cfg.effect === 'hp_blue') {
        const tip = hand.landmarks[8];
        px = toX(tip.x);
        py = toY(tip.y);
      } else if (cfg.effect === 'hp_red') {
        const tip = hand.landmarks[12];
        px = toX(tip.x);
        py = toY(tip.y);
      } else if (cfg.effect === 'shockwave' || cfg.effect === 'hp_purple') {
        const a = hand.landmarks[8];
        const b = hand.landmarks[12];
        px = (toX(a.x) + toX(b.x)) / 2;
        py = (toY(a.y) + toY(b.y)) / 2;
      } else if (cfg.effect === 'fireworks') {
        const tip = hand.landmarks[4];
        px = toX(tip.x);
        py = toY(tip.y);
      } else if (cfg.effect === 'aurora') {
        const a = hand.landmarks[4];
        const b = hand.landmarks[8];
        px = (toX(a.x) + toX(b.x)) / 2;
        py = (toY(a.y) + toY(b.y)) / 2;
      } else {
        const palm = getPalmCenter(hand.landmarks);
        px = toX(palm.x);
        py = toY(palm.y);
      }

      this.triggerEffectAt(ctx, width, height, hand.gesture, cfg, px, py, now, false);
    }

    // Draw custom uploaded media bursts (normal composite mode so images/GIFs/videos stay crisp)
    for (let i = this.mediaBursts.length - 1; i >= 0; i--) {
      const b = this.mediaBursts[i];
      b.y += b.vy;
      b.life -= 1;
      if (b.life <= 0) {
        this.mediaBursts.splice(i, 1);
        continue;
      }
      const el = this.mediaElements.get(b.assetId);
      if (!el) continue;

      const t = b.life / b.maxLife;
      const alpha = t < 0.25 ? t / 0.25 : 1;
      const pop = t > 0.85 ? 0.65 + ((1 - t) / 0.15) * 0.35 : 1;
      const baseSize = 180 * b.scale * pop;

      let drawW = baseSize;
      let drawH = baseSize;
      if (el instanceof HTMLImageElement && el.naturalWidth > 0 && el.naturalHeight > 0) {
        const ratio = el.naturalWidth / el.naturalHeight;
        if (ratio >= 1) drawH = baseSize / ratio;
        else drawW = baseSize * ratio;
      } else if (el instanceof HTMLVideoElement && el.videoWidth > 0 && el.videoHeight > 0) {
        const ratio = el.videoWidth / el.videoHeight;
        if (ratio >= 1) drawH = baseSize / ratio;
        else drawW = baseSize * ratio;
      }

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.drawImage(el, b.x - drawW / 2, b.y - drawH / 2, drawW, drawH);
      ctx.restore();
    }

    // Additive pass without expensive shadowBlur inside tight loops
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Hollow Purple energy orbs (Blue / Red / Converged Purple / Launched Projectile)
    for (let i = this.energyOrbs.length - 1; i >= 0; i--) {
      const o = this.energyOrbs[i];
      o.x += o.vx;
      o.y += o.vy;
      o.radius += (o.targetRadius - o.radius) * 0.14;
      o.life -= 1;

      if (o.life <= 0) {
        if (o.kind === 'projectile') {
          // Massive Hollow Purple detonation!
          this.shakeIntensity = Math.max(this.shakeIntensity, 24);
          for (let k = 0; k < 3; k++) {
            if (this.shockwaves.length >= MAX_SHOCKWAVES) this.shockwaves.shift();
            this.shockwaves.push({
              x: o.x,
              y: o.y,
              radius: 18 + k * 24,
              maxRadius: Math.max(width, height) * (0.45 + k * 0.14),
              hue: k === 0 ? 276 : k === 1 ? 200 : 350,
              alpha: 1,
              speed: 11 + k * 2.5,
            });
          }
          for (let k = 0; k < 48; k++) {
            const hue = k % 3 === 0 ? 276 : k % 3 === 1 ? 200 : 355;
            this.spawnParticle(o.x, o.y, 4, 14, hue, 3.8, 0.04, 58, k % 4 === 0 ? 'star' : 'circle');
          }
        }
        this.energyOrbs.splice(i, 1);
        continue;
      }

      const t = Math.min(1, o.life / Math.min(18, o.maxLife));
      const pulse = 1 + Math.sin(now * 0.02 + i) * 0.11;
      const r = o.radius * pulse;

      // Outer energy aura
      const grad = ctx.createRadialGradient(o.x, o.y, r * 0.12, o.x, o.y, r * 2.1);
      if (o.kind === 'purple' || o.kind === 'projectile') {
        grad.addColorStop(0, `rgba(255, 255, 255, ${0.95 * t})`);
        grad.addColorStop(0.28, `hsla(276, 100%, 68%, ${0.85 * t})`);
        grad.addColorStop(0.62, `hsla(292, 95%, 52%, ${0.42 * t})`);
        grad.addColorStop(1, 'hsla(270, 95%, 45%, 0)');
      } else {
        grad.addColorStop(0, `rgba(255, 255, 255, ${0.9 * t})`);
        grad.addColorStop(0.32, `hsla(${o.hue}, 100%, 62%, ${0.78 * t})`);
        grad.addColorStop(0.7, `hsla(${o.hue}, 95%, 48%, ${0.3 * t})`);
        grad.addColorStop(1, `hsla(${o.hue}, 95%, 45%, 0)`);
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(o.x, o.y, r * 2.1, 0, Math.PI * 2);
      ctx.fill();

      // Concentric distortion rings
      ctx.strokeStyle = `hsla(${o.hue}, 100%, 82%, ${0.65 * t})`;
      ctx.lineWidth = o.kind === 'purple' || o.kind === 'projectile' ? 3 : 2;
      ctx.beginPath();
      ctx.arc(o.x, o.y, r * (1.05 + Math.sin(now * 0.015) * 0.12), 0, Math.PI * 2);
      ctx.stroke();

      if (o.kind === 'purple' || o.kind === 'projectile') {
        ctx.strokeStyle = `hsla(200, 100%, 72%, ${0.5 * t})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(o.x, o.y, r * 1.45, now * 0.008, now * 0.008 + Math.PI * 1.4);
        ctx.stroke();

        ctx.strokeStyle = `hsla(352, 100%, 68%, ${0.5 * t})`;
        ctx.beginPath();
        ctx.arc(o.x, o.y, r * 1.45, -now * 0.008, -now * 0.008 + Math.PI * 1.4);
        ctx.stroke();
      }
    }

    // Aurora burst orbs
    for (let i = this.auroras.length - 1; i >= 0; i--) {
      const a = this.auroras[i];
      a.radius += (a.maxRadius - a.radius) * 0.06;
      a.life -= 0.018;
      if (a.life <= 0) {
        this.auroras.splice(i, 1);
        continue;
      }
      const grad = ctx.createRadialGradient(a.x, a.y, a.radius * 0.1, a.x, a.y, a.radius);
      grad.addColorStop(0, `hsla(${a.hue}, 95%, 70%, ${a.life * 0.36})`);
      grad.addColorStop(0.55, `hsla(${(a.hue + 55) % 360}, 90%, 60%, ${a.life * 0.2})`);
      grad.addColorStop(1, `hsla(${(a.hue + 95) % 360}, 90%, 55%, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Particles (supports circle, star, square, ring shapes with layered halo)
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.vy += p.gravity;
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.985;
      p.vy *= 0.985;
      p.life -= 1;
      p.alpha = Math.max(0, p.life / p.maxLife);

      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }

      const r = p.size * (0.45 + 0.55 * p.alpha);

      if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 2.1, 0, Math.PI * 2);
        ctx.fillStyle = `hsla(${p.hue}, 95%, 62%, ${p.alpha * 0.24})`;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = `hsla(${p.hue}, 100%, 78%, ${p.alpha * 0.92})`;
        ctx.fill();
      } else if (p.shape === 'star') {
        ctx.fillStyle = `hsla(${p.hue}, 100%, 76%, ${p.alpha * 0.9})`;
        drawStar(ctx, p.x, p.y, r * 1.9);
      } else if (p.shape === 'square') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation + (1 - p.alpha) * 2.4);
        ctx.fillStyle = `hsla(${p.hue}, 98%, 72%, ${p.alpha * 0.9})`;
        ctx.fillRect(-r, -r, r * 2, r * 2);
        ctx.restore();
      } else if (p.shape === 'ring') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 1.7, 0, Math.PI * 2);
        ctx.strokeStyle = `hsla(${p.hue}, 98%, 72%, ${p.alpha * 0.9})`;
        ctx.lineWidth = Math.max(1.5, r * 0.45);
        ctx.stroke();
      }
    }

    // Neon ribbon trail
    for (let i = this.trail.length - 1; i >= 0; i--) {
      this.trail[i].life -= 0.025;
      if (this.trail[i].life <= 0) {
        this.trail.splice(i, 1);
      }
    }

    if (this.trail.length > 1) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 1; i < this.trail.length; i++) {
        const prev = this.trail[i - 1];
        const curr = this.trail[i];
        if (Math.hypot(curr.x - prev.x, curr.y - prev.y) > 150) continue;

        const w = 13 * curr.life * curr.widthScale;
        ctx.strokeStyle = `hsla(${curr.hue}, 100%, 60%, ${curr.life * 0.45})`;
        ctx.lineWidth = w * 1.9;
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(curr.x, curr.y);
        ctx.stroke();

        ctx.strokeStyle = `hsla(${(curr.hue + 22) % 360}, 100%, 86%, ${curr.life})`;
        ctx.lineWidth = Math.max(1.5, w * 0.42);
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(curr.x, curr.y);
        ctx.stroke();
      }
    }

    // Shockwave ripples
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.radius += s.speed;
      s.alpha = Math.max(0, 1 - s.radius / s.maxRadius);

      if (s.alpha <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }

      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.strokeStyle = `hsla(${s.hue}, 95%, 65%, ${s.alpha})`;
      ctx.lineWidth = 4 + 5 * s.alpha;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(s.x, s.y, Math.max(1, s.radius - 12), 0, Math.PI * 2);
      ctx.strokeStyle = `hsla(${(s.hue + 55) % 360}, 95%, 74%, ${s.alpha * 0.6})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.restore();
  }
}
