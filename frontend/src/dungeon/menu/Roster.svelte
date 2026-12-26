<script lang="ts">
  import { game, messageOf, UnlockKind } from '../../game.svelte.js';
  import Currency from '../../ui/Currency.svelte';
  import { CLASS_IDS, CLASSES, type ClassId } from '../data/abilities.ts';
  import { TREES } from '../data/nodes.ts';
  import { turnInto, type Hero } from '../rules/hero.ts';
  import { available, canBuy, rememberClasses } from '../save/classes.svelte.js';
  import { progress } from '../save/progress.svelte.js';
  import Emblem from './Emblem.svelte';

  let { hero, running, onchange }: { hero: Hero; running: boolean; onchange: () => void } = $props();
  let dialog: HTMLDialogElement;
  let query = $state('');
  let chosen = $state<ClassId | null>(null);
  let busy = $state(false);
  let error = $state('');
  const matches = $derived(CLASS_IDS.filter((id) => CLASSES[id].name.toLowerCase().includes(query.trim().toLowerCase())));
  const price = (id: ClassId) => game.home?.classes?.[id]?.price;

  function select(id: ClassId) {
    if (busy || running || progress.running) return;
    if (!available(id)) { chosen = id; error = ''; return; }
    if (hero.class !== id) { turnInto(hero, id); onchange(); }
    dialog.close();
  }

  async function buy(id: ClassId) {
    if (busy || running || !canBuy() || available(id) || !price(id)) return;
    busy = true;
    try {
      await game.unlock(UnlockKind.KindClass, id);
      rememberClasses();
    } catch (e) {
      error = messageOf(e);
      return;
    } finally { busy = false; }
    if (dialog.open && progress.hero === hero) select(id);
  }
</script>

<button class="current" type="button" aria-haspopup="dialog" disabled={running}
  onclick={() => { query = ''; error = ''; chosen = available(hero.class) ? null : hero.class; dialog.showModal(); }}>
  <Emblem division={TREES[hero.class][0]} size={54} />
  {CLASSES[hero.class].name}
  {#if !running}
    {#if !available(hero.class)}<small>Locked</small>{/if}
    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5" /></svg>
  {/if}
</button>
<dialog bind:this={dialog} aria-label="Choose class" closedby="any">
  <header>
    {#if CLASS_IDS.length > 6}
      <input placeholder="Find a class" aria-label="Find a class" type="search" bind:value={query} oninput={() => chosen = null} />
    {:else}
      <strong>Class</strong>
    {/if}
    <button type="button" aria-label="Close" onclick={() => dialog.close()}>×</button>
  </header>
  <div class="list">
    {#each matches as id (id)}
      {const owned = $derived(available(id))}
      {const active = $derived(id === hero.class && owned)}
      <button class={['choice', { active }]} type="button" aria-pressed={active} disabled={busy} onclick={() => select(id)}>
        <Emblem division={TREES[id][0]} size={66} />
        {CLASSES[id].name}
        {#if owned}
          <small>Level {active ? hero.level : (hero.others[id]?.level ?? 0)}</small>
        {:else}
          <small><Currency kind="pearl" size={14} />{price(id) ?? 'Locked'}</small>
        {/if}
      </button>
      {#if id === chosen && !owned}
        <div class="buy">
          {#if !canBuy()}Connect to unlock this class.
          {:else if !price(id)}Update the server to unlock this class.
          {:else if game.balances.pearls < price(id)!}You have {game.balances.pearls} of {price(id)} pearls.
          {:else}
            <button type="button" disabled={busy} onclick={() => void buy(id)}>Unlock for {price(id)} pearls</button>
          {/if}
          {#if error}<p role="alert">{error}</p>{/if}
        </div>
      {/if}
    {:else}
      <p>No matching class</p>
    {/each}
  </div>
</dialog>

<style>
  .current, .choice, header { display: flex; align-items: center; gap: 10px; text-align: left; }
  .current, .choice { width: 100%; padding: 4px 14px 4px 7px; border-radius: var(--radius-s); font-weight: 600; }
  .current { background: var(--tint); min-height: 42px; }
  .current svg { width: 16px; margin-left: auto; fill: none; stroke: var(--text-soft); stroke-width: 1.6; }
  .current:hover:enabled, .choice:hover { background: color-mix(in srgb, var(--text) 10%, transparent); }
  dialog { width: min(350px, 92vw); padding: 12px; border-radius: var(--radius-m); background: var(--panel); color: var(--text); border: 1px solid var(--line-strong); box-shadow: 0 16px 46px #0007; }
  dialog::backdrop { background: var(--scrim); }
  header { justify-content: space-between; padding: 0 2px 10px 12px; }
  header button { font-size: 22px; width: 32px; color: var(--text-soft); }
  input { background: var(--well); color: inherit; border-radius: var(--radius-s); padding: 8px; width: 100%; }
  .list { max-height: min(60vh, 435px); overflow-y: auto; scrollbar-width: thin; }
  .choice.active { background: var(--tint); box-shadow: inset 2px 0 var(--ember); }
  small { margin-left: auto; font-size: 13px; display: flex; align-items: center; gap: 6px; color: var(--text-soft); font-weight: 500; }
  .buy, p { padding: 8px; color: var(--text-soft); text-align: center; }
  .buy button { background: var(--pearl); padding: 8px; width: 100%; color: var(--edge); border-radius: var(--radius-s); font-weight: 600; }
  @media (max-height: 640px) { .current { height: 36px; min-height: 36px; } }
</style>
