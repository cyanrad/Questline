<script lang="ts">
  import type { Furniture } from '../../bindings/questline/core/home/models.js';
  import { IdeaKind, type Idea } from '../game.svelte.js';
  import IdeaTile from '../ideas/IdeaTile.svelte';
  import { depict } from './art.js';
  import { goalNote, share } from './goal.js';
  import ShelfWand from './ShelfWand.svelte';
  import Tile from './Tile.svelte';

  let {
    room,
    furniture,
    ideas,
    looking,
    look,
    open,
    buy,
  }: {
    room: string;
    /** What this room could still hold. */
    furniture: Furniture[];
    /** What the agent came up with for it. */
    ideas: Idea[];
    /** The idea that is shown standing in the room. */
    looking: number | null;
    look: (id: number | null) => void;
    /** Whether the room itself is owned. */
    open: boolean;
    buy: (f: Furniture, tile: HTMLElement) => void;
  } = $props();
</script>

{#if open}
  <!-- With an idea in the room, a wish is about changing that one. -->
  <ShelfWand ask={{ kind: IdeaKind.Furniture, room, again: looking ?? 0 }} label={looking ? 'Change it' : 'Suggest a piece for this room'} />
{/if}
{#each ideas as idea (idea.id)}
  {const piece = $derived(idea.furniture!)}
  <IdeaTile {idea} name={piece.name} note={piece.needs ? goalNote(piece.needs) : undefined} price={piece.price} lit={looking === idea.id} onlook={() => look(looking === idea.id ? null : idea.id)}>
    <img class="small" alt="" draggable="false" {@attach depict(piece.art)} />
  </IdeaTile>
{/each}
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
{/each}
{#if !furniture.length && !ideas.length}
  <p>Everything for this room is yours.</p>
{/if}

<style>
  img {
    display: block;
    width: 108px;
    height: 88px;
    object-fit: contain;
  }

  .small {
    height: 78px;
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
