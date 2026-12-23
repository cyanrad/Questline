<script lang="ts">
  import { untrack } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { devicePixelRatio } from 'svelte/reactivity/window';
  import { PIXEL_ROWS, layoutPixels } from '../lib/pixels.js';

  let {
    value,
    tone,
    size = 2,
    still = false,
  }: {
    value: number;
    tone: string;
    /** Width of one font pixel. */
    size?: number;
    /** Shows new values at once instead of counting toward them. */
    still?: boolean;
  } = $props();

  let shown = $state(untrack(() => value));

  // Count toward a new value the way a scoreboard does.
  $effect(() => {
    const to = value;
    const from = untrack(() => shown);
    if (from === to) return;
    if (still || prefersReducedMotion.current) {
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

  const layout = $derived(layoutPixels(String(shown)));
  const path = $derived(layout.pixels.map((p) => `M${p.x} ${p.y}h1v1h-1Z`).join(''));

  // Font pixels must cover whole screen pixels, or some come out fatter than others.
  const ratio = $derived(devicePixelRatio.current ?? 1);
  const unit = $derived(Math.max(Math.round(size * ratio), 1) / ratio);
</script>

<svg
  width={layout.columns * unit}
  height={PIXEL_ROWS * unit}
  viewBox="0 0 {layout.columns} {PIXEL_ROWS}"
  style:--tone={tone}
  role="img"
  aria-label={String(value)}
>
  <path class="shadow" d={path} transform="translate(1 1)" />
  <path d={path} />
</svg>

<style>
  svg {
    display: block;
    overflow: visible;
    shape-rendering: crispEdges;
  }

  path {
    fill: var(--tone);
  }

  /* Minecraft shadows text one pixel down and right, at a quarter of its brightness. */
  .shadow {
    fill: color-mix(in srgb, var(--tone) 25%, var(--pixel-shade));
  }
</style>
