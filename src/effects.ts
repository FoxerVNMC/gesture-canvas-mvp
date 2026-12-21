import {
  CONFIGURABLE_GESTURES,
  getPalmCenter,
  type ConfigurableGesture,
  type HandDetection,
} from './handTracker';

export type EffectType =
  | 'particles'
  | 'vortex'
  | 'neon_trail'
  | 'shockwave'
  | 'fireworks'
  | 'aurora'
  | 'none';

export const EFFECT_OPTIONS: Array<{ value: EffectType; label: string }> = [
  { value: 'particles', label: 'Hạt sáng (Particles)' },
  { value: 'vortex', label: 'Hút hạt (Vortex/Attract)' },
  { value: 'neon_trail', label: 'Vệt sáng (Neon Trail)' },
  { value: 'shockwave', label: 'Sóng xung kích (Shockwave)' },
  { value: 'fireworks', label: 'Pháo hoa (Fireworks)' },
  { value: 'aurora', label: 'Cực quang (Aurora Burst)' },
  { value: 'none', label: 'Không có (None)' },
];

export interface GestureEffectConfig {
  enabled: boolean;
  effect: EffectType;
  color: string;
  intensity: number; // 0.4 - 2.0
  cooldownMs: number; // 0 - 1200
}

export type GestureSettings = Record<ConfigurableGesture, GestureEffectConfig>;

export const SETTINGS_STORAGE_KEY = 'gesture-canvas-settings-v1';

export const DEFAULT_SETTINGS: GestureSettings = {
  open_palm: {
    enabled: true,
    effect: 'particles',
    color: '#38bdf8',
    intensity: 1,
    cooldownMs: 0,
  },
  fist: {
    enabled: true,
    effect: 'vortex',
    color: '#fb923c',
    intensity: 1,
    cooldownMs: 0,
  },
  pointing_up: {
    enabled: true,
    effect: 'neon_trail',
    color: '#a855f7',
    intensity: 1,
    cooldownMs: 0,
  },
  victory: {
    enabled: true,
    effect: 'shockwave',
    color: '#22d3ee',
    intensity: 1,
    cooldownMs: 220,
  },
  thumbs_up: {
    enabled: true,
    effect: 'fireworks',
    color: '#facc15',
    intensity: 1.1,
    cooldownMs: 420,
  },
  pinch: {
    enabled: true,
    effect: 'aurora',
    color: '#34d399',
    intensity: 1,
    cooldownMs: 120,
  },
};

export function cloneDefaultSettings(): GestureSettings {
  const out = {} as GestureSettings;
  for (const g of CONFIGURABLE_GESTURES) {
    out[g] = { ...DEFAULT_SETTINGS[g] };
  }
  return out;
}

export function loadSettings(): GestureSettings {
  const defaults = cloneDefaultSettings();
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Record<ConfigurableGesture, Partial<GestureEffectConfig>>>;
    for (const g of CONFIGURABLE_GESTURES) {
      const saved = parsed[g];
      if (!saved) continue;
      const validEffect = EFFECT_OPTIONS.some((o) => o.value === saved.effect)
        ? (saved.effect as EffectType)
        : defaults[g].effect;
      defaults[g] = {
        enabled: typeof saved.enabled === 'boolean' ? saved.enabled : defaults[g].enabled,
        effect: validEffect,
        color: typeof saved.color === 'string' ? saved.color : defaults[g].color,
        intensity:
          typeof saved.intensity === 'number'
            ? Math.min(2, Math.max(0.4, saved.intensity))
            : defaults[g].intensity,
        cooldownMs:
          typeof saved.cooldownMs === 'number'
            ? Math.min(1200, Math.max(0, saved.cooldownMs))
            : defaults[g].cooldownMs,
      };
    }
  } catch {
    // Ignore invalid stored JSON
  }
  return defaults;
}

