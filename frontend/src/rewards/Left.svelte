<script lang="ts">
  import { game, type Reward } from '../game.svelte.js';
  import { formatDuration, parseDuration } from '../lib/duration.js';
  import IconButton from '../ui/IconButton.svelte';
  import Icon from '../ui/Icon.svelte';
  import { access, clock } from './access.svelte.js';

  /** `arriving` is how much was just bought and is still flying here. */
  let { reward, arriving = 0 }: { reward: Reward; arriving?: number } = $props();

  const MOST = 1_000_000;

  const timed = $derived(reward.minutes !== null);
  const rule = $derived(access.allowances.find((a) => a.rewardId === reward.id));
  const left = $derived(Math.max(reward.left - arriving, 0));
  const show = (amount: number): string => (timed ? formatDuration(amount) : String(amount));

  let editing = $state(false);
  let text = $state('');
  const typed = $derived(timed ? parseDuration(text) : /^\d+$/.test(text.trim()) ? Number(text) : null);
  const valid = $derived(typed !== null && typed <= MOST);

  function set(amount: number): void {
    game.setLeft(reward, Math.min(Math.max(amount, 0), MOST));
  }

  /** Time goes in fives, and everything else one by one. */
  function step(by: 1 | -1): void {
    const size = timed ? 5 : 1;
    set((by > 0 ? Math.floor(reward.left / size) + 1 : Math.ceil(reward.left / size) - 1) * size);
  }

  function edit(): void {
    text = show(reward.left);
    editing = true;
  }

  function finish(keep: boolean): void {
    if (!editing) return;
    editing = false;
    if (keep && valid && typed !== reward.left) set(typed!);
  }

  const focus = (node: HTMLInputElement): void => {
    node.focus();
    node.select();
  };
</script>

{#if rule}
  <div class={['left well metered', { empty: !rule.leftMs && !access.emergency }]} data-left={reward.id} title="Time left">
    <Icon name={access.emergency ? 'rescue' : rule.leftMs ? 'shield' : 'lock'} size={13} />
    {clock(rule.leftMs)}
  </div>
{:else}
<div class={['left well', { none: left === 0 }]} role="group" aria-label="{reward.title} left" data-left={reward.id}>
  <IconButton icon="less" label={timed ? '5 minutes less' : 'One less'} disabled={reward.left === 0} onclick={() => step(-1)} />
  {#if editing}
    <input
      type="text"
      class={{ invalid: !valid }}
      aria-label={timed ? 'Time left' : 'How many are left'}
      inputmode={timed ? 'text' : 'numeric'}
      autocomplete="off"
      spellcheck="false"
      bind:value={text}
      {@attach focus}
      onblur={() => finish(true)}
      onkeydown={(e) => {
        if (e.key === 'Enter') finish(valid);
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        finish(false);
      }}
    />
  {:else}
    <button type="button" class="amount" title={timed ? 'Time left' : 'How many are left'} onclick={edit}>{show(left)}</button>
  {/if}
  <IconButton icon="add" label={timed ? '5 minutes more' : 'One more'} onclick={() => step(1)} />
</div>
{/if}

<style>
  .left.metered { justify-content: center; gap: 8px; font-size: 13.5px; font-variant-numeric: tabular-nums; font-weight: 600; }
  .left.empty { color: var(--text-soft); }
  .left {
    display: flex;
    align-items: center;
    height: 30px;
    margin: 0 8px 8px;
    color: var(--tone);
  }

  .left:focus-within {
    border-color: var(--line-strong);
  }

  .left :global(button[aria-label]) {
    width: 26px;
    height: 100%;
  }

  .amount,
  input {
    flex: 1;
    min-width: 0;
    width: 0;
    height: 100%;
    padding: 0;
    border: 0;
    outline: 0;
    background: none;
    font-size: 13.5px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    text-align: center;
    white-space: nowrap;
  }

  .amount {
    cursor: text;
  }

  .none .amount {
    color: var(--text-faint);
  }

  input {
    color: var(--text);
  }

  .invalid {
    color: var(--danger);
  }

  .left:global(.landed) .amount {
    animation: land 340ms cubic-bezier(0.2, 0.9, 0.3, 1.5);
  }

  @keyframes land {
    0% { transform: scale(1.5); }
    45% { transform: scale(0.88); }
  }

  @media (hover: none) {
    .left {
      height: 38px;
    }

    .left :global(button[aria-label]) {
      width: 38px;
    }
  }
</style>
