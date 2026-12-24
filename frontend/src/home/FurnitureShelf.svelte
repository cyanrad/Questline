<script lang="ts">
  import type { Furniture } from '../../bindings/questline/core/home/models.js';
  import { depict } from './art.js';
  import { goalNote, share } from './goal.js';
  import Tile from './Tile.svelte';

  let {
    furniture,
    open,
    buy,
  }: {
    /** What this room could still hold. */
    furniture: Furniture[];
    /** Whether the room itself is owned. */
    open: boolean;
    buy: (f: Furniture, tile: HTMLElement) => void;
  } = $props();
</script>

{#each furniture as piece (piece.key)}
  {const ready = $derived(open && (piece.needs?.met ?? true))}
  <Tile
    name={piece.name}
    note={ready ? undefined : piece.needs && !piece.needs.met ? goalNote(piece.needs) : undefined}
    price={piece.price}
    was={piece.was}
    progress={piece.needs && !piece.needs.met ? share(piece.needs) : null}
    {ready}
    act={(tile) => buy(piece, tile)}
  >
    <img class={{ hidden: piece.needs && !piece.needs.met }} alt="" draggable="false" {@attach depict(piece.art)} />
  </Tile>
{:else}
  <p>Everything for this room is yours.</p>
{/each}

<style>
  img {
    display: block;
    width: 108px;
    height: 88px;
    object-fit: contain;
  }

  /* Only its shape, until it has been earned. */
  .hidden {
    filter: brightness(0.34) saturate(0.45) contrast(0.9);
  }

  p {
    margin: auto;
    padding: 0 24px;
    color: var(--text-soft);
  }
</style>
