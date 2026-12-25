<script lang="ts">
  import { inkBitmap, inkImage } from '../../bosses/image.js';
  import { DIVISIONS, EMBLEMS } from '../data/divisions.ts';
  import type { Division } from '../data/nodes.ts';

  /** A helm on its splat, like behind the skill tree. */
  let { division, size }: { division: Division; size: number } = $props();

  let box = $state<HTMLElement>();
</script>

<i bind:this={box}></i>
{#if box}
  {#await inkBitmap(inkImage(division, EMBLEMS[division], DIVISIONS[division].tone, true, box), size) then src}<img {src} alt="" width={size * 0.7} height={size * 0.7} draggable="false" />{/await}
{/if}

<style>
  i {
    display: none;
  }

  img {
    flex: none;
  }
</style>
