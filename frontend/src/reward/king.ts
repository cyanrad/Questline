import { CROWN } from '../bosses/art.js';
import { STEP, cutPieces, type Stage } from './bosses.js';
import { burst, fountain, pick, random, ring } from './particles.js';

/** When each part of the fight begins, in milliseconds. */
const RISEN = 900;
const BLOWS = [1200, 1650];
const WRATH = 2050;
const SILENCE = 2900;
const BLADE = 3020;
const STRUCK = 3180;
const NEGATIVE = 3275;
const CRACKING = 3360;
const SHATTER = 3660;
const CROWN_LANDS = 4560;
const CROWN_BURSTS = 4880;

const GOLD = ['#fff0c2', '#ffe08a', '#e3b341', '#b98322'];

const clamp = (t: number) => Math.min(Math.max(t, 0), 1);
const between = (time: number, from: number, to: number) => clamp((time - from) / (to - from));
const easeOut = (t: number) => 1 - (1 - t) ** 3;

/**
 * The king will not leave his throne. He rises with it, shrugs off every blow, drags the whole
 * screen toward himself, and only falls when a blade of light comes down on him. His crown is the
 * last thing left.
 */
export class KingFight {
  readonly #image: HTMLImageElement;
  readonly #stage: Stage;
  readonly #size: number;
  readonly #x: number;
  readonly #y: number;
  readonly #floor: number;
  readonly #tone: string;
  readonly #crown = new Path2D(CROWN);
  readonly #dark: HTMLCanvasElement;
  readonly #pale: HTMLCanvasElement;
  readonly #cracks: { x: number; y: number }[][] = [];
  readonly #cues: [at: number, run: () => void][];
  #shield = -1000;

