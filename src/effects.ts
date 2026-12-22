import { BUILTIN_GESTURES, getPalmCenter, type HandDetection } from './handTracker';
import { getMediaAssetUrl } from './mediaStore';
import type { AudioTriggerMode } from './audioEngine';
import type { DomainHudState } from './domainEngine';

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
  particleShape?: ParticleShape;
  particleSpeed?: number; // 0.5 - 2.5
  particleSize?: number; // 0.5 - 2.5
  mediaAssetId?: string;
  mediaName?: string;
  mediaMime?: string;
  mediaScale?: number; // 0.4 - 2.2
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
    effect: 'hp_blue',
    color: '#0ea5e9',
    intensity: 1.05,
    cooldownMs: 0,
    audioVolume: 0.85,
    audioMode: 'once',
  },
  middle_up: {
    enabled: true,
    effect: 'hp_red',
    color: '#ef4444',
    intensity: 1.05,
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
  active: boolean;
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
  // Optional gravity-well target for inward-spiraling Blue (Thương) dust
  pullX: number;
  pullY: number;
  swirl: boolean;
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
  lineWidth: number;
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
  kind: 'blue' | 'red' | 'purple';
  x: number;
  y: number;
  radius: number;
  targetRadius: number;
  life: number;
  maxLife: number;
  // Used when swirling Blue/Red inward into Hollow Purple midpoint
  mergingTo?: { x: number; y: number };
}

interface PurpleLaunchState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  progress: number; // 0 -> 1 (exponential Z-axis scale toward camera)
  detonated: boolean;
  impactFramesLeft: number; // 4 -> 3: black/white burst, 2 -> 1: white/black negative
}

interface SlashArc {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  maxLife: number;
  width: number;
  crimson: boolean;
}

const MAX_PARTICLES = 220;
const MAX_TRAIL = 52;
const MAX_SHOCKWAVES = 20;
const MAX_AURORA = 12;
const MAX_MEDIA_BURSTS = 8;
const MAX_SLASHES = 18;
const BLUE_GRACE_MS = 320;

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

function drawLightningArc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  startAngle: number,
  innerR: number,
  outerR: number,
  segments: number,
  jitter: number,
  strokeStyle: string,
  lineWidth: number,
): void {
  ctx.beginPath();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const rad = innerR + (outerR - innerR) * t;
    const ang = startAngle + (Math.random() - 0.5) * jitter;
    const px = cx + Math.cos(ang) * rad;
    const py = cy + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
}

function createGlowSprite(size: number, stops: Array<[number, string]>): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const gctx = c.getContext('2d');
  if (gctx) {
    const half = size / 2;
    const grad = gctx.createRadialGradient(half, half, 0, half, half, half);
    for (const [offset, color] of stops) {
      grad.addColorStop(offset, color);
    }
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, size, size);
  }
  return c;
}

export class EffectsEngine {
  private particlePool: Particle[] = [];
  private poolCursor = 0;
  private trail: TrailPoint[] = [];
  private shockwaves: Shockwave[] = [];
  private auroras: AuroraOrb[] = [];
  private mediaBursts: MediaBurst[] = [];
  private energyOrbs: EnergyOrb[] = [];
  private slashes: SlashArc[] = [];
  private lastSlashAt = 0;
  private lastBluePos: { x: number; y: number } | null = null;
  private lastBlueAt = 0;
  private lastBluePower = 1;
  private purpleLaunch: PurpleLaunchState | null = null;
  private clashFlashAlpha = 0;
  private hitstopUntil = 0;
  private shakeIntensity = 0;
  private lastTriggerMap = new Map<string, number>();

  // Cached pre-rendered glow textures (eliminates per-frame createRadialGradient & shadowBlur)
  private blueSprite: HTMLCanvasElement | null = null;
  private redSprite: HTMLCanvasElement | null = null;
  private purpleSprite: HTMLCanvasElement | null = null;
  private hueDotSprites = new Map<number, HTMLCanvasElement>();

  // Cached decoded media elements loaded lazily from IndexedDB
  private mediaElements = new Map<string, HTMLImageElement | HTMLVideoElement>();
  private mediaLoading = new Set<string>();

