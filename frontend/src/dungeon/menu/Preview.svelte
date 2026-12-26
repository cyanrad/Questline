<script lang="ts">
  import { onMount } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import type { ClassId } from '../data/abilities.ts';
  import { keyName } from '../data/keys.ts';
  import { NODES, type NodeId } from '../data/nodes.ts';
  import { DIVISIONS } from '../data/divisions.ts';
  import { description, lesson, type Lesson } from '../rules/lesson.ts';
  import { paintLesson } from '../draw/lesson.ts';
  import { settings } from '../settings.svelte.js';

  let { who }: { who: ClassId } = $props();
  let box: HTMLElement;
  let canvas: HTMLCanvasElement;
  let id = $state<Lesson | null>(null);
  let cue = $state.raw<ReturnType<typeof lesson>['cues'][number]>();
  let active = $state(false);
  const info = $derived(id && description(id));
  const school = $derived(id && id in NODES ? DIVISIONS[NODES[id as NodeId].division] : null);

  onMount(() => {
    const menu = box.parentElement!;
    let anchor: Element | null = null;
    let frame = 0;
    let timer: ReturnType<typeof setTimeout>;
    const target = (el: EventTarget | null) => el instanceof Element ? el.closest('[data-lesson]') : null;
    function hide() {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      anchor = id = null;
      cue = undefined;
    }
    function play(el: Element) {
      if (!el.isConnected || settings.asking) return hide();
      const key = el.getAttribute('data-lesson') as Lesson;
      id = key;
      let run = lesson(key, who);
      let start = performance.now();
      const g = canvas.getContext('2d')!;
      function draw(now: number) {
        if (!el.isConnected || settings.asking || !menu.contains(el) || el.getAttribute('data-lesson') !== key) return hide();
        const t = Math.max(0, (now - start - 380) / 1750);
        if (t > run.duration) {
          if (prefersReducedMotion.current) return;
          run = lesson(key, who);
          start = now;
          frame = requestAnimationFrame(draw);
          return;
        }
        cue = run.advance(t);
        active = t >= cue.at && (t - cue.at < 0.21 || !!run.c.hold);
        paintLesson(g, run, t);
        frame = requestAnimationFrame(draw);
      }
      draw(start);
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
      box.style.visibility = 'hidden';
      anchor = next;
      timer = setTimeout(() => play(next), 130);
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
    return () => { stop.abort(); hide(); };
  });
</script>

<section role="tooltip" hidden={!id} bind:this={box}>
  <header>{info?.name}{#if school?.name}<small style:color={'var(' + school.tone + ')'}>{school.name}</small>{/if}</header>
  <canvas aria-hidden="true" width="680" height="360" bind:this={canvas}></canvas>
  <div>{#if cue?.key}<kbd class={{ active }}>{keyName(settings.keys[cue.key])}</kbd>{/if}{cue?.label}</div>
  <p>{info?.text}</p>
</section>

<style>
  section {
    visibility: hidden;
    position: absolute;
    z-index: 5;
    width: min(366px, 48vw);
    padding: 12px;
    pointer-events: none;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-m);
    background: var(--plate);
    color: var(--text);
    box-shadow: 0 10px 42px #0009;
  }
  header, div { display: flex; align-items: center; gap: 10px; }
  header { justify-content: space-between; padding: 0 2px 10px; font-size: 16px; font-weight: 600; }
  small { font-weight: 500; }
  canvas { display: block; width: 100%; max-height: 28vh; object-fit: contain; background: #111115; border-radius: 6px 6px 0 0; }
  div { justify-content: center; min-height: 36px; border-radius: 0 0 6px 6px; background: #111115; color: #f4f4f5; font-size: 13px; }
  kbd { font: inherit; font-weight: 600; padding: 2px 7px; border-radius: 4px; background: #3b3b42; }
  kbd.active { background: #ffad74; color: #18181b; }
  p { margin: 10px 2px 0; color: var(--text-soft); font-size: 14px; line-height: 1.4; }
  @media(max-height: 440px) { section { padding: 7px; } canvas { max-height: 23vh; } p { font-size: 13px; } }
</style>
