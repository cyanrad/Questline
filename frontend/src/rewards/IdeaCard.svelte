<script lang="ts">
  import { Currency as Kind, type Idea, type RewardInput } from '../game.svelte.js';
  import Verdict from '../ideas/Verdict.svelte';
  import { formatDuration } from '../lib/duration.js';
  import Currency from '../ui/Currency.svelte';
  import RewardIcon from './RewardIcon.svelte';

  // A reward that isn't on the market yet.
  let { idea, reward }: { idea: Idea; reward: RewardInput } = $props();

  const kind = $derived(reward.currency === Kind.Gem ? 'gem' : 'coin');
</script>

<article style:--tone="var(--{kind})" title={reward.title}>
  <span class="picture"><RewardIcon name={reward.icon} size={58} /></span>
  <span class="title">{reward.title}</span>
  {#if reward.minutes}<span class="minutes">{formatDuration(reward.minutes)}</span>{/if}
  <span class="price"><Currency {kind} size={12} />{reward.price}</span>
  <Verdict {idea} yes="Put it on the market, locked for 7 days" />
</article>

<style>
  article {
    display: flex;
    flex-direction: column;
    align-items: center;
    height: var(--row);
    padding: calc(20 * var(--unit)) 12px calc(9 * var(--unit));
    border: 1.5px dashed color-mix(in srgb, var(--tone) 50%, transparent);
    border-radius: var(--radius-l);
    background: color-mix(in srgb, var(--tone) 4%, var(--well));
    animation: conjure 520ms cubic-bezier(0.2, 0.9, 0.3, 1.25);
  }

  .picture {
    flex: none;
    display: grid;
    place-items: center;
    height: calc(92 * var(--unit));
    color: color-mix(in srgb, var(--tone) 75%, transparent);
  }

  .picture > :global(svg) {
    width: calc(58 * var(--unit));
    height: calc(58 * var(--unit));
  }

  .title {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    font-size: clamp(13px, 14 * var(--unit), 16px);
    font-weight: 500;
    line-height: 1.3;
    text-align: center;
    overflow-wrap: anywhere;
  }

  .minutes {
    margin-top: 2px;
    color: var(--text-soft);
    font-size: 12.5px;
  }

  .price {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: auto 0 calc(4 * var(--unit));
    color: var(--tone);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  @container (max-height: 475px) {
    .title {
      -webkit-line-clamp: 1;
      line-clamp: 1;
    }
  }
</style>
