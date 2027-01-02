<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import type { Tag } from '../game.svelte.js';
  import { Particles, burst, random, ring } from '../reward/particles.js';
  import { Shaker } from '../reward/shake.js';
  import IconButton from '../ui/IconButton.svelte';
  import SkillBadge from './SkillBadge.svelte';
  import { tree } from './tree.svelte.js';

  let {
    tags,
    shake,
    onseen,
  }: { tags: Tag[]; shake: (x: number, y: number) => void; onseen: () => void } = $props();

  const TOP = 3;
  /** Gaining more levels than this at once is worth something special. */
  const SURGE = 5;
  const STAGGER = 260;

  // Frozen at the start, so nothing shifts while it plays.
  const all = untrack(() => [...tags].sort((a, b) => b.gained - a.gained || b.level - a.level));
  const pages = [all.slice(0, TOP), all.slice(TOP)].filter((page) => page.length);
  let page = $state(0);
  const shown = $derived(pages[page]);
  const small = $derived(page > 0);

  interface Climb {
    start: number;
    length: number;
    surge: boolean;
  }
  const climbs = $derived<Climb[]>(
    shown.map((t, i) => {
      const surge = t.gained > SURGE;
      return { start: 350 + i * (small ? 90 : STAGGER), length: surge ? 2500 : 700 + t.gained * 230, surge };
    }),
  );
  const over = $derived(Math.max(...climbs.map((c) => c.start + c.length)));

  let time = $state(0);
  const finished = $derived(time >= over);

  const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);

  /** Where a skill is on its climb: from its old level to exactly where it stands now. */
  function climbAt(i: number): { level: number; fill: number; at: number } {
    const [tag, { start, length, surge }] = [shown[i], climbs[i]];
    const at = Math.min(Math.max((time - start) / length, 0), 1);
    const rest = tag.into / tag.next;
    // A surge struggles, then lets go all at once.
    const done = (surge ? at ** 3.2 : ease(at)) * (tag.gained + rest);
    const level = Math.min(Math.floor(done), tag.gained);
    return { level: tag.level - tag.gained + level, fill: at === 1 ? rest : Math.min(done - level, 1), at };
  }

  const climbing = $derived(shown.map((_, i) => climbAt(i)));

  let canvas: HTMLCanvasElement;
  let stage: HTMLElement;
  let badges = $state<HTMLElement[]>([]);
  let skip = () => {};

  onMount(() => {
    const color = (tag: Tag) => {
      const tone = tree.toneOf(tag.id).match(/--[\w-]+/)?.[0] ?? '--text';
      return getComputedStyle(canvas).getPropertyValue(tone).trim();
    };
    const { innerWidth: width, innerHeight: height, devicePixelRatio: ratio } = window;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const g = canvas.getContext('2d')!;
    let particles = new Particles();
    let levels: number[] = [];
    let released = new Set<number>();
    let playing = -1;
    let start = 0;
    let last = performance.now();
    const shaker = new Shaker();
    let frame = 0;

    const reset = (now: number) => {
      playing = page;
      start = now;
      particles = new Particles();
      levels = shown.map((t) => t.level - t.gained);
      released = new Set();
    };

    skip = () => {
      start = performance.now() - over;
    };

    function draw(now: number): void {
      if (playing !== page) reset(now);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      time = prefersReducedMotion.current ? over : now - start;

      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.clearRect(0, 0, width, height);

      shown.forEach((tag, i) => {
        const box = badges[i]?.getBoundingClientRect();
        if (!box) return;
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        const tone = color(tag);
        const { level, at } = climbAt(i);
        const { surge } = climbs[i];

        if (surge) drawPillar(x, y, box.width, tone, at, now);
        if (surge && at > 0 && at < 1) {
          shaker.kick(at * at * 9);
          // Energy streams in from every side while it charges.
          for (let n = 0; n < 5; n++) {
            const angle = random(0, Math.PI * 2);
            const far = random(1.4, 3.2) * box.width;
            particles.add({
              shape: 'streak', color: Math.random() < 0.3 ? '#fff' : tone, delay: 0, life: 0.34, size: random(1.5, 3.2),
              x: x + Math.cos(angle) * far, y: y + Math.sin(angle) * far,
              vx: (-Math.cos(angle) * far) / 0.36, vy: (-Math.sin(angle) * far) / 0.36,
            });
          }
        }
        if (level > levels[i]) {
          levels[i] = level;
          const strength = surge ? 0.6 : 1;
          particles.add(ring(x, y, box.width * 0.95 * strength, tone), ...burst(x, y, small ? 10 : 22, 420 * strength, [tone, '#fff']));
        }
        if (surge && at === 1 && !released.has(i) && !prefersReducedMotion.current) {
          released.add(i);
          shaker.kick(24);
          for (let n = 0; n < 4; n++) particles.add(ring(x, y, box.width * (1.3 + n * 0.9), n % 2 ? '#fff' : tone, n * 0.08));
          particles.add(...burst(x, y, 170, 1500, [tone, '#fff', tone]));
        }
      });

      particles.draw(g, dt);
      const [sx, sy] = shaker.step(dt).map((n) => n * 0.5);
      shake(sx, sy);
      // Only the badges, because moving the canvas's container would knock the sparks out of line.
      stage.style.transform = sx || sy ? `translate(${sx}px, ${sy}px)` : '';
      frame = requestAnimationFrame(draw);
    }

    /** A column of light that builds during a surge and stays, softly, once it breaks through. */
    function drawPillar(x: number, y: number, size: number, tone: string, at: number, now: number): void {
      if (at === 0) return;
      const after = at === 1 ? Math.max(1 - (time - over) / 900, 0.22) : 0;
      const power = at === 1 ? after : at ** 2 * 0.75;
      const half = size * (0.18 + power * 0.5) * (1 + Math.sin(now * 0.02) * 0.04);
      const beam = g.createLinearGradient(x - half, 0, x + half, 0);
      beam.addColorStop(0, 'transparent');
      beam.addColorStop(0.35, tone);
      beam.addColorStop(0.5, '#fff');
      beam.addColorStop(0.65, tone);
      beam.addColorStop(1, 'transparent');
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = power * 0.7;
      g.fillStyle = beam;
      g.fillRect(x - half, 0, half * 2, y + size * 0.5);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
    }

    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      shake(0, 0);
    };
  });

  function next(): void {
    if (!finished) skip();
    else if (page < pages.length - 1) {
      time = 0;
      page++;
    } else onseen();
  }

  function onkeydowncapture(e: KeyboardEvent): void {
    if (e.key !== 'Enter' && e.key !== 'Escape' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) next();
  }

  // First place stands in the middle.
  const place = (i: number) => (small || shown.length < 3 ? i : [1, 0, 2][i]);
