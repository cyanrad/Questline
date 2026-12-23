<script lang="ts">
  import { untrack } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { DOT_ROWS, layoutDots } from '../lib/dots.js';

  let { value, tone, pitch = 2.5 }: { value: number; tone: string; pitch?: number } = $props();

  let shown = $state(untrack(() => value));

  // Count toward a new value the way a scoreboard does.
  $effect(() => {
    const to = value;
    const from = untrack(() => shown);
    if (from === to) return;
    if (prefersReducedMotion.current) {
      shown = to;
      return;
    }
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const t = Math.min(Math.max(now - start, 0) / 650, 1);
      shown = Math.round(from + (to - from) * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  });

  const layout = $derived(layoutDots(String(shown)));
</script>

<svg
  width={layout.columns * pitch}
  height={DOT_ROWS * pitch}
  viewBox="0 0 {layout.columns} {DOT_ROWS}"
  style:--tone={tone}
  role="img"
  aria-label={String(value)}
>
  {#each layout.dots as dot (`${dot.x}:${dot.y}`)}
    <circle cx={dot.x + 0.5} cy={dot.y + 0.5} r="0.42" class={{ lit: dot.lit }} />
  {/each}
</svg>

<style>
  svg {
    display: block;
    overflow: visible;
    filter: drop-shadow(0 0 3px color-mix(in srgb, var(--tone) 45%, transparent));
  }

  circle {
    fill: var(--led-off);
  }

  .lit {
    fill: var(--tone);
  }
</style>
