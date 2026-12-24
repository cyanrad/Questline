<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import type { Rarity } from '../../bindings/questline/core/config/models.js';
  import { Particles, burst, fountain, random, ring } from '../reward/particles.js';
  import { urlOf } from './art.js';
  import { RARITIES } from './rarity.js';

  // The chest lands, struggles and bursts. With every jolt the light inside may turn into a better color,
  // so nobody knows how good it is before the last one. What is in it was decided long before.
  let {
    rarity,
    name,
    onend,
    children,
  }: {
    rarity: Rarity;
    name: string;
    /** Called with where the prize is, when the user has seen enough of it. */
    onend: (from: DOMRect) => void;
    /** The prize itself. */
    children: Snippet;
  } = $props();

  const DROP_MS = 520;
  const JOLT_MS = 640;
  const STAY_MS = 6500;

  const rank = $derived(RARITIES.findIndex((r) => r.rarity === rarity));
  let step = $state(0);
  let open = $state(false);
  let leaving = $state(false);
  const color = $derived(RARITIES[open ? rank : Math.min(Math.max(step - 1, 0), rank)].color);

  let root: HTMLElement;
  let stage: HTMLElement;
  let chest: HTMLElement;
  let lid: HTMLElement;
  let prize: HTMLElement;
  let canvas: HTMLCanvasElement;
  let hurry: () => void = () => {};
  let hurried = false;

  function leave(): void {
    if (leaving) return;
    leaving = true;
    onend(prize.getBoundingClientRect());
  }

  /** A click skips the suspense, and later the prize. */
  function press(): void {
    if (open) leave();
    else {
      hurried = true;
      hurry();
    }
  }

  onMount(() => {
    root.focus();
    let gone = false;
    const { innerWidth: width, innerHeight: height, devicePixelRatio: ratio } = window;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const g = canvas.getContext('2d')!;
    const particles = new Particles();
    let last = performance.now();
    let frame = requestAnimationFrame(function draw(now) {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.clearRect(0, 0, width, height);
      if (open && !leaving && Math.random() < 0.18 + rank * 0.14) {
        particles.add({
          shape: 'square', color: Math.random() < 0.35 ? '#fff' : color, x: width / 2 + random(-210, 210), y: height * 0.36 + random(-60, 190),
          vx: random(-14, 14), vy: random(-95, -30), size: random(2, 5), delay: 0, life: random(0.6, 1.4), sway: 24,
        });
      }
      particles.draw(g, dt);
      frame = requestAnimationFrame(draw);
    });

    const wait = (ms: number) =>
      new Promise<void>((done) => {
        if (hurried) return done();
        const timer = setTimeout(done, ms);
        hurry = () => {
          clearTimeout(timer);
          done();
        };
      });
    const mouth = () => {
      const box = chest.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height * 0.45, half: box.width * 0.42, bottom: box.bottom };
    };
    const quake = (strength: number, ms = 300) =>
      void stage.animate(
        Array.from({ length: 9 }, (_, i) => ({ transform: i === 8 ? 'none' : `translate(${random(-1, 1) * strength * (1 - i / 9)}px, ${random(-1, 1) * strength * (1 - i / 9)}px)` })),
        { duration: ms },
      );

    async function play(): Promise<void> {
      if (prefersReducedMotion.current) {
        open = true;
        return;
      }
      chest.animate(
        [
          { transform: `translateY(-${height}px) rotate(-7deg)`, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' }, { transform: 'none', offset: 0.62 },
          { transform: 'scale(1.12, 0.84)', offset: 0.74 }, { transform: 'scale(0.96, 1.05)', offset: 0.88 }, { transform: 'none' },
        ],
        { duration: DROP_MS / 0.62, fill: 'backwards' },
      );
      await wait(DROP_MS);
      const land = mouth();
      quake(11);
      particles.add(...Array.from({ length: 26 }, () => ({
        shape: 'square' as const, color: '#8d7a86', x: land.x + random(-1, 1) * land.half * 1.2, y: land.bottom - 12, vx: random(-260, 260), vy: random(-150, -20),
        size: random(3, 7), delay: 0, life: random(0.35, 0.8), drag: 3, gravity: 240,
      })));
      await wait(620);

      const jolts = rank + 2;
      for (let i = 1; i <= jolts && !gone && !hurried; i++) {
        step = i;
        const strong = 0.5 + (i / jolts) * 0.9;
        const at = mouth();
        const rattle = Array.from({ length: 7 }, (_, n) => ({
          transform: `translate(${(n % 2 ? 1 : -1) * 7 * strong}px, ${-Math.sin((n / 6) * Math.PI) * 26 * strong}px) rotate(${(n % 2 ? 1 : -1) * 3.4 * strong}deg)`,
        }));
        chest.animate([{ transform: 'none' }, ...rattle, { transform: 'scale(1.06, 0.93)' }, { transform: 'none' }], { duration: 430 });
        lid.animate(
          [{ transform: 'none' }, { transform: `translateY(${-24 * strong}px) rotate(${i % 2 ? -5 * strong : 5 * strong}deg)`, offset: 0.4 }, { transform: 'none' }],
          { duration: 430, easing: 'ease-out' },
        );
        particles.add(...burst(at.x, at.y, Math.round(20 + 30 * strong), 520 * strong, [color, color, '#fff']).map((p) => ({ ...p, x: at.x + random(-1, 1) * at.half, vy: -Math.abs(p.vy) })));
        if (i > 1 && i - 1 <= rank) particles.add(ring(at.x, at.y, 180 + i * 50, color));
        quake(5 * strong, 240);
        await wait(JOLT_MS - i * 26);
      }

      // One held breath.
      if (!hurried) {
        chest.animate([{ transform: 'none' }, { transform: 'scale(1.13, 0.8)' }], { duration: 330, easing: 'cubic-bezier(0.3, 0, 0.6, 1)' });
        const at = mouth();
        particles.add(...[0, 0.1, 0.2].map((delay) => ({ ...ring(at.x, at.y, 300, color, delay), inward: true, life: 0.4 })));
        await wait(330);
      }
      if (gone) return;
      const at = mouth();
      open = true;
      quake(9 + rank * 7, 420 + rank * 120);
      const best = RARITIES[rank].color;
      for (let i = 0; i < 2 + rank; i++) particles.add(ring(at.x, at.y, 240 + i * 150, i % 2 ? '#fff' : best, i * 0.09));
      particles.add(...burst(at.x, at.y, 90 + rank * 80, 900 + rank * 260, [best, '#fff', best]));
      if (rank >= 2) particles.add(...fountain(at.x, at.y, 24 + rank * 14, 1050, [best, '#ffe9b0']));
      if (rank === 3) {
        for (let i = 1; i <= 4; i++) particles.add(...burst(at.x + random(-1, 1) * width * 0.33, random(0.16, 0.5) * height, 60, 620, [best, '#fff', '#ff7a45'], i * 0.34));
      }
      chest.animate([{ transform: 'scale(0.86, 1.2)' }, { transform: 'scale(1.08, 0.92)' }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
      lid.animate(
        [
          { transform: 'none', opacity: 1 }, { transform: `translate(${width * 0.12}px, ${-height * 0.5}px) rotate(150deg)`, opacity: 1, offset: 0.5, easing: 'ease-in' },
          { transform: `translate(${width * 0.24}px, ${height * 0.55}px) rotate(420deg)`, opacity: 1 },
        ],
        { duration: 1150, easing: 'cubic-bezier(0.1, 0.6, 0.4, 1)', fill: 'forwards' },
      );
    }

    let stay = 0;
    void play().then(() => {
      if (!gone) stay = window.setTimeout(leave, STAY_MS);
    });
    return () => {
      gone = true;
      hurry();
      clearTimeout(stay);
      cancelAnimationFrame(frame);
    };
  });
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  class={['show limelight', { open, leaving }]}
  bind:this={root}
  style:--shine={color}
  role="dialog"
  aria-label={open ? `${RARITIES[rank].name}: ${name}` : 'A chest'}
  tabindex="0"
  onpointerdown={press}
  onkeydown={(e) => {
    if (e.repeat || !['Enter', ' ', 'Escape'].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    press();
  }}
>
  <i class="rays"></i>
  <div class="stage" bind:this={stage}>
    <i class="ground"></i>
    <i class="aura" style:opacity={open ? 0 : step * 0.2}></i>
    <div class="chest" bind:this={chest}>
      <i class={['light', { leaking: step > 0 }]} style:--mask="url({urlOf('chest-glow')})"></i>
      <img src={urlOf('chest-body')} alt="" draggable="false" />
      <!-- With every jolt it closes a little less. -->
      <span class="lid" style:transform={open ? null : `translateY(${step * -5}px)`}><img bind:this={lid} src={urlOf('chest-lid')} alt="" draggable="false" /></span>
    </div>
    <div class="won">
      <div class="prize" bind:this={prize}>{@render children()}</div>
      <p>{name}</p>
      <small>{RARITIES[rank].name}</small>
    </div>
  </div>
  <canvas bind:this={canvas}></canvas>
  <i class="flash"></i>
</div>

<style>
  .show {
    position: fixed;
    inset: 0;
    z-index: 20;
    overflow: hidden;
    background: radial-gradient(circle at 50% 55%, #1c1326f5, #08060cf0 75%);
    outline: 0;
    cursor: pointer;
    user-select: none;
    animation: fade 220ms ease;
  }

  .leaving {
    opacity: 0;
    transition: opacity 260ms ease;
  }

  .stage,
  canvas,
  .flash {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }

  .chest {
    --size: min(46vh, 340px);
    position: absolute;
    left: 50%;
    top: 50%;
    width: calc(var(--size) * 1.057);
    height: var(--size);
    margin-left: calc(var(--size) * -0.528);
    transform-origin: 50% 96%;
    transition: top 520ms cubic-bezier(0.3, 0.9, 0.3, 1);
  }

  .open .chest {
    top: 63%;
  }

  img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  .ground {
    position: absolute;
    left: 50%;
    top: calc(50% + min(46vh, 340px) * 0.9);
    width: 460px;
    height: 60px;
    margin-left: -230px;
    border-radius: 50%;
    background: radial-gradient(closest-side, #000000b0, #0000);
    transition: top 520ms cubic-bezier(0.3, 0.9, 0.3, 1);
  }

  .open .ground {
    top: calc(63% + min(46vh, 340px) * 0.9);
  }

  .lid {
    position: absolute;
    inset: 0;
    transition: transform 200ms ease-out;
  }

  .aura {
    position: absolute;
    left: 50%;
    top: 50%;
    width: min(150vh, 1100px);
    aspect-ratio: 1;
    transform: translate(-50%, -30%);
    background: radial-gradient(closest-side, color-mix(in srgb, var(--shine) 62%, transparent), transparent);
    transition: opacity 260ms ease;
  }

  /* What shines out from under the lid. It is painted in whatever color the show has got to. */
  .light {
    position: absolute;
    inset: 0;
    background: var(--shine);
    mask: var(--mask) center / 100% 100%;
    opacity: 0;
    transform: scale(0.72, 0.4);
    transform-origin: 50% 46%;
    transition: transform 420ms cubic-bezier(0.2, 1.4, 0.4, 1), opacity 200ms, background 180ms;
  }

  .leaking {
    opacity: 1;
    transform: scale(0.84, 0.52);
    filter: drop-shadow(0 0 22px var(--shine));
  }

  .open .light {
    transform: scale(1.12, 1.25);
  }

  .rays {
    position: absolute;
    top: 36%;
    left: 50%;
    width: 170vmax;
    aspect-ratio: 1;
    margin: -85vmax 0 0 -85vmax;
    background: repeating-conic-gradient(color-mix(in srgb, var(--shine) 34%, transparent) 0deg 7deg, transparent 13deg 24deg);
    mask: radial-gradient(circle closest-side, #000, transparent 72%);
    will-change: transform;
    opacity: 0;
    animation: turn 26s linear infinite;
    transition: opacity 600ms ease;
  }

  .open .rays {
    opacity: 1;
  }

  .flash {
    background: var(--shine);
    opacity: 0;
  }

  .open .flash {
    animation: flash 520ms ease-out;
  }

  .won {
    position: absolute;
    top: 36%;
    left: 0;
    right: 0;
    display: grid;
    justify-items: center;
    transform: translateY(-50%);
    opacity: 0;
  }

  .open .won {
    opacity: 1;
  }

  .prize {
    display: grid;
    place-items: center;
    height: min(34vh, 260px);
    color: var(--shine);
    filter: drop-shadow(0 0 26px color-mix(in srgb, var(--shine) 55%, transparent));
  }

  .open .prize {
    animation: emerge 820ms cubic-bezier(0.2, 1.2, 0.35, 1) both;
  }

  p {
    margin: 16px 0 0;
    font-size: 27px;
    font-weight: 600;
  }

  small {
    margin-top: 5px;
    color: var(--shine);
    font-size: 17px;
    font-weight: 600;
  }

  .open p {
    animation: rise 420ms ease 520ms both;
  }

  .open small {
    animation: rise 420ms ease 620ms both;
  }

  @keyframes fade {
    from { opacity: 0; }
  }

  @keyframes turn {
    to { transform: rotate(360deg); }
  }

  @keyframes flash {
    from { opacity: 0.85; }
  }

  @keyframes emerge {
    from { transform: translateY(36vh) scale(0.1) rotate(-30deg); opacity: 0; }
  }

  @keyframes rise {
    from { transform: translateY(16px); opacity: 0; }
  }

  @media (prefers-reduced-motion: reduce) {
    .rays { animation: none; }
  }
</style>
