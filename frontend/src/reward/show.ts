import type { BossName } from '../bosses/art.js';
import { bossImage } from '../bosses/image.js';
import { PIXEL_ROWS, layoutPixels } from '../lib/pixels.js';
import { BossFight, bossSize, type Stage } from './bosses.js';
import { GROWN, KingFight } from './king.js';
import { Particles, burst, fountain, random, ring } from './particles.js';
import { bitmap, paint } from './sprites.js';
import { Shaker, tremble } from './shake.js';
import { FLY, LIGHT, STAGGER, TIERS, timing } from './tiers.js';

export interface Show {
  kind: 'coin' | 'gem';
  amount: number;
  tier: number;
  importance: number;
  impedance: number;
  boss: BossName | null;
  /** Elements that pearls fly out of, with how many each gives. */
  pearls: { element: Element; count: number }[];
  /** Covers the window with one color. It is an element of its own, which costs far less than filling a canvas. */
  flash: (color: string, strength: number) => void;
  /** Moves the app underneath, for impacts. */
  shake: (x: number, y: number, zoom?: number) => void;
  /** Everything is prepared and the show begins. */
  onstart: () => void;
  /** The first of the reward has reached the balance. */
  onland: () => void;
  onend: () => void;
}

interface Sprite {
  glow: HTMLCanvasElement;
  body: HTMLCanvasElement;
}

interface Flyer {
  x: number;
  y: number;
  to: { x: number; y: number };
  sprite: Sprite;
  radius: number;
  lit: number;
  leave: number;
  bend: number;
  /** Position across the number, 0 to 1, for the shine that runs over it. Pearls have none. */
  across: number | null;
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const clamp = (t: number) => Math.min(Math.max(t, 0), 1);

/** The longest a reward waits for the app to settle, in milliseconds. */
const PATIENCE = 700;

/** Half the angle a beam is drawn at, before it is stretched. */
const BEAM = 0.14;

/** Plays a reward on a full-window canvas. Returns a function that stops it. */
export function play(canvas: HTMLCanvasElement, show: Show): () => void {
  const { innerWidth: width, innerHeight: height, devicePixelRatio: ratio } = window;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  const g = canvas.getContext('2d')!;

  const style = getComputedStyle(canvas);
  const color = (name: string) => style.getPropertyValue(name).trim();
  const tier = TIERS[show.tier - 1];
  const at = timing(show.tier, show.impedance, show.boss);
  const main = color(`--${show.kind}`);
  const center = { x: width / 2, y: height * 0.42 };

  // Impedance heats the sparks from blue to red. Importance whitens the rings and beams.
  const heat = Array.from({ length: show.impedance }, (_, i) => color(`--impedance-${i + 1}`));
  const white = color(`--importance-${show.importance}`);

  const particles = new Particles();
  const shaker = new Shaker();
  let flash = 0;
  let zoom = 1;
  let flashColor = '#fff';
  const stage: Stage = {
    g, width, height, particles, color,
    shake: (strength) => {
      shaker.kick(strength);
    },
    flash: (strength, tint = '#fff') => {
      flash = Math.max(flash, strength);
      flashColor = tint;
    },
    zoom: (to) => {
      zoom = to;
    },
  };

  let ready = true;
  let fight: { draw: (time: number) => void } | null = null;
  if (show.boss) {
    const { boss } = show;
    ready = false;
    void (async () => {
      const size = bossSize(boss, stage) * (boss === 'king' ? GROWN : 1.08);
      const image = await bitmap(bossImage(boss, true, canvas), size);
      if (boss === 'king') fight = new KingFight(image, await bitmap(bossImage(boss, false, canvas), size), stage);
      else fight = new BossFight(boss, image, stage);
      ready = true;
    })();
  }

  const flyers = [...numberFlyers(), ...show.pearls.flatMap(({ element, count }) => pearlFlyers(element, count))];
  const firstLanding = Math.min(...flyers.map((f) => f.leave)) + FLY;
  const end = Math.max(at.end, ...flyers.map((f) => f.leave + FLY));

  /** Shakes that belong to fireworks still to come. */
  let thuds: number[] = [];
  let bolts: { points: [number, number][]; from: number; until: number }[] = [];
  const beam = tier.rays ? makeBeam() : null;
  let struck = false;
  let landed = false;
  const asked = performance.now();
  let start = asked;
  let last = asked;

  // The popup before this is still closing and the board is moving a card. Starting in the middle of
  // that would drop the first frames, so wait for the app to keep up again, but never for long.
  let calm = 0;
  let frame = requestAnimationFrame(function wait(now) {
    calm = now - last < 24 ? calm + 1 : 0;
    last = now;
    if ((ready && calm >= 3) || now - asked > PATIENCE) {
      start = now;
      show.onstart();
      frame = requestAnimationFrame(draw);
    } else {
      frame = requestAnimationFrame(wait);
    }
  });

  function draw(now: number): void {
    const t = Math.max(now - start, 0);
    // A stalled frame shouldn't make everything jump.
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;

    if (thuds.some((at) => t >= at)) {
      thuds = thuds.filter((at) => t < at);
      stage.shake(7);
    }
    const [sx, sy] = shaker.step(dt);
    show.shake(sx * 0.6, sy * 0.6, zoom);

    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, width, height);
    g.translate(sx, sy);

    if (t >= at.impact && !struck) {
      struck = true;
      impact(t);
    }
    if (struck && tier.rays) drawRays(t);
    if (t < at.number) fight?.draw(t);
    particles.draw(g, dt);
    drawBolts(t);
    drawFlyers(t);

    if (flash > 0.01) flash *= Math.exp(-dt * 6);
    else flash = 0;
    show.flash(flashColor, flash);

    if (!landed && t >= firstLanding) {
      landed = true;
      show.onland();
    }
    if (t < end) {
      frame = requestAnimationFrame(draw);
    } else {
      show.shake(0, 0);
      show.flash(flashColor, 0);
      show.onend();
    }
  }

