<script lang="ts">
  import { CONSUMABLES, RESOURCES } from '../data/goods.ts';
  import type { Made } from '../data/made.ts';

  /** Something that was found or brewed, as it looks in the game. */
  let { what, size = 40, dim = false }: { what: Made; size?: number | string; dim?: boolean } = $props();

  const look = $derived((CONSUMABLES[what] ?? RESOURCES[what])?.look ?? []);
</script>

<svg class={{ dim }} viewBox="-13 -13 26 26" width={size} height={size} aria-hidden="true">
  {#each look as { d, fill, line, width }, i (i)}
    <path {d} style:fill={fill ?? 'none'} style:stroke={line ?? 'none'} style:stroke-width={width} />
  {/each}
</svg>

<style>
  svg {
    display: block;
    overflow: visible;
    filter: drop-shadow(0 1.5px 2px #000a);
  }

  path {
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .dim {
    filter: grayscale(0.85) brightness(0.55);
  }
</style>
