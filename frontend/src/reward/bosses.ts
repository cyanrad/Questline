import type { BossName } from '../bosses/art.js';
import { burst, fountain, pick, random, ring, type Particle, type Particles } from './particles.js';

export interface Stage {
  g: CanvasRenderingContext2D;
  width: number;
  height: number;
  particles: Particles;
  color: (name: string) => string;
  shake: (strength: number) => void;
  flash: (strength: number, color?: string) => void;
}

interface Piece {
  /** Position within the art, 0 to 1. */
  u: number;
  v: number;
  x: number;
  y: number;
  color: string;
  eyes: boolean;
}

const STEP = 6;
const ARRIVE = 420;

/** Milliseconds into the fight when each boss breaks, and the blows that lead up to it. */
const FIGHTS: Record<BossName, { blows: number[]; breaks: number }> = {
  bomb: { blows: [520, 780, 1000, 1160, 1280], breaks: 1380 },
  brute: { blows: [560, 820, 1080], breaks: 1330 },
  demon: { blows: [760], breaks: 1180 },
  elder: { blows: [], breaks: 760 },
  king: { blows: [600, 900, 1180], breaks: 1420 },
};

/** Plays a boss arriving, being beaten and falling apart in its own way. */
export class BossFight {
  readonly boss: BossName;
  readonly image: HTMLImageElement;
  readonly stage: Stage;
  readonly #size: number;
  readonly #left: number;
  readonly #top: number;
  readonly #tone: string;
  readonly #cracks: { x: number; y: number }[][] = [];
  #blows = 0;
  #broken = false;

  constructor(boss: BossName, image: HTMLImageElement, stage: Stage) {
    this.boss = boss;
    this.image = image;
    this.stage = stage;
    this.#size = Math.min(stage.height * 0.74, stage.width * 0.7, 620);
    this.#left = (stage.width - this.#size) / 2;
    this.#top = stage.height * 0.44 - this.#size / 2;
    this.#tone = stage.color(`--boss-${boss}`);
  }

