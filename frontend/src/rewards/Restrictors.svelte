<script lang="ts">
  import { onMount } from 'svelte';
  import * as Local from '../../bindings/questline/client/localrules.js';
  import { HelperState, type Helper } from '../../bindings/questline/client/models.js';
  import { game } from '../game.svelte.js';
  import { phone } from '../lib/phone.js';
  import IconButton from '../ui/IconButton.svelte';
  import { access, clock } from './access.svelte.js';

  let open = $state(false);
  let busy = $state(false);
  let helper = $state.raw<Helper | null>(null);
  /** What this phone is allowed to do. */
  let allowed = $state.raw({ network: false, apps: false, close: false });

  /** One thing that keeps this device closed: what it is, whether it works, and how to get there. */
  interface Part {
    name: string;
    ok: boolean;
    text: string;
    fix?: string;
    run?: () => unknown;
  }

  const parts = $derived.by((): Part[] => {
    if (phone) {
      return [
        { name: 'Sites', ok: allowed.network, text: allowed.network ? 'On' : 'In every browser. Runs as a VPN that stays on this phone.', fix: 'Turn on', run: () => phone!.allow('network') },
        { name: 'Apps', ok: allowed.apps, text: allowed.apps ? 'On' : 'Allow Questline to see which app is in front.', fix: 'Open', run: () => phone!.allow('apps') },
        { name: 'Closing apps', ok: allowed.close, text: allowed.close ? 'On' : 'Allow Questline to appear on top, so it can leave an app.', fix: 'Open', run: () => phone!.allow('close') },
      ];
    }
    if (!helper || helper.state === HelperState.HelperNone) return [];
    const on = helper.state !== HelperState.HelperOff;
    return [
      {
        name: 'This computer', ok: on, fix: on ? undefined : 'Turn on', run: () => Local.Enable(),
        text: !on ? 'Every browser and program. Windows asks for an administrator, now and to remove it.' : 'On',
      },
      ...(on ? [{ name: 'Network', ok: helper.network, text: helper.network ? 'On' : 'Being set up' }] : []),
    ];
  });

  async function check(): Promise<void> {
    if (phone) allowed = JSON.parse(phone.allowed()) as typeof allowed;
    else helper = await Local.Status().catch(() => null);
  }

  onMount(() => {
    let stopped = false;
    let timer = 0;
    async function poll() {
      if (open) void check();
      await access.refresh();
      if (!stopped) timer = window.setTimeout(poll, 1000);
    }
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  });

  async function attempt(action: () => unknown): Promise<void> {
    if (busy) return;
    busy = true;
    await game.attempt(async () => {
      await action();
      await Promise.all([access.refresh(), check()]);
    });
    busy = false;
  }

  const rescue = () => attempt(() => access.rescue());
</script>

<div class="controls plate">
  <IconButton icon="shield" label="Restrictors" lit={open} aria-expanded={open} onclick={() => { open = !open; if (open) void check(); }} />
  {#if access.emergency}
    <span class="count" title="Emergency mode">{clock(access.emergency)}</span>
  {:else}
    <IconButton icon="rescue" tone="var(--danger)" label="Emergency mode · Unlock everything for 10 minutes" disabled={busy} onclick={rescue} />
  {/if}
</div>
{#if open}
  <section class="plate" aria-label="Restrictors">
    <header>
      <strong>Restrictors</strong>
      <button type="button" class="rescue" disabled={busy || !!access.emergency} onclick={rescue}>{access.emergency ? 'Everything unlocked' : 'Emergency · 10 min'}</button>
      <IconButton icon="close" label="Close" onclick={() => (open = false)} />
    </header>
    {#each parts as part (part.name)}
      <div class="row">
        <i class={{ ok: part.ok }}></i>
        <strong>{part.name}</strong>
        <small>{part.text}</small>
        {#if part.run && part.fix && !part.ok}<button type="button" class="fix" disabled={busy} onclick={() => attempt(part.run!)}>{part.fix}</button>{/if}
      </div>
    {:else}
      {#if helper}<small>Use the Windows release to set up this computer.</small>{/if}
    {/each}
    {#if access.error}<small role="alert">{access.error}</small>
    {:else if access.local}<small>The server is out of reach. This device goes on with the time it knows, and tells it later.</small>{/if}
    <div class="times">
      {#each access.allowances as a (a.reward)}
        <span class={{ empty: !a.leftMs }}>{a.title} <b>{clock(a.leftMs)}</b></span>
      {/each}
    </div>
  </section>
{/if}

<style>
  .controls, section { border-radius: var(--radius-s); background: var(--plate); border: 1px solid var(--edge); box-shadow: var(--shadow-plate); }
  .controls { position: absolute; z-index: 2; bottom: calc(var(--tabs, 0px) + var(--cover-bottom, 0px) + 12px); right: 54px; display: flex; align-items: center; }
  section { flex: none; max-height: 45%; overflow-y: auto; padding: 8px 12px; margin: 4px 12px; font-size: 13px; }
  header, .row { display: flex; align-items: center; gap: 8px; }
  header > :global(button:last-child) { margin-left: auto; }
  .row { min-height: 38px; border-top: 1px solid var(--line); }
  .row small { flex: 1; min-width: 0; }
  i { flex: none; width: 7px; height: 7px; border-radius: 50%; background: var(--danger); }
  i.ok { background: var(--status-done); }
  .fix { flex: none; font-size: 12px; color: var(--text); background: var(--well); border-radius: var(--radius-s); padding: 7px 9px; }
  .times { display: flex; flex-wrap: wrap; gap: 4px 18px; padding: 9px 0 4px; border-top: 1px solid var(--line); font-variant-numeric: tabular-nums; }
  .empty { color: var(--text-soft); }
  small { display: block; color: var(--text-soft); font-size: 12px; }
  .rescue, .count { color: var(--danger); font-variant-numeric: tabular-nums; font-size: 13px; padding: 0 8px; }
</style>
