<script lang="ts">
  import { onMount } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import type { Award } from '../game.svelte.js';
  import { PIXEL_ROWS, layoutPixels } from '../lib/pixels.js';

  let { award, onland, onend }: { award: Award; onland: () => void; onend: () => void } = $props();

  // One line per skill, however many levels it gained.
  const skills = $derived.by(() => {
    const byTag = new Map<number, { name: string; level: number; pearls: number }>();
    for (const up of award.levelUps ?? []) {
      const pearls = (byTag.get(up.tagId)?.pearls ?? 0) + up.pearls;
      byTag.set(up.tagId, { name: up.name, level: up.level, pearls });
    }
    return [...byTag.values()];
  });

  // A task pays coins and a project pays gems, never both.
  const prize = $derived(
    award.gems ? { kind: 'gem', amount: award.gems, name: 'gems' } : { kind: 'coin', amount: award.coins, name: 'coins' },
  );

  let canvas: HTMLCanvasElement;

  const LIGHT = 380; // The number lights up, left to right.
  const HOLD = 420;
  const FLY = 620; // One pixel's trip to its counter.
  const STAGGER = 380;

  interface Sprite {
    glow: HTMLCanvasElement;
    body: HTMLCanvasElement;
  }

  interface Flyer {
    from: { x: number; y: number };
    to: { x: number; y: number };
    sprite: Sprite;
    radius: number;
    lit: number;
    leave: number;
    bend: number;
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
    const { g } = front;
    g.fillStyle = color;
    if (shape === 'square') {
      g.fillRect(28, 28, 40, 40);
    } else {
      g.beginPath();
      g.arc(48, 48, 20, 0, Math.PI * 2);
      g.fill();
    }
    return { glow: back.el, body: front.el };
  }

  function counterCenter(kind: string): { x: number; y: number } {
    const box = document.querySelector(`[data-counter="${kind}"] svg`)!.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }

  const easeIn = (t: number) => t * t * t;
  const easeOut = (t: number) => 1 - (1 - t) ** 3;

  onMount(() => {
    if (prefersReducedMotion.current) {
      onland();
      const timer = setTimeout(onend, skills.length ? 1600 : 0);
      return () => clearTimeout(timer);
    }

    const { innerWidth: w, innerHeight: h, devicePixelRatio: ratio } = window;
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    const g = canvas.getContext('2d')!;
    g.scale(ratio, ratio);

    const color = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    const flyers: Flyer[] = [];

    const { pixels, columns } = layoutPixels(`+${prize.amount}`);
    const pitch = Math.floor(Math.min(20, (w * 0.7) / columns));
    const left = (w - columns * pitch) / 2;
    const top = h * 0.42 - (PIXEL_ROWS * pitch) / 2;
    const target = counterCenter(prize.kind);
    const pixel = makeSprite(color(`--${prize.kind}`), 'square');
    for (const d of pixels) {
      const across = d.x / columns;
      flyers.push({
        from: { x: left + (d.x + 0.5) * pitch, y: top + (d.y + 0.5) * pitch },
        to: target,
        sprite: pixel,
        radius: pitch * 0.5,
        lit: across * LIGHT + Math.random() * 60,
        leave: LIGHT + HOLD + across * STAGGER + Math.random() * 90,
        bend: (Math.random() - 0.3) * 160,
      });
    }

    const pearlTarget = counterCenter('pearl');
    const pearl = makeSprite(color('--pearl'), 'round');
    document.querySelectorAll('[data-pearls]').forEach((el) => {
      const box = el.getBoundingClientRect();
      const n = Number((el as HTMLElement).dataset.pearls);
      for (let i = 0; i < n; i++) {
        flyers.push({
          from: { x: box.right + 16 + i * 16, y: box.y + box.height / 2 },
          to: pearlTarget,
          sprite: pearl,
          radius: 6,
          lit: LIGHT + i * 60,
          leave: LIGHT + HOLD + STAGGER + 260 + i * 60,
          bend: -90,
        });
      }
    });

    const firstLanding = Math.min(...flyers.map((f) => f.leave)) + FLY;
    const end = Math.max(...flyers.map((f) => f.leave)) + FLY;
    let landed = false;
    const start = performance.now();
    let frame = requestAnimationFrame(function draw(now) {
      const t = now - start;
      g.clearRect(0, 0, w, h);
      const bodies: (() => void)[] = [];
      for (const f of flyers) {
        const appear = Math.min((t - f.lit) / 140, 1);
        if (appear <= 0) continue;
        const trip = Math.min(Math.max((t - f.leave) / FLY, 0), 1);
        if (trip === 1) continue;
        const k = easeIn(trip);
        const x = f.from.x + (f.to.x - f.from.x) * k + Math.sin(trip * Math.PI) * f.bend;
        const y = f.from.y + (f.to.y - f.from.y) * k;
        // Pixels pop in slightly oversized, then shrink to counter size as they arrive.
        const pop = appear < 1 ? easeOut(appear) * 1.25 : 1;
        const size = ((f.radius * pop * (1 - k * 0.75)) / 20) * 96;
        const stamp = (image: HTMLCanvasElement) => {
          g.globalAlpha = appear;
          g.drawImage(image, x - size / 2, y - size / 2, size, size);
        };
        stamp(f.sprite.glow);
        bodies.push(() => stamp(f.sprite.body));
      }
      // Every glow goes under every pixel, or neighbors would shade each other.
      for (const draw of bodies) draw();
      if (!landed && t >= firstLanding) {
        landed = true;
        onland();
      }
      if (t < end) frame = requestAnimationFrame(draw);
      else onend();
    });
    return () => cancelAnimationFrame(frame);
  });
</script>

<div class="reward" role="status" aria-label="Earned {prize.amount} {prize.name}">
  <div class="skills">
    {#each skills as skill, i (skill.name)}
      <p style:--i={i}>
        {skill.name}
        <b data-pearls={skill.pearls} aria-label="level {skill.level}">{skill.level}</b>
      </p>
    {/each}
  </div>
  <canvas bind:this={canvas}></canvas>
</div>

<style>
  .reward {
    position: fixed;
    inset: 0;
    z-index: 20;
    pointer-events: none;
    background: radial-gradient(ellipse at 50% 42%, #09090be6, #09090b8c 45%, transparent 80%);
    animation: dim 1500ms ease both;
  }

  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  .skills {
    position: absolute;
    top: calc(42% + 100px);
    left: 0;
    right: 0;
    display: grid;
    justify-items: center;
    gap: 6px;
  }

  p {
    margin: 0;
    display: flex;
    align-items: baseline;
    gap: 12px;
    font-size: 22px;
    font-weight: 500;
    animation: show 1500ms ease calc(var(--i) * 80ms + 200ms) both;
  }

  b {
    font-size: 30px;
    font-weight: 700;
    color: var(--pearl);
    text-shadow: 0 0 16px color-mix(in srgb, var(--pearl) 60%, transparent);
    font-variant-numeric: tabular-nums;
  }

  @keyframes dim {
    0%, 100% { opacity: 0; }
    18%, 60% { opacity: 1; }
  }

  @keyframes show {
    0% { opacity: 0; }
    16%, 78% { opacity: 1; }
    100% { opacity: 0; }
  }

  @media (prefers-reduced-motion: reduce) {
    .reward, p {
      animation: none !important;
    }
    .reward:not(:has(p)) {
      display: none;
    }
  }
</style>