  return () => {
    cancelAnimationFrame(frame);
    show.shake(0, 0);
  };

  function numberFlyers(): Flyer[] {
    const { pixels, columns } = layoutPixels(`+${show.amount}`);
    const pitch = Math.floor(Math.min(tier.pitch, (width * 0.8) / columns));
    const left = center.x - (columns * pitch) / 2;
    const top = center.y - (PIXEL_ROWS * pitch) / 2;
    const sprite = makeSprite(main, 'square');
    const to = counterCenter(show.kind);
    return pixels.map((p) => {
      const across = p.x / columns;
      return {
        x: left + (p.x + 0.5) * pitch,
        y: top + (p.y + 0.5) * pitch,
        to, sprite, across,
        radius: pitch / 2,
        lit: at.number + (tier.slam ? 0 : across * LIGHT + random(0, 60)),
        leave: at.leave + across * STAGGER + random(0, 90),
        bend: random(-50, 110) * (1 + show.tier * 0.25),
      };
    });
  }

  function pearlFlyers(element: Element, count: number): Flyer[] {
    const box = element.getBoundingClientRect();
    const sprite = makeSprite(color('--pearl'), 'round');
    const to = counterCenter('pearl');
    return Array.from({ length: count }, (_, i) => ({
      x: box.right + 16 + i * 16,
      y: box.y + box.height / 2,
      to, sprite,
      across: null,
      radius: 6,
      lit: at.impact + i * 60,
      leave: at.leave + STAGGER + 260 + i * 60,
      bend: -90,
    }));
  }

