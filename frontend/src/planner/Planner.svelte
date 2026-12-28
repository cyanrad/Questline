<script lang="ts">
  import { onDestroy, tick, untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { Planner } from '../../bindings/questline/api/index.js';
  import type { View } from '../../bindings/questline/core/planner/models.js';
  import { game, messageOf, type Input, type Task } from '../game.svelte.js';
  import { timerMinutes } from '../lib/timer.js';
  import { isShortcut } from '../lib/keys.js';
  import IconButton from '../ui/IconButton.svelte';
  import Dialog from '../ui/Dialog.svelte';
  import FinishingCard from '../tasks/FinishingCard.svelte';
  import { date, localDay, minute, monday, plus, short, fresh, suggested, type Block, type Change } from './calendar.ts';
  import Week from './Week.svelte';
  import Drawer from './Drawer.svelte';
  import BlockDialog from './BlockDialog.svelte';
  import Routines from './Routines.svelte';

  const compact = new MediaQuery('(max-width: 960px)');
  let now = $state(new Date());
  const timer = setInterval(() => now = new Date(), 15_000);
  onDestroy(() => {
    clearInterval(timer);
    game.finishing = null;
  });
  const today = $derived(localDay(now));
  let anchor = $state(localDay(new Date()));
  const first = $derived(monday(anchor));
  const last = $derived(plus(first, 6));
  const day = $derived(today >= first && today <= last ? today : anchor);
  let tab = $state<'Week' | 'Habits' | 'Repeats'>('Week');
  let drawer = $state(!compact.current && localStorage.getItem('planner.drawer') !== 'closed');
  let week = $state<Week>();
  let view = $state.raw<View>();
  let loaded = $state('');
  let busy = $state(false);
  let error = $state('');
  let edit = $state.raw<{ block: Block; existing: boolean; revision: number }>();
  let undo = $state.raw<Change[][]>([]);
  let redo = $state.raw<Change[][]>([]);
  let sequence = 0;
  let expected = -1;
  const sessions = $derived(view?.sessions ?? []);
  const ready = $derived(!!view && loaded === first && !error);
  const tasks = $derived(new Map(game.tasks.map(t => [t.id,t])));
  const projects = $derived(new Map(game.projects.map(p => [p.id,p])));
  const rules = $derived(view?.rules ?? []);
  const blocks = $derived((view?.blocks ?? []).filter(b => !b.taskId || tasks.has(b.taskId)));

  async function refresh() {
    const id = ++sequence;
    const start = first;
    try {
      const next = await Planner.View(start, today);
      if (id !== sequence) return;
      if (expected !== next.revision) {
        undo = [];
        redo = [];
        week?.clear();
      }
      expected = next.revision;
      view = next;
      loaded = start;
      error = '';
    } catch (e) {
      if (id === sequence) error = messageOf(e);
    }
  }

  $effect(() => {
    // The shared task list also refreshes on reconnect and remote changes.
    void game.tasks;
    void first;
    void today;
    untrack(() => void refresh());
  });

  async function apply(changes: Change[], mode: 'edit' | 'undo' | 'redo' = 'edit') {
    if (!ready || !view || busy) throw new Error('Wait for the week to load');
    if (edit && edit.revision !== view.revision) throw new Error('The calendar changed. Close and reopen this block.');
    busy = true;
    const revision = view.revision;
    ++sequence;
    try {
      const inverse = (await Planner.Apply(revision, changes)) ?? [];
      expected = revision + 1;
      if (mode === 'undo') {
        undo = undo.slice(0,-1);
        redo = [...redo, inverse];
      } else {
        redo = mode === 'redo' ? redo.slice(0,-1) : [];
        undo = [...undo.slice(-49), inverse];
      }
      week?.clear();
    } finally {
      await refresh();
      busy = false;
    }
  }

  async function convert(block: Block, input: Input) {
    if (!ready || !edit || edit.revision !== view?.revision) throw new Error('The calendar changed. Reopen the block.');
    busy = true;
    try {
      await game.convertBlock(edit.revision, block, input);
      // Calendar undo cannot undo a task or its awards. Leave the old revision
      // behind so the refresh discards any undo entries for the personal block.
      edit = undefined;
      await jump(block.day, block.start);
    } finally {
      await refresh();
      busy = false;
    }
  }

  function history(back: boolean) {
    const changes = (back ? undo : redo).at(-1);
    if (changes && !busy) void game.attempt(() => apply(changes, back ? 'undo' : 'redo'));
  }

  function toggleDrawer() {
    drawer = !drawer;
    if (!compact.current) localStorage.setItem('planner.drawer', drawer ? 'open' : 'closed');
  }

  function open(block: Block, existing = true) {
    if (!ready || !view || busy) return;
    edit = { block, existing, revision: view.revision };
    if (compact.current) drawer = false;
  }

  function session(task: Task, when: string, start: number): Block {
    const minutes = suggested(task.expectedMinutes, timerMinutes(task, now.getTime()), sessions.filter(s => s.taskId === task.id), today, minute(now));
    return fresh(when, start, minutes, task.id);
  }

  function create(task?: Task) {
    if (task) tab = 'Week';
    const start = day === today ? Math.min(1410, Math.ceil(minute(now) / 5) * 5) : 540;
    open(task ? session(task, day, start) : fresh(day, start), false);
  }

  $effect(() => {
    if (!ready || !game.planTaskId || busy) return;
    const task = tasks.get(game.planTaskId);
    game.planTaskId = null;
    if (task) untrack(() => create(task));
  });

  async function jump(when: string, start?: number) {
    anchor = when;
    tab = 'Week';
    if (compact.current) drawer = false;
    await tick();
    week?.reveal(when, start);
  }

  function keys(e: KeyboardEvent) {
    if (game.popupOpen || document.querySelector('dialog[open]') || e.defaultPrevented) return;
    if (e.key === 'Escape' && drawer && compact.current) {
      e.preventDefault();
      drawer = false;
      return;
    }
    if ((e.target as Element)?.closest?.('input, textarea, select, [contenteditable]')) return;
    if (isShortcut(e,'z') || isShortcut(e,'y') || (e.ctrlKey && e.shiftKey && e.code === 'KeyZ')) {
      e.preventDefault();
      history(isShortcut(e,'z'));
    } else if (tab === 'Week' && ready && !busy) week?.keys(e);
  }
</script>

<svelte:window onkeydown={keys} />
<section aria-label="Time blocks">
  <header>
    <div class="tabs well">
      {#each ['Week', 'Habits', 'Repeats'] as name}
        <button class={{ active: tab === name }} aria-pressed={tab === name} onclick={() => tab = name as typeof tab}>{name}</button>
      {/each}
    </div>
    {#if tab === 'Week'}
      <div class="dates">
        <IconButton icon="left" label="Previous week" onclick={() => anchor = plus(anchor,-7)} />
        <label title="Jump to date">
          {short(first)} – {short(last)} <span>{date(last).getFullYear()}</span>
          <input type="date" aria-label="Jump to date" value={anchor} onchange={e => e.currentTarget.value && jump(e.currentTarget.value, 540)} />
        </label>
        <IconButton icon="right" label="Next week" onclick={() => anchor = plus(anchor,7)} />
        <button onclick={() => jump(today, minute(now))}>Today</button>
      </div>
    {/if}
    <div class="tools">
      <IconButton icon="undo" label="Undo calendar edit (Ctrl+Z)" disabled={!undo.length || busy} onclick={() => history(true)} />
      <IconButton icon="redo" label="Redo calendar edit (Ctrl+Y)" disabled={!redo.length || busy} onclick={() => history(false)} />
      <IconButton icon="add" label={tab === 'Week' ? 'New block' : tab === 'Habits' ? 'New habit' : 'New repeat'} disabled={!ready || busy} lit onclick={() => create()} />
      {#if tab === 'Week'}
        <IconButton icon="tasks" label="Task list" lit={drawer} aria-pressed={drawer} onclick={toggleDrawer} />
      {/if}
    </div>
  </header>
  {#if error}
    <p role="alert">{error} <button onclick={refresh}>Retry</button></p>
  {:else}
    <div class={['body', { hidden: tab !== 'Week' }]} aria-busy={!ready || busy}>
      <Week bind:this={week} {first} {today} {now} blocks={ready ? blocks : []} {tasks} {projects} {open}
        {session} {create} save={(changes) => game.attempt(() => apply(changes))} disabled={!ready || busy} />
      {#if drawer}
        {#if compact.current}<button class="scrim" aria-label="Close task list" onclick={toggleDrawer}></button>{/if}
        <Drawer {sessions} {today} {create} {jump} close={toggleDrawer}
          pick={(e,task) => !compact.current && week?.pick(e,task)} />
      {/if}
    </div>
    {#if tab !== 'Week' && ready}
      <Routines habits={tab === 'Habits' ? view?.habits ?? [] : null} {rules} {today} {jump} {open} add={() => create()} />
    {/if}
  {/if}
</section>

{#if edit}
  {#key edit}
    <BlockDialog block={edit.block} existing={edit.existing} {rules} {sessions} {today} {tab}
      stale={edit.revision !== view?.revision}
      close={() => edit = undefined} {jump} {convert}
      save={async (change) => {
        await apply([change]);
        edit = undefined;
        if (change.action === 'put' && !change.block.skipped && tab === 'Week') void jump(change.block.day,change.block.start);
      }} />
  {/key}
{/if}
{#if game.finishing}
  <Dialog label="Finish task" width="380px" onclose={() => game.finishing = null}>
    <div class="card"><FinishingCard task={game.finishing} /></div>
  </Dialog>
{/if}

<style>
  section { flex: 1; min-height: 0; padding: 6px 20px 20px; display: flex; flex-direction: column; gap: 12px; }
  header, .dates, .tools, .tabs { display: flex; align-items: center; gap: 3px; }
  header { gap: 12px; flex-wrap: wrap; }
  .tools { margin-left: auto; }
  .tabs { padding: 3px; }
  header button, p button { color: var(--text-soft); padding: 4px 11px; font-weight: 500; font-size: 13px; border-radius: calc(var(--radius-s) * .75); }
  header button:hover, p button:hover { background: var(--tint); color: var(--text); }
  header .active { background: var(--plate); color: var(--text); box-shadow: inset 0 1px var(--bevel), var(--shadow-plate); }
  .dates label { position: relative; font: var(--title-weight) 16px var(--font-title); font-stretch: var(--title-stretch); text-align: center; min-width: 145px; }
  .dates span { color: var(--text-soft); font-weight: 400; }
  .dates input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; }
  .dates input::-webkit-calendar-picker-indicator { position: absolute; inset: 0; width: 100%; height: 100%; cursor: pointer; }
  .dates label:focus-within { outline: 1px solid var(--line-strong); }
  .body { position: relative; min-height: 0; display: flex; flex: 1; gap: var(--board-gap); }
  .hidden { display: none; }
  .scrim { position: absolute; inset: 0; background: var(--scrim); z-index: 4; }
  .card { position: relative; display: flex; flex-direction: column; gap: 8px; padding: 20px; overflow: hidden; border-radius: var(--radius-l); }
  @media (max-width: 790px) {
    section { padding: 4px 10px 10px; gap: 6px; }
    header { gap: 2px; }
    .dates { order: 3; width: 100%; justify-content: center; }
    header button { padding: 6px 8px; }
  }
  @media (max-width: 380px) {
    .tools { gap: 0; }
    .tools :global(button) { width: 32px; }
  }
</style>
