<script lang="ts">
  import { Origin } from '../../bindings/questline/core/rewards/models.js';
  import { game, type Purchase } from '../game.svelte.js';
  import { formatDuration } from '../lib/duration.js';
  import Currency from '../ui/Currency.svelte';
  import Dialog from '../ui/Dialog.svelte';
  import Icon from '../ui/Icon.svelte';
  import RewardIcon from './RewardIcon.svelte';

  let { onclose }: { onclose: () => void } = $props();

  // What came out of a chest was paid for with the chest.
  const kindOf = (p: Purchase) => (p.origin === Origin.FromChest ? 'pearl' : (p.currency as 'coin' | 'gem' | 'pearl'));
  const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
  const exact = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
</script>

<Dialog label="Purchase history" width="480px" {onclose}>
  <ul>
    {#each game.purchases as p (p.id)}
      <li class={{ used: p.redeemedAt !== null }}>
        <span class="picture" style:color="var(--{kindOf(p)})"><RewardIcon name={p.icon} size={24} /></span>
        <span class="title">{p.title}{#if p.minutes}<small>{formatDuration(p.minutes)}</small>{/if}</span>
        <span class="check" title={p.redeemedAt === null ? '' : `Used ${exact.format(p.redeemedAt)}`}>
          {#if p.redeemedAt !== null}<Icon name="check" size={13} />{/if}
        </span>
        <span class="price">{#if p.origin === Origin.FromChest}<Icon name="chest" size={13} />{:else}<Currency kind={kindOf(p)} size={11} />{p.price}{/if}</span>
        <time title={exact.format(p.boughtAt)}>{day.format(p.boughtAt)}</time>
      </li>
    {:else}
      <li class="none">Nothing bought yet</li>
    {/each}
  </ul>
</Dialog>

<style>
  ul {
    max-height: min(560px, calc(100vh - 90px));
    overflow-y: auto;
    margin: 0;
    padding: 10px 0;
    list-style: none;
  }

  li {
    display: grid;
    grid-template-columns: 24px 1fr 16px 74px 52px;
    align-items: center;
    gap: 12px;
    padding: 8px 20px;
    font-variant-numeric: tabular-nums;
  }

  .none {
    display: block;
    padding: 22px;
    text-align: center;
    color: var(--text-soft);
  }

  .used .picture,
  .used .title {
    opacity: 0.45;
  }

  .title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    margin-left: 8px;
    color: var(--text-soft);
    font-size: 12px;
  }

  .check {
    display: flex;
    color: var(--status-done);
  }

  .price {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
    font-weight: 600;
  }

  time {
    color: var(--text-soft);
    font-size: 12.5px;
    text-align: right;
  }
</style>
