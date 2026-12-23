import { CROWN } from '../bosses/art.js';
import { bossSize, type Stage } from './bosses.js';
import { burst, fountain, pick, random, ring } from './particles.js';
import { tremble } from './shake.js';
import { paint, shatter } from './sprites.js';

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

/** How large he is by the time he falls. */
export const GROWN = 1.22;
/** Room around a picture for its glow. */
const GLOW = 100;
/** Where his eyes sit in the drawing, as a fraction of its size from the middle. */
const EYES = { x: 0.034, y: -0.197 };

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
  readonly #image: HTMLCanvasElement;
  readonly #stage: Stage;
  readonly #size: number;
  readonly #x: number;
  readonly #y: number;
  readonly #floor: number;
  readonly #tone: string;
  readonly #dark: HTMLCanvasElement;
  readonly #pale: HTMLCanvasElement;
  // Everything with a glow is painted once, because blurring is the slowest thing a canvas does.
  readonly #eyes: HTMLCanvasElement;
  readonly #dome: HTMLCanvasElement;
  readonly #blade: { light: HTMLCanvasElement; dark: HTMLCanvasElement; width: number; height: number };
  readonly #crown: { metal: HTMLCanvasElement; halo: HTMLCanvasElement; white: HTMLCanvasElement };
  readonly #cracks: { x: number; y: number }[][] = [];
  readonly #cues: [at: number, run: () => void][];
  #shield = -1000;

  /** The figure is the king without the splat behind him, for the frames that are pure shape. */
  constructor(image: HTMLCanvasElement, figure: HTMLCanvasElement, stage: Stage) {
    this.#image = image;
    this.#stage = stage;
    this.#size = bossSize('king', stage);
    this.#x = stage.width / 2;
    this.#y = stage.height * 0.46;
    this.#floor = Math.min(this.#y + this.#size * 0.36, stage.height * 0.86);
    this.#tone = stage.color('--boss-king');
    this.#dark = this.#silhouette(figure, '#0a0703');
    this.#pale = this.#silhouette(figure, '#fff3cf');
    this.#eyes = this.#makeEyes();
    this.#dome = this.#makeDome();
    const [width, height] = [this.#size * 0.104 + GLOW * 2, stage.height * 1.25 + GLOW];
    this.#blade = { light: this.#makeBlade('#fff3cf', width, height), dark: this.#makeBlade('#0a0703', width, height), width, height };
    this.#crown = { metal: this.#makeCrown(34), halo: this.#makeCrown(94), white: this.#makeCrown(0, '#fff') };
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
      this.#paintEyes(GROWN, 1);
    } else if (time < STRUCK) {
      this.#fill('#050403', 1);
      this.#paintEyes(GROWN, 1);
      this.#paintBlade(between(time, BLADE, STRUCK) ** 3, this.#blade.light);
    } else if (time < NEGATIVE) {
      // Two frames of pure shape, like a panel in a comic.
      this.#fill('#e9c46f', 1);
      this.#stamp(this.#dark, GROWN);
      this.#paintBlade(1, this.#blade.dark);
    } else if (time < CRACKING) {
      this.#fill('#050403', 1);
      this.#stamp(this.#pale, GROWN);
      this.#paintBlade(1, this.#blade.light);
    } else if (time < SHATTER) {
      const t = between(time, CRACKING, SHATTER);
      const strength = 1 + t * 7;
      g.save();
      g.translate(tremble(time, 1) * strength, tremble(time, 2) * strength);
      this.#stamp(this.#image, GROWN);
      this.#paintBlade(1, this.#blade.light);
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
    const size = this.#size * GROWN;
    for (const shard of shatter(this.#image, size, 30)) {
      const angle = Math.atan2(shard.v - 0.5, shard.u - 0.5) + random(-0.15, 0.15);
      const speed = random(500, 1500);
      particles.add({
        shape: 'shard', color: '', picture: shard.picture, size: shard.size,
        x: this.#x + (shard.u - 0.5) * size, y: this.#y + (shard.v - 0.5) * size,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 160,
        // Growing is what makes them seem to fly past.
        grow: shard.size * random(0.5, 2.6), spin: random(-3, 3), delay: 0, life: random(0.7, 1.1), gravity: 900,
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

  #silhouette(figure: HTMLCanvasElement, color: string): HTMLCanvasElement {
    const size = this.#size * GROWN;
    return paint(size, size, (g) => {
      g.drawImage(figure, 0, 0, size, size);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = color;
      g.fillRect(0, 0, size, size);
    });
  }

  #makeEyes(): HTMLCanvasElement {
    const size = this.#size * GROWN;
    const [width, height] = [size * 0.16 + GLOW * 2, size * 0.04 + GLOW * 2];
    return paint(width, height, (g) => {
      g.translate(width / 2, height / 2);
      g.shadowColor = '#ffcf5a';
      g.shadowBlur = 30 * window.devicePixelRatio;
      g.fillStyle = '#fff6da';
      for (const side of [-1, 1]) {
        const x = side * EYES.x * size;
        g.beginPath();
        g.moveTo(x + side * size * 0.021, -size * 0.009);
        g.lineTo(x - side * size * 0.018, size * 0.007);
        g.lineTo(x + side * size * 0.008, size * 0.011);
        g.fill();
      }
    });
  }

  #makeDome(): HTMLCanvasElement {
    const radius = this.#size * 0.61;
    return paint(radius * 2, radius * 2, (g) => {
      g.translate(radius, radius);
      const dome = g.createRadialGradient(0, 0, radius * 0.6, 0, 0, radius);
      dome.addColorStop(0, 'transparent');
      dome.addColorStop(0.86, '#e3b34166');
      dome.addColorStop(1, '#fff3cf');
      g.fillStyle = dome;
      g.beginPath();
      g.arc(0, 0, radius, 0, Math.PI * 2);
      g.fill();
      // Facets, so it reads as something solid.
      g.strokeStyle = '#ffe9ad';
      g.lineWidth = 2;
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const [a, b] = [(i / 6) * Math.PI * 2, ((i + 2) / 6) * Math.PI * 2];
        g.moveTo(Math.cos(a) * radius, Math.sin(a) * radius);
        g.lineTo(Math.cos(b) * radius, Math.sin(b) * radius);
      }
      g.stroke();
    });
  }

  /** A blade taller than the screen, its tip at the bottom of the picture. */
  #makeBlade(color: string, width: number, height: number): HTMLCanvasElement {
    const half = this.#size * 0.052;
    return paint(width, height, (g) => {
      const [x, tip] = [width / 2, height - GLOW];
      g.fillStyle = color;
      g.shadowColor = '#ffd66b';
      g.shadowBlur = 46 * window.devicePixelRatio;
      g.beginPath();
      g.moveTo(x, tip);
      g.lineTo(x + half, tip - half * 3.4);
      g.lineTo(x + half * 0.8, -GLOW);
      g.lineTo(x - half * 0.8, -GLOW);
      g.lineTo(x - half, tip - half * 3.4);
      g.fill();
      // The ridge down its middle.
      g.shadowColor = 'transparent';
      g.globalAlpha = 0.35;
      g.fillStyle = '#a8761c';
      g.fillRect(x - half * 0.1, 0, half * 0.2, tip - half * 2.6);
    });
  }

  #makeCrown(blur: number, color?: string): HTMLCanvasElement {
    const size = this.#size * 0.27;
    return paint(size + GLOW * 2, size + GLOW * 2, (g) => {
      g.translate(GLOW, GLOW);
      g.scale(size / 512, size / 512);
      const metal = g.createLinearGradient(0, 60, 0, 460);
      metal.addColorStop(0, '#fff6da');
      metal.addColorStop(0.45, '#f2c654');
      metal.addColorStop(1, '#9c6c17');
      g.shadowColor = '#ffcf5a';
      g.shadowBlur = blur * window.devicePixelRatio;
      g.fillStyle = color ?? metal;
      g.fill(new Path2D(CROWN));
    });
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
    const size = this.#size * GROWN;
    const shrink = scale / GROWN;
    const [width, height] = [(size * 0.16 + GLOW * 2) * shrink, (size * 0.04 + GLOW * 2) * shrink];
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = strength;
    g.drawImage(this.#eyes, this.#x - width / 2, this.#y + EYES.y * this.#size * scale - height / 2, width, height);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
  }

  #paintShield(time: number): void {
    const t = (time - this.#shield) / 420;
    if (t < 0 || t > 1) return;
    const { g } = this.#stage;
    const radius = this.#size * (0.56 + easeOut(t) * 0.05);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = (1 - t) ** 1.4;
    g.drawImage(this.#dome, this.#x - radius, this.#y - radius, radius * 2, radius * 2);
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

  /** Down is 0 when the blade is out of sight above, 1 when it has gone through him. */
  #paintBlade(down: number, blade: HTMLCanvasElement): void {
    const { width, height } = this.#blade;
    const tip = -60 + (this.#y + this.#size * 0.34 + 60) * down;
    this.#stage.g.drawImage(blade, this.#x - width / 2, tip - height + GLOW, width, height);
  }

  #paintCracks(t: number): void {
    const { g } = this.#stage;
    g.save();
    g.lineJoin = 'round';
    // Wide, faint lines under bright ones pass for a glow.
    for (const [color, width] of [['#ffcf5a1f', 34], ['#ffcf5a33', 20], ['#e3b341', 9], ['#fffaf0', 3.5]] as const) {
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
    g.scale(Math.abs(turn) < 0.08 ? 0.08 : turn, 1);
    const show = (picture: HTMLCanvasElement, alpha: number) => {
      g.globalAlpha = alpha;
      g.drawImage(picture, -size / 2 - GLOW, -size / 2 - GLOW, size + GLOW * 2, size + GLOW * 2);
    };
    show(this.#crown.metal, 1);
    // It brightens until it can't hold together.
    if (settled) {
      show(this.#crown.halo, settled);
      show(this.#crown.white, settled ** 2);
    }
    g.restore();
  }
}
