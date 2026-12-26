<script lang="ts">
  import { onMount } from 'svelte';
  import { Rewards } from '../../bindings/questline/api/index.js';
  import * as Local from '../../bindings/questline/client/localrules.js';
  import { phone } from '../lib/phone.js';
  import { game } from '../game.svelte.js';
  import IconButton from '../ui/IconButton.svelte';
  import ConfirmButton from '../ui/ConfirmButton.svelte';
  import { access, clock } from './access.svelte.js';
  import { lockedFor } from './lock.js';

  let open = $state(false);
  let status = $state('');
  let installing = $state(false);
  let extension = $state(false);
  async function checkDevice() {
    status = phone ? (phone.restricting() ? 'phone' : 'off') : await Local.Status().catch(() => 'off');
  }

  async function enable() {
    if (phone) return phone.restrictors();
    installing = true;
    await game.attempt(async () => {
      await Local.Enable();
      await checkDevice();
    });
    installing = false;
  }
  let busy = $state(false);
  let selection = $state<Record<number, number>>({});
  const timed = $derived(game.rewards.filter((r) => !r.gone && r.minutes));

  onMount(() => {
    let stopped = false;
    let timer = 0;
    async function poll() {
      if (open) void checkDevice();
      await access.refresh();
      if (!stopped) timer = window.setTimeout(poll, 1000);
    }
    void poll();
    return () => { stopped = true; clearTimeout(timer); };
  });

  async function change(action: () => Promise<unknown>) {
    if (busy) return;
    busy = true;
    await game.attempt(async () => {
      await action();
      selection = {};
      await access.refresh();
    });
    busy = false;
  }
</script>

<div class="controls plate">
  <IconButton icon="shield" label="Restrictors" lit={open} aria-expanded={open} onclick={() => (open = !open)} />
  {#if access.emergency}
    <span class="count" title="Emergency mode">{clock(access.emergency)}</span>
  {:else if access.rules.some((r) => r.rewardId)}
    <IconButton icon="rescue" tone="var(--danger)" label="Emergency mode · Unlock everything for 10 minutes" disabled={busy} onclick={() => change(() => Rewards.Emergency())} />
  {/if}
</div>
{#if open}
  <section class="plate" aria-label="Restrictors">
    <header>
      <strong>Restrictors</strong>
      <IconButton icon="robot" label="Ask the robot for a restrictor" onclick={() => game.go('robot')} />
      {#if access.rules.some((r) => r.rewardId)}
        <button type="button" class="rescue" disabled={busy || !!access.emergency} onclick={() => change(() => Rewards.Emergency())}>
          {access.emergency ? 'Everything unlocked' : 'Emergency · 10 min'}
        </button>
      {/if}
      <IconButton icon="close" label="Close" onclick={() => (open = false)} />
    </header>
    {#if status === 'off'}
      <div class="setup">
        <small>{phone ? 'Enable Questline Restrictors in Accessibility.' : 'Runs at login and after tray Quit. Restricted apps get a close request.'}</small>
        <button type="button" disabled={installing} onclick={enable}>{phone ? 'Accessibility' : 'Enable on this PC'}</button>
      </div>
    {:else if status === 'preview'}
      <small>Use the Windows release to enable this PC.</small>
    {:else if status && !phone}
      <div class="setup">
        <small>{status === 'offline' ? 'Helper offline' : status === 'browser' ? 'Apps and browser connected' : 'Apps connected · Browser missing'}</small>
        <button type="button" onclick={() => game.attempt(async () => { await Local.Extension(); extension = true; })}>Extension folder</button>
      </div>
      {#if extension}<small>In each browser, open Extensions, enable Developer mode and load the unpacked folder.</small>{/if}
    {:else if status === 'phone'}
      <small>Accessibility enabled</small>
    {/if}
    {#if access.error}<small role="alert">{access.error}</small>
    {:else if !access.rules.length}<small>Ask the robot to restrict an app or site.</small>{/if}
    {#each access.rules as rule (rule.id)}
      {const lock = $derived(lockedFor(rule.lockedUntil, access.now))}
      {const chosen = $derived(selection[rule.id] ?? rule.rewardId)}
      <div class="row">
        <div class="target">
          <strong>{rule.name}</strong>
          <small>{[rule.sites, rule.windows, rule.android].flat().filter(Boolean).join(' · ')}</small>
        </div>
        {#if lock}
          <span>{timed.find((r) => r.id === rule.rewardId)?.title ?? 'Detached'}</span>
          <small>Locked {lock}</small>
        {:else}
          <select aria-label={'Time reward for ' + rule.name} value={chosen} onchange={(e) => (selection[rule.id] = Number(e.currentTarget.value))}>
            <option value={0}>{rule.rewardId ? 'Detach' : 'Time reward'}</option>
            {#each timed as reward (reward.id)}
              <option value={reward.id} disabled={access.rules.some((r) => r.id !== rule.id && r.rewardId === reward.id)}>{reward.title}</option>
            {/each}
          </select>
          {#if chosen !== rule.rewardId}
            <IconButton icon="check" label="Apply and lock for 7 days" disabled={busy} tone="var(--status-done)" onclick={() => change(() => Rewards.Attach(rule.id, chosen))} />
            <small class="notice">{chosen ? 'Only new purchases unlock access. ' : ''}Changes lock for 7 days.</small>
          {:else}
            <ConfirmButton icon="trash" openIcon="trashOpen" label="Delete restrictor" disabled={busy} confirm={() => change(() => Rewards.RemoveRestrictor(rule.id))} />
          {/if}
        {/if}
      </div>
    {/each}
    {#if access.rules.length && !timed.length}<small>Create a reward with minutes to attach it.</small>{/if}
  </section>
{/if}

<style>
  .controls, section { border-radius: var(--radius-s); background: var(--plate); border: 1px solid var(--edge); box-shadow: var(--shadow-plate); }
  .controls { position: absolute; z-index: 2; bottom: calc(var(--tabs, 0px) + var(--cover-bottom, 0px) + 12px); right: 54px; display: flex; align-items: center; }
  section { flex: none; max-height: 45%; overflow-y: auto; padding: 8px 12px; margin: 4px 12px; font-size: 13px; }
  header, .row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  header > :global(button:last-child) { margin-left: auto; }
  .row { border-top: 1px solid var(--line); padding: 9px 0; }
  .setup { display: flex; gap: 12px; align-items: center; justify-content: space-between; padding: 4px 0 8px; }
  .setup button { flex: none; font-size: 12px; color: var(--text); background: var(--well); border-radius: var(--radius-s); padding: 7px 9px; }
  .target { flex: 1 1 150px; overflow-wrap: anywhere; }
  .notice { flex-basis: 100%; }
  small { display: block; color: var(--text-soft); font-size: 12px; }
  .rescue, .count { color: var(--danger); font-variant-numeric: tabular-nums; font-size: 13px; padding: 0 8px; }
  select { font: inherit; color: inherit; background: var(--well); border: 1px solid var(--line-strong); border-radius: var(--radius-s); padding: 5px; max-width: 180px; }
</style>