export function saveSettings(settings: GestureSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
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

const MAX_PARTICLES = 240;
const MAX_TRAIL = 56;
const MAX_SHOCKWAVES = 18;
const MAX_AURORA = 14;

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

export class EffectsEngine {
  private particles: Particle[] = [];
  private trail: TrailPoint[] = [];
  private shockwaves: Shockwave[] = [];
  private auroras: AuroraOrb[] = [];
  private lastTriggerMap: Partial<Record<ConfigurableGesture, number>> = {};

  clear(): void {
    this.particles = [];
    this.trail = [];
    this.shockwaves = [];
    this.auroras = [];
    this.lastTriggerMap = {};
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

  private canTrigger(gesture: ConfigurableGesture, cooldownMs: number, now: number): boolean {
    if (cooldownMs <= 0) return true;
    const last = this.lastTriggerMap[gesture] ?? 0;
    if (now - last >= cooldownMs) {
      this.lastTriggerMap[gesture] = now;
      return true;
    }
    return false;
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

    // Trigger mapped effects for each detected hand
    for (const hand of hands) {
      if (hand.gesture === 'none') continue;
      const cfg = settings[hand.gesture];
      if (!cfg || !cfg.enabled || cfg.effect === 'none') continue;

      const baseHue = hexToHue(cfg.color);
      const power = cfg.intensity;
      const palm = getPalmCenter(hand.landmarks);
      const px = toX(palm.x);
      const py = toY(palm.y);

      if (cfg.effect === 'particles') {
        if (this.canTrigger(hand.gesture, cfg.cooldownMs, now)) {
          const count = Math.max(1, Math.round(5 * power));
          for (let i = 0; i < count; i++) {
            this.spawnParticle(
              px,
              py,
              1.8 * power,
              5.4 * power,
              (baseHue + Math.random() * 45) % 360,
            );
          }
        }
        const glow = ctx.createRadialGradient(px, py, 6, px, py, 105 * power);
        glow.addColorStop(0, `hsla(${baseHue}, 95%, 65%, 0.30)`);
        glow.addColorStop(1, `hsla(${baseHue}, 95%, 65%, 0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(px, py, 105 * power, 0, Math.PI * 2);
        ctx.fill();
      } else if (cfg.effect === 'vortex') {
        this.seedAmbient(width, height, baseHue, 5);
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
        if (this.canTrigger(hand.gesture, cfg.cooldownMs, now)) {
          const tip = hand.landmarks[8];
          this.trail.push({
            x: toX(tip.x),
            y: toY(tip.y),
            life: 1,
            hue: (baseHue + ((now * 0.04) % 35)) % 360,
            widthScale: power,
          });
          if (this.trail.length > MAX_TRAIL) {
            this.trail.shift();
          }
        }
      } else if (cfg.effect === 'shockwave') {
        if (this.canTrigger(hand.gesture, cfg.cooldownMs, now)) {
          const idxTip = hand.landmarks[8];
          const midTip = hand.landmarks[12];
          const rx = (toX(idxTip.x) + toX(midTip.x)) / 2;
          const ry = (toY(idxTip.y) + toY(midTip.y)) / 2;
          if (this.shockwaves.length >= MAX_SHOCKWAVES) this.shockwaves.shift();
          this.shockwaves.push({
            x: rx,
            y: ry,
            radius: 14,
            maxRadius: Math.min(width, height) * 0.44 * Math.min(1.4, power),
            hue: (baseHue + ((now * 0.12) % 90)) % 360,
            alpha: 1,
            speed: 6.8 * (0.75 + 0.35 * power),
          });
          const sparks = Math.round(5 * power);
          for (let i = 0; i < sparks; i++) {
            this.spawnParticle(rx, ry, 2, 5 * power, (baseHue + i * 32) % 360);
          }
        }
      } else if (cfg.effect === 'fireworks') {
        if (this.canTrigger(hand.gesture, cfg.cooldownMs, now)) {
          const tip = hand.landmarks[4];
          const fx = toX(tip.x);
          const fy = toY(tip.y);
          const burstCount = Math.min(36, Math.round(20 * power));
          const burstHue = (baseHue + Math.random() * 50) % 360;
          for (let i = 0; i < burstCount; i++) {
            this.spawnParticle(
              fx,
              fy,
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
            x: fx,
            y: fy,
            radius: 8,
            maxRadius: 110 * power,
            hue: burstHue,
            alpha: 0.9,
            speed: 5.5,
          });
        }
      } else if (cfg.effect === 'aurora') {
        if (this.canTrigger(hand.gesture, cfg.cooldownMs, now)) {
          const thumbTip = hand.landmarks[4];
          const indexTip = hand.landmarks[8];
          const ax = (toX(thumbTip.x) + toX(indexTip.x)) / 2;
          const ay = (toY(thumbTip.y) + toY(indexTip.y)) / 2;
          if (this.auroras.length >= MAX_AURORA) this.auroras.shift();
          this.auroras.push({
            x: ax,
            y: ay,
            radius: 18,
            maxRadius: 155 * power,
            hue: (baseHue + Math.sin(now * 0.004) * 45 + 360) % 360,
            life: 1,
          });
          this.spawnParticle(ax, ay, 0.6, 2.2 * power, (baseHue + 30) % 360, 2.6, -0.02, 55);
        }
      }
    }

    // Additive pass without expensive shadowBlur calls inside loops
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Aurora burst orbs (layered soft radial gradients)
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

    // Particles (layered alpha core + halo, no shadowBlur)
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
      // Soft outer halo
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 2.1, 0, Math.PI * 2);
      ctx.fillStyle = `hsla(${p.hue}, 95%, 62%, ${p.alpha * 0.24})`;
      ctx.fill();
      // Bright inner core
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = `hsla(${p.hue}, 100%, 78%, ${p.alpha * 0.92})`;
      ctx.fill();
    }

    // Neon ribbon trail (layered outer glow + crisp core)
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
