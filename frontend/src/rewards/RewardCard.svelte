<script lang="ts">
  import { Currency as Kind, game, type Reward } from '../game.svelte.js';
  import { formatDuration } from '../lib/duration.js';
  import Currency from '../ui/Currency.svelte';
  import { HOLD_MS, holdable } from '../ui/holdable.js';
  import IconButton from '../ui/IconButton.svelte';
  import PixelNumber from '../ui/PixelNumber.svelte';
  import Left from './Left.svelte';
  import { lockedFor } from './lock.js';
  import RewardIcon from './RewardIcon.svelte';

  let {
    reward,
    arriving,
    onbuy,
  }: {
    reward: Reward;
    /** How much was just bought and hasn't landed yet. */
    arriving: number;
    onbuy: (reward: Reward, socket: Element) => void;
  } = $props();

  const LIGHTS = 10;
  const HINT_MS = 1100;

  const kind = $derived(reward.currency === Kind.Gem ? 'gem' : 'coin');
  const balance = $derived(kind === 'gem' ? game.balances.gems : game.balances.coins);
  const affordable = $derived(!reward.gone && balance >= reward.price);
  const lit = $derived(affordable ? LIGHTS : Math.floor((Math.max(balance, 0) / reward.price) * LIGHTS));
  const locked = $derived(lockedFor(reward.lockedUntil));

  let socket: HTMLElement;
  let hint = $state<'hold' | 'short' | null>(null);
  let timer = 0;

  function tap(): void {
    if (reward.gone) return;
    clearTimeout(timer);
    hint = affordable ? 'hold' : 'short';
    timer = window.setTimeout(() => (hint = null), HINT_MS);
  }
</script>

<article
  class={['card tiltable', { affordable, gone: reward.gone, short: hint === 'short' }]}
  style:--tone="var(--{kind})"
  style:--hold="{HOLD_MS}ms"
  data-reward={reward.id}
>
  <button
    type="button"
    class="buy"
    title={reward.title}
    aria-label={reward.gone
      ? `${reward.title}, off the market`
      : `Hold to buy ${reward.title}${reward.minutes ? `, ${formatDuration(reward.minutes)}` : ''} for ${reward.price} ${kind}s`}
    aria-disabled={!affordable}
    {@attach holdable(() => ({ enabled: affordable, onhold: () => onbuy(reward, socket), ontap: tap }))}
  >
    <span class="socket" bind:this={socket}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle class="rim" cx="50" cy="50" r="46" />
        <circle class="fill" cx="50" cy="50" r="46" pathLength="1" />
      </svg>
      <RewardIcon name={reward.icon} size={58} />
    </span>
    <span class="title">{reward.title}</span>
    {#if !reward.gone}<span class="price">
      {#if hint === 'hold'}
        <span class="hint">Hold to buy</span>
      {:else}
        {#if reward.minutes}<span class="minutes">{formatDuration(reward.minutes)}</span>{/if}
        <Currency {kind} size={12} /><PixelNumber value={reward.price} tone={affordable ? `var(--${kind})` : 'var(--text-faint)'} />
      {/if}
    </span>
    <span class="lights" aria-hidden="true">
      {#each { length: LIGHTS }, i}<i class={{ on: i < lit }}></i>{/each}
    </span>{/if}
  </button>
  <Left {reward} {arriving} />
  {#if !reward.gone}<span class="corner">
    {#if locked}
      <span class="lock" title="Locked for {locked}"><IconButton icon="lock" label="Locked for {locked}" disabled /></span>
    {/if}
    <IconButton icon="edit" label={locked ? 'Change the picture' : 'Edit'} onclick={() => (game.editingReward = reward)} />
  </span>{/if}
</article>

<style>
  .card {
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    border-radius: var(--radius-l);
    background: var(--plate);
    border: 1px solid var(--line);
    box-shadow: var(--shadow-plate);
    transition: transform 160ms ease-out, box-shadow 160ms ease-out;
  }

  .buy {
    display: flex;
    flex-direction: column;
    align-items: center;
    flex: 1;
    width: 100%;
    padding: 14px 10px 10px;
    border-radius: inherit;
    user-select: none;
    touch-action: none;
  }

  .socket {
    position: relative;
    display: grid;
    place-items: center;
    flex: none;
    width: 58px;
    height: 58px;
    border-radius: 50%;
    background: var(--well);
    box-shadow: var(--shadow-well);
    color: var(--groove);
    transition: color 260ms ease;
  }

  .affordable .socket {
    color: var(--tone);
    background: radial-gradient(circle, color-mix(in srgb, var(--tone) 22%, var(--well)), var(--well) 70%);
  }

  .socket > :global(svg:last-child) {
    width: 56%;
    height: 56%;
    transition: transform var(--hold) cubic-bezier(0.3, 0, 0.7, 1);
  }

  .buy:global(.holding) .socket > :global(svg:last-child) {
    transform: scale(1.24);
  }

  .socket svg:first-child {
    position: absolute;
    inset: -4px;
    transform: rotate(-90deg);
    overflow: visible;
  }

  circle {
    fill: none;
    stroke-width: 4;
    stroke-linecap: round;
  }

  .rim {
    stroke: var(--edge);
  }

  /* Fills while it is held, and drains quickly when it is let go. */
  .fill {
    stroke: var(--tone);
    stroke-dasharray: 1;
    stroke-dashoffset: 1;
    opacity: 0;
    filter: drop-shadow(0 0 3px var(--tone));
    transition: stroke-dashoffset 180ms ease-out, opacity 180ms;
  }

  .buy:global(.holding) .fill {
    stroke-dashoffset: 0;
    opacity: 1;
    transition: stroke-dashoffset var(--hold) linear, opacity 60ms;
  }

  .title {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    margin-top: 9px;
    font-size: 13px;
    font-weight: 500;
    line-height: 1.25;
    text-align: center;
    overflow-wrap: anywhere;
  }

  .minutes {
    margin-right: 3px;
    color: var(--text-soft);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  .price {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 18px;
    margin-top: auto;
    padding-top: 5px;
    box-sizing: content-box;
  }

  .hint {
    font-size: 12.5px;
    font-weight: 500;
    color: var(--tone);
  }

  .lights {
    display: flex;
    gap: 4px;
    margin-top: 6px;
  }

  .lights i {
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: var(--led-off);
  }

  .lights .on {
    background: var(--tone);
    box-shadow: 0 0 4px color-mix(in srgb, var(--tone) 65%, transparent);
  }

  .gone .buy {
    cursor: default;
  }

  .gone .title {
    color: var(--text-soft);
  }

  .corner {
    position: absolute;
    top: 4px;
    right: 4px;
    display: flex;
    flex-direction: column;
  }

  .corner :global(button) {
    opacity: 0;
    transition: opacity var(--quick);
  }

  .card:hover .corner :global(button),
  .corner :global(button:focus-visible) {
    opacity: 1;
  }

  .lock :global(button) {
    opacity: 0.4 !important;
  }

  .short .socket {
    animation: refuse 320ms ease;
  }

  @keyframes refuse {
    20%, 60% { transform: translateX(-5px); }
    40%, 80% { transform: translateX(5px); }
  }

  @media (hover: none) {
    /* A finger that moves scrolls, and one that rests buys. */
    .buy {
      touch-action: pan-y;
    }

    .corner {
      top: 1px;
      right: 1px;
    }

    .corner :global(button) {
      opacity: 0.75;
    }
  }
</style>
