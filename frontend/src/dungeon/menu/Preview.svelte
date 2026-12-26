<script lang="ts">
  import { onMount } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import type { ClassId } from '../data/abilities.ts';
  import { keyName } from '../data/keys.ts';
  import { NODES, type NodeId } from '../data/nodes.ts';
  import { DIVISIONS } from '../data/divisions.ts';
  import { Scene } from '../draw/scene.ts';
  import { description, lesson, type Cue, type Lesson } from '../rules/lesson.ts';
  import Lights from '../screens/Lights.svelte';
  import { RESOLVE } from '../tuning.ts';
  import { settings } from '../settings.svelte.js';

  let { who }: { who: ClassId } = $props();

  /** The screen of a preview, which is always the same picture, only larger or smaller. */
  const [WIDE, HIGH] = [420, 230];
  /** How fast it plays, and how fast where everything depends on the moment. */
  const [SPEED, EXACT] = [0.62, 0.2];
  /** Seconds to look at the start and at the end, and how long it takes to fade between them. */
  const [BEFORE, AFTER, FADE] = [0.55, 0.5, 0.22];
  const TONES = { health: '#f0454b', stamina: '#4ade80', resolve: '#ffb04a' };

  interface Step extends Cue { until: number }

  let box: HTMLElement;
  let canvas: HTMLCanvasElement;
  let id = $state<Lesson | null>(null);
  let steps = $state.raw<Step[]>([]);
  let time = $state(0);
  let label = $state('');
  let dark = $state(true);
  let aim = $state.raw({ x: 0, y: 0, shows: false });
  let meters = $state.raw<{ meter: keyof typeof TONES; value: number; most: number }[]>([]);
  let hits = $state.raw<{ x: number; y: number; amount: number; at: number }[]>([]);
  const info = $derived(id && description(id));
  const school = $derived(id && id in NODES ? DIVISIONS[NODES[id as NodeId].division] : null);
  const clicked = $derived(steps.some((s) => /click|mouse/i.test(keyName(settings.keys[s.key!])) && time >= s.at && time < s.until));

  /** Every press is one key in the row. Letting go belongs to the press before. */
  function rowOf(cues: Cue[]): Step[] {
    const row: Step[] = [];
    for (const cue of cues) {
      if (!cue.key) continue;
      const open = cue.ends && row.findLast((s) => s.key === cue.key);
      if (open) open.until = cue.at;
      else row.push({ ...cue, until: cue.at + 0.16 });
    }
    return row;
  }

  onMount(() => {
    const menu = box.parentElement!;
    const scene = new Scene();
    let opened: Promise<void> | null = null;
    let closed = false;
    let anchor: Element | null = null;
    let frame = 0;
    let timer: ReturnType<typeof setTimeout>;
    const target = (el: EventTarget | null) => el instanceof Element ? el.closest('[data-lesson]') : null;

    function hide() {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      anchor = id = null;
      box.style.visibility = 'hidden';
    }

    function play(el: Element) {
      if (!el.isConnected || settings.asking) return hide();
      const key = el.getAttribute('data-lesson') as Lesson;
      id = key;
      let run: ReturnType<typeof lesson>;
      let t = 0;
      let waits = BEFORE;
      let left = AFTER;
      let last = performance.now();
      function begin() {
        run = lesson(key, who);
        [t, waits, left] = [0, BEFORE, AFTER];
        steps = rowOf(run.cues);
        label = run.cues[0].label;
        hits = [];
        scene.frame = { center: run.center, width: run.width };
        scene.show(run.w);
        aim = { ...onScreen(run.c.aim), shows: run.points };
      }
      const onScreen = (p: { x: number; y: number }) => ({ x: ((p.x - run.center.x) / run.width + 0.5) * 100, y: (((p.y - run.center.y) / run.width) * WIDE / HIGH + 0.5) * 100 });
      function draw(now: number) {
        frame = requestAnimationFrame(draw);
        if (!el.isConnected || settings.asking || !menu.contains(el) || el.getAttribute('data-lesson') !== key) return hide();
        const passed = Math.min(0.05, (now - last) / 1000);
        last = now;
        let dt = passed;
        if (waits > 0) waits -= passed;
        else if (t < run.duration) {
          const slow = run.cues.some((c) => c.exact && t > c.at - 0.16 && t < c.at + 0.1);
          dt *= slow ? EXACT : SPEED;
          t += dt;
        } else {
          left -= passed;
          if (left < -FADE && !prefersReducedMotion.current) begin();
        }
        dark = !prefersReducedMotion.current && (waits > BEFORE - 0.05 || left < 0);
        if (t) label = run.advance(t).label;
        time = t || -1;
        scene.draw(dt, run.part, { x: 0, y: 0 });
        const to = onScreen(run.c.aim);
        const quick = 1 - Math.exp(-passed * 16);
        aim = { x: aim.x + (to.x - aim.x) * quick, y: aim.y + (to.y - aim.y) * quick, shows: run.points };
        const p = run.w.player;
        meters = run.meters.map((meter) => ({ meter, value: p[meter], most: meter === 'health' ? p.most : meter === 'stamina' ? run.w.kit.stamina : RESOLVE.most }));
        if (run.counts) hits = run.damage.filter((h) => t - h.at < 0.7).map((h) => ({ ...onScreen(h), amount: h.amount, at: h.at }));
      }
      begin();
      frame = requestAnimationFrame(draw);
      requestAnimationFrame(() => {
        if (el !== anchor) return;
        const area = menu.getBoundingClientRect(), rect = el.getBoundingClientRect();
        const right = rect.right - area.left + 16;
        const left = rect.left - area.left - box.offsetWidth - 16;
        const x = right + box.offsetWidth + 8 < area.width ? right : left;
        const y = (rect.top + rect.bottom) / 2 - area.top - box.offsetHeight / 2;
        box.style.left = Math.max(8, x) + 'px';
        box.style.top = Math.max(4, Math.min(area.height - box.offsetHeight - 4, y)) + 'px';
        box.style.visibility = 'visible';
      });
    }

    function over(e: Event) {
      const next = target(e.target);
      if (!next || next === anchor) return;
      hide();
      anchor = next;
      // The first one gets the screen ready, and the others find it so.
      opened ??= scene.open(canvas, 2).then(() => scene.resize(WIDE, HIGH));
      const ready = opened;
      timer = setTimeout(() => void ready.then(() => !closed && anchor === next && play(next), () => {}), 130);
    }
    function leave(e: PointerEvent | FocusEvent) {
      if (anchor === target(e.target) && target(e.relatedTarget) !== anchor) hide();
    }
    const stop = new AbortController();
    const { signal } = stop;
    menu.addEventListener('pointerover', over, { signal });
    menu.addEventListener('pointerout', leave, { signal });
    menu.addEventListener('focusin', over, { signal });
    menu.addEventListener('focusout', leave, { signal });
    menu.addEventListener('scroll', hide, { signal, capture: true });
    window.addEventListener('resize', hide, { signal });
    return () => {
      closed = true;
      stop.abort();
      hide();
      void opened?.then(() => scene.close(), () => {});
    };
  });
