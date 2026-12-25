<script lang="ts">
  import { game, type Purchase } from '../game.svelte.js';
  import { formatDuration } from '../lib/duration.js';
  import { HOLD_MS, holdable } from '../ui/holdable.js';
  import IconButton from '../ui/IconButton.svelte';
  import PixelNumber from '../ui/PixelNumber.svelte';
  import { use } from './flights.js';
  import RewardIcon from './RewardIcon.svelte';

  let {
    arriving,
    onhistory,
  }: {
    /** A purchase still on its way here, which shouldn't be counted yet. */
    arriving: number | null;
    onhistory: () => void;
  } = $props();

  const SLOTS = 9;

  interface Stack {
    key: string;
    /** What the whole stack looks like. */
    item: Purchase;
    items: Purchase[];
    /** How many have landed. */
    count: number;
  }

  /** The same thing at the same size stacks, whatever was paid for it. */
  export const keyOf = (p: Purchase): string => `${p.rewardId}:${p.title}:${p.minutes ?? ''}`;

  const stacks = $derived.by(() => {
    const byKey = new Map<string, Stack>();
    // Oldest first, so a stack keeps its slot as more is added.
    for (const p of game.purchases.toReversed()) {
      if (p.redeemedAt !== null) continue;
      const stack = byKey.get(keyOf(p)) ?? { key: keyOf(p), item: p, items: [], count: 0 };
      stack.items.push(p);
      if (p.id !== arriving) stack.count++;
      byKey.set(stack.key, stack);
    }
    return [...byKey.values()];
  });
  const empty = $derived(Math.max(SLOTS - stacks.length, 0));

  let bar: HTMLElement;
  let hinting = $state('');
  let timer = 0;

  export function slotOf(p: Purchase): Element | null {
    return bar.querySelector(`[data-slot="${CSS.escape(keyOf(p))}"]`);
  }

  function redeem(stack: Stack): void {
    const item = stack.items.find((p) => p.id !== arriving)!;
    const slot = slotOf(item)!;
    const picture = slot.querySelector('svg')!;
    const color = getComputedStyle(picture).color;
    void use(picture, color);
    void game.attempt(() => game.redeem(item));
  }

  function tap(stack: Stack): void {
    clearTimeout(timer);
    hinting = stack.key;
    timer = window.setTimeout(() => (hinting = ''), 1200);
  }
</script>

<div class="bar" bind:this={bar} style:--hold="{HOLD_MS}ms">
  {#each stacks as stack (stack.key)}
    <button
      type="button"
      class="slot well"
      data-slot={stack.key}
      style:--tone="var(--{stack.item.currency})"
      aria-label="Hold to use {stack.item.title}, {stack.count} left"
      {@attach holdable(() => ({ enabled: stack.count > 0, onhold: () => redeem(stack), ontap: () => tap(stack) }))}
    >
      <i class="fill"></i>
      {#if stack.count > 0}
        <RewardIcon name={stack.item.icon} size={34} />
        {#if stack.count > 1}<span class="count"><PixelNumber value={stack.count} tone="#fff" size={2} still /></span>{/if}
      {/if}
      <span class={['label', { hinting: hinting === stack.key }]}>
        {#if hinting === stack.key}
          Hold to use
        {:else}
          {stack.item.title}{#if stack.item.minutes}<small>{formatDuration(stack.item.minutes)}</small>{/if}
        {/if}
      </span>
    </button>
  {/each}
  {#each { length: empty }}<span class="slot well blank"></span>{/each}
  <span class="history"><IconButton icon="history" label="Purchase history" onclick={onhistory} /></span>
</div>

<style>
  .bar {
    --slot: clamp(36px, min(8.3vw, 9vh), 54px);
    flex: none;
    position: relative;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 5px;
    width: fit-content;
    max-width: calc(100% - 40px);
    margin: 0 auto clamp(10px, 2.6vh, 18px);
    padding: 7px 44px 7px 7px;
    border-radius: var(--radius-l);
    background: var(--plate);
    border: 1px solid var(--edge);
    box-shadow: var(--shadow-plate), 0 1px 0 var(--bevel) inset;
  }

  .slot {
    position: relative;
    display: grid;
    place-items: center;
    width: var(--slot);
    height: var(--slot);
    color: var(--tone);
    user-select: none;
  }

  button.slot:is(:hover, :focus-visible) {
    border-color: var(--line-strong);
    z-index: 2;
  }

  /* Rises while the slot is held. */
  .fill {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    overflow: hidden;
    clip-path: inset(0 round var(--radius-s));
  }

  .fill::before {
    content: '';
    position: absolute;
    inset: 0;
    background: color-mix(in srgb, var(--tone) 38%, transparent);
    transform: translateY(100%);
    transition: transform 160ms ease-out;
  }

  .slot:global(.holding) .fill::before {
    transform: none;
    transition: transform var(--hold) linear;
  }

  .slot > :global(svg) {
    position: relative;
    width: 63%;
    height: 63%;
    filter: drop-shadow(var(--shadow-icon));
  }

  .slot:global(.landed) > :global(svg) {
    animation: land 340ms cubic-bezier(0.2, 0.9, 0.3, 1.5);
  }

  .count {
    position: absolute;
    right: 4px;
    bottom: 4px;
    padding: 3px 4px 4px;
    border-radius: calc(var(--radius-s) / 2);
    background: color-mix(in srgb, var(--well) 82%, transparent);
  }

  .label {
    position: absolute;
    bottom: calc(100% + 11px);
    left: 50%;
    display: flex;
    align-items: baseline;
    gap: 7px;
    width: max-content;
    max-width: 260px;
    padding: 5px 11px;
    border-radius: var(--radius-s);
    background: var(--plate);
    box-shadow: var(--shadow-lifted);
    color: var(--text);
    font-weight: 500;
    pointer-events: none;
    opacity: 0;
    transform: translate(-50%, 4px);
    transition: opacity var(--quick), transform var(--quick);
  }

  .label.hinting {
    color: var(--tone);
  }

  small {
    color: var(--text-soft);
    font-size: 12px;
  }

  .slot:is(:hover, :focus-visible) .label,
  .label.hinting {
    opacity: 1;
    transform: translate(-50%, 0);
  }

  .history {
    position: absolute;
    right: 8px;
    top: 50%;
    transform: translateY(-50%);
  }

  @keyframes land {
    0% { transform: scale(1.6); }
    45% { transform: scale(0.82); }
  }

  /* A row of six, and another one only when it is needed. */
  @media (max-width: 640px) {
    .bar {
      --slot: calc((100vw - 20px - 7px - 44px - 2px - 5 * 5px) / 6);
      justify-content: flex-start;
      max-width: calc(100% - 20px);
      margin-bottom: 10px;
    }

    .blank:nth-child(n + 7) {
      display: none;
    }

    .history {
      right: 2px;
    }

    .label {
      max-width: 200px;
    }
  }
</style>
