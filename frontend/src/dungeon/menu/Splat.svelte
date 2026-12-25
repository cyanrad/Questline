<script lang="ts">
  import { inkBitmap, inkImage } from '../../bosses/image.js';
  import type { Style } from '../data/items.ts';
  import { STYLES } from '../data/styles.ts';

  /** Fills what it is put in. `size` is how large that gets, for the sharpness of the picture. */
  let { style, size }: { style: Style; size: number } = $props();

  let box = $state<HTMLElement>();
  const { tone, ink } = $derived(STYLES[style]);
</script>

<span bind:this={box}>
  {#if box}
    {#await inkBitmap(inkImage(`splat ${style}`, ink, tone, true, box), size) then src}<img {src} alt="" draggable="false" />{/await}
  {/if}
</span>

<style>
  span {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  img {
    display: block;
    width: 100%;
    height: 100%;
  }
</style>
