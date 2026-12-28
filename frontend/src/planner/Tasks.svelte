<script lang="ts">
  import { game, Status, type Project, type Task } from '../game.svelte.js';
  import { formatDuration } from '../lib/duration.js';
  import { toneOf } from '../projects/verticals.js';
  import Currency from '../ui/Currency.svelte';
  import Icon from '../ui/Icon.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import StatusGlyph from '../ui/StatusGlyph.svelte';
  import { spoken, time, upcoming } from './calendar.ts';

  let { today, now, pick, plan, look }: {
    today: string; now: number;
    pick: (e: PointerEvent, task: Task) => void;
    plan: (task: Task) => void;
    look: (day: string, start: number) => void;
  } = $props();

  const FOLDED = 'planner.folded';
  const PAGE = 60;
  let query = $state('');
  let done = $state(false);
  let limit = $state(PAGE);
  let folded = $state<string[]>(JSON.parse(localStorage.getItem(FOLDED) ?? '[]'));

  const words = $derived(query.toLowerCase().split(/\s+/).filter(Boolean));
  const projects = $derived(new Map(game.shownProjects.map((p) => [p.id, p])));

  /** Missed ones need a decision, so they come first. */
  const SECTIONS = ['Missed', 'Unplanned', 'Planned', 'Done'] as const;

  interface Row { task: Task; project: Project; when: string; at: number }

  const sections = $derived.by(() => {
    const rows = new Map(SECTIONS.map((s) => [s as string, [] as Row[]]));
    for (const task of game.tasks) {
      const project = projects.get(task.projectId);
      if (!project || (task.status === Status.Done && !done)) continue;
      const name = `${task.title} ${project.title}`.toLowerCase();
      if (!words.every((w) => name.includes(w))) continue;
      const plan = upcoming(game.plans.get(task.id), today, now);
      const section = task.status === Status.Done ? 'Done' : !plan ? 'Unplanned' : plan.missed && task.status !== Status.InProgress ? 'Missed' : 'Planned';
      rows.get(section)!.push({
        task, project,
        when: plan ? `${spoken(plan.session.day, today)} ${time(plan.session.start)}` : '',
        at: plan ? new Date(`${plan.session.day}T00:00:00`).getTime() / 60_000 + plan.session.start : 0,
      });
    }
    let room = limit;
    return SECTIONS.flatMap((name) => {
      const list = rows.get(name)!;
      if (!list.length) return [];
      if (name === 'Unplanned') list.sort((a, b) => b.task.coins - a.task.coins);
      else if (name === 'Done') list.sort((a, b) => b.task.updatedAt - a.task.updatedAt);
      else list.sort((a, b) => a.at - b.at);
      const some = list.slice(0, room);
      if (!folded.includes(name)) room -= some.length;
      // The project whose task comes first comes first.
      return [{ name, count: list.length, groups: [...Map.groupBy(some, (r) => r.project).entries()] }];
    });
  });
  const total = $derived(sections.reduce((n, s) => n + (folded.includes(s.name) ? 0 : s.count), 0));

  function fold(key: string): void {
    folded = folded.includes(key) ? folded.filter((k) => k !== key) : [...folded, key];
    localStorage.setItem(FOLDED, JSON.stringify(folded));
  }
</script>

<header>
  <input type="search" placeholder="Find a task" aria-label="Find a task" bind:value={query} />
  <IconButton icon="check" label={done ? 'Hide finished tasks' : 'Show finished tasks'} lit={done} aria-pressed={done} tone="var(--status-done)" onclick={() => (done = !done)} />
  <IconButton icon="add" label="New task (Ctrl+N)" onclick={() => (game.editing = 'new')} />
