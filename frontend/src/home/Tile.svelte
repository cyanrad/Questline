<script lang="ts">
  import type { Snippet } from 'svelte';
  import { game } from '../game.svelte.js';
  import Currency from '../ui/Currency.svelte';
  import { HOLD_MS, holdable } from '../ui/holdable.js';
  import PixelNumber from '../ui/PixelNumber.svelte';
  import { label } from './label.svelte.js';

  // Something on a shelf. With a price it has to be held, and without one a click is enough.
  let {
    name,
    note,
    hint = 'Hold to unlock',
    price = null,
    was = 0,
    gems = 0,
    progress = null,
    tone = 'var(--pearl)',
    ready = true,
    lit = false,
    dim = false,
    hold = price !== null,
    act,
    ontap,
    children,
  }: {
    name: string;
    note?: string;
    hint?: string;
    price?: number | null;
    /** The full price, if it is on offer. */
    was?: number;
    /** What it costs on top of the pearls. */
    gems?: number;
    /** How close it is to being for sale, from 0 to 1. Shown instead of a price. */
    progress?: number | null;
    tone?: string;
    /** Whether it can be acted on at all. */
    ready?: boolean;
    lit?: boolean;
    dim?: boolean;
    hold?: boolean;
    act: (tile: HTMLElement) => void;
    ontap?: (tile: HTMLElement) => void;
    children: Snippet;
  } = $props();

  let tile: HTMLElement;
  let hinting = $state(false);
  let timer = 0;

  const affordable = $derived(price === null || (game.balances.pearls >= price && game.balances.gems >= gems));

  function tap(): void {
    if (ontap) ontap(tile);
    if (!ready || !affordable) return;
    clearTimeout(timer);
    hinting = true;
    timer = window.setTimeout(() => (hinting = false), 1200);
  }
</script>

<button
  type="button"
  class={['tile', { lit, dim: dim || !affordable }]}
  bind:this={tile}
  style:--tone={tone}
  style:--hold="{HOLD_MS}ms"
  aria-label="{hold ? `${hint}: ` : ''}{name}{price === null ? '' : `, ${price} pearls${gems ? ` and ${gems} gems` : ''}`}"
  {@attach label.on(() => (hinting ? { text: hint } : { text: name, note }))}
  {@attach holdable(() => ({
    enabled: hold && ready && affordable,
    onhold: () => act(tile),
    ontap: () => (hold ? tap() : act(tile)),
  }))}
>
  <i class="fill"></i>
  <span class="face">{@render children()}</span>
  {#if progress !== null}
    <span class="progress"><i style:transform="scaleX({progress})"></i></span>
  {:else if price !== null}
    <span class="price">
      <Currency kind="pearl" size={11} />{#if was}<s>{was}</s>{/if}<PixelNumber value={price} tone={game.balances.pearls >= price ? 'var(--pearl)' : 'var(--text-faint)'} still />
      {#if gems}<Currency kind="gem" size={11} /><PixelNumber value={gems} tone={game.balances.gems >= gems ? 'var(--gem)' : 'var(--text-faint)'} still />{/if}
    </span>
  {/if}
</button>

<style>
  .tile {
    position: relative;
    flex: none;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 7px;
    padding: 8px;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: var(--radius-m);
    background: var(--well);
    box-shadow: var(--shadow-well);
    user-select: none;
    transition: border-color var(--quick);
  }

  .tile:is(:hover, :focus-visible) {
    border-color: var(--line-strong);
  }

  .lit,
  .lit:is(:hover, :focus-visible) {
    border-color: var(--tone);
    box-shadow: var(--shadow-well), 0 0 12px color-mix(in srgb, var(--tone) 35%, transparent);
  }

  /* Rises while it is held. */
  .fill {
    position: absolute;
    inset: 0;
    background: color-mix(in srgb, var(--tone) 34%, transparent);
    transform: translateY(101%);
    transition: transform 160ms ease-out;
  }

  .tile:global(.holding) .fill {
    transform: none;
    transition: transform var(--hold) linear;
  }

  .face {
    position: relative;
    display: grid;
    place-items: center;
    transition: opacity var(--quick), transform var(--hold) cubic-bezier(0.3, 0, 0.7, 1);
  }

  .dim .face {
    opacity: 0.45;
  }

  .dim:is(:hover, :focus-visible) .face {
    opacity: 0.8;
  }

  .tile:global(.holding) .face {
    transform: scale(1.1);
  }

  .progress {
    position: relative;
    width: 72px;
    height: 5px;
    margin: 5.5px 0;
    overflow: hidden;
    border-radius: var(--radius-s);
    background: var(--led-off);
  }

  .progress i {
    position: absolute;
    inset: 0;
    background: var(--text-soft);
    transform-origin: 0 50%;
  }

  .price {
    position: relative;
    display: flex;
    align-items: center;
    gap: 6px;
    height: 16px;
  }

  s {
    color: var(--text-faint);
    font-size: 12px;
  }
</style>