  function impact(now: number): void {
    const colors = [main, '#fff', ...heat];
    if (tier.shake) stage.shake(tier.shake * (0.8 + show.importance * 0.08));
    if (tier.flash) stage.flash(tier.flash, '#fff6de');

    const rings = tier.rings + (tier.rings > 1 ? Math.floor(show.importance / 3) : 0);
    for (let i = 0; i < rings; i++) {
      particles.add(ring(center.x, center.y, 260 + i * 130 + show.tier * 40, i % 2 ? main : white, i * 0.09));
    }
    particles.add(...burst(center.x, center.y, tier.sparks, 520 + show.tier * 260, colors));

    const gold = [main, `color-mix(in srgb, ${main} 60%, #fff)`, `color-mix(in srgb, ${main} 72%, #000)`];
    particles.add(...fountain(center.x, height * 0.62, tier.coins, 700 + show.tier * 190, gold));
    // The top tier doesn't stop at one fountain.
    if (show.tier === 5) {
      particles.add(...fountain(width * 0.12, height, 90, 1700, gold, 0.5));
      particles.add(...fountain(width * 0.88, height, 90, 1700, gold, 0.8));
    }

    for (let i = 0; i < tier.fireworks; i++) {
      const [x, y] = [random(0.1, 0.9) * width, random(0.08, 0.6) * height];
      const delay = 0.45 + i * 0.27;
      particles.add(ring(x, y, 150, i % 2 ? main : white, delay), ...burst(x, y, 55, 760, colors, delay));
      thuds.push(now + delay * 1000);
    }

    for (let i = 0; i < tier.bolts; i++) {
      const angle = random(0, Math.PI * 2);
      const reach = random(0.45, 0.9) * Math.max(width, height) * 0.7;
      const points: [number, number][] = [[center.x, center.y]];
      for (let j = 1; j <= 11; j++) {
        const d = (j / 11) * reach;
        points.push([
          center.x + Math.cos(angle) * d + random(-26, 26),
          center.y + Math.sin(angle) * d + random(-26, 26),
        ]);
      }
      // They strike three at a time.
      const from = now + Math.floor(i / 3) * 330;
      bolts.push({ points, from, until: from + random(140, 280) });
    }
  }

  /** One beam, pointing right. The others are the same picture turned and stretched. */
  function makeBeam(): HTMLCanvasElement {
    const reach = Math.max(width, height) * 0.75;
    const half = Math.tan(BEAM) * reach;
    return paint(reach, half * 2, (b) => {
      const light = b.createRadialGradient(0, half, 30, 0, half, reach);
      light.addColorStop(0, white);
      light.addColorStop(0.25, main);
      light.addColorStop(1, 'transparent');
      b.fillStyle = light;
      b.moveTo(0, half);
      b.lineTo(reach, 0);
      b.lineTo(reach, half * 2);
      b.fill();
    });
  }

  function drawRays(t: number): void {
    const age = t - at.impact;
    const fade = clamp(age / 200) * clamp((at.leave + 250 - t) / 350);
    if (fade <= 0 || !beam) return;
    const [length, thickness] = [beam.width / ratio, beam.height / ratio];
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = fade * tier.rays * (0.1 + show.importance * 0.035);
    const count = 9 + show.importance;
    for (let i = 0; i < count; i++) {
      const half = 0.09 + 0.05 * Math.sin(age * 0.002 + i * 2);
      g.save();
      g.translate(center.x, center.y);
      g.rotate((i / count) * Math.PI * 2 + age * 0.00028);
      g.scale(1, Math.tan(half) / Math.tan(BEAM));
      g.drawImage(beam, 0, -thickness / 2, length, thickness);
      g.restore();
    }
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
  }

  function drawBolts(t: number): void {
    bolts = bolts.filter((b) => t < b.until);
    for (const [i, bolt] of bolts.entries()) {
      // Lightning flickers in beats long enough to be seen as such.
      if (t < bolt.from || (Math.floor(t / 50) + i) % 3 === 0) continue;
      for (const [stroke, line, alpha] of [[heat[i % heat.length], 9, 0.45], ['#fff', 2.5, 1]] as const) {
        g.strokeStyle = stroke;
        g.lineWidth = line;
        g.globalAlpha = alpha;
        g.beginPath();
        bolt.points.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.stroke();
      }
    }
    g.globalAlpha = 1;
  }

