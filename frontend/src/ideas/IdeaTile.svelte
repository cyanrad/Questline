<script lang="ts">
  import type { Snippet } from 'svelte';
  import { type Idea } from '../game.svelte.js';
  import { label } from '../home/label.svelte.js';
  import Currency from '../ui/Currency.svelte';
  import Verdict from './Verdict.svelte';

  // An idea on a shelf. It isn't for sale yet, so its edge is only sketched.
  let {
    idea,
    name,
    note,
    yes = 'Add it to the shelf',
    price,
    gems = 0,
    lit = false,
    onlook,
    children,
  }: {
    idea: Idea;
    name: string;
    note?: string;
    yes?: string;
    price: number;
    gems?: number;
    lit?: boolean;
    /** A click on it, for whatever can be looked at more closely. */
    onlook?: () => void;
    children: Snippet;
  } = $props();
</script>

<div class={['idea', { lit }]}>
  <button type="button" aria-label="{name}{note ? `. ${note}` : ''}" aria-pressed={onlook ? lit : undefined} onclick={onlook} {@attach label.on(() => ({ text: name, note }))}>
    {@render children()}
  </button>
  <span class="foot">
    <span class="price"><Currency kind="pearl" size={11} />{price}{#if gems}<Currency kind="gem" size={11} />{gems}{/if}</span>
    <Verdict {idea} {yes} />
  </span>
</div>

<style>
  .idea {
    flex: none;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    padding: 6px 6px 3px;
    border: 1.5px dashed color-mix(in srgb, var(--pearl) 55%, transparent);
    border-radius: var(--radius-m);
    background: color-mix(in srgb, var(--pearl) 5%, var(--well));
    animation: conjure 520ms cubic-bezier(0.2, 0.9, 0.3, 1.25);
  }

  .lit {
    border-color: var(--pearl);
  }

  button {
    display: grid;
    place-items: center;
    border-radius: var(--radius-s);
  }

  .foot {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .price {
    display: flex;
    align-items: center;
    gap: 5px;
    color: var(--text-soft);
    font-size: 12.5px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
</style>