  /** The figure is the king without the splat behind him, for the frames that are pure shape. */
  constructor(image: HTMLImageElement, figure: HTMLImageElement, stage: Stage) {
    this.#image = image;
    this.#stage = stage;
    this.#size = Math.min(stage.height * 0.78, stage.width * 0.7, 660);
    this.#x = stage.width / 2;
    this.#y = stage.height * 0.46;
    this.#floor = Math.min(this.#y + this.#size * 0.36, stage.height * 0.86);
    this.#tone = stage.color('--boss-king');
    this.#dark = this.#silhouette(figure, '#0a0703');
    this.#pale = this.#silhouette(figure, '#fff3cf');
    this.#cues = [
      [RISEN, () => this.#land()],
      ...BLOWS.map((at, i): [number, () => void] => [at, () => this.#deflect(at, i)]),
      [WRATH, () => this.#gather()],
      [SILENCE, () => this.#stage.particles.clear()],
      [STRUCK, () => this.#pierce()],
      [SHATTER, () => this.#shatter()],
      [CROWN_LANDS, () => this.#ring()],
      [CROWN_BURSTS, () => this.#pay()],
    ];
  }

  draw(time: number): void {
    while (this.#cues.length && time >= this.#cues[0][0]) this.#cues.shift()![1]();
    const { g } = this.#stage;

    if (time < SILENCE) {
      this.#paintLight(time);
      this.#paintKing(time);
      this.#paintShield(time);
      if (time >= WRATH) this.#pull(time);
    } else if (time < BLADE) {
      // Everything stops. Only his eyes are left.
      this.#stage.zoom(1);
      this.#fill('#050403', 1);
      this.#paintEyes(1.22, 1);
    } else if (time < STRUCK) {
      this.#fill('#050403', 1);
      this.#paintEyes(1.22, 1);
      this.#paintBlade(between(time, BLADE, STRUCK) ** 3, '#fff3cf');
    } else if (time < NEGATIVE) {
      // Two frames of pure shape, like a panel in a comic.
      this.#fill('#e9c46f', 1);
      this.#stamp(this.#dark, 1.22);
      this.#paintBlade(1, '#0a0703');
    } else if (time < CRACKING) {
      this.#fill('#050403', 1);
      this.#stamp(this.#pale, 1.22);
      this.#paintBlade(1, '#fff3cf');
    } else if (time < SHATTER) {
      const t = between(time, CRACKING, SHATTER);
      const tremble = 1 + t * 7;
      g.save();
      g.translate(random(-tremble, tremble), random(-tremble, tremble));
      this.#stamp(this.#image, 1.22);
      this.#paintBlade(1, '#fff3cf');
      this.#paintCracks(t);
      g.restore();
      this.#stage.shake(6 + t * 14);
    } else if (time < CROWN_BURSTS) {
      this.#paintCrown(time);
    }
  }

  // Moments

  /** The throne locks into place. */
  #land(): void {
    const { particles, shake } = this.#stage;
    shake(20);
    particles.add(ring(this.#x, this.#floor, this.#size * 0.8, this.#tone));
    for (let i = 0; i < 70; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      particles.add({
        shape: 'square', color: pick(GOLD), x: this.#x + side * random(0.1, 0.4) * this.#size, y: this.#floor,
        vx: side * random(80, 520), vy: random(-240, -20), size: random(2, 5), delay: 0, life: random(0.4, 0.9), gravity: 620, drag: 1.2,
      });
    }
  }

  /** A blow lands on his shield and is thrown back at whoever sent it. */
  #deflect(at: number, index: number): void {
    this.#shield = at;
    const { particles, shake } = this.#stage;
    const from = index ? 1 : -1;
    const [x, y] = [this.#x + from * this.#size * 0.42, this.#y - this.#size * 0.12];
    shake(12 + index * 8);
    particles.add(ring(x, y, 190 + index * 90, '#fff'), ring(this.#x, this.#y, this.#size * 0.9, this.#tone, 0.05));
    for (const spark of burst(x, y, 60 + index * 50, 1100 + index * 400, ['#fff', ...GOLD])) {
      // Everything flies back out, none of it through him.
      spark.vx = Math.abs(spark.vx) * from;
      particles.add(spark);
    }
  }

  #gather(): void {
    const { particles } = this.#stage;
    for (let i = 0; i < 7; i++) {
      particles.add({ ...ring(this.#x, this.#y, this.#size * (1.1 + i * 0.12), i % 2 ? '#fff0c2' : this.#tone, i * 0.11), inward: true, life: 0.6 });
    }
  }

  #pierce(): void {
    this.#stage.shake(30);
    // Cracks run outward from where the blade went in.
    for (let i = 0; i < 17; i++) {
      let angle = (i / 17) * Math.PI * 2 + random(-0.15, 0.15);
      const line = [{ x: this.#x, y: this.#y }];
      for (let j = 0; j < 8; j++) {
        angle += random(-0.45, 0.45);
        const reach = this.#size * random(0.04, 0.085);
        line.push({ x: line[j].x + Math.cos(angle) * reach, y: line[j].y + Math.sin(angle) * reach });
      }
      this.#cracks.push(line);
    }
  }

  /** The throne breaks into slabs that fly past the viewer. */
  #shatter(): void {
    const { particles, shake, flash } = this.#stage;
    shake(48);
    flash(0.6, '#ffdf94');
    const size = this.#size * 1.22;
    const pieces = cutPieces(this.#image, this.#x - size / 2, this.#y - size / 2, size);
    const slabs = Array.from({ length: 26 }, () => {
      const [u, v] = [Math.random(), Math.random()];
      const angle = Math.atan2(v - 0.5, u - 0.5);
      const speed = random(500, 1500);
      return { u, v, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 160, grow: random(4, 26) };
    });
    for (const p of pieces) {
      const far = (s: { u: number; v: number }) => Math.hypot(s.u - p.u, s.v - p.v);
      const slab = slabs.reduce((a, b) => (far(b) < far(a) ? b : a));
      // Pieces of a slab also drift apart from its middle, which makes it swell as it nears.
      const spread = slab.grow * 5;
      particles.add({
        shape: 'square', color: Math.random() < 0.12 ? '#fff0c2' : p.color, x: p.x, y: p.y, size: STEP + 1,
        vx: slab.vx + (p.u - slab.u) * size * spread * 0.05, vy: slab.vy + (p.v - slab.v) * size * spread * 0.05,
        grow: slab.grow * 1.7, delay: 0, life: random(0.6, 1), gravity: 900,
      });
    }
    for (let i = 0; i < 5; i++) particles.add(ring(this.#x, this.#y, 360 + i * 210, i % 2 ? '#fff' : this.#tone, i * 0.06));
    particles.add(...burst(this.#x, this.#y, 280, 2300, ['#fff', ...GOLD]), ...fountain(this.#x, this.#y, 130, 1500, GOLD));
  }

  #ring(): void {
    const { particles, shake } = this.#stage;
    shake(17);
    for (let i = 0; i < 3; i++) particles.add(ring(this.#x, this.#floor, 170 + i * 130, i % 2 ? '#fff' : this.#tone, i * 0.07));
    particles.add(...burst(this.#x, this.#floor, 50, 700, ['#fff', ...GOLD]));
  }

  /** The crown gives up what it was keeping. */
  #pay(): void {
    const { particles, shake, flash } = this.#stage;
    shake(12);
    flash(0.28, '#ffe9ad');
    particles.add(...fountain(this.#x, this.#floor, 160, 1450, GOLD), ...burst(this.#x, this.#floor, 120, 1300, ['#fff', ...GOLD]));
  }

  // Pictures

  #fill(color: string, alpha: number): void {
    const { g, width, height } = this.#stage;
    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.fillRect(-80, -80, width + 160, height + 160);
    g.globalAlpha = 1;
  }

  #stamp(image: CanvasImageSource, scale: number, dy = 0): void {
    const size = this.#size * scale;
    this.#stage.g.drawImage(image, this.#x - size / 2, this.#y - size / 2 + dy, size, size);
  }

  #silhouette(figure: HTMLImageElement, color: string): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 900;
    const g = canvas.getContext('2d')!;
    g.drawImage(figure, 0, 0, 900, 900);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color;
    g.fillRect(0, 0, 900, 900);
    return canvas;
  }

  /** How large he has grown. Every blow only makes him bigger. */
  #scale(time: number): number {
    const blows = BLOWS.reduce((sum, at) => sum + easeOut(between(time, at, at + 260)) * 0.045, 0);
    return 1 + blows + between(time, WRATH, SILENCE) ** 2 * 0.13;
  }

  /** A shaft of light from above, as if the room had been waiting for him. */
  #paintLight(time: number): void {
    const { g, height } = this.#stage;
    const strength = easeOut(between(time, 150, RISEN)) * (0.2 + between(time, WRATH, SILENCE) * 0.35);
    const [top, bottom] = [this.#size * 0.16, this.#size * 0.62];
    const shaft = g.createLinearGradient(0, 0, 0, this.#floor);
    shaft.addColorStop(0, '#ffe9ad');
    shaft.addColorStop(1, 'transparent');
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = strength;
    g.fillStyle = shaft;
    g.beginPath();
    g.moveTo(this.#x - top, -40);
    g.lineTo(this.#x + top, -40);
    g.lineTo(this.#x + bottom, height);
    g.lineTo(this.#x - bottom, height);
    g.fill();
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
  }

  #paintKing(time: number): void {
    const { g, height, shake } = this.#stage;
    const rise = easeOut(between(time, 0, RISEN));
    if (time < RISEN) shake(5);
    const dy = (1 - rise) * height * 0.95;
    const scale = this.#scale(time);
    this.#stamp(this.#image, scale, dy);

    const wrath = between(time, WRATH, SILENCE);
    const heat = Math.max(1 - (time - this.#shield) / 260, 0) * 0.6 + wrath * 1.1;
    g.globalCompositeOperation = 'lighter';
    for (let left = heat; left > 0; left -= 1) {
      g.globalAlpha = Math.min(left, 1);
      this.#stamp(this.#image, scale, dy);
    }
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    if (time > RISEN) this.#paintEyes(scale, 0.55 + wrath * 0.45);
  }

  #paintEyes(scale: number, strength: number): void {
    const { g } = this.#stage;
    // Where the eyes sit in the drawing, as a fraction of its size from the middle.
    const [dx, dy] = [0.034, -0.197];
    const size = this.#size * scale;
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = strength;
    g.shadowColor = '#ffcf5a';
    g.shadowBlur = 30 * strength;
    g.fillStyle = '#fff6da';
    for (const side of [-1, 1]) {
      const [x, y] = [this.#x + side * dx * size, this.#y + dy * size];
      g.beginPath();
      g.moveTo(x + side * size * 0.021, y - size * 0.009);
      g.lineTo(x - side * size * 0.018, y + size * 0.007);
      g.lineTo(x + side * size * 0.008, y + size * 0.011);
      g.fill();
    }
    g.restore();
  }

  #paintShield(time: number): void {
    const t = (time - this.#shield) / 420;
    if (t < 0 || t > 1) return;
    const { g } = this.#stage;
    const radius = this.#size * (0.56 + easeOut(t) * 0.05);
    const dome = g.createRadialGradient(this.#x, this.#y, radius * 0.6, this.#x, this.#y, radius);
    dome.addColorStop(0, 'transparent');
    dome.addColorStop(0.86, '#e3b34166');
    dome.addColorStop(1, '#fff3cf');
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = (1 - t) ** 1.4;
    g.fillStyle = dome;
    g.beginPath();
    g.arc(this.#x, this.#y, radius, 0, Math.PI * 2);
    g.fill();
    // Facets, so it reads as something solid.
    g.strokeStyle = '#ffe9ad';
    g.lineWidth = 2;
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const [a, b] = [(i / 6) * Math.PI * 2, ((i + 2) / 6) * Math.PI * 2];
      g.moveTo(this.#x + Math.cos(a) * radius, this.#y + Math.sin(a) * radius);
      g.lineTo(this.#x + Math.cos(b) * radius, this.#y + Math.sin(b) * radius);
    }
    g.stroke();
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
  }

  /** He drags everything on the screen toward the throne. */
  #pull(time: number): void {
    const { width, height, particles, shake, zoom } = this.#stage;
    const t = between(time, WRATH, SILENCE);
    shake(3 + t * 15);
    zoom(1 - t * t * 0.1);
    for (let i = 0; i < 9; i++) {
      const angle = random(0, Math.PI * 2);
      const far = random(0.5, 0.95) * Math.max(width, height) * 0.75;
      const life = random(0.28, 0.44);
      particles.add({
        shape: 'streak', color: pick(['#fff', ...GOLD]), delay: 0, life, size: random(1.5, 4),
        x: this.#x + Math.cos(angle) * far, y: this.#y + Math.sin(angle) * far,
        vx: (-Math.cos(angle) * far * 0.85) / life, vy: (-Math.sin(angle) * far * 0.85) / life,
      });
    }
  }

  /** A blade as tall as the screen. Down is 0 when it is out of sight above, 1 when it has gone through him. */
  #paintBlade(down: number, color: string): void {
    const { g, height } = this.#stage;
    const half = this.#size * 0.052;
    const tip = -60 + (this.#y + this.#size * 0.34 + 60) * down;
    const top = tip - height * 1.25;
    g.save();
    g.fillStyle = color;
    g.shadowColor = '#ffd66b';
    g.shadowBlur = 46;
    g.beginPath();
    g.moveTo(this.#x, tip);
    g.lineTo(this.#x + half, tip - half * 3.4);
    g.lineTo(this.#x + half * 0.8, top);
    g.lineTo(this.#x - half * 0.8, top);
    g.lineTo(this.#x - half, tip - half * 3.4);
    g.fill();
    // The ridge down its middle.
    g.shadowBlur = 0;
    g.globalAlpha = 0.35;
    g.fillStyle = '#a8761c';
    g.fillRect(this.#x - half * 0.1, top, half * 0.2, tip - top - half * 2.6);
    g.restore();
  }

  #paintCracks(t: number): void {
    const { g } = this.#stage;
    g.save();
    g.lineJoin = 'round';
    g.shadowColor = '#ffcf5a';
    g.shadowBlur = 18;
    for (const [color, width] of [['#e3b341', 9], ['#fffaf0', 3.5]] as const) {
      g.strokeStyle = color;
      g.lineWidth = width * (0.5 + t * 0.8);
      g.beginPath();
      for (const line of this.#cracks) {
        const shown = Math.ceil(easeOut(t) * line.length);
        line.slice(0, shown).forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      }
      g.stroke();
    }
    g.restore();
  }

  /** The crown tumbles up out of the wreck, hangs for a moment, and comes down. */
  #paintCrown(time: number): void {
    const { g } = this.#stage;
    const from = this.#y - this.#size * 0.3;
    const peak = from - this.#size * 0.16;
    const size = this.#size * 0.27;
    const rest = this.#floor - size * 0.36;

    const up = between(time, SHATTER, SHATTER + 380);
    const down = between(time, SHATTER + 520, CROWN_LANDS);
    const y = down ? peak + (rest - peak) * down ** 2 : from + (peak - from) * easeOut(up);
    const settled = between(time, CROWN_LANDS, CROWN_BURSTS);
    // It spins in the air, then rocks to a stop on the floor.
    const turn = settled ? 1 : Math.cos((time - SHATTER) * 0.0095);
    const lean = settled ? Math.sin(settled * 15) * (1 - settled) * 0.24 : 0;

    g.save();
    g.translate(this.#x, y);
    g.rotate(lean);
    g.scale((size / 512) * (Math.abs(turn) < 0.08 ? 0.08 : turn), size / 512);
    g.translate(-256, -256);
    const metal = g.createLinearGradient(0, 60, 0, 460);
    metal.addColorStop(0, '#fff6da');
    metal.addColorStop(0.45, '#f2c654');
    metal.addColorStop(1, '#9c6c17');
    g.shadowColor = '#ffcf5a';
    g.shadowBlur = 34 + settled * 60;
    g.fillStyle = metal;
    g.fill(this.#crown);
    // It brightens until it can't hold together.
    g.shadowBlur = 0;
    g.globalAlpha = settled ** 2;
    g.fillStyle = '#fff';
    g.fill(this.#crown);
    g.restore();
  }
}
