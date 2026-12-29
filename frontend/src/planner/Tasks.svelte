<script lang="ts">
  import type { BossName } from '../bosses/art.js';
  import { bossBitmap } from '../bosses/image.js';
  import { game, Status, type Task } from '../game.svelte.js';
  import { formatDuration } from '../lib/duration.js';
  import { asSortKey } from '../lib/sort.js';
  import { toneOf } from '../projects/verticals.js';
  import CardTimer from '../tasks/CardTimer.svelte';
  import Currency from '../ui/Currency.svelte';
  import Icon from '../ui/Icon.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import Leds from '../ui/Leds.svelte';
  import { STATUSES } from '../ui/StatusGlyph.svelte';
  import { spoken, time, upcoming } from './calendar.ts';
  import { arrange, minutesOf } from './tray.ts';

  let { today, now, pick, plan, look }: {
    today: string; now: number;
    pick: (e: PointerEvent, task: Task) => void;
    plan: (task: Task) => void;
    look: (day: string, start: number) => void;
  } = $props();

  const CLOSED = 'planner.closed';
  const PAGE = 60;
  const ART_SIZE = 84;

  let query = $state('');
  let limit = $state(PAGE);
  let closed = $state<string[]>(JSON.parse(localStorage.getItem(CLOSED) ?? '["done"]'));
  let search: HTMLInputElement;

  const projects = $derived(new Map(game.shownProjects.map((p) => [p.id, p])));
  const words = $derived(query.toLowerCase().split(/\s+/).filter(Boolean));
  /** What is looked for is shown wherever it is. */
  const isOpen = (status: string) => words.length > 0 || !closed.includes(status);

  const found = $derived(
    game.tasks.filter((task) => {
      const project = projects.get(task.projectId);
      if (!project) return false;
      const name = `${task.title} ${project.title}`.toLowerCase();
      return words.every((w) => name.includes(w));
    }),
  );
  const sections = $derived.by(() => {
    let room = limit;
    // Each status is sorted the way its column on the board is.
    return arrange(found, (status) => asSortKey(game.ui.sort?.[status])).map((s) => {
      const shown = isOpen(s.status) ? s.tasks.slice(0, room) : [];
      room -= shown.length;
      return { ...s, shown, label: STATUSES.find((x) => x.value === s.status)!.label };
    });
  });
  const more = $derived(sections.some((s) => isOpen(s.status) && s.shown.length < s.tasks.length));

  function toggle(status: string): void {
    closed = closed.includes(status) ? closed.filter((s) => s !== status) : [...closed, status];
    localStorage.setItem(CLOSED, JSON.stringify(closed));
  }

  function clear(): void {
    query = '';
    search.focus();
  }

  /** A button on a block neither opens the block nor picks it up. */
  const alone = (action: () => void) => (e: MouseEvent) => {
    e.stopPropagation();
    action();
  };
</script>

