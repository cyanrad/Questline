<script lang="ts">
  import { onMount } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import type { Purchase } from '../game.svelte.js';
  import { Particles, burst, random, ring } from '../reward/particles.js';
  import RewardIcon from './RewardIcon.svelte';

  // Gems are real money, saved up over weeks. Spending them deserves more than a coin toss.
  let { purchase, onend }: { purchase: Purchase; onend: (from: DOMRect) => void } = $props();

  const SLAM = 420;
  const STAY = 2300;

  let canvas: HTMLCanvasElement;
  let picture: HTMLElement;
  let leaving = $state(false);

  onMount(() => {
    if (prefersReducedMotion.current) {
      const timer = setTimeout(() => onend(picture.getBoundingClientRect()), 900);
      return () => clearTimeout(timer);
    }
    const { innerWidth: width, innerHeight: height, devicePixelRatio: ratio } = window;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const g = canvas.getContext('2d')!;
    const color = getComputedStyle(document.documentElement).getPropertyValue('--gem').trim();
    const particles = new Particles();
    const [x, y] = [width / 2, height * 0.42];
    const start = performance.now();
    let last = start;
    let slammed = false;
    let frame = requestAnimationFrame(function draw(now) {
      const t = now - start;
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.clearRect(0, 0, width, height);
      if (t >= SLAM && !slammed) {
        slammed = true;
        for (let i = 0; i < 4; i++) particles.add(ring(x, y, 220 + i * 150, i % 2 ? '#fff' : color, i * 0.08));
        particles.add(...burst(x, y, 170, 1300, [color, '#fff', color]));
      }
      if (slammed && t < STAY && Math.random() < 0.4) {
        // Glitter keeps drifting up around it.
        particles.add({
          shape: 'square', color: Math.random() < 0.4 ? '#fff' : color, x: x + random(-190, 190), y: y + random(-40, 170),
          vx: random(-14, 14), vy: random(-90, -30), size: random(2, 5), delay: 0, life: random(0.6, 1.3), sway: 24,
        });
      }
      particles.draw(g, dt);
      if (t < STAY) {
        frame = requestAnimationFrame(draw);
      } else {
        leaving = true;
        onend(picture.getBoundingClientRect());
      }
    });
    return () => cancelAnimationFrame(frame);
  });
</script>

<div class={['grand', { leaving }]} role="status" aria-label="Bought {purchase.title}">
  <i class="rays"></i>
  <canvas bind:this={canvas}></canvas>
  <div class="item">
    <div class="picture" bind:this={picture}><RewardIcon name={purchase.icon} size={210} /></div>
    <p>{purchase.title}</p>
  </div>
</div>

<style>
  .grand {
    position: fixed;
    inset: 0;
    z-index: 20;
    overflow: hidden;
    background: radial-gradient(circle at 50% 42%, #0d1418f2, #09090be8);
    animation: fade 200ms ease;
    color: var(--gem);
  }

  .leaving {
    opacity: 0;
    transition: opacity 260ms ease;
  }

  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  .rays {
    position: absolute;
    top: 42%;
    left: 50%;
    width: 170vmax;
    aspect-ratio: 1;
    margin: -85vmax 0 0 -85vmax;
    background: repeating-conic-gradient(color-mix(in srgb, var(--gem) 30%, transparent) 0deg 7deg, transparent 13deg 24deg);
    mask: radial-gradient(circle closest-side, #000, transparent 72%);
    will-change: transform;
    animation: turn 26s linear infinite, fade 700ms ease 380ms both;
  }

  .item {
    position: absolute;
    top: 42%;
    left: 0;
    right: 0;
    display: grid;
    justify-items: center;
    transform: translateY(-105px);
  }

  .picture {
    filter: drop-shadow(0 0 26px color-mix(in srgb, var(--gem) 60%, transparent));
    animation: slam 420ms cubic-bezier(0.6, 0, 0.9, 0.5) both;
  }

  p {
    margin: 30px 0 0;
    color: var(--text);
    font-size: 27px;
    font-weight: 600;
    animation: rise 420ms ease 460ms both;
  }

  @keyframes fade {
    from { opacity: 0; }
  }

  @keyframes turn {
    to { transform: rotate(360deg); }
  }

  @keyframes slam {
    from { transform: scale(4.5) rotate(-16deg); opacity: 0; }
  }

  @keyframes rise {
    from { transform: translateY(16px); opacity: 0; }
  }
</style>
