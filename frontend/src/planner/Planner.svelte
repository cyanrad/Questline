<script lang="ts">
  import { onDestroy, tick, untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { PlanAgent, Planner } from '../../bindings/questline/api/index.js';
  import { game, messageOf, Status, type Input, type Project, type Task } from '../game.svelte.js';
  import { isShortcut } from '../lib/keys.js';
  import { NARROW } from '../lib/phone.js';
  import { clock } from '../ui/clock.js';
  import IconButton from '../ui/IconButton.svelte';
  import {
    copyAt, firstGap, foresee, fresh, localDay, minute, monday, occurrence, outlook, plus, put, remove, room, short, suggested, worked,
    type Block, type Change, type View,
  } from './calendar.ts';
  import { planAgent, type Plan } from './agent.svelte.js';
  import Agent from './Agent.svelte';
  import Composer from './Composer.svelte';
  import Details from './Details.svelte';
  import Habits from './Habits.svelte';
  import Popover from './Popover.svelte';
  import Tasks from './Tasks.svelte';
  import Week from './Week.svelte';

  type Side = 'tasks' | 'habits' | 'agent' | '';
  const SIDE = 'planner.side';

  const narrow = new MediaQuery(NARROW);
  /** There isn't room for the week and a list beside it. */
  const tight = new MediaQuery('(max-width: 900px)');

  const now = $derived(new Date(clock.minute));
  const today = $derived(localDay(now));
  const current = $derived(minute(now));
  /** Any day of the week that is shown, and the one that a phone shows. */
  let anchor = $state(localDay(new Date()));
  const first = $derived(monday(anchor));
  const days = $derived(Array.from({ length: 7 }, (_, i) => plus(first, i)));

  let side = $state<Side>('');
  $effect.pre(() => {
    // It would lie on top of the week, so it only opens there when it is asked for.
    side = tight.current ? '' : ((localStorage.getItem(SIDE) as Side | null) ?? 'tasks');
  });
  let week = $state<ReturnType<typeof Week>>();
  let view = $state.raw<View | null>(null);
  let loaded = $state('');
  let error = $state('');
  let selected = $state.raw<string[]>([]);
  let hover = $state.raw<{ day: string; start: number } | null>(null);
  let clipboard: Block[] = [];

  /** What is open beside the week: a block that exists, or one that doesn't have a name yet. */
  let openId = $state<string | null>(null);
  let eager = $state(false);
  let draft = $state.raw<{ block: Block; drawn: boolean; habit: boolean } | null>(null);

  let undo = $state.raw<Change[][]>([]);
  let redo = $state.raw<Change[][]>([]);
  let expected = -1;
  let sequence = 0;

  const tasks = $derived(new Map(game.tasks.map((t) => [t.id, t])));
  const projects = $derived(new Map(game.projects.map((p) => [p.id, p])));
  const blocks = $derived(loaded === first ? (view?.blocks ?? []).filter((b) => !b.taskId || tasks.has(b.taskId)) : []);
  const rules = $derived(view?.rules ?? []);
  const opened = $derived(blocks.find((b) => b.id === openId) ?? null);

  async function refresh(): Promise<void> {
    const mine = ++sequence;
    const start = first;
    try {
      const next = await Planner.View(start, today);
      if (mine !== sequence) return;
      if (next.revision !== expected) {
        // Somebody else changed it, and going back would undo that too.
        undo = [];
        redo = [];
      }
      expected = next.revision;
      view = next;
      loaded = start;
      game.sessions = next.sessions ?? [];
      error = '';
    } catch (e) {
      if (mine === sequence) error = messageOf(e);
    }
  }

  $effect(() => {
    // The tasks are read again whenever anything changed anywhere.
    void game.tasks;
    void first;
    void today;
    untrack(() => void refresh());
  });

  let queue: Promise<unknown> = Promise.resolve();

  /** One change after the other, however fast they come. */
  function inTurn<T>(action: () => Promise<T>): Promise<T> {
    const turn = queue.then(action);
    queue = turn.catch(() => {});
    return turn;
  }

  const apply = (changes: Change[], mode: 'edit' | 'undo' | 'redo' = 'edit'): Promise<void> =>
    inTurn(async () => {
      if (!view) throw new Error('The calendar is still loading');
      const { revision } = view;
      // It shows at once, and the answer replaces this guess.
      view = { ...view, blocks: foresee(view.blocks ?? [], changes) };
      try {
        const inverse = (await Planner.Apply(revision, changes)) ?? [];
        expected = revision + 1;
        if (mode === 'undo') {
          undo = undo.slice(0, -1);
          redo = [...redo, inverse];
        } else {
          redo = mode === 'redo' ? redo.slice(0, -1) : [];
          undo = [...undo.slice(-49), inverse];
        }
      } finally {
        await refresh();
      }
    });

  const save = (changes: Change[]): void => void game.attempt(() => apply(changes));

  function history(back: boolean): void {
    void game.attempt(async () => {
      await queue;
      const changes = (back ? undo : redo).at(-1);
      if (changes) await apply(changes, back ? 'undo' : 'redo');
    });
  }

  function close(): void {
    openId = null;
    draft = null;
    eager = false;
    game.finishing = null;
  }

  /** Leaving a field saves it, and a field that disappears is never left. */
  function leave(): void {
    if ((document.activeElement as HTMLElement | null)?.closest('.popover')) (document.activeElement as HTMLElement).blur();
    close();
  }

  function open(block: Block, isNew = false): void {
    close();
    openId = block.id;
    eager = isNew;
  }

  function session(task: Task, day: string, start: number): Block {
    const sessions = game.plans.get(task.id) ?? [];
    const minutes = suggested(task.expectedMinutes, worked(task, sessions, today, current), sessions, today, current);
    return fresh(day, start, minutes, task.id);
  }

  async function show(day: string, start: number): Promise<void> {
    anchor = day;
    if (tight.current) side = '';
    await tick();
    week?.reveal(start);
  }

  async function look(day: string, start: number, id?: string): Promise<void> {
    leave();
    await show(day, start);
    if (!id) return;
    await refresh();
    openId = blocks.find((b) => b.id === id || (b.series === id && b.day === day))?.id ?? null;
  }

  // What the agent does, and what it would like to do.

  /** The week as it would be with the plan that waits for the user. */
  let preview = $state.raw<{ plan: number; first: string; blocks: Block[] } | null>(null);
  const planning = $derived(side === 'agent' || (!side && tight.current));
  const plans = $derived(
    planning && preview && preview.plan === planAgent.waiting?.id && preview.first === loaded
      ? outlook(blocks, preview.blocks.filter((b) => !b.taskId || tasks.has(b.taskId)))
      : { proposed: [], leaving: new Set<string>() },
  );

  $effect(() => {
    const plan = planAgent.waiting;
    const week = first;
    // Something else that changed may be in its way.
    void view;
    if (!plan) return;
    let late = false;
    PlanAgent.Preview(plan.id, week, today).then(
      (blocks) => {
        if (late) return;
        preview = { plan: plan.id, first: week, blocks: blocks ?? [] };
        planAgent.stale = '';
      },
      (e: unknown) => {
        if (late) return;
        preview = null;
        planAgent.stale = messageOf(e);
      },
    );
    return () => (late = true);
  });

  function showPlan(plan: Plan): void {
    const line = [...(plan.lines ?? [])].sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start)[0];
    if (line && planning && !tight.current) void show(line.day, line.start);
  }

  let seen = untrack(() => planAgent.waiting?.id);
  $effect(() => {
    const plan = planAgent.waiting;
    if (!plan || plan.id === seen) return;
    seen = plan.id;
    untrack(() => showPlan(plan));
  });

  planAgent.where = () => {
    const at = new Date();
    return {
      today: localDay(at), now: minute(at), first, projects: game.shownProjects.map((p) => p.id),
      selected: selected.length ? selected : openId ? [openId] : [],
    };
  };
  planAgent.onchange = ({ plan, revision, undo: inverse }) => {
    // It stays where it was shown until the calendar has been read again.
    if (view && preview?.plan === plan.id && preview.first === loaded) view = { ...view, blocks: preview.blocks };
    if (expected === revision - 1) {
      expected = revision;
      undo = [...undo.slice(-49), inverse ?? []];
      redo = [];
    }
    void refresh();
    if (plan.id !== seen) showPlan(plan);
  };
  onDestroy(() => (planAgent.onchange = null));

  // Naming a draft.

  function settle(block: Block, isNew = false, id = block.id): void {
    // The user may already have dismissed this draft or started another one.
    if (draft?.block.id !== block.id) return;
    draft = null;
    openId = id;
    eager = isNew;
  }

  async function pick(task: Task): Promise<void> {
    const { block, drawn } = draft!;
    let { minutes } = block;
    if (!drawn) minutes = Math.min(session(task, block.day, block.start).minutes, room(blocks, block.day, block.start));
    const next = { ...block, taskId: task.id, minutes };
    await apply([put(next)]);
    settle(next);
  }

  async function createTask(title: string, home: Project | string): Promise<void> {
    const { block } = draft!;
    const project = typeof home === 'string' ? await game.createProject(home) : home;
    const input: Input = {
      projectId: project.id, title, description: '', importance: 3, impedance: 3, status: Status.Todo,
      expectedMinutes: block.minutes, actualMinutes: null, spentMinutes: null, countedUntil: null, tagIds: [],
    };
    await inTurn(async () => {
      const revision = view!.revision;
      try {
        await game.scheduleNew(revision, block, input);
        expected = revision + 1;
      } finally {
        await refresh();
      }
    });
    settle(block);
  }

  async function createPlain(color: string, title: string): Promise<void> {
    const { block, habit } = draft!;
    const named = { ...block, color, title: title || color.charAt(0).toUpperCase() + color.slice(1) };
    if (!habit) {
      await apply([put(named)]);
      settle(named, !title);
      return;
    }
    const cron = `${block.start % 60} ${Math.floor(block.start / 60)} * * *`;
    await apply([put({ ...named, series: named.id, cron, minimum: block.minutes, checkable: true })]);
    settle(named, false, occurrence(named.id, block.day));
  }

  async function newHabit(): Promise<void> {
    leave();
    const at = firstGap(blocks, days, today, current, 30) ?? { day: days.includes(today) ? today : first, start: 540 };
    await show(at.day, at.start);
    draft = { block: fresh(at.day, at.start), drawn: false, habit: true };
  }

  /** Finds a place for a task by itself: the first gap from now on that it fits into. */
  async function plan(task: Task): Promise<void> {
    leave();
    if (first !== monday(today)) {
      anchor = today;
      await tick();
    }
    await inTurn(refresh);
    if (error || loaded !== first) return;
    const slot = session(task, today, 0);
    let at = firstGap(blocks, days, today, current, slot.minutes);
    if (!at) {
      const next = days.map((day) => plus(day, 7));
      const following = await Planner.View(next[0], today);
      at = firstGap(following.blocks ?? [], next, today, current, slot.minutes);
      if (!at) throw new Error('No free slot long enough this week or next. Pick a shorter session on the calendar.');
    }
    const block = { ...slot, ...at };
    await apply([put(block)]);
    await show(block.day, block.start);
    open(block);
  }

  $effect(() => {
    if (!view || !game.planTaskId) return;
    const task = tasks.get(game.planTaskId);
    game.planTaskId = null;
    if (task) untrack(() => void game.attempt(() => plan(task)));
  });

  async function convert(block: Block, input: Input): Promise<void> {
    await inTurn(async () => {
      try {
        await game.convertBlock(view!.revision, block, input);
      } finally {
        // Its earlier changes can't be taken back any more, because now a task depends on it.
        await refresh();
      }
    });
  }

  let pressed: PointerEvent | null = null;

  function onpointerdowncapture(e: PointerEvent): void {
    pressed = null;
    if (!openId && !draft) return;
    const at = e.target as Element;
    if (at.closest('.popover, dialog') || document.querySelector('dialog[open]')) return;
    if (openId && !selected.length && (e.ctrlKey || e.metaKey) && at.closest('[data-slot]')) selected = [openId];
    pressed = e;
    leave();
  }

  function toggle(which: Side): void {
    side = side === which ? '' : which;
    if (!tight.current) localStorage.setItem(SIDE, side);
  }

  function onkeydown(e: KeyboardEvent): void {
    if (game.popupOpen || game.award || e.defaultPrevented || document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') {
      if (!week?.cancel()) {
        if (openId || draft) leave();
        else if (selected.length) selected = [];
        else if (side && tight.current) side = '';
        else return;
      }
      e.preventDefault();
      return;
    }
    if ((e.target as Element | null)?.closest?.('input, textarea, select, [contenteditable]')) return;
    const chosen = blocks.filter((b) => (selected.length ? selected.includes(b.id) : b.id === openId));
    if (isShortcut(e, 'z')) history(true);
    else if (isShortcut(e, 'y') || (e.ctrlKey && e.shiftKey && e.code === 'KeyZ')) history(false);
    else if (isShortcut(e, 'c') && chosen.length) clipboard = chosen;
    else if (isShortcut(e, 'v') && clipboard.length && hover) save(copyAt(clipboard, hover.day, hover.start).map(put));
    else if (e.key === 'Delete' && chosen.length) {
      close();
      selected = [];
      save(chosen.map(remove));
    } else return;
    e.preventDefault();
  }

  onDestroy(() => (game.finishing = null));