</header>
<div class="list">
  {#each sections as s (s.name)}
    <button type="button" class={['section', s.name]} aria-expanded={!folded.includes(s.name)} onclick={() => fold(s.name)}>{s.name}<span>{s.count}</span></button>
    {#if !folded.includes(s.name)}
      {#each s.groups as [project, rows] (project.id)}
        {const key = $derived(`${s.name} ${project.id}`)}
        <button type="button" class="project" style:--tone={toneOf(project.vertical)} aria-expanded={!folded.includes(key)} onclick={() => fold(key)}>
          <span>{project.title}</span>{#if folded.includes(key)}<b>{rows.length}</b>{/if}
        </button>
        {#if !folded.includes(key)}
          {#each rows as { task, when } (task.id)}
            <!-- Dragged onto the week it gets a time, and a click opens it, as on the board. -->
            <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
            <div
              class={['row', { still: task.status === Status.Done }]}
              data-task={task.id}
              onpointerdown={(e) => task.status !== Status.Done && pick(e, task)}
              onclick={(e) => (task.status === Status.Done || !e.detail || (e as unknown as PointerEvent).pointerType === 'touch') && (game.editing = task)}
            >
              <button type="button" class="face" aria-label={task.title}></button>
              <StatusGlyph status={task.status} />
              <span class="title">{task.title}</span>
              <span class="coins"><Currency kind="coin" size={9} />{task.coins}</span>
              <span class="under">
                {formatDuration(task.actualMinutes ?? task.expectedMinutes)}
                {#if when}
                  <button
                    type="button" class="when" title="Show it in the week"
                    onpointerdown={(e) => e.stopPropagation()}
                    onclick={(e) => {
                      e.stopPropagation();
                      const at = upcoming(game.plans.get(task.id), today, now)!.session;
                      look(at.day, at.start);
                    }}
                  >{when}</button>
                {/if}
              </span>
              {#if task.status !== Status.Done}
                <button
                  type="button" class="plan" title="Plan it into the next free time" aria-label="Plan {task.title} into the next free time"
                  onpointerdown={(e) => e.stopPropagation()}
                  onclick={(e) => {
                    e.stopPropagation();
                    plan(task);
                  }}
                ><Icon name="planner" size={13} /></button>
              {/if}
            </div>
          {/each}
        {/if}
      {/each}
    {/if}
  {/each}
  {#if total > limit}<button type="button" class="all" onclick={() => (limit += PAGE)}>Show more</button>{/if}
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

  .list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 4px 8px 12px;
    user-select: none;
  }

  .section,
  .project {
    display: flex;
    justify-content: space-between;
    width: 100%;
    padding: 0 7px;
    text-align: left;
  }

  .section {
    margin-top: 10px;
    padding-bottom: 5px;
    color: var(--text-soft);
    font-size: 12px;
    font-weight: 600;
  }

  .section span,
  .project b {
    color: var(--text-faint);
    font-weight: 500;
  }

  .section:hover {
    color: var(--text);
  }

  .Missed {
    color: var(--ember);
  }

  .project {
    padding-block: 5px 2px;
    color: color-mix(in srgb, var(--tone) 82%, var(--text));
    font-size: 11.5px;
    font-weight: 500;
  }

  .project span {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  [aria-expanded='false'] {
    opacity: 0.65;
  }

  .row {
    position: relative;
    display: grid;
    grid-template-columns: 14px minmax(0, 1fr) auto;
    column-gap: 9px;
    padding: 6px 7px;
    border-radius: var(--radius-s);
    font-size: 13px;
    line-height: 1.35;
    cursor: grab;
  }

  .still {
    cursor: pointer;
  }

  .row:hover {
    background: var(--tint);
  }

  .face {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    cursor: inherit;
  }

  .row > :global(svg) {
    margin-top: 2px;
  }

  .title {
    overflow-wrap: anywhere;
    font-weight: 500;
  }

  .still .title {
    color: var(--text-soft);
  }

  .coins {
    display: flex;
    align-items: center;
    gap: 4px;
    height: 18px;
    color: var(--coin);
    font-size: 12px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .under {
    grid-column: 2;
    color: var(--text-faint);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  .when {
    position: relative;
    margin-left: 7px;
    color: var(--text-soft);
  }

  .Missed ~ .row .when {
    color: var(--text-soft);
  }

  .when:hover {
    color: var(--text);
    text-decoration: underline;
  }

  .plan {
    position: absolute;
    right: 1px;
    bottom: 1px;
    display: grid;
    place-items: center;
    width: 28px;
    height: 24px;
    color: var(--text-soft);
    opacity: 0;
  }

  .row:hover .plan,
  .plan:focus-visible {
    opacity: 1;
  }

  .plan:hover {
    color: var(--ember);
  }

  .all {
    display: block;
    margin: 10px auto 0;
    color: var(--text-soft);
    font-size: 12px;
  }

  @media (hover: none) {
    .plan {
      width: 40px;
      height: 34px;
      opacity: 1;
    }

    .row {
      padding-block: 9px;
    }
  }
</style>
