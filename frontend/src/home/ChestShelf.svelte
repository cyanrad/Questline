<script lang="ts">
  import type { ChestState } from '../game.svelte.js';
  import { label } from './label.svelte.js';
  import Tile from './Tile.svelte';
  import { urlOf } from './art.js';

  let { chest, open }: { chest: ChestState; open: (tile: HTMLElement) => void } = $props();

  const left = $derived(Math.max(chest.pity - chest.commons, 0));
</script>

<div class="shop">
  {#if chest.filled}
    <Tile name="Mystery chest" hint="Hold to open" price={chest.price} was={chest.was} tone="#ffb83d" act={open}>
      <span class="chest">
        <img src={urlOf('chest-body')} alt="" draggable="false" />
        <img class="lid" src={urlOf('chest-lid')} alt="" draggable="false" />
      </span>
    </Tile>
    <!-- One light for each common chest in a row. When all are on, the next one is better. -->
    <span class="luck" {@attach label.on(() => ({ text: left ? `Rare or better after ${left} more common` : 'The next one is rare or better' }))}>
      {#each { length: chest.pity }, i}<i class={{ on: i < chest.commons }}></i>{/each}
      <i class={['star', { on: !left }]}></i>
    </span>
  {:else}
    <p>There is nothing left to find. Make a coin reward first.</p>
  {/if}
</div>

<style>
  .shop {
    display: flex;
    align-items: center;
    gap: 14px;
    margin: auto;
    padding: 0 10px;
  }

  .chest {
    position: relative;
    width: 104px;
    height: 88px;
  }

  img {
    position: absolute;
    left: 50%;
    bottom: 0;
    height: 98px;
    margin-left: -52px;
    transition: transform 200ms cubic-bezier(0.3, 1.6, 0.5, 1);
  }

  :global(.tile:hover) .lid {
    transform: translateY(-5px) rotate(-2deg);
  }

  .luck {
    display: flex;
    flex-direction: column-reverse;
    align-items: center;
    gap: 7px;
    padding: 6px;
  }

  i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--led-off);
  }

  .on {
    background: #cfd6e4;
    box-shadow: 0 0 5px #cfd6e480;
  }

  .star {
    width: 13px;
    height: 13px;
    border-radius: 0;
    clip-path: polygon(50% 0, 63% 36%, 100% 38%, 71% 61%, 81% 98%, 50% 76%, 19% 98%, 29% 61%, 0 38%, 37% 36%);
  }

  .star.on {
    background: #4fa8ff;
  }

  p {
    color: var(--text-soft);
  }
</style>
