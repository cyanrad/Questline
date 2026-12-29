<script lang="ts">
  import { game } from '../game.svelte.js';
  import ConfirmButton from '../ui/ConfirmButton.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import type { Talk } from './talk.svelte.js';

  // Starts a new conversation, or goes back to an earlier one.
  let { talk, opened }: { talk: Talk; opened: () => void } = $props();

  let listing = $state(false);
  let root: HTMLElement;

  function open(id: number): void {
    listing = false;
    void game.attempt(async () => {
      await talk.open(id);
      opened();
    });
  }
</script>

<svelte:window onpointerdown={(e) => listing && !root.contains(e.target as Node) && (listing = false)} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="corner"
  bind:this={root}
  onkeydown={(e) => {
    if (e.key !== 'Escape' || !listing) return;
    e.preventDefault();
    e.stopPropagation();
    listing = false;
  }}
>
  <IconButton icon="add" label="New conversation" disabled={talk.id === 0} onclick={() => open(0)} />
  {#if talk.chats.length}
    <IconButton icon="history" label="Conversations" lit={listing} aria-expanded={listing} onclick={() => (listing = !listing)} />
  {/if}
  {#if listing}
    <ul>
      {#each talk.chats as chat (chat.id)}
        <li>
          <button type="button" class={{ here: chat.id === talk.id }} onclick={() => open(chat.id)}>{chat.title}</button>
          <ConfirmButton icon="trash" openIcon="trashOpen" label="Delete" confirm={() => void game.attempt(() => talk.remove(chat.id))} />
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .corner {
    position: relative;
    display: flex;
    user-select: none;
  }

  ul {
    position: absolute;
    z-index: 4;
    top: calc(100% + 5px);
    right: 0;
    width: var(--list, min(300px, calc(100vw - 24px)));
    max-height: min(420px, 55vh);
    margin: 0;
    padding: 5px;
    overflow-y: auto;
    border: 1px solid var(--edge);
    border-radius: var(--radius-m);
    background: var(--plate);
    box-shadow: var(--shadow-lifted);
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    border-radius: var(--radius-s);
  }

  li:hover {
    background: var(--tint);
  }

  li > button {
    flex: 1;
    min-width: 0;
    padding: 7px 9px;
    overflow: hidden;
    color: var(--text-soft);
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  li > button:is(:hover, .here) {
    color: var(--text);
  }

  li > :global(.confirm:not(.open)) {
    opacity: 0;
  }

  li:hover > :global(.confirm),
  li > :global(.confirm:focus-within) {
    opacity: 1;
  }

  @media (hover: none) {
    li > button {
      padding: 11px 9px;
    }

    li > :global(.confirm:not(.open)) {
      opacity: 0.7;
    }
  }
</style>
