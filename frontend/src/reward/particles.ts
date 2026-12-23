export type Shape = 'square' | 'streak' | 'coin' | 'ring';

export interface Particle {
  shape: Shape;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  /** Seconds until it appears, and how long it then lasts. */
  delay: number;
  life: number;
  gravity?: number;
  /** Fraction of speed lost each second. */
  drag?: number;
  /** Sideways sway, for ash and dust. */
  sway?: number;
  /** Stays put, fully drawn, until its delay is over. */
  waits?: boolean;
  /** Pixels of size gained each second, for things flying at the viewer. */
  grow?: number;
  /** Rings close in instead of spreading. */
  inward?: boolean;
  age?: number;
}

const TAU = Math.PI * 2;

export const random = (from: number, to: number) => from + Math.random() * (to - from);
export const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

export class Particles {
  #list: Particle[] = [];

  add(...particles: Particle[]): void {
    this.#list.push(...particles);
  }

  clear(): void {
    this.#list = [];
  }

  /** Moves everything on by dt seconds and draws it. */
  draw(g: CanvasRenderingContext2D, dt: number): void {
    const kept: Particle[] = [];
    for (const p of this.#list) {
      if (p.delay > 0) {
        p.delay -= dt;
        kept.push(p);
        if (p.waits) {
          g.globalAlpha = 1;
          g.fillStyle = p.color;
          g.fillRect(p.x, p.y, p.size + 0.5, p.size + 0.5);
        }
        continue;
      }
      const age = (p.age = (p.age ?? 0) + dt);
      if (age >= p.life) continue;
      const slow = p.drag ? Math.max(1 - p.drag * dt, 0) : 1;
      p.vx *= slow;
      p.vy = p.vy * slow + (p.gravity ?? 0) * dt;
      p.x += (p.vx + (p.sway ? Math.sin(age * 7 + p.y * 0.05) * p.sway : 0)) * dt;
      p.y += p.vy * dt;
      if (p.grow) p.size += p.grow * dt;
      kept.push(p);
      this.#paint(g, p, age / p.life);
    }
    this.#list = kept;
    g.globalAlpha = 1;
  }

  #paint(g: CanvasRenderingContext2D, p: Particle, t: number): void {
    g.globalAlpha = Math.min(1, (1 - t) * 1.8);
    g.fillStyle = g.strokeStyle = p.color;
    switch (p.shape) {
      case 'square':
        g.fillRect(p.x, p.y, p.size, p.size);
        break;
      case 'streak':
        g.lineWidth = p.size;
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
        g.stroke();
        break;
      case 'coin': {
        // A spinning disc is a circle that keeps getting narrower and wider.
        const turn = Math.cos((p.age ?? 0) * 11 + p.size);
        g.beginPath();
        g.ellipse(p.x, p.y, Math.max(Math.abs(turn) * p.size, 1), p.size, 0, 0, TAU);
        g.fill();
        if (Math.abs(turn) > 0.35) {
          g.fillStyle = '#ffffff8c';
          g.fillRect(p.x - p.size * 0.12, p.y - p.size * 0.5, p.size * 0.24, p.size);
        }
        break;
      }
      case 'ring': {
        const spread = p.inward ? (1 - t) ** 2 : 1 - (1 - t) ** 3;
        g.globalAlpha = p.inward ? Math.sin(t * Math.PI) * 0.8 : (1 - t) ** 1.5;
        g.lineWidth = p.inward ? 2 + t * 5 : 1 + (1 - t) * 13;
        g.beginPath();
        g.arc(p.x, p.y, p.size * spread, 0, TAU);
        g.stroke();
      }
    }
  }
}

/** Sparks thrown out in every direction from a point. */
export function burst(x: number, y: number, count: number, speed: number, colors: string[], delay = 0): Particle[] {
  return Array.from({ length: count }, () => {
    const angle = random(0, TAU);
    const v = speed * random(0.25, 1);
    return {
      shape: 'streak', color: pick(colors), x, y, delay, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v,
      size: random(1.5, 3.8), life: random(0.45, 1.15), drag: 1.7, gravity: 260,
    };
  });
}

/** Coins thrown upward that rain back down. */
export function fountain(x: number, y: number, count: number, power: number, colors: string[], delay = 0): Particle[] {
  return Array.from({ length: count }, () => ({
    shape: 'coin', color: pick(colors), x: x + random(-60, 60), y, delay: delay + random(0, 0.35),
    vx: random(-1, 1) * power * 0.75, vy: -power * random(0.45, 1.15), size: random(6, 12), life: random(1.4, 2.4), gravity: 1500,
  }));
}

export function ring(x: number, y: number, radius: number, color: string, delay = 0): Particle {
  return { shape: 'ring', color, x, y, vx: 0, vy: 0, size: radius, delay, life: 0.8 };
}
