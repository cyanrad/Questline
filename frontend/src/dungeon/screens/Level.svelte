<script lang="ts">
  import PixelNumber from '../../ui/PixelNumber.svelte';

  /** The level, and around it how much of it is there. `part` goes from 0 to 1. */
  let { level, part }: { level: number; part: number } = $props();

  const RADIUS = 21;
</script>

<div class="level" role="meter" aria-label="Level {level}" aria-valuenow={Math.round(part * 100)} aria-valuemin={0} aria-valuemax={100}>
  <svg viewBox="-24 -24 48 48">
    <circle r={RADIUS} />
    <!-- A new level begins with a new ring, so that the old one never runs backwards. -->
    {#key level}<circle class={['part', { none: !part }]} r={RADIUS} pathLength="100" stroke-dasharray="{part * 100} 200" />{/key}
  </svg>
  <PixelNumber value={level} tone="#f4f4f5" size={level > 9 ? 2 : 3} still />
</div>

<style>
  .level {
    position: relative;
    display: grid;
    place-items: center;
    width: 50px;
    height: 50px;
  }

  svg {
    position: absolute;
    inset: 0;
  }

  circle {
    fill: #060607b3;
    stroke: #34343b;
    stroke-width: 4;
  }

  /* It starts at the top. */
  .part {
    fill: none;
    stroke: #ff7a45;
    stroke-linecap: round;
    transform: rotate(-90deg);
    transition: stroke-dasharray 500ms ease-out;
  }

  .none {
    stroke: none;
  }

  .level > :global(svg:last-child) {
    position: relative;
  }
</style>
