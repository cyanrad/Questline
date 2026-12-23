<script lang="ts">
  import { ringPoints } from '../lib/tree.js';
  import PixelNumber from '../ui/PixelNumber.svelte';

  let {
    level,
    fill,
    tone,
    root,
    size = 88,
    glow = false,
  }: {
    /** Null for a skill that doesn't exist yet. */
    level: number | null;
    /** Progress to the next level, 0 to 1. */
    fill: number;
    tone: string;
    /** Roots are hexagons. */
    root: boolean;
    size?: number;
    /** Lights the outline, for a skill that is selected or can be chosen. */
    glow?: boolean;
  } = $props();

  const LIGHTS = 24;
  const lit = $derived(Math.floor(fill * LIGHTS));
  // Every tenth level adds a rank mark above the skill.
  const ranks = $derived(Math.min(Math.floor((level ?? 0) / 10), 5));
  const points = $derived(ringPoints(LIGHTS, 33, root));

  const outline = (radius: number) =>
    root
      ? `M${ringPoints(6, radius, true).map((p) => `${p.x} ${p.y}`).join('L')}Z`
      : `M0 ${-radius}A${radius} ${radius} 0 1 1 0 ${radius}A${radius} ${radius} 0 1 1 0 ${-radius}Z`;
</script>

<div class={['badge', { glow, grown: !!level }]} style:--tone={tone} style:--size="{size}px">
  <svg viewBox="-44 -44 88 88" aria-hidden="true">
    <path class="plate" d={outline(41)} />
    <path class="bevel" d={outline(40)} />
    {#each points as p, i (i)}
      <circle class={{ on: i < lit }} cx={p.x} cy={p.y} r="1.9" />
    {/each}
    <path class="core" d={outline(25)} />
    {#each { length: ranks }, i}
      <path class="rank" transform="translate({(i - (ranks - 1) / 2) * 13} -41)" d="M0-6 6 0 0 6-6 0Z" />
    {/each}
  </svg>
  <div class="level">
    {#if level !== null}
      <PixelNumber value={level} tone={level ? 'var(--text)' : 'var(--groove)'} size={(size / 88) * 2} still />
    {/if}
  </div>
</div>

<style>
  .badge {
    position: relative;
    width: var(--size);
    height: var(--size);
  }

  svg {
    position: absolute;
    inset: 0;
    overflow: visible;
  }

  .plate {
    fill: var(--plate);
    stroke: var(--edge);
    stroke-width: 2;
    filter: drop-shadow(var(--shadow-icon));
  }

  .bevel {
    fill: none;
    stroke: color-mix(in srgb, var(--tone) 40%, transparent);
    transition: stroke var(--quick);
  }

  .badge:hover .bevel {
    stroke: color-mix(in srgb, var(--tone) 80%, transparent);
  }

  .glow .bevel {
    stroke: var(--tone);
    stroke-width: 2;
    filter: drop-shadow(0 0 6px var(--tone));
  }

  circle {
    fill: var(--led-off);
  }

  .on {
    fill: var(--tone);
    filter: drop-shadow(0 0 2.5px var(--tone));
  }

  .core {
    fill: var(--well);
    stroke: var(--edge);
    stroke-width: 1.5;
  }

  .grown .core {
    fill: color-mix(in srgb, var(--tone) 24%, var(--well));
    stroke: color-mix(in srgb, var(--tone) 55%, var(--edge));
  }

  .rank {
    fill: var(--tone);
    stroke: var(--bg);
    stroke-width: 1.5;
  }

  .level {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
  }
</style>