  constructor() {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particlePool.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 3,
        alpha: 0,
        hue: 200,
        life: 0,
        maxLife: 50,
        gravity: 0,
        shape: 'circle',
        rotation: 0,
        pullX: 0,
        pullY: 0,
        swirl: false,
      });
    }
  }

  private ensureSprites(): void {
    if (this.blueSprite) return;

    this.blueSprite = createGlowSprite(256, [
      [0, 'rgba(255, 255, 255, 1)'],
      [0.18, 'rgba(186, 230, 253, 0.96)'],
      [0.36, 'rgba(14, 165, 233, 0.85)'],
      [0.64, 'rgba(2, 132, 199, 0.36)'],
      [1, 'rgba(2, 132, 199, 0)'],
    ]);

    this.redSprite = createGlowSprite(256, [
      [0, 'rgba(255, 255, 255, 1)'],
      [0.16, 'rgba(254, 202, 202, 0.96)'],
      [0.34, 'rgba(239, 68, 68, 0.9)'],
      [0.6, 'rgba(153, 27, 27, 0.45)'],
      [1, 'rgba(127, 29, 29, 0)'],
    ]);

    this.purpleSprite = createGlowSprite(256, [
      [0, 'rgba(255, 255, 255, 0.98)'],
      [0.16, 'rgba(243, 232, 255, 0.92)'],
      [0.36, 'rgba(168, 85, 247, 0.9)'],
      [0.62, 'rgba(192, 38, 211, 0.48)'],
      [0.82, 'rgba(88, 28, 135, 0.22)'],
      [1, 'rgba(88, 28, 135, 0)'],
    ]);
  }

  private getHueDotSprite(hue: number): HTMLCanvasElement {
    const bucket = (Math.round(hue / 30) * 30 + 360) % 360;
    let sprite = this.hueDotSprites.get(bucket);
    if (!sprite) {
      sprite = createGlowSprite(48, [
        [0, `hsla(${bucket}, 100%, 88%, 1)`],
        [0.3, `hsla(${bucket}, 100%, 66%, 0.72)`],
        [0.7, `hsla(${bucket}, 95%, 56%, 0.18)`],
        [1, `hsla(${bucket}, 95%, 52%, 0)`],
      ]);
      this.hueDotSprites.set(bucket, sprite);
    }
    return sprite;
  }

  clear(): void {
    for (let i = 0; i < this.particlePool.length; i++) {
      this.particlePool[i].active = false;
    }
    this.trail = [];
    this.shockwaves = [];
    this.auroras = [];
    this.mediaBursts = [];
    this.energyOrbs = [];
    this.slashes = [];
    this.lastSlashAt = 0;
    this.lastBluePos = null;
    this.lastBlueAt = 0;
    this.purpleLaunch = null;
    this.clashFlashAlpha = 0;
    this.hitstopUntil = 0;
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
    this.shakeIntensity *= 0.89;
    return { x, y };
  }

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    hue: number,
    size = 3,
    gravity = 0,
    maxLife = 50,
    shape: ParticleShape = 'circle',
    swirl = false,
    pullX = 0,
    pullY = 0,
  ): void {
    // Recycle next slot in fixed pool (zero GC allocations)
    let p: Particle | null = null;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const idx = (this.poolCursor + i) % MAX_PARTICLES;
      if (!this.particlePool[idx].active) {
        p = this.particlePool[idx];
        this.poolCursor = (idx + 1) % MAX_PARTICLES;
        break;
      }
    }
    if (!p) {
      p = this.particlePool[this.poolCursor];
      this.poolCursor = (this.poolCursor + 1) % MAX_PARTICLES;
    }

    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.size = size;
    p.alpha = 1;
    p.hue = hue;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.gravity = gravity;
    p.shape = shape;
    p.rotation = Math.random() * Math.PI * 2;
    p.swirl = swirl;
    p.pullX = pullX;
    p.pullY = pullY;
  }

  private spawnRadialBurst(
    x: number,
    y: number,
    count: number,
    speedMin: number,
    speedMax: number,
    hue: number,
    sizeBase = 2.6,
    gravity = 0,
    maxLifeBase = 44,
    shape: ParticleShape = 'circle',
  ): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      this.spawnParticle(
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        (hue + (Math.random() - 0.5) * 32 + 360) % 360,
        sizeBase + Math.random() * 2.8,
        gravity,
        maxLifeBase + Math.random() * 28,
        shape,
      );
    }
  }

  private spawnInwardSwirlDust(cx: number, cy: number, radius: number, hue: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = radius * (1.25 + Math.random() * 1.4);
      const sx = cx + Math.cos(angle) * dist;
      const sy = cy + Math.sin(angle) * dist;
      // Tangential kick so particles spiral inward like a gravity well
      const tangentX = -Math.sin(angle) * 2.6;
      const tangentY = Math.cos(angle) * 2.6;
      this.spawnParticle(
        sx,
        sy,
        tangentX,
        tangentY,
        (hue + Math.random() * 20) % 360,
        2.2 + Math.random() * 1.8,
        0,
        34 + Math.random() * 18,
        'circle',
        true,
        cx,
        cy,
      );
    }
  }

  private spawnEnergyOrb(
    kind: EnergyOrb['kind'],
    x: number,
    y: number,
    targetRadius: number,
    maxLife: number,
  ): void {
    const existing = this.energyOrbs.find((o) => o.kind === kind && !o.mergingTo);
    if (existing) {
      existing.x += (x - existing.x) * 0.55;
      existing.y += (y - existing.y) * 0.55;
      existing.targetRadius = targetRadius;
      existing.life = maxLife;
      existing.maxLife = maxLife;
      return;
    }
    this.energyOrbs.push({
      kind,
      x,
      y,
      radius: targetRadius * 0.3,
      targetRadius,
      life: maxLife,
      maxLife,
    });
  }

  private triggerPurpleLaunch(px: number, py: number, vx: number, vy: number, power: number): void {
    this.energyOrbs = [];
    this.purpleLaunch = {
      x: px,
      y: py,
      vx: vx * 0.55,
      vy: vy * 0.55,
      progress: 0,
      detonated: false,
      impactFramesLeft: 4, // 2 black/white burst + 2 white/black negative frames
    };
    this.shakeIntensity = Math.max(this.shakeIntensity, 14 * power);
  }

  private triggerConvergence(px: number, py: number, now: number, power: number): void {
    let hadSeparate = false;
    for (const orb of this.energyOrbs) {
      if ((orb.kind === 'blue' || orb.kind === 'red') && !orb.mergingTo) {
        orb.mergingTo = { x: px, y: py };
        orb.life = 14;
        orb.maxLife = 14;
        hadSeparate = true;
      }
    }
    if (hadSeparate) {
      this.clashFlashAlpha = 0.85;
      this.hitstopUntil = now + 50; // ~50ms hitstop micro-freeze on Blue+Red clash
      this.shakeIntensity = Math.max(this.shakeIntensity, 9 * power);
    }
    this.spawnEnergyOrb('purple', px, py, 56 * power, 85);
    this.shakeIntensity = Math.max(this.shakeIntensity, 3.2 * power);
  }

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
    if (effect === 'hp_detonate') {
      this.triggerPurpleLaunch(px, py, vx, vy, 1.4);
      return;
    }
    if (effect === 'hp_purple') {
      this.triggerConvergence(px, py, now, 1.2);
      return;
    }
    const cfg: GestureEffectConfig = {
      enabled: true,
      effect,
      color,
      intensity: 1.15,
      cooldownMs: 0,
    };
    this.triggerEffectAt(width, height, `combo_${effect}`, cfg, px, py, now, true);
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
        this.spawnRadialBurst(px, py, force ? 20 : 4, 1.8 * power, 5.2 * power, baseHue, 2.5);
      }
    } else if (cfg.effect === 'custom_particle') {
      if (force || this.canTrigger(gestureId, cfg.cooldownMs, now)) {
        const speedMul = cfg.particleSpeed ?? 1;
        const sizeMul = cfg.particleSize ?? 1;
        const shape = cfg.particleShape ?? 'star';
        this.spawnRadialBurst(
          px,
          py,
          force ? 22 : 4,
          1.6 * power * speedMul,
          5.0 * power * speedMul,
          baseHue,
          2.8 * sizeMul,
          shape === 'star' ? 0.03 : 0,
          48,
          shape,
        );
      }
    } else if (cfg.effect === 'custom_media') {
      if (cfg.mediaAssetId) {
        void this.ensureMediaElement(cfg.mediaAssetId);
        if (force || this.canTrigger(gestureId, Math.max(250, cfg.cooldownMs), now)) {
          if (this.mediaBursts.length >= MAX_MEDIA_BURSTS) this.mediaBursts.shift();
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
      if (force) {
        this.spawnRadialBurst(width / 2, height / 2, 22, 0.5, 1.5, baseHue, 2.4, 0, 60);
      }
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const p = this.particlePool[i];
        if (!p.active) continue;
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
    } else if (cfg.effect === 'neon_trail') {
      if (force) {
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
          speed: 7 * (0.75 + 0.35 * power),
          lineWidth: 6,
        });
        this.spawnRadialBurst(px, py, Math.round(5 * power), 2, 5 * power, baseHue, 2.4);
      }
    } else if (cfg.effect === 'fireworks') {
      if (force || this.canTrigger(gestureId, cfg.cooldownMs, now)) {
        const burstHue = (baseHue + Math.random() * 50) % 360;
        this.spawnRadialBurst(
          px,
          py,
          Math.min(30, Math.round(20 * power)),
          2.6 * power,
          7.6 * power,
          burstHue,
          2.8,
          0.09,
          42,
        );
        if (this.shockwaves.length >= MAX_SHOCKWAVES) this.shockwaves.shift();
        this.shockwaves.push({
          x: px,
          y: py,
          radius: 8,
          maxRadius: 110 * power,
          hue: burstHue,
          alpha: 0.9,
          speed: 5.5,
          lineWidth: 4,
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
        this.spawnRadialBurst(px, py, 2, 0.5, 2 * power, (baseHue + 30) % 360, 2.4, -0.02, 55);
      }
    } else if (cfg.effect === 'hp_blue') {
      this.lastBluePos = { x: px, y: py };
      this.lastBlueAt = now;
      this.lastBluePower = power;
      this.spawnEnergyOrb('blue', px, py, 36 * power, 120);
      this.spawnInwardSwirlDust(px, py, 36 * power, 198, force ? 8 : 2);
    } else if (cfg.effect === 'hp_red') {
      this.spawnEnergyOrb('red', px, py, 36 * power, 120);
      // Outward repulsive sparks pushing away from Red orb
      this.spawnRadialBurst(px, py, force ? 14 : 3, 4.2 * power, 9.2 * power, 4, 2.4, 0, 24);
      if (force || Math.random() < 0.14) {
        if (this.shockwaves.length >= MAX_SHOCKWAVES) this.shockwaves.shift();
        this.shockwaves.push({
          x: px,
          y: py,
          radius: 18 * power,
          maxRadius: 105 * power,
          hue: 2,
          alpha: 0.9,
          speed: 7.8,
          lineWidth: 3.5,
        });
      }
    } else if (cfg.effect === 'hp_purple') {
      this.triggerConvergence(px, py, now, power);
    } else if (cfg.effect === 'hp_detonate') {
      if (force || this.canTrigger(gestureId, Math.max(450, cfg.cooldownMs), now)) {
        this.triggerPurpleLaunch(px, py, 0, -2, power);
      }
    }
  }

  triggerTest(
    gestureId: string,
    cfg: GestureEffectConfig,
    width: number,
    height: number,
    now: number,
  ): void {
    this.triggerEffectAt(width, height, gestureId, cfg, width / 2, height / 2, now, true);
  }

  /**
   * Render all effects in Canvas CSS pixel space (matching DPR transform & videoRect).
   */
  updateAndRender(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    hands: HandDetection[],
    now: number,
    settings: GestureSettings,
    domainHud?: DomainHudState,
  ): void {
    this.ensureSprites();
    const isHitstop = now < this.hitstopUntil;

    // 0. Render Malevolent Shrine (Sukuna Domain Expansion) crimson-ink overlay & shrine silhouette
    if (domainHud && (domainHud.active || domainHud.chargeProgress > 0.02)) {
      this.renderDomainExpansion(ctx, width, height, domainHud, now);
    }

    // 1. Trigger active hand gesture effects anchored strictly to CSS-pixel landmarks
    let blueTriggeredThisFrame = false;
    if (!isHitstop) {
      for (const hand of hands) {
        if (hand.gesture === 'none') continue;
        const cfg = settings[hand.gesture];
        if (!cfg || !cfg.enabled || cfg.effect === 'none') continue;

        let px: number;
        let py: number;
        if (cfg.effect === 'neon_trail' || cfg.effect === 'hp_blue') {
          // Strictly index fingertip (landmark 8)
          px = hand.landmarks[8].x;
          py = hand.landmarks[8].y;
          if (cfg.effect === 'hp_blue') blueTriggeredThisFrame = true;
        } else if (cfg.effect === 'hp_red') {
          // Strictly middle fingertip (landmark 12)
          px = hand.landmarks[12].x;
          py = hand.landmarks[12].y;
        } else if (cfg.effect === 'shockwave' || cfg.effect === 'hp_purple') {
          // Strictly midpoint of landmarks 8 & 12
          const a = hand.landmarks[8];
          const b = hand.landmarks[12];
          px = (a.x + b.x) * 0.5;
          py = (a.y + b.y) * 0.5;
        } else if (cfg.effect === 'fireworks') {
          px = hand.landmarks[4].x;
          py = hand.landmarks[4].y;
        } else if (cfg.effect === 'aurora') {
          const a = hand.landmarks[4];
          const b = hand.landmarks[8];
          px = (a.x + b.x) * 0.5;
          py = (a.y + b.y) * 0.5;
        } else {
          const palm = getPalmCenter(hand.landmarks);
          px = palm.x;
          py = palm.y;
        }

        this.triggerEffectAt(width, height, hand.gesture, cfg, px, py, now, false);
      }

      // Blue drop-grace buffer (~320ms): keep Blue alive at last smoothed fingertip on brief dropout
      const hasPurpleOrLaunch =
        Boolean(this.purpleLaunch) || this.energyOrbs.some((o) => o.kind === 'purple');
      if (
        !blueTriggeredThisFrame &&
        !hasPurpleOrLaunch &&
        this.lastBluePos &&
        now - this.lastBlueAt <= BLUE_GRACE_MS
      ) {
        // Track current smoothed index tip if a hand is still visible
        const firstHand = hands[0];
        if (firstHand) {
          this.lastBluePos = { x: firstHand.landmarks[8].x, y: firstHand.landmarks[8].y };
        }
        this.spawnEnergyOrb('blue', this.lastBluePos.x, this.lastBluePos.y, 36 * this.lastBluePower, 120);
      }
    }

    // 2. Render custom uploaded media bursts
    for (let i = this.mediaBursts.length - 1; i >= 0; i--) {
      const b = this.mediaBursts[i];
      if (!isHitstop) {
        b.y += b.vy;
        b.life -= 1;
      }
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

    // 3. Additive VFX pass (uses pre-rendered sprites — zero shadowBlur!)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Aurora burst orbs (using hue dot sprite scaled up)
    for (let i = this.auroras.length - 1; i >= 0; i--) {
      const a = this.auroras[i];
      if (!isHitstop) {
        a.radius += (a.maxRadius - a.radius) * 0.06;
        a.life -= 0.018;
      }
      if (a.life <= 0) {
        this.auroras.splice(i, 1);
        continue;
      }
      const sp = this.getHueDotSprite(a.hue);
      ctx.globalAlpha = a.life * 0.52;
      ctx.drawImage(sp, a.x - a.radius, a.y - a.radius, a.radius * 2, a.radius * 2);
      ctx.globalAlpha = 1;
    }

    // Anime-style Blue (Thương), Red (Hách), and Hollow Purple charging orbs
    for (let i = this.energyOrbs.length - 1; i >= 0; i--) {
      const o = this.energyOrbs[i];
      if (!isHitstop) {
        if (o.mergingTo) {
          // Pull Blue & Red along a curved swirl toward their midpoint
          const dx = o.mergingTo.x - o.x;
          const dy = o.mergingTo.y - o.y;
          const swirlX = -dy * 0.14;
          const swirlY = dx * 0.14;
          o.x += dx * 0.22 + swirlX;
          o.y += dy * 0.22 + swirlY;
          o.radius *= 0.9;
        } else {
          o.radius += (o.targetRadius - o.radius) * 0.18;
        }
        o.life -= 1;
      }

      if (o.life <= 0) {
        this.energyOrbs.splice(i, 1);
        continue;
      }

      const fade = Math.min(1, o.life / Math.min(14, o.maxLife));
      const jitterX = o.kind === 'red' ? (Math.random() - 0.5) * 3.8 : 0;
      const jitterY = o.kind === 'red' ? (Math.random() - 0.5) * 3.8 : 0;
      const cx = o.x + jitterX;
      const cy = o.y + jitterY;
      const pulse = 1 + Math.sin(now * 0.022 + i) * 0.09;
      const r = o.radius * pulse;

      // Pre-rendered radial glow sprite
      const sprite =
        o.kind === 'blue' ? this.blueSprite : o.kind === 'red' ? this.redSprite : this.purpleSprite;
      if (sprite) {
        const size = r * 4.4;
        ctx.globalAlpha = fade;
        ctx.drawImage(sprite, cx - size / 2, cy - size / 2, size, size);
        ctx.globalAlpha = 1;
      }

      if (o.kind === 'blue') {
        // Blue (Thương): rotating inward-spiraling vortex arcs + crackling cyan lightning
        for (let k = 0; k < 3; k++) {
          const ang = -now * 0.011 + (k * Math.PI * 2) / 3;
          ctx.strokeStyle = `rgba(125, 211, 252, ${0.8 * fade})`;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(cx, cy, r * (1.1 + k * 0.28), ang, ang + Math.PI * 0.82);
          ctx.stroke();
        }
        // Pulsing distortion ring
        const distortR = r * (1.5 + Math.sin(now * 0.014) * 0.22);
        ctx.strokeStyle = `rgba(186, 230, 253, ${0.35 * fade})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, distortR, 0, Math.PI * 2);
        ctx.stroke();
        // Crackling lightning filaments
        if (Math.random() < 0.7) {
          drawLightningArc(
            ctx,
            cx,
            cy,
            Math.random() * Math.PI * 2,
            r * 0.7,
            r * 1.9,
            4,
            0.55,
            `rgba(224, 242, 254, ${0.85 * fade})`,
            1.6,
          );
        }
      } else if (o.kind === 'red') {
        // Red (Hách): spiky outward flare streaks + sharp jagged crimson arcs
        ctx.strokeStyle = `rgba(254, 202, 202, ${0.85 * fade})`;
        ctx.lineWidth = 2;
        const spikes = 7;
        for (let k = 0; k < spikes; k++) {
          const ang = now * 0.008 + (k * Math.PI * 2) / spikes;
          const len = r * (1.35 + (k % 2 === 0 ? 0.95 : 0.45) + Math.random() * 0.25);
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * r * 0.55, cy + Math.sin(ang) * r * 0.55);
          ctx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
          ctx.stroke();
        }
        // Sharp crimson lightning arcs flicking outward
        drawLightningArc(
          ctx,
          cx,
          cy,
          Math.random() * Math.PI * 2,
          r * 0.85,
          r * 2.4,
          5,
          0.65,
          `rgba(248, 113, 113, ${0.9 * fade})`,
          2,
        );
      } else {
        // Hollow Purple sphere: dark void inner core option + dual-color spiraling rings
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.34, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(24, 6, 40, ${0.62 * fade})`;
        ctx.fill();
        ctx.restore();

        // Electric violet / cyan / crimson rings
        ctx.strokeStyle = `rgba(233, 213, 255, ${0.85 * fade})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 1.18, now * 0.012, now * 0.012 + Math.PI * 1.5);
        ctx.stroke();

        ctx.strokeStyle = `rgba(56, 189, 248, ${0.7 * fade})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 1.5, -now * 0.01, -now * 0.01 + Math.PI * 1.25);
        ctx.stroke();

        ctx.strokeStyle = `rgba(248, 113, 113, ${0.7 * fade})`;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 1.5, -now * 0.01 + Math.PI, -now * 0.01 + Math.PI * 2.25);
        ctx.stroke();

        // Violet lightning filaments
        drawLightningArc(
          ctx,
          cx,
          cy,
          Math.random() * Math.PI * 2,
          r * 0.8,
          r * 2.35,
          5,
          0.7,
          `rgba(245, 208, 254, ${0.9 * fade})`,
          2,
        );
      }
    }

    // Recycled Particle Pool (zero GC stutters, sprite-based circles!)
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particlePool[i];
      if (!p.active) continue;

      if (!isHitstop) {
        if (p.swirl) {
          // Spiral inward into Blue (Thương) gravity well
          const dx = p.pullX - p.x;
          const dy = p.pullY - p.y;
          const d = Math.hypot(dx, dy) + 1;
          p.vx += (dx / d) * 0.95;
          p.vy += (dy / d) * 0.95;
          p.vx *= 0.92;
          p.vy *= 0.92;
          if (d < 10) {
            p.active = false;
            continue;
          }
        } else {
          p.vy += p.gravity;
          p.vx *= 0.985;
          p.vy *= 0.985;
        }
        p.x += p.vx;
        p.y += p.vy;
        p.life -= 1;
        p.alpha = Math.max(0, p.life / p.maxLife);
      }

      if (p.life <= 0) {
        p.active = false;
        continue;
      }

      const r = p.size * (0.45 + 0.55 * p.alpha);
      if (p.shape === 'circle') {
        const sp = this.getHueDotSprite(p.hue);
        const s = r * 4.2;
        ctx.globalAlpha = p.alpha * 0.95;
        ctx.drawImage(sp, p.x - s / 2, p.y - s / 2, s, s);
        ctx.globalAlpha = 1;
      } else if (p.shape === 'star') {
        ctx.fillStyle = `hsla(${p.hue}, 100%, 78%, ${p.alpha * 0.92})`;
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
      if (!isHitstop) this.trail[i].life -= 0.026;
      if (this.trail[i].life <= 0) this.trail.splice(i, 1);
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
      if (!isHitstop) {
        s.radius += s.speed;
        s.alpha = Math.max(0, 1 - s.radius / s.maxRadius);
      }
      if (s.alpha <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }

      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.strokeStyle = `hsla(${s.hue}, 95%, 68%, ${s.alpha})`;
      ctx.lineWidth = s.lineWidth * (0.4 + 0.8 * s.alpha);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(s.x, s.y, Math.max(1, s.radius - 14), 0, Math.PI * 2);
      ctx.strokeStyle = `hsla(${(s.hue + 50) % 360}, 95%, 76%, ${s.alpha * 0.55})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // 4. Hollow Purple Launch Toward Camera (Z-axis illusion) + Anime Impact Frames!
    if (this.purpleLaunch) {
      const launch = this.purpleLaunch;
      if (!launch.detonated) {
        launch.progress += 0.048;
        launch.x += launch.vx;
        launch.y += launch.vy;

        // Exponential scale toward the viewer: 1 -> 8.5+
        const scale = Math.pow(1 + launch.progress * 2.1, 2.5);
        const r = Math.min(Math.max(width, height) * 0.75, 42 * scale);

        // Radial anime speed lines rushing outward from sphere center
        ctx.strokeStyle = `rgba(243, 232, 255, ${0.35 + launch.progress * 0.55})`;
        ctx.lineWidth = 2;
        const lines = 22;
        for (let k = 0; k < lines; k++) {
          const ang = (k / lines) * Math.PI * 2 + now * 0.002;
          const rIn = r * 0.85;
          const rOut = Math.max(width, height);
          ctx.beginPath();
          ctx.moveTo(launch.x + Math.cos(ang) * rIn, launch.y + Math.sin(ang) * rIn);
          ctx.lineTo(launch.x + Math.cos(ang) * rOut, launch.y + Math.sin(ang) * rOut);
          ctx.stroke();
        }

        // Subtle chromatic aberration ghost rings (cyan / magenta offset)
        const ab = 6 + launch.progress * 18;
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(launch.x - ab, launch.y, r * 0.92, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(232, 121, 249, 0.55)';
        ctx.beginPath();
        ctx.arc(launch.x + ab, launch.y, r * 0.92, 0, Math.PI * 2);
        ctx.stroke();

        // Main exponentially-growing Hollow Purple sphere
        if (this.purpleSprite) {
          const size = r * 3.4;
          ctx.drawImage(this.purpleSprite, launch.x - size / 2, launch.y - size / 2, size, size);
        }

        // Trailing lightning arcs
        for (let k = 0; k < 3; k++) {
          drawLightningArc(
            ctx,
            launch.x,
            launch.y,
            Math.random() * Math.PI * 2,
            r * 0.5,
            r * 1.65,
            5,
            0.7,
            'rgba(255, 255, 255, 0.9)',
            2.5,
          );
        }

        this.shakeIntensity = Math.max(this.shakeIntensity, 8 + launch.progress * 20);

        if (launch.progress >= 1) {
          launch.detonated = true;
          // Trigger aftermath shockwave + massive debris burst right after impact frames
          for (let k = 0; k < 4; k++) {
            if (this.shockwaves.length >= MAX_SHOCKWAVES) this.shockwaves.shift();
            this.shockwaves.push({
              x: launch.x,
              y: launch.y,
              radius: 28 + k * 34,
              maxRadius: Math.max(width, height) * (0.58 + k * 0.14),
              hue: k === 0 ? 276 : k === 1 ? 295 : k === 2 ? 200 : 348,
              alpha: 1,
              speed: 12 + k * 3,
              lineWidth: 10 - k * 1.5,
            });
          }
          this.spawnRadialBurst(launch.x, launch.y, 44, 5, 18, 276, 4.0, 0.05, 58, 'star');
          this.spawnRadialBurst(launch.x, launch.y, 26, 4, 15, 200, 3.2, 0.04, 52, 'circle');
          this.shakeIntensity = 28;
        }
      } else if (launch.impactFramesLeft > 0) {
        // High-contrast anime Impact Frames (2 black/white burst + 2 white/black negative)
        const isBlackBg = launch.impactFramesLeft > 2;
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = isBlackBg ? '#000000' : '#ffffff';
        ctx.fillRect(-40, -40, width + 80, height + 80);

        ctx.fillStyle = isBlackBg ? '#ffffff' : '#000000';
        ctx.strokeStyle = isBlackBg ? '#ffffff' : '#000000';
        const cx = width * 0.5;
        const cy = height * 0.5;
        const spikes = 26;
        const maxR = Math.hypot(width, height) * 0.72;
        for (let k = 0; k < spikes; k++) {
          const ang = (k / spikes) * Math.PI * 2 + (isBlackBg ? 0 : 0.11);
          const halfSpread = 0.025 + (k % 3 === 0 ? 0.03 : 0.01);
          const innerR = k % 2 === 0 ? 36 : 95;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * innerR, cy + Math.sin(ang) * innerR);
          ctx.lineTo(cx + Math.cos(ang - halfSpread) * maxR, cy + Math.sin(ang - halfSpread) * maxR);
          ctx.lineTo(cx + Math.cos(ang + halfSpread) * maxR, cy + Math.sin(ang + halfSpread) * maxR);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();

        launch.impactFramesLeft -= 1;
        if (launch.impactFramesLeft <= 0) {
          this.purpleLaunch = null;
        }
      }
    }

    // Brief white-violet clash flash on Blue + Red convergence
    if (this.clashFlashAlpha > 0.02) {
      ctx.fillStyle = `rgba(243, 232, 255, ${this.clashFlashAlpha})`;
      ctx.fillRect(-40, -40, width + 80, height + 80);
      this.clashFlashAlpha *= 0.78;
    }

    // Dismantle / Cleave slash arcs (Malevolent Shrine)
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const s = this.slashes[i];
      if (!isHitstop) s.life -= 1;
      if (s.life <= 0) {
        this.slashes.splice(i, 1);
        continue;
      }
      const t = s.life / s.maxLife;
      ctx.strokeStyle = s.crimson
        ? `rgba(239, 68, 68, ${t * 0.85})`
        : `rgba(255, 245, 245, ${t * 0.95})`;
      ctx.lineWidth = s.width * (0.4 + 0.9 * t);
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 255, 255, ${t})`;
      ctx.lineWidth = Math.max(1.2, s.width * 0.28 * t);
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }

    ctx.restore();
  }

  private renderDomainExpansion(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    domain: DomainHudState,
    now: number,
  ): void {
    ctx.save();

    // Charging ring while holding the two-hand shrine sign
    if (!domain.active && domain.chargeProgress > 0.02) {
      const cx = width * 0.5;
      const cy = height * 0.5;
      const r = 68;
      ctx.strokeStyle = 'rgba(220, 38, 38, 0.35)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * domain.chargeProgress);
      ctx.stroke();

      ctx.fillStyle = 'rgba(254, 202, 202, 0.9)';
      ctx.font = 'bold 14px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('領域展開...', cx, cy + 5);
      ctx.restore();
      return;
    }

    // Active Malevolent Shrine fade-in / fade-out envelope
    const fadeIn = Math.min(1, domain.elapsedMs / 450);
    const fadeOut = Math.min(1, domain.remainingMs / 750);
    const alpha = Math.max(0, Math.min(fadeIn, fadeOut));

    // 1. Crimson-ink desaturated domain atmosphere
    ctx.fillStyle = `rgba(22, 4, 8, ${0.68 * alpha})`;
    ctx.fillRect(-40, -40, width + 80, height + 80);

    // Crimson horizon glow
    const horizon = ctx.createLinearGradient(0, height * 0.45, 0, height);
    horizon.addColorStop(0, 'rgba(127, 29, 29, 0)');
    horizon.addColorStop(0.65, `rgba(153, 27, 27, ${0.42 * alpha})`);
    horizon.addColorStop(1, `rgba(220, 38, 38, ${0.58 * alpha})`);
    ctx.fillStyle = horizon;
    ctx.fillRect(0, height * 0.45, width, height * 0.55);

    // 2. Rotating ritual ring & subtle kanji seal behind the shrine
    const cx = width * 0.5;
    const cy = height * 0.52;
    const ringR = Math.min(width, height) * 0.34;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(now * 0.0007);
    ctx.strokeStyle = `rgba(239, 68, 68, ${0.38 * alpha})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = `rgba(254, 202, 202, ${0.22 * alpha})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, ringR * 0.84, 0, Math.PI * 2);
    ctx.stroke();

    const kanji = ['伏', '魔', '御', '廚', '子', '領', '域', '展', '開'];
    ctx.fillStyle = `rgba(252, 165, 165, ${0.36 * alpha})`;
    ctx.font = `bold ${Math.max(16, Math.round(ringR * 0.11))}px serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < kanji.length; i++) {
      const a = (i / kanji.length) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);
      ctx.fillText(kanji[i], 0, -ringR * 0.92);
      ctx.restore();
    }
    ctx.restore();

    // 3. Anime-style Malevolent Shrine silhouette rising from bottom-center
    const riseOffset = (1 - fadeIn) * 140;
    const shrineW = Math.min(width * 0.52, 420);
    const baseY = height + riseOffset;
    const scale = shrineW / 400;

    ctx.save();
    ctx.translate(cx, baseY);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha * 0.92;
    ctx.fillStyle = '#0c0204';
    ctx.strokeStyle = 'rgba(220, 38, 38, 0.55)';
    ctx.lineWidth = 2;

    // Platform & stairs
    ctx.fillRect(-170, -45, 340, 45);
    ctx.fillRect(-130, -68, 260, 23);

    // Flared torii / shrine pillars
    ctx.fillRect(-112, -195, 22, 130);
    ctx.fillRect(90, -195, 22, 130);
    ctx.fillRect(-58, -195, 16, 130);
    ctx.fillRect(42, -195, 16, 130);

    // Glowing crimson inner altar arch
    const archGrad = ctx.createRadialGradient(0, -120, 8, 0, -120, 90);
    archGrad.addColorStop(0, `rgba(248, 113, 113, ${0.85 * alpha})`);
    archGrad.addColorStop(0.55, `rgba(185, 28, 28, ${0.42 * alpha})`);
    archGrad.addColorStop(1, 'rgba(127, 29, 29, 0)');
    ctx.fillStyle = archGrad;
    ctx.beginPath();
    ctx.arc(0, -120, 90, 0, Math.PI * 2);
    ctx.fill();

    // Curved pagoda lower eaves
    ctx.fillStyle = '#0c0204';
    ctx.beginPath();
    ctx.moveTo(-215, -188);
    ctx.quadraticCurveTo(-130, -205, -75, -242);
    ctx.lineTo(75, -242);
    ctx.quadraticCurveTo(130, -205, 215, -188);
    ctx.lineTo(188, -172);
    ctx.lineTo(-188, -172);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Upper pagoda roof spire
    ctx.beginPath();
    ctx.moveTo(-148, -244);
    ctx.quadraticCurveTo(-78, -262, -40, -300);
    ctx.lineTo(40, -300);
    ctx.quadraticCurveTo(78, -262, 148, -244);
    ctx.lineTo(124, -230);
    ctx.lineTo(-124, -230);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Roof crown horns / ridge finial
    ctx.fillRect(-6, -338, 12, 42);
    ctx.beginPath();
    ctx.moveTo(-36, -310);
    ctx.lineTo(0, -296);
    ctx.lineTo(36, -310);
    ctx.lineTo(0, -304);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    // 4. Spawn continuous Dismantle / Cleave slash arcs across viewport
    if (now - this.lastSlashAt > 95) {
      this.lastSlashAt = now;
      if (this.slashes.length >= MAX_SLASHES) this.slashes.shift();
      const angle = (Math.random() - 0.5) * Math.PI * 0.85;
      const mx = Math.random() * width;
      const my = Math.random() * height * 0.88;
      const len = 180 + Math.random() * (Math.min(width, height) * 0.65);
      const dx = Math.cos(angle) * len * 0.5;
      const dy = Math.sin(angle) * len * 0.5;
      this.slashes.push({
        x1: mx - dx,
        y1: my - dy,
        x2: mx + dx,
        y2: my + dy,
        life: 11,
        maxLife: 11,
        width: 3 + Math.random() * 5,
        crimson: Math.random() < 0.5,
      });
      this.spawnRadialBurst(mx, my, 4, 2, 7, Math.random() < 0.5 ? 2 : 0, 2.2, 0, 18);
      this.shakeIntensity = Math.max(this.shakeIntensity, 3.8);
    }

    ctx.restore();
  }
}