<header>
  <input
    type="search" placeholder="Find a task" aria-label="Find a task" bind:this={search} bind:value={query}
    onkeydown={(e) => {
      if (e.key !== 'Escape' || !query) return;
      e.preventDefault();
      clear();
    }}
  />
  {#if query}<IconButton icon="close" label="Clear" onclick={clear} />{/if}
  <IconButton icon="add" label="New task (Ctrl+N)" onclick={() => (game.editing = 'new')} />
</header>
<div class="list">
  {#each sections as s (s.status)}
    <section>
      <h2>
        <button type="button" aria-expanded={isOpen(s.status)} disabled={words.length > 0} onclick={() => toggle(s.status)}>
          <i><Icon name="right" size={9} /></i>{s.label}<b>{s.tasks.length}</b>
          {#if s.status !== Status.Done}<span>{formatDuration(s.minutes)}</span>{/if}
        </button>
      </h2>
      {#each s.shown as task (task.id)}
        {const project = $derived(projects.get(task.projectId))}
        {const done = $derived(task.status === Status.Done)}
        {const next = $derived(done ? null : upcoming(game.plans.get(task.id), today, now))}
        <!-- Dragged onto the week it gets a time, and a click opens it, as on the board. -->
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
        <div
          class={['block', { done }]}
          style:--tone={toneOf(project?.vertical ?? '')}
          data-task={task.id}
          onpointerdown={(e) => !done && pick(e, task)}
          onclick={(e) => (done || !e.detail || (e as unknown as PointerEvent).pointerType === 'touch') && (game.editing = task)}
        >
          {#if task.boss}
            <span class={['arena', { defeated: done }]}>
              {#await bossBitmap(task.boss as BossName, ART_SIZE) then src}<img {src} alt="" draggable="false" />{/await}
            </span>
          {/if}
          <button type="button" class="face" aria-label={task.title}></button>
          <span class="top">
            <span class="title">{task.title}</span>
            <span class="length">{formatDuration(minutesOf(task))}</span>
          </span>
          <span class="middle">
            <span class="project" title={project?.title}>{project?.title}</span>
            {#if task.status === Status.InProgress}
              <CardTimer {task} />
            {:else if next}
              <button
                type="button" class={['when', { missed: next.missed }]} title={next.missed ? 'Missed. Show it in the week' : 'Show it in the week'}
                onpointerdown={(e) => e.stopPropagation()} onclick={alone(() => look(next.session.day, next.session.start))}
              >{spoken(next.session.day, today)} {time(next.session.start)}</button>
            {/if}
          </span>
          <span class="foot">
            <span title="Importance {task.importance}"><Leds rating="importance" value={task.importance} /></span>
            <span title="Impedance {task.impedance}"><Leds rating="impedance" value={task.impedance} /></span>
            <span class="coins"><Currency kind="coin" size={9} />{task.coins}</span>
            {#if !done}
              <button
                type="button" class="plan" title="Plan it into the next free time" aria-label="Plan {task.title} into the next free time"
                onpointerdown={(e) => e.stopPropagation()} onclick={alone(() => plan(task))}
              ><Icon name="planner" size={13} /></button>
            {/if}
          </span>
        </div>
      {/each}
    </section>
  {:else}
    <p>{query ? 'No task or project has that name.' : 'No tasks yet.'}</p>
  {/each}
  {#if more}<button type="button" class="more" onclick={() => (limit += PAGE)}>Show more</button>{/if}
</div>

<style>
  header {
    flex: none;
    display: flex;
    align-items: center;
    height: 50px;
    padding: 0 8px 0 15px;
    border-bottom: 1px solid var(--edge);
    background: radial-gradient(circle 0.75px, var(--dots) 100%, transparent) 0 0 / 7px 7px;
  }

  input {
    flex: 1;
    min-width: 0;
    padding: 0;
    border: 0;
    outline: 0;
    background: none;
  }

  input::placeholder {
    color: var(--text-faint);
  }

  input::-webkit-search-cancel-button {
    display: none;
  }

  /* The bar has its place even while there is nothing to scroll, so that nothing moves when a section opens. */
  .list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    scrollbar-gutter: stable;
    scroll-padding-top: 40px;
    padding: 0 4px 12px 10px;
    user-select: none;
  }

  /* What the headings cover the tasks with. The panel is not the same everywhere. */
  .list,
  section {
    background: inherit;
  }

  section {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  /* It stays while its tasks scroll by. */
  h2 {
    position: sticky;
    z-index: 1;
    top: 0;
    margin: 0;
    background: inherit;
    font-size: 12px;
    font-weight: 600;
  }

  h2 button {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    height: 36px;
    padding: 4px 10px 0 1px;
    color: var(--text-soft);
    text-align: left;
  }

  h2 button:disabled {
    cursor: default;
  }

  h2 button:hover:enabled {
    color: var(--text);
  }

  h2 i {
    display: grid;
    color: var(--text-faint);
    transition: transform var(--quick);
  }

  [aria-expanded='true'] i {
    transform: rotate(90deg);
  }

  h2 :is(b, span) {
    color: var(--text-faint);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }

  h2 span {
    margin-left: auto;
  }

  /* The border alone says which part of life it belongs to. */
  .block {
    flex: none;
    position: relative;
    padding: 6px 7px 5px 9px;
    border: 1px solid color-mix(in srgb, var(--tone) 45%, var(--plate));
    border-radius: min(var(--radius-s), 8px);
    background: var(--plate);
    font-size: 12px;
    line-height: 1.35;
    font-variant-numeric: tabular-nums;
    cursor: grab;
    transition: border-color var(--quick);
  }

  .block:hover {
    border-color: var(--tone);
  }

  .done {
    cursor: pointer;
  }

  .face {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    cursor: inherit;
  }

  .top {
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }

  .title {
    min-width: 0;
    overflow-wrap: anywhere;
    font-size: 13px;
    font-weight: 500;
  }

  .length {
    flex: none;
    padding: 1px 2px 0 0;
    color: var(--text-soft);
  }

  .middle,
  .foot {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 22px;
  }

  .middle {
    justify-content: space-between;
  }

  .middle > :global(button) {
    flex: none;
    margin: 0;
  }

  /* The splat lies in the corner, below everything, and what is written over it stays readable. */
  .arena {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: inherit;
  }

  .arena img {
    position: absolute;
    right: -8px;
    bottom: -20px;
    width: 84px;
    height: 84px;
    opacity: 0.85;
  }

  .arena ~ :is(.top, .middle, .foot) {
    text-shadow: 0 1px 3px var(--halo), 0 0 8px var(--halo);
  }

  .arena ~ .foot .plan:not(:hover) {
    color: var(--text);
    filter: drop-shadow(0 0 2px var(--halo)) drop-shadow(0 0 4px var(--halo));
  }

  .defeated {
    filter: var(--defeated);
  }

  .top,
  .coins,
  .project {
    position: relative;
    pointer-events: none;
  }

  .foot > span {
    position: relative;
    display: flex;
  }

  .foot .coins {
    align-items: center;
    gap: 4px;
    color: var(--coin);
    font-weight: 600;
  }

  .project {
    min-width: 0;
    overflow: hidden;
    color: var(--text-soft);
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .when {
    position: relative;
    padding-right: 2px;
    color: var(--text-soft);
  }

  .when.missed {
    color: var(--ember);
  }

  .when:hover {
    color: var(--text);
    text-decoration: underline;
  }

  .plan {
    position: relative;
    margin-left: auto;
    display: grid;
    place-items: center;
    width: 24px;
    height: 22px;
    margin-right: -3px;
    border-radius: 5px;
    color: var(--text-soft);
  }

  .plan:hover {
    background: var(--tint);
    color: var(--ember);
  }

  p {
    margin: 48px 0;
    color: var(--text-faint);
    font-size: 13px;
    text-align: center;
  }

  .more {
    display: block;
    margin: 12px auto 0;
    color: var(--text-soft);
    font-size: 12px;
  }

  .more:hover {
    color: var(--text);
  }

  @media (hover: none) {
    .list {
      padding-right: 10px;
    }

    h2 button {
      height: 44px;
    }

    .middle,
    .foot {
      min-height: 32px;
    }

    .plan {
      width: 40px;
      height: 32px;
    }

    .when {
      height: 32px;
    }
  }
</style>
