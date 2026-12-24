<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { flip } from 'svelte/animate';
  import { Currency as Kind, IdeaKind, game, type Purchase, type Reward } from '../game.svelte.js';
  import Wand from '../ideas/Wand.svelte';
  import Currency from '../ui/Currency.svelte';
  import Icon from '../ui/Icon.svelte';
  import { PointerEffects } from '../ui/pointer.js';
  import { pay, sparks, toss } from './flights.js';
  import GrandPurchase from './GrandPurchase.svelte';
  import History from './History.svelte';
  import Hotbar from './Hotbar.svelte';
  import IdeaCard from './IdeaCard.svelte';
  import { lockedFor } from './lock.js';
  import PictureDialog from './PictureDialog.svelte';
  import RewardCard from './RewardCard.svelte';
  import RewardDialog from './RewardDialog.svelte';

  const shelves = [
    { kind: Kind.Coin, name: 'coin' as const, label: 'New reward for coins' },
    { kind: Kind.Gem, name: 'gem' as const, label: 'New reward for gems' },
  ];

  let market: HTMLElement;
  let hotbar: ReturnType<typeof Hotbar>;
  let effects: PointerEffects | undefined;
  let history = $state(false);
  /** The shelf on which the agent is being asked. */
  let asking = $state<Record<string, boolean>>({});
  let arriving = $state<number | null>(null);
  let grand = $state<{ purchase: Purchase; land: (from: DOMRect) => void } | null>(null);

  onMount(() => {
    effects = new PointerEffects(market);
    return () => effects?.stop();
  });

  async function buy(reward: Reward, socket: Element): Promise<void> {
    if (arriving !== null) return;
    await game.attempt(async () => {
      const purchase = await game.buy(reward);
      arriving = purchase.id;
      const picture = socket.querySelector('svg:last-child')!;
      const color = getComputedStyle(picture).color;
      try {
        await pay(reward.currency, reward.price, socket);
        sparks(socket.getBoundingClientRect(), color);
        let from = picture.getBoundingClientRect();
        if (reward.currency === Kind.Gem) {
          from = await new Promise<DOMRect>((land) => (grand = { purchase, land }));
          // It fades by itself while the item is already on its way.
          setTimeout(() => (grand = null), 280);
        }
        await tick();
        const slot = hotbar.slotOf(purchase);
        if (slot) await toss(picture, from, slot);
      } finally {
        arriving = null;
      }
      await tick();
      const slot = hotbar.slotOf(purchase);
      if (!slot) return;
      slot.classList.add('landed');
      setTimeout(() => slot.classList.remove('landed'), 400);
      sparks(slot.getBoundingClientRect(), color, 9);
    });
  }
</script>

<main bind:this={market} onpointermove={(e) => effects?.move(e)} onpointerleave={() => effects?.release()}>
  {#each shelves as shelf (shelf.kind)}
    <section aria-label={shelf.name === 'coin' ? 'Coin rewards' : 'Gem rewards'}>
      {#each game.rewards.filter((r) => r.currency === shelf.kind) as reward (reward.id)}
        <div animate:flip={{ duration: 220 }}><RewardCard {reward} onbuy={buy} /></div>
      {/each}
      {#each game.ideas.ideas ?? [] as idea (idea.id)}
        {#if idea.reward?.currency === shelf.kind}<IdeaCard {idea} reward={idea.reward} />{/if}
      {/each}
      <div class={['new', { asking: asking[shelf.name] }]}>
        {#if !asking[shelf.name]}
          <button type="button" title={shelf.label} aria-label={shelf.label} onclick={() => (game.editingReward = shelf.kind)}>
            <Icon name="add" size={20} />
            <Currency kind={shelf.name} size={15} />
          </button>
        {/if}
        <Wand ask={{ kind: IdeaKind.Reward, currency: shelf.kind }} label="Suggest rewards" bind:open={() => asking[shelf.name] ?? false, (on) => (asking[shelf.name] = on)} />
      </div>
    </section>
  {/each}
</main>
<Hotbar bind:this={hotbar} {arriving} onhistory={() => (history = true)} />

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
    gap: var(--between);
    padding: 12px 20px 20px;
    container-type: size;
    --between: 20px;
  }

  section {
    /* One row of each currency always fits. A card is 256 units high, and everything on it is measured in them. */
    --row: clamp(150px, (100cqh - var(--between)) / 2, 330px);
    --unit: calc(var(--row) / 256);
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(calc(168 * var(--unit)), 1fr));
    gap: var(--board-gap);
  }

  .new {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: var(--row);
    padding-bottom: calc(12 * var(--unit));
    border-radius: var(--radius-l);
    background: var(--well);
    border: 1px solid var(--edge);
    box-shadow: var(--shadow-well);
  }

  .new > button {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 14px;
    width: 100%;
    border-radius: inherit;
    color: var(--groove);
    transition: color var(--quick);
  }

  .new > button:hover {
    color: var(--text);
  }

  /* A wish takes some room to write down. */
  .asking {
    grid-column: span 2;
    padding: 12px;
  }
</style>
