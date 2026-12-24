<script module lang="ts">
  /** What each tier's card is edged with. */
  export const SHINE = ['', '#a2a8b8', '#d38a55', '#d5dce8', '#ecb94d', '#66c8a0', '#b67fe8'];
</script>

<script lang="ts">
  import type { Medal } from '../../bindings/questline/core/home/models.js';
  import { game } from '../game.svelte.js';
  import Currency from '../ui/Currency.svelte';
  import { HOLD_MS, holdable } from '../ui/holdable.js';
  import PixelNumber from '../ui/PixelNumber.svelte';
  import { depict } from './art.js';
  import { share } from './goal.js';

  let {
    medal,
    worn,
    busy,
    buy,
    wear,
    tell,
  }: { medal: Medal; worn: boolean; busy: boolean; buy: (card: HTMLElement) => void; wear: () => void; tell: (card: HTMLElement | null) => void } = $props();

  const met = $derived(medal.needs?.met ?? true);
  const affordable = $derived(game.balances.pearls >= medal.price);
  let card: HTMLElement;
  let hinting = $state(false);
  let timer = 0;

  function hint(): void {
    if (!met || !affordable) return;
    clearTimeout(timer);
    hinting = true;
    timer = window.setTimeout(() => (hinting = false), 1200);
  }

  function lean(e: PointerEvent): void {
    const box = card.getBoundingClientRect();
    card.style.setProperty('--on-x', String((e.clientX - box.x) / box.width));
    card.style.setProperty('--on-y', String((e.clientY - box.y) / box.height));
  }
</script>

<div class="pocket">
  <button
    type="button"
    class={['card', { owned: medal.owned, met, worn }]}
    bind:this={card}
    style:--shine={SHINE[medal.tier]}
    style:--hold="{HOLD_MS}ms"
    aria-label="{medal.owned ? (worn ? 'Take off' : 'Wear') : met ? 'Hold to claim' : 'Locked'}: {medal.name}{medal.owned ? '' : `, ${medal.price} pearls`}{met ? '' : `. ${medal.needs?.text}`}. {medal.story}"
    aria-pressed={medal.owned ? worn : undefined}
    onpointermove={medal.owned ? lean : undefined}
    onpointerenter={() => tell(card)}
    onpointerleave={() => tell(null)}
    onfocus={() => card.matches(':focus-visible') && tell(card)}
    onblur={() => tell(null)}
    {@attach holdable(() => ({ enabled: !medal.owned && met && affordable && !busy, onhold: () => buy(card), ontap: () => (medal.owned ? wear() : hint()) }))}
  >
    <i class="fill"></i>
    <img alt="" draggable="false" {@attach depict(`medal-${medal.key}`)} />
    <b>{medal.name}</b>
    <span class="foot">
      {#if medal.owned}
        <span class="pin"></span>
      {:else if !met && medal.needs}
        <small>{medal.needs.text}</small>
        <span class="progress"><i style:transform="scaleX({share(medal.needs)})"></i></span>
      {:else if hinting}
        <small>Hold to claim</small>
      {:else}
        <span class="price"><Currency kind="pearl" size={11} />{#if medal.was}<s>{medal.was}</s>{/if}<PixelNumber value={medal.price} tone={affordable ? '#e4d8f2' : '#8a7a94'} still /></span>
      {/if}
    </span>
    {#if medal.owned}<i class="foil"></i>{/if}
  </button>
</div>

<style>
  .pocket {
    min-width: 0;
    min-height: 0;
    border-radius: 8px;
    background: #2a1e31;
    box-shadow: inset 0 2px 7px #100a14b3, 0 1px 0 #ffffff14;
    perspective: 700px;
  }

  .card {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 100%;
    height: 100%;
    padding: 8px 8px 10px;
    overflow: hidden;
    border-radius: 8px;
    color: #cbbcd2;
    user-select: none;
    touch-action: none;
  }

  img {
    position: relative;
    flex: 1;
    min-height: 0;
    width: 100%;
    object-fit: contain;
    filter: brightness(0.2) saturate(0.4);
    transition: filter 220ms ease;
  }

  .met img {
    filter: brightness(0.62) saturate(0.7);
  }

  .met:is(:hover, :focus-visible) img {
    filter: brightness(0.92) saturate(0.95);
  }

  .owned img {
    filter: none;
  }

  b {
    position: relative;
    max-width: 100%;
    margin-top: 5px;
    font-size: 13px;
    font-weight: 600;
    line-height: 1.2;
    text-align: center;
  }

  .foot {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    width: 100%;
    height: 36px;
    margin-top: 3px;
  }

  small {
    color: #a18fac;
    font-size: 11px;
    line-height: 1.2;
    text-align: center;
  }

  .progress {
    position: relative;
    width: 70%;
    height: 4px;
    overflow: hidden;
    border-radius: 2px;
    background: #17101c;
  }

  .progress i {
    position: absolute;
    inset: 0;
    background: var(--shine);
    transform-origin: 0 50%;
  }

  .price {
    display: flex;
    align-items: center;
    gap: 6px;
    color: #e4d8f2;
  }

  s {
    color: #a18fac;
    font-size: 12px;
  }

  .fill {
    position: absolute;
    inset: 0;
    background: color-mix(in srgb, var(--shine) 32%, transparent);
    transform: translateY(101%);
    transition: transform 160ms ease-out;
  }

  .card:global(.holding) .fill {
    transform: none;
    transition: transform var(--hold) linear;
  }

  /* A real card, slid into its pocket. */
  .owned {
    background: linear-gradient(160deg, color-mix(in srgb, var(--shine) 30%, #4a3a52), #44344c 58%, color-mix(in srgb, var(--shine) 18%, #3a2c42));
    box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--shine) 78%, #2a1e31), inset 0 0 0 4px #2a1e3180, 0 3px 8px #100a1499;
    color: #fff2e2;
    transition: transform 170ms ease-out;
  }

  .owned:hover {
    transform: rotateX(calc((0.5 - var(--on-y, 0.5)) * 18deg)) rotateY(calc((var(--on-x, 0.5) - 0.5) * 22deg)) scale(1.04);
    z-index: 1;
  }

  .owned .foot {
    height: 16px;
  }

  .pin {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: #221828;
    box-shadow: inset 0 1px 1px #000a, 0 1px 0 #ffffff24;
    transition: background var(--quick), box-shadow var(--quick);
  }

  .worn .pin {
    background: var(--shine);
    box-shadow: 0 0 8px var(--shine);
  }

  .foil {
    position: absolute;
    inset: -40%;
    background: linear-gradient(112deg, transparent 42%, #ffffff30 50%, transparent 58%);
    transform: translateX(calc((var(--on-x, 0) - 0.5) * 90%));
    pointer-events: none;
    opacity: 0;
    transition: opacity 200ms;
  }

  .owned:hover .foil {
    opacity: 1;
  }

  .card:global(.shown) {
    position: relative;
    z-index: 20;
    box-shadow: inset 0 0 0 2px var(--shine), 0 24px 60px #000000b3, 0 0 60px color-mix(in srgb, var(--shine) 45%, transparent);
  }

  .pocket:has(:global(.shown)) {
    position: relative;
    z-index: 20;
    perspective: none;
  }
</style>