</script>

<svelte:window {onkeydown} {onpointerdowncapture} />

<main>
  <header>
    <IconButton icon="left" label="The week before" onclick={() => (anchor = plus(anchor, -7))} />
    <label title="Go to a day">
      {short(days[0])} - {short(days[6])}
      <input type="date" aria-label="Go to a day" value={anchor} onclick={(e) => e.currentTarget.showPicker()} onchange={(e) => e.currentTarget.value && (anchor = e.currentTarget.value)} />
    </label>
    <IconButton icon="right" label="The week after" onclick={() => (anchor = plus(anchor, 7))} />
    {#if !days.includes(today) || (narrow.current && anchor !== today)}
      <button type="button" class="back" onclick={() => void show(today, current)}>Today</button>
    {/if}
    <span></span>
    <IconButton icon="undo" label="Undo (Ctrl+Z)" disabled={!undo.length} onclick={() => history(true)} />
    <IconButton icon="redo" label="Redo (Ctrl+Y)" disabled={!redo.length} onclick={() => history(false)} />
    <IconButton icon="hobby" label="Habits" lit={side === 'habits'} aria-pressed={side === 'habits'} onclick={() => toggle('habits')} />
    <IconButton icon="tasks" label="Tasks" lit={side === 'tasks'} aria-pressed={side === 'tasks'} onclick={() => toggle('tasks')} />
    <IconButton icon="robot" label="Agent" lit={side === 'agent' || !!planAgent.waiting} aria-pressed={side === 'agent'} onclick={() => toggle('agent')} />
  </header>
  {#if error}<p role="alert">{error} <button type="button" onclick={() => void refresh()}>Try again</button></p>{/if}
  <div class="body">
    <Week
      bind:this={week} bind:selected bind:hover
      {plans} {days} shown={narrow.current ? [anchor] : days} {today} now={current} {blocks} {tasks} {projects}
      openId={openId ?? null} draft={draft?.block ?? null}
      open={(b) => open(b)}
      compose={(block, drawn) => {
        close();
        draft = { block, drawn, habit: false };
      }}
      {save} {session}
      dismissed={(e) => pressed === e || (pressed?.pointerType === 'touch' && e.detail > 0)}
      pickDay={(day) => (anchor = day)}
    />
    {#if side}
      {#if tight.current}<button type="button" class="scrim" aria-label="Close" onclick={() => (side = '')}></button>{/if}
      <aside class={['well', { agent: side === 'agent' }]}>
        {#if side === 'tasks'}
          <Tasks {today} now={current} pick={(e, task) => week?.pick(e, task)} plan={(task) => void game.attempt(() => plan(task))} look={(day, start) => void look(day, start)} />
        {:else if side === 'habits'}
          <Habits habits={view?.habits ?? []} {rules} {today} add={() => void newHabit()} look={(day, start, series) => void look(day, start, series)} />
        {:else}
          <Agent {today} {tasks} {projects} look={(day, start) => void look(day, start)} />
        {/if}
      </aside>
    {/if}
  </div>
</main>

{#if draft}
  <Popover anchor={draft.block.id} version={draft} label="New block">
    <Composer
      draft={draft.block} habit={draft.habit} {today} now={current}
      move={(slot) => {
        if (slot.day !== draft!.block.day) void show(slot.day, slot.start);
        draft = { ...draft!, drawn: true, block: { ...draft!.block, ...slot } };
      }}
      {pick} create={createTask} plain={createPlain}
    />
  </Popover>
{:else if opened}
  {#key opened.id}
    <Popover anchor={opened.id} version={opened} label="Block">
      <Details
        block={opened} task={tasks.get(opened.taskId)} rule={rules.find((r) => r.id === opened.series)} {today} now={current} {eager}
        save={(changes, then) =>
          void game.attempt(async () => {
            await apply(changes);
            if (then) openId = then;
          })}
        {close} look={(day, start) => void look(day, start)} {convert}
      />
    </Popover>
  {/key}
{/if}

<style>
  main {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 0 20px 20px;
  }

  header {
    flex: none;
    display: flex;
    align-items: center;
    gap: 4px;
    height: 38px;
    margin-left: -8px;
  }

  header > span {
    flex: 1;
  }

  label {
    position: relative;
    min-width: 128px;
    text-align: center;
    font: var(--title-weight) 15px var(--font-title);
    font-stretch: var(--title-stretch);
  }

  label:hover {
    color: var(--ember);
  }

  label:focus-within {
    border-radius: 3px;
    outline: 1.5px solid var(--line-strong);
    outline-offset: 2px;
  }

  label input {
    position: absolute;
    inset: 0;
    width: 100%;
    opacity: 0;
    cursor: pointer;
  }

  .back {
    padding: 4px 10px;
    border-radius: var(--radius-s);
    color: var(--ember);
    font-size: 13px;
    font-weight: 500;
  }

  .back:hover {
    background: var(--tint);
  }

  p {
    margin: 0 0 4px;
    color: var(--danger);
    font-size: 13px;
  }

  p button {
    color: var(--text);
    text-decoration: underline;
  }

  .body {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
    gap: var(--board-gap);
  }

  aside {
    flex: none;
    width: clamp(250px, 21vw, 310px);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border-radius: var(--radius-l);
  }

  /* Reading takes more room than a list of names. */
  aside.agent {
    width: clamp(304px, 23vw, 340px);
  }

  .scrim {
    display: none;
  }

  @media (max-width: 900px) {
    aside {
      position: absolute;
      z-index: 5;
      inset: 0 0 0 auto;
      width: min(320px, 100%);
      background: var(--panel);
      box-shadow: var(--shadow-lifted);
    }

    aside.agent {
      width: min(344px, 100%);
    }

    .scrim {
      display: block;
      position: absolute;
      z-index: 5;
      inset: 0;
      border-radius: var(--radius-l);
      background: var(--scrim);
    }
  }

  @media (max-width: 640px) {
    main {
      padding: 0 12px 12px;
    }

    header {
      gap: 0;
      height: 44px;
    }

    label {
      min-width: 116px;
      font-size: 14px;
    }
  }

  @media (max-width: 415px) {
    header {
      flex-wrap: wrap;
      height: auto;
      min-height: 44px;
    }

    header :global(button:not(.back)) {
      width: 26px;
    }
  }
</style>