  draw(time: number): void {
    const fight = FIGHTS[this.boss];
    while (this.#blows < fight.blows.length && time >= fight.blows[this.#blows]) this.#hit(this.#blows++);
    if (!this.#broken && time >= fight.breaks) {
      this.#broken = true;
      this.#break();
    }
    if (!this.#broken) this.#paint(time, fight.blows);
  }

  #paint(time: number, blows: number[]): void {
    const { g } = this.stage;
    const arrive = 1 - (1 - Math.min(time / ARRIVE, 1)) ** 4;
    const sinceBlow = time - (blows[this.#blows - 1] ?? -1000);
    const recoil = Math.max(1 - sinceBlow / 170, 0);

    let scale = 0.78 + arrive * 0.22;
    let dx = 0;
    if (this.boss === 'bomb') scale *= 1 + recoil * 0.05 + this.#blows * 0.014;
    else if (this.boss === 'king') dx = Math.sin(time * 0.09) * recoil * 16;
    else scale *= 1 - recoil * 0.045;

    const size = this.#size * scale;
    const x = this.#left + (this.#size - size) / 2 + dx;
    const y = this.#top + (this.#size - size) / 2;

    if (this.boss === 'demon' && this.#blows) {
      this.#split(x, y, size, Math.min(sinceBlow / 420, 1));
      return;
    }
    g.globalAlpha = arrive;
    g.drawImage(this.image, x, y, size, size);
    // Adding the image to itself makes it glow white-hot.
    g.globalCompositeOperation = 'lighter';
    const heat = this.boss === 'bomb' ? recoil * 0.8 + this.#blows * 0.12 : recoil * 0.9;
    for (let left = heat; left > 0; left -= 1) {
      g.globalAlpha = Math.min(left, 1) * arrive;
      g.drawImage(this.image, x, y, size, size);
    }
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    this.#paintCracks(dx);
  }

  /** Two halves sliding apart along the cut. */
  #split(x: number, y: number, size: number, t: number): void {
    const { g } = this.stage;
    const slide = t * t * size * 0.09;
    const cut = { fromX: x - size * 0.5, fromY: y + size * 1.5, toX: x + size * 1.5, toY: y - size * 0.5 };
    for (const side of [-1, 1]) {
      g.save();
      g.beginPath();
      g.moveTo(cut.fromX, cut.fromY);
      g.lineTo(cut.toX, cut.toY);
      if (side < 0) g.lineTo(x - size, y - size);
      else g.lineTo(x + size * 2, y + size * 2);
      g.closePath();
      g.clip();
      g.drawImage(this.image, x + side * slide, y + side * slide, size, size);
      g.restore();
    }
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 1 - t * 0.6;
    g.strokeStyle = '#fff';
    g.shadowColor = this.#tone;
    g.shadowBlur = 34;
    g.lineWidth = 9 * (1 - t) + 2;
    g.beginPath();
    g.moveTo(x - size * 0.2, y + size * 1.2);
    g.lineTo(x + size * 1.2, y - size * 0.2);
    g.stroke();
    g.shadowBlur = 0;
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
  }

  #paintCracks(dx: number): void {
    const { g } = this.stage;
    g.lineJoin = 'round';
    for (const [color, width] of [[this.#tone, 7], ['#fff', 2.5]] as const) {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.beginPath();
      for (const line of this.#cracks) {
        line.forEach((p, i) => (i ? g.lineTo(p.x + dx, p.y) : g.moveTo(p.x + dx, p.y)));
      }
      g.stroke();
    }
  }

  #hit(index: number): void {
    const { stage } = this;
    const { particles } = stage;
    const cx = this.#left + this.#size / 2;
    const cy = this.#top + this.#size / 2;
    if (this.boss === 'bomb') {
      // The fuse spits as it runs out.
      const fuse = [this.#left + this.#size * 0.2, this.#top + this.#size * 0.2] as const;
      stage.shake(3 + index * 2);
      particles.add(...burst(...fuse, 14, 420, ['#fff', '#ffd27a', this.#tone]));
      return;
    }
    if (this.boss === 'demon') {
      stage.shake(16);
      stage.flash(0.55);
      for (let i = 0; i < 12; i++) {
        const t = Math.random();
        const [x, y] = [this.#left + this.#size * t, this.#top + this.#size * (1 - t)];
        particles.add(...burst(x, y, 7, 620, ['#fff', this.#tone, '#ff8a6b']));
      }
      return;
    }
    // Stone and gold crack where they are struck.
    const x = cx + random(-0.18, 0.18) * this.#size;
    const y = cy + random(-0.2, 0.2) * this.#size;
    for (let i = 0; i < 5; i++) {
      let angle = random(0, Math.PI * 2);
      const line = [{ x, y }];
      for (let j = 0; j < 5; j++) {
        angle += random(-0.6, 0.6);
        const reach = this.#size * random(0.03, 0.075);
        line.push({ x: line[j].x + Math.cos(angle) * reach, y: line[j].y + Math.sin(angle) * reach });
      }
      this.#cracks.push(line);
    }
    stage.shake(12 + index * 4);
    particles.add(ring(x, y, 170, '#fff'), ...burst(x, y, 34, 760, ['#fff', this.#tone]));
  }

  #break(): void {
    const { stage } = this;
    const { particles } = stage;
    const cx = this.#left + this.#size / 2;
    const cy = this.#top + this.#size / 2;
    const pieces = this.#pieces();
    const fall = (p: Piece, how: Partial<Particle>): Particle => ({
      shape: 'square', color: p.color, x: p.x, y: p.y, size: STEP, vx: 0, vy: 0, delay: 0, life: 1, ...how,
    });

    switch (this.boss) {
      case 'bomb':
        stage.shake(38);
        stage.flash(0.72, '#ffe2b0');
        for (const [i, color] of ['#fff', '#ffd27a', this.#tone, this.#tone].entries()) {
          particles.add(ring(cx, cy, 380 + i * 190, color, i * 0.07));
        }
        particles.add(...burst(cx, cy, 240, 1900, ['#fff', '#ffd27a', '#ff9a3c', this.#tone]));
        for (const p of pieces) {
          const angle = Math.atan2(p.y - cy, p.x - cx) + random(-0.3, 0.3);
          const v = random(300, 1500);
          particles.add(
            fall(p, {
              color: pick([p.color, p.color, '#ff9a3c', '#ffd27a']),
              life: random(0.4, 1.1), vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, drag: 1.4, gravity: 500,
            }),
          );
        }
        break;

      case 'brute': {
        stage.shake(30);
        stage.flash(0.4);
        particles.add(ring(cx, cy, 460, this.#tone), ...burst(cx, cy, 90, 1000, ['#fff', this.#tone]));
        // Pieces nearest the same seed fall together, as one slab.
        const slabs = Array.from({ length: 16 }, () => {
          const [u, v] = [Math.random(), Math.random()];
          return { u, v, vx: (u - 0.5) * 900 + random(-90, 90), vy: (v - 0.75) * 760 - random(0, 200) };
        });
        for (const p of pieces) {
          const far = (s: { u: number; v: number }) => Math.hypot(s.u - p.u, s.v - p.v);
          const slab = slabs.reduce((a, b) => (far(b) < far(a) ? b : a));
          particles.add(fall(p, { life: random(0.95, 1.2), vx: slab.vx, vy: slab.vy, gravity: 2100 }));
        }
        break;
      }

      case 'demon':
        stage.shake(10);
        for (const p of pieces) {
          const side = p.u + p.v < 1 ? -1 : 1;
          const slide = side * this.#size * 0.09;
          particles.add(
            fall(p, {
              x: p.x + slide, y: p.y + slide,
              color: Math.random() < 0.3 ? pick(['#ff8a3c', '#ffd27a', '#ff4a2c']) : p.color,
              waits: true, delay: (1 - p.v) * 0.3 + random(0, 0.25), life: random(0.4, 0.9),
              vx: random(-50, 50), vy: random(-420, -120), gravity: -420, sway: 130,
            }),
          );
        }
        break;

      case 'elder':
        // He doesn't die. He is worn away, eyes last.
        for (const p of pieces) {
          particles.add(
            fall(p, {
              waits: true, delay: p.eyes ? 1.05 : (1 - p.u) * 0.75 + random(0, 0.22), life: random(0.5, 1),
              vx: random(120, 480), vy: random(-150, 20), sway: 90, drag: 0.4,
            }),
          );
        }
        break;

      case 'king':
        // The throne goes first, from the floor up.
        stage.shake(34);
        stage.flash(0.6, '#ffe9ad');
        for (const p of pieces) {
          particles.add(
            fall(p, {
              color: Math.random() < 0.22 ? '#fff0c2' : p.color,
              waits: true, delay: (1 - p.v) * 0.42 + random(0, 0.08), life: random(0.7, 1.1),
              vx: random(-130, 130), vy: random(-160, 60), gravity: 1500,
            }),
          );
        }
        particles.add(
          ring(cx, cy, 520, '#ffe9ad'),
          ...fountain(cx, cy + this.#size * 0.3, 90, 1150, [this.#tone, '#ffe08a', '#c8912c']),
        );
    }
  }

  /** Cuts the art into small squares, each remembering its color. */
  #pieces(): Piece[] {
    const n = Math.floor(this.#size / STEP);
    const small = document.createElement('canvas');
    small.width = small.height = n;
    const g = small.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(this.image, 0, 0, n, n);
    const { data } = g.getImageData(0, 0, n, n);

    const pieces: (Piece & { light: number })[] = [];
    let brightest = 0;
    for (let i = 0; i < n * n; i++) {
      const [red, green, blue, alpha] = data.subarray(i * 4, i * 4 + 4);
      if (alpha < 128) continue;
      const [u, v] = [(i % n) / n, Math.floor(i / n) / n];
      const light = red + green + blue;
      brightest = Math.max(brightest, light);
      pieces.push({
        u, v, light, eyes: false,
        x: this.#left + u * this.#size,
        y: this.#top + v * this.#size,
        // Fewer distinct colors make for faster drawing.
        color: `rgb(${red & 248} ${green & 248} ${blue & 248})`,
      });
    }
    // Only the eyes use the lightest shade.
    for (const p of pieces) p.eyes = p.light > brightest * 0.85;
    return pieces;
  }
}