</script>

<svelte:window {onkeydowncapture} />

<div class="show limelight" role="dialog" aria-modal="true" aria-label="Level ups">
  <canvas bind:this={canvas}></canvas>
  <div class={['stage', { small }]} bind:this={stage}>
    {#each shown as tag, i (tag.id)}
      <figure
        style:order={place(i)}
        style:--tone={tree.toneOf(tag.id)}
        style:--i={i}
        class={{ lead: i === 0 && !small, surged: climbs[i].surge && climbing[i].at === 1, charging: climbs[i].surge && climbing[i].at > 0 && climbing[i].at < 1 }}
      >
        <div class="socket" bind:this={badges[i]}>
          <SkillBadge
            level={climbing[i].level}
            fill={climbing[i].fill}
            tone={tree.toneOf(tag.id)}
            root={tag.parentId === null}
            size={small ? 92 : i === 0 ? 208 : 146}
            glow={climbing[i].at > 0}
          />
        </div>
        <figcaption>{tag.name}<b class={{ in: climbing[i].at === 1 }}>+{tag.gained}</b></figcaption>
      </figure>
    {/each}
  </div>
  <div class={['ok', { ready: finished }]}>
    <IconButton icon="check" label="OK (Enter)" tone="var(--status-done)" lit={finished} onclick={next} />
  </div>
</div>

<style>
  .show {
    position: absolute;
    inset: 0;
    z-index: 10;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 34px;
    background: radial-gradient(ellipse at 50% 45%, #0b0b0ef2, #09090be0);
    animation: fade 260ms ease;
  }

  canvas {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100vh;
    pointer-events: none;
  }

  .stage {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: clamp(20px, 6vw, 84px);
    max-width: 100%;
    padding: 30px;
  }

  /* An upright phone has first place above the others instead. */
  @media (max-width: 640px) {
    .stage {
      flex-wrap: wrap;
      gap: 26px 34px;
      padding: 20px;
    }

    .lead {
      flex-basis: 100%;
      order: -1 !important;
    }
  }

  .stage.small {
    flex-wrap: wrap;
    gap: 26px 40px;
    max-height: 72%;
    overflow-y: auto;
  }

  figure {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
    margin: 0;
    animation: arrive 420ms cubic-bezier(0.2, 0.9, 0.3, 1.25) calc(var(--i) * 90ms) both;
  }

  figcaption {
    display: flex;
    align-items: baseline;
    gap: 10px;
    font-size: 17px;
    font-weight: 500;
  }

  .lead figcaption {
    font-size: 24px;
  }

  .small figcaption {
    font-size: 14px;
  }

  b {
    color: var(--pearl);
    opacity: 0;
    transform: translateY(6px);
    transition: opacity 200ms ease, transform 260ms cubic-bezier(0.2, 0.9, 0.3, 1.6);
  }

  b.in {
    opacity: 1;
    transform: none;
  }

  .charging .socket {
    animation: strain 90ms linear infinite;
  }

  .surged .socket {
    animation: slam 620ms cubic-bezier(0.2, 0.9, 0.3, 1.2);
  }

  .surged figcaption {
    text-shadow: 0 0 18px var(--tone);
  }

  .ok {
    opacity: 0.35;
    transition: opacity 260ms ease;
  }

  .ok.ready {
    opacity: 1;
  }

  @keyframes fade {
    from { opacity: 0; }
  }

  @keyframes arrive {
    from { opacity: 0; transform: translateY(26px) scale(0.86); }
  }

  @keyframes strain {
    25% { transform: translate(2px, -1px); }
    50% { transform: translate(-2px, 1px); }
    75% { transform: translate(1px, 2px); }
  }

  @keyframes slam {
    0% { transform: scale(1.55); filter: brightness(3); }
    100% { transform: none; filter: none; }
  }
</style>
