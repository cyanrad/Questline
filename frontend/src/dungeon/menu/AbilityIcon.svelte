<script lang="ts">
  import type { AbilityId } from '../data/abilities.ts';
  import { ABILITY_GLYPHS } from '../data/glyphs.ts';
  import { ICONS } from '../data/icons.ts';
  import Glyph from './Glyph.svelte';

  /** `ready` is how much of it is there again, from 0 to 1. The rest of it lies in the dark. */
  let { id, size = 48, ready = 1 }: { id: AbilityId; size?: number; ready?: number } = $props();

  const icon = $derived(ICONS[id]);
  /** What was made later only has a sign. */
  const [light, dark] = $derived(icon?.ground ?? ['#5c4a3c', '#17120f']);
</script>

<span class="icon" style:width="{size}px" style:height="{size}px">
  {#snippet picture()}
    {#if icon}
      <svg viewBox="-24 -24 48 48" aria-hidden="true">
        {#each icon.strokes as { d, fill, line, width }, i (i)}<path {d} fill={fill ?? 'none'} stroke={line ?? 'none'} stroke-width={width} stroke-linecap="round" stroke-linejoin="round" />{/each}
      </svg>
    {:else}
      <span class="sign"><Glyph glyph={ABILITY_GLYPHS[id]} size={size * 0.62} /></span>
    {/if}
  {/snippet}
  <span class="card" style:background="radial-gradient(circle at 36% 28%, {light}, {dark} 78%)">{@render picture()}</span>
  {#if ready < 1}<span class="card rests" style:clip-path="inset(0 0 {ready * 100}% 0)" style:background={dark}>{@render picture()}</span>{/if}
</span>

<style>
  .icon {
    position: relative;
    display: block;
    flex: none;
  }

  .card {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: 23%;
    box-shadow: inset 0 0 0 1.5px #ffffff2e, inset 0 -3px 6px #0006;
  }

  .card::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    box-shadow: inset 0 0 0 1.5px #ffffff2e, inset 0 0 0 2.5px #0005;
  }

  svg {
    display: block;
    width: 100%;
    height: 100%;
    filter: drop-shadow(0 1.5px 1px #0007);
  }

  .sign {
    display: grid;
    place-items: center;
    height: 100%;
    color: #ffe3c4;
    filter: drop-shadow(0 1.5px 1px #0007);
  }

  .rests {
    transition: clip-path 90ms linear;
  }

  .rests svg,
  .rests .sign {
    opacity: 0.32;
    filter: grayscale(1);
  }
</style>
