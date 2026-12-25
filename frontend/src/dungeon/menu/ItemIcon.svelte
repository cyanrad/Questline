<script lang="ts">
  import type { ItemId } from '../data/items.ts';
  import { ARMORS, RINGS, SWORDS, type Stroke } from '../data/looks.ts';

  /**
   * The same picture as in the game. `gone` shows only its outline, for what wasn't found yet.
   * `inked` roughens its edges, which suits large ones on a splat.
   */
  let { item, size = 48, gone = false, inked = false }: { item: ItemId; size?: number | string; gone?: boolean; inked?: boolean } = $props();

  const sword = $derived(SWORDS[item]);
  const armor = $derived(ARMORS[item]);
  const clip = $props.id();
</script>

{#snippet paint(strokes: Stroke[])}
  {#each strokes as { d, fill, line, width }, i (i)}
    <path {d} fill={fill ?? 'none'} stroke={line ?? 'none'} stroke-width={width} stroke-linecap="round" />
  {/each}
{/snippet}

<svg viewBox="-12 -12 24 24" width={size} height={size} class={{ gone }} aria-hidden="true">
  {#if inked}
    <filter id="{clip}-ink" filterUnits="userSpaceOnUse" x="-14" y="-14" width="28" height="28">
      <feTurbulence baseFrequency=".32" numOctaves="2" seed="4" />
      <feDisplacementMap in="SourceGraphic" scale=".55" />
    </filter>
  {/if}
  <g filter={inked ? `url(#${clip}-ink)` : undefined}>
    {#if sword}
      <g transform="rotate(-45) scale({30 / sword.long}) translate({-sword.long / 2} 0)">{@render paint(sword.strokes)}</g>
    {:else if armor}
      <g transform="translate({armor.under ? 0.8 : 0} 0) scale({armor.under ? 0.82 : 0.96})">
        <clipPath id={clip}><circle r="10" /></clipPath>
        {@render paint(armor.under ?? [])}
        <circle r="10" fill={armor.body} />
        <g clip-path="url(#{clip})">{@render paint(armor.over)}</g>
      </g>
    {:else}
      {@render paint(RINGS[item] ?? [])}
    {/if}
  </g>
</svg>

<style>
  svg {
    display: block;
    overflow: visible;
    filter: drop-shadow(0 1.5px 2px #000a);
  }

  /* A dark shape that gives away just enough. */
  .gone {
    filter: brightness(0) invert(0.27);
  }
</style>