  function drawFlyers(t: number): void {
    // Before impact a slamming number fights its way in: small, straining and trembling.
    const straining = tier.slam && t < at.impact;
    const push = clamp((t - at.number) / (at.impact - at.number));
    const settle = easeOut(clamp((t - at.impact) / 260));
    let zoom = 1;
    if (straining) zoom = 0.35 + push * 0.4;
    else if (tier.slam) zoom = 1.55 - settle * 0.55;
    const strain = straining ? push * show.impedance * 1.3 : 0;

    const bodies: (() => void)[] = [];
    for (const [i, f] of flyers.entries()) {
      const appear = clamp((t - f.lit) / 140);
      const trip = clamp((t - f.leave) / FLY);
      if (appear === 0 || trip === 1) continue;
      const k = trip ** 3;
      const scale = f.across === null ? 1 : zoom;
      const startX = center.x + (f.x - center.x) * scale + tremble(t, i) * strain;
      const startY = center.y + (f.y - center.y) * scale + tremble(t, i + 0.5) * strain;
      const x = startX + (f.to.x - startX) * k + Math.sin(trip * Math.PI) * f.bend;
      const y = startY + (f.to.y - startY) * k;
      // Pixels pop in slightly oversized, then shrink to counter size as they arrive.
      const pop = appear < 1 && !tier.slam ? easeOut(appear) * 1.25 : 1;
      const size = ((f.radius * scale * pop * (1 - k * 0.75)) / 20) * 96;
      const stamp = (image: HTMLCanvasElement) => {
        g.globalAlpha = appear;
        g.drawImage(image, x - size / 2, y - size / 2, size, size);
      };
      stamp(f.sprite.glow);
      bodies.push(() => {
        stamp(f.sprite.body);
        if (f.across === null || show.tier < 3 || straining || trip > 0) return;
        // A band of light keeps sweeping across the bigger numbers.
        const band = 1 - Math.abs((((t - at.impact) / 620) % 1.6) - f.across) * 6;
        if (band <= 0) return;
        const half = f.radius * scale;
        g.globalAlpha = band * 0.75;
        g.fillStyle = '#fff';
        g.fillRect(x - half, y - half, half * 2, half * 2);
      });
    }
    // Every glow goes under every pixel, or neighbors would shade each other.
    for (const draw of bodies) draw();
    g.globalAlpha = 1;
  }
}

function counterCenter(kind: string): { x: number; y: number } {
  const box = document.querySelector(`[data-counter="${kind}"] svg`)!.getBoundingClientRect();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** A glowing pixel or pearl, drawn once and stamped many times. */
function makeSprite(color: string, shape: 'square' | 'round'): Sprite {
  const layer = () => {
    const el = document.createElement('canvas');
    el.width = el.height = 96;
    return { el, g: el.getContext('2d')! };
  };
  const back = layer();
  const glow = back.g.createRadialGradient(48, 48, 0, 48, 48, 48);
  glow.addColorStop(0, `color-mix(in srgb, ${color} 55%, transparent)`);
  glow.addColorStop(1, 'transparent');
  back.g.fillStyle = glow;
  back.g.fillRect(0, 0, 96, 96);

  const front = layer();
  front.g.fillStyle = color;
  if (shape === 'square') {
    // A hair oversized, so no seams show between pixels when the number is scaled.
    front.g.fillRect(27.3, 27.3, 41.4, 41.4);
  } else {
    front.g.beginPath();
    front.g.arc(48, 48, 20, 0, Math.PI * 2);
    front.g.fill();
  }
  return { glow: back.el, body: front.el };
}
