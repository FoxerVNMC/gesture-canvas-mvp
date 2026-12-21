import { getPalmCenter, type HandDetection } from './handTracker';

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
}

interface TrailPoint {
  x: number;
  y: number;
  life: number;
  hue: number;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  hue: number;
  alpha: number;
}

const MAX_PARTICLES = 320;
const MAX_TRAIL = 64;

export class EffectsEngine {
  private particles: Particle[] = [];
  private trail: TrailPoint[] = [];
  private shockwaves: Shockwave[] = [];
  private lastRippleTime = 0;
  private hueClock = 190;

  clear(): void {
    this.particles = [];
    this.trail = [];
    this.shockwaves = [];
  }

  private spawnParticle(x: number, y: number, speedMin: number, speedMax: number, hue: number): void {
    if (this.particles.length >= MAX_PARTICLES) {
      this.particles.shift();
    }
    const angle = Math.random() * Math.PI * 2;
    const speed = speedMin + Math.random() * (speedMax - speedMin);
    const maxLife = 45 + Math.random() * 55;
    this.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: 2.2 + Math.random() * 4.2,
      alpha: 1,
      hue,
      life: maxLife,
      maxLife,
    });
  }

  private seedAmbient(width: number, height: number): void {
    if (this.particles.length < 70) {
      for (let i = 0; i < 6; i++) {
        this.spawnParticle(
          Math.random() * width,
          Math.random() * height,
          0.3,
          1.2,
          (this.hueClock + Math.random() * 90) % 360,
        );
      }
    }
  }

  updateAndRender(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    hands: HandDetection[],
    now: number,
    mirrored = true,
  ): void {
    this.hueClock = (this.hueClock + 0.8) % 360;
    const toX = (nx: number) => (mirrored ? (1 - nx) * width : nx * width);
    const toY = (ny: number) => ny * height;

    // Trigger gesture effects
    for (const hand of hands) {
      const palm = getPalmCenter(hand.landmarks);
      const px = toX(palm.x);
      const py = toY(palm.y);

      if (hand.gesture === 'open_palm') {
        for (let i = 0; i < 7; i++) {
          this.spawnParticle(px, py, 2.2, 6.2, (this.hueClock + Math.random() * 60) % 360);
        }
        const glow = ctx.createRadialGradient(px, py, 6, px, py, 110);
        glow.addColorStop(0, 'rgba(56, 189, 248, 0.35)');
        glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(px, py, 110, 0, Math.PI * 2);
        ctx.fill();
      } else if (hand.gesture === 'fist') {
        this.seedAmbient(width, height);
        for (const p of this.particles) {
          const dx = px - p.x;
          const dy = py - p.y;
          const d = Math.hypot(dx, dy) + 1;
          const pull = Math.min(2.6, 160 / d);
          p.vx += (dx / d) * pull * 0.45;
          p.vy += (dy / d) * pull * 0.45;
          p.vx *= 0.94;
          p.vy *= 0.94;
          // Refresh life while being pulled in so particles stay visible
          if (p.life < 20) p.life = 20;
        }
        // Core energy vortex ring
        const glow = ctx.createRadialGradient(px, py, 4, px, py, 95);
        glow.addColorStop(0, 'rgba(251, 146, 60, 0.55)');
        glow.addColorStop(0.45, 'rgba(244, 63, 94, 0.25)');
        glow.addColorStop(1, 'rgba(244, 63, 94, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(px, py, 95, 0, Math.PI * 2);
        ctx.fill();
      } else if (hand.gesture === 'pointing_up') {
        const tip = hand.landmarks[8];
        this.trail.push({
          x: toX(tip.x),
          y: toY(tip.y),
          life: 1,
          hue: this.hueClock,
        });
        if (this.trail.length > MAX_TRAIL) {
          this.trail.shift();
        }
      } else if (hand.gesture === 'victory') {
        if (now - this.lastRippleTime > 220) {
          this.lastRippleTime = now;
          const idxTip = hand.landmarks[8];
          const midTip = hand.landmarks[12];
          const rx = (toX(idxTip.x) + toX(midTip.x)) / 2;
          const ry = (toY(idxTip.y) + toY(midTip.y)) / 2;
          const baseHue = (now * 0.18) % 360;
          this.shockwaves.push({
            x: rx,
            y: ry,
            radius: 14,
            maxRadius: Math.min(width, height) * 0.45,
            hue: baseHue,
            alpha: 1,
          });
          for (let i = 0; i < 6; i++) {
            this.spawnParticle(rx, ry, 2, 5, (baseHue + i * 35) % 360);
          }
        }
      }
    }

    // Draw particles with additive glow
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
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

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.5 + 0.5 * p.alpha), 0, Math.PI * 2);
      ctx.fillStyle = `hsla(${p.hue}, 95%, 65%, ${p.alpha * 0.9})`;
      ctx.fill();
    }

    // Draw neon ribbon trail (Pointing Up)
    for (let i = this.trail.length - 1; i >= 0; i--) {
      this.trail[i].life -= 0.024;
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
        // Skip large jumps when hand teleports between frames
        if (Math.hypot(curr.x - prev.x, curr.y - prev.y) > 140) continue;

        const w = 14 * curr.life;
        ctx.strokeStyle = `hsla(${curr.hue}, 100%, 62%, ${curr.life * 0.55})`;
        ctx.lineWidth = w * 1.9;
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(curr.x, curr.y);
        ctx.stroke();

        ctx.strokeStyle = `hsla(${(curr.hue + 25) % 360}, 100%, 85%, ${curr.life})`;
        ctx.lineWidth = Math.max(1.5, w * 0.45);
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(curr.x, curr.y);
        ctx.stroke();
      }
    }

    // Draw colorful shockwave ripples (Victory)
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.radius += 7.5;
      s.alpha = Math.max(0, 1 - s.radius / s.maxRadius);

      if (s.alpha <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }

      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.strokeStyle = `hsla(${s.hue}, 95%, 65%, ${s.alpha})`;
      ctx.lineWidth = 4 + 6 * s.alpha;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(s.x, s.y, Math.max(1, s.radius - 12), 0, Math.PI * 2);
      ctx.strokeStyle = `hsla(${(s.hue + 55) % 360}, 95%, 72%, ${s.alpha * 0.65})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.restore();
  }
}