</script>

<section role="tooltip" class={{ off: !id }} bind:this={box}>
  <header>{info?.name}{#if school?.name}<small style:color={'var(' + school.tone + ')'}>{school.name}</small>{/if}</header>
  <div class="screen" style:aspect-ratio="{WIDE} / {HIGH}">
    <canvas aria-hidden="true" class={{ dark }} bind:this={canvas}></canvas>
    {#if meters.length}
      <div class="meters">
        {#each meters as { meter, value, most } (meter)}<Lights label={meter} {value} {most} tone={TONES[meter]} />{/each}
      </div>
    {/if}
    {#each hits as hit (hit.at + ' ' + hit.x)}<b style:left="{hit.x}%" style:top="{hit.y}%">{hit.amount}</b>{/each}
    {#if aim.shows && !dark}
      <svg class={['pointer', { clicked }]} viewBox="-12 -12 24 24" style:left="{aim.x}%" style:top="{aim.y}%"><circle r="9" /><path d="M0 -9V-4M0 4V9M-9 0H-4M4 0H9" /></svg>
    {/if}
  </div>
  <div class="keys">
    {#each steps as step, i (i)}
      <kbd class={{ now: time >= step.at && time < step.until, done: time >= step.until }}>{keyName(settings.keys[step.key!])}</kbd>
    {/each}
  </div>
  <strong>{label}</strong>
  <p>{info?.text}</p>
</section>

<style>
  section {
    visibility: hidden;
    position: absolute;
    z-index: 5;
    width: min(420px, 48vw);
    padding: 12px;
    pointer-events: none;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-m);
    background: var(--plate);
    color: var(--text);
    box-shadow: 0 10px 42px #0009;
  }

  /* Its canvas has to stay, or the graphics would be set up again for every one of them. */
  .off {
    left: 0;
    top: 0;
  }

  header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    padding: 0 2px 10px;
    font-size: 16px;
    font-weight: 600;
  }

  small {
    font-weight: 500;
  }

  .screen {
    position: relative;
    max-height: 34vh;
    margin: auto;
    overflow: hidden;
    border-radius: 6px;
    background: #060607;
    box-shadow: inset 0 0 0 1px #ffffff10;
  }

  canvas {
    display: block;
    width: 100% !important;
    height: 100% !important;
    transition: opacity 200ms;
  }

  .dark {
    opacity: 0;
  }

  .meters {
    position: absolute;
    top: 10px;
    left: 0;
    right: 0;
    display: grid;
    justify-content: center;
    gap: 5px;
  }

  .screen b {
    position: absolute;
    translate: -50% -190%;
    font-size: 17px;
    font-weight: 700;
    color: #ffd9a8;
    text-shadow: 0 0 3px #000, 0 1px 3px #000;
    animation: rise 700ms ease-out;
  }

  @keyframes rise {
    from { translate: -50% -90%; }
  }

  .pointer {
    position: absolute;
    width: 24px;
    height: 24px;
    translate: -50% -50%;
    fill: none;
    stroke: #fff;
    stroke-width: 1.8;
    stroke-linecap: round;
    filter: drop-shadow(0 0 2px #000) drop-shadow(0 0 1px #000);
  }

  .pointer circle {
    opacity: 0;
    transform: scale(0.4);
    stroke: #ff9a5c;
    transition: opacity 160ms, transform 160ms;
  }

  .clicked circle {
    opacity: 1;
    transform: none;
  }

  .keys {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
    margin-top: 12px;
  }

  kbd {
    padding: 3px 9px;
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    border-radius: 5px;
    background: var(--led-off);
    color: var(--text-soft);
    transition: background 90ms, color 90ms, translate 90ms;
  }

  .now {
    translate: 0 1px;
    background: #ff7a45;
    color: #18181b;
  }

  .done {
    opacity: 0.5;
  }

  strong {
    display: block;
    margin-top: 8px;
    text-align: center;
    font-size: 14px;
    font-weight: 600;
  }

  p {
    margin: 10px 2px 0;
    color: var(--text-soft);
    font-size: 14px;
    line-height: 1.4;
  }

  @media (max-height: 440px) {
    section { padding: 7px; }
    .screen { max-height: 30vh; }
    p { font-size: 13px; }
  }
</style>
