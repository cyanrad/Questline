<script lang="ts">
  import { onMount } from 'svelte';
  import { flip } from 'svelte/animate';
  import { Currency as Kind, game, type Purchase, type Reward } from '../game.svelte.js';
  import Currency from '../ui/Currency.svelte';
  import Icon from '../ui/Icon.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import { PointerEffects } from '../ui/pointer.js';
  import { pay, sparks, toss } from './flights.js';
  import GrandPurchase from './GrandPurchase.svelte';
  import History from './History.svelte';
  import Restrictors from './Restrictors.svelte';
  import { access } from './access.svelte.js';
  import { lockedFor } from './lock.js';
  import PictureDialog from './PictureDialog.svelte';
  import RewardCard from './RewardCard.svelte';
  import RewardDialog from './RewardDialog.svelte';

  const shelves = [
    { kind: Kind.Coin, name: 'coin' as const, label: 'New reward for coins' },
    { kind: Kind.Gem, name: 'gem' as const, label: 'New reward for gems' },
  ];

  let market: HTMLElement;
  let effects: PointerEffects | undefined;
  let history = $state(false);
  let buying = false;
  /** What was just bought and hasn't landed yet. */
  let arriving = $state<{ id: number; amount: number } | null>(null);
  let grand = $state<{ purchase: Purchase; land: (from: DOMRect) => void } | null>(null);

  onMount(() => {
    effects = new PointerEffects(market);
    return () => effects?.stop();
  });

  // Something taken off the market stays until it is used up.
  const shown = $derived(game.rewards.filter((r) => !r.gone || r.left > 0));

  async function buy(reward: Reward, socket: Element): Promise<void> {
    if (buying) return;
    buying = true;
    await game.attempt(async () => {
      const picture = socket.querySelector('svg:last-child')!;
      const color = getComputedStyle(picture).color;
      const strip = () => market?.querySelector(`[data-left="${reward.id}"]`);
      try {
        const purchase = await game.buy(reward);
        void access.refresh();
        arriving = { id: reward.id, amount: purchase.minutes ?? 1 };
        await pay(reward.currency, reward.price, socket);
        sparks(socket.getBoundingClientRect(), color);
        let from = picture.getBoundingClientRect();
        if (reward.currency === Kind.Gem) {
          from = await new Promise<DOMRect>((land) => (grand = { purchase, land }));
          // It fades by itself while the item is already on its way.
          setTimeout(() => (grand = null), 280);
        }
        const into = strip();
        if (into) await toss(picture, from, into);
      } finally {
        arriving = null;
        buying = false;
      }
      const landed = strip();
      if (!landed) return;
      landed.classList.add('landed');
      setTimeout(() => landed.classList.remove('landed'), 400);
      sparks(landed.getBoundingClientRect(), color, 9);
    });
  }
</script>

<Restrictors />
<main bind:this={market} onpointermove={(e) => effects?.move(e)} onpointerleave={() => effects?.release()}>
  {#each shelves as shelf (shelf.kind)}
    <section aria-label={shelf.name === 'coin' ? 'Coin rewards' : 'Gem rewards'}>
      {#each shown.filter((r) => r.currency === shelf.kind) as reward (reward.id)}
        <div animate:flip={{ duration: 220 }}><RewardCard {reward} arriving={arriving?.id === reward.id ? arriving.amount : 0} onbuy={buy} /></div>
      {/each}
      <button type="button" class="new" title={shelf.label} aria-label={shelf.label} onclick={() => (game.editingReward = shelf.kind)}>
        <Icon name="add" size={20} />
        <Currency kind={shelf.name} size={15} />
      </button>
    </section>
  {/each}
</main>
<span class="history"><IconButton icon="history" label="Purchase history" onclick={() => (history = true)} /></span>

{#if grand}
  <GrandPurchase purchase={grand.purchase} onend={grand.land} />
{/if}
{#if history}
  <History onclose={() => (history = false)} />
{/if}
{#if typeof game.editingReward === 'object' && game.editingReward && lockedFor(game.editingReward.lockedUntil)}
  <PictureDialog reward={game.editingReward} onclose={() => (game.editingReward = null)} />
{:else if game.editingReward}
  <RewardDialog subject={game.editingReward} onclose={() => (game.editingReward = null)} />
{/if}

<style>
  main {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 20px;
    /* The last row can be scrolled clear of the history button. */
    padding: 12px 20px 56px;
  }

  section {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(146px, 1fr));
    gap: var(--board-gap);
  }

  .new {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 14px;
    min-height: 178px;
    border-radius: var(--radius-l);
    background: var(--well);
    border: 1px solid var(--edge);
    box-shadow: var(--shadow-well);
    color: var(--groove);
    transition: color var(--quick);
  }

  .new:hover {
    color: var(--text);
  }

  /* Takes no room, right below the market, so it clears the tabs of a phone by itself. */
  .history {
    position: relative;
    flex: none;
    height: 0;
  }

  .history > :global(button) {
    position: absolute;
    right: 16px;
    bottom: 12px;
    border-radius: var(--radius-s);
    background: var(--plate);
    border: 1px solid var(--edge);
    box-shadow: var(--shadow-plate);
  }

  @media (max-width: 640px) {
    main {
      gap: 12px;
      padding: 4px 12px 60px;
    }

    section {
      --board-gap: 10px;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .new {
      min-height: 100px;
    }
  }
</style>
