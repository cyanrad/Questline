<script lang="ts">
  import { game, Status, type Task } from '../game.svelte.js';
  import { formatDuration } from '../lib/duration.js';
  import { asSortKey, sortTasks } from '../lib/sort.js';
  import { toneOf } from '../projects/verticals.js';
  import VerticalFilter from '../projects/VerticalFilter.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import StatusGlyph from '../ui/StatusGlyph.svelte';
  import Currency from '../ui/Currency.svelte';
  import { monday, plus, short, time, type Session } from './calendar.ts';

  let { sessions, today, create, jump, close, pick }: {
    sessions: Session[]; today: string; create: (task: Task) => void;
    jump: (day: string, start: number) => void; close: () => void; pick: (e: PointerEvent, task: Task) => void;
  } = $props();

  let query = $state('');
  let project = $state(0);
  let period = $state('All dates');
  const periods = $derived.by(() => {
    const start = monday(today);
    const tomorrow = plus(today,1);
    return new Map<string, [string,string]>([
      ['Today', [today,today]],
      ['Tomorrow', [tomorrow,tomorrow]],
      ['This week', [start,plus(start,6)]],
      ['Next week', [plus(start,7),plus(start,13)]],
      ['Last week', [plus(start,-7),plus(start,-1)]],
      ['Later', [plus(start,14),'9999-12-31']],
    ]);
  });
  let completed = $state(false);
  let limit = $state(60);
  let collapsed = $state<string[]>(JSON.parse(localStorage.getItem('planner.collapsed') ?? '[]'));
  const sections = ['Missed', 'Unassigned', 'Scheduled', 'Completed'];
  const plans = $derived(Map.groupBy(sessions, s => s.taskId));
  const projects = $derived(new Map(game.shownProjects.map(p => [p.id,p])));
  const words = $derived(query.toLowerCase().trim().split(/\s+/));
  const rows = $derived.by(() => {
    const result = [];
    const dates = periods.get(period);
    for (const task of game.tasks) {
      const p = projects.get(task.projectId);
      if (!p || (project && p.id !== project) || (!completed && task.status === Status.Done)) continue;
      if (query && !words.every(w => (task.title + ' ' + p.title).toLowerCase().includes(w))) continue;
      const all = plans.get(task.id);
      const slots = dates ? all?.filter(s => s.day >= dates[0] && s.day <= dates[1]) : all;
      if (all && !slots?.length) continue;
      const next = slots?.find(s => s.day >= today) ?? slots?.at(-1);
      const section = task.status === Status.Done ? 3 : !all ? 1 : all.at(-1)!.day < today ? 0 : 2;
      result.push({task, p, next, section});
    }
    return result.sort((a,b) => a.section - b.section || (a.next?.day ?? '').localeCompare(b.next?.day ?? '') ||
      (a.next?.start ?? 0) - (b.next?.start ?? 0) || b.task.updatedAt - a.task.updatedAt);
  });
  const groups = $derived(sections.map((label,i) => {
    const matches = rows.filter(r => r.section === i);
    const projects = Map.groupBy(matches, r => r.p.id);
    return {label, count: matches.length, groups: [...projects.values()].map(items => {
      const p = items[0].p;
      const key = label + p.id;
      const tasks = items.map(r => r.task);
      return { p, key, nextSlot: new Map(items.map(r => [r.task.id,r.next])),
        tasks: i === 1 ? sortTasks(tasks,asSortKey(game.ui.sort?.[Status.Todo])) : tasks };
    })};
  }));

  function toggle(key: string) {
    collapsed = collapsed.includes(key) ? collapsed.filter(k => k !== key) : [...collapsed, key];
    localStorage.setItem('planner.collapsed',JSON.stringify(collapsed));
  }
</script>

<aside>
  <header>
    <strong>Tasks</strong>
    <VerticalFilter />
    <span></span>
    <IconButton icon="check" label="Show completed" lit={completed} tone="var(--status-done)" onclick={() => completed = !completed} />
    <IconButton icon="add" label="New task" onclick={() => game.editing = 'new'} />
    <IconButton icon="close" label="Close task list" onclick={close} />
  </header>
  <input class="well" type="search" aria-label="Search tasks" placeholder="Find a task or project" bind:value={query} />
  <div class="filters">
    <select class="well" aria-label="Project filter" bind:value={project}>
      <option value={0}>All projects</option>
      {#each game.shownProjects as p}<option value={p.id}>{p.title}</option>{/each}
    </select>
    <select class="well" aria-label="Session dates" bind:value={period}>
      <option>All dates</option>
      {#each [...periods.keys()] as name}<option>{name}</option>{/each}
    </select>
  </div>
  <div class="list">
    {#each groups as group}
      {#if group.count}
        <button class={['section', { missed: group.label === 'Missed' }]} aria-expanded={!collapsed.includes(group.label)} onclick={() => toggle(group.label)}>
          {group.label} <span>{group.count}</span>
        </button>
        {#if !collapsed.includes(group.label)}
          {#each group.groups as {p,key,tasks,nextSlot}}
            <button class="project" style:--tone={toneOf(p.vertical)} aria-expanded={!collapsed.includes(key)} onclick={() => toggle(key)}>
              <b>{p.title}</b><span>{collapsed.includes(key) ? '+' : '−'}</span>
            </button>
            {#if !collapsed.includes(key)}
              {#each tasks.slice(0,limit) as task (task.id)}
                {const slots = $derived(plans.get(task.id))}
                {const next = $derived(nextSlot.get(task.id))}
                <div class="row">
                  <button class="task" title={task.status === Status.Done ? 'Edit task' : 'Drag or click to schedule a session'}
                    onpointerdown={e => task.status !== Status.Done && pick(e,task)}
                    onclick={e => {
                      if (task.status === Status.Done) game.editing = task;
                      else if (!e.detail || (e instanceof PointerEvent && e.pointerType === 'touch') || matchMedia('(max-width: 960px)').matches) create(task);
                    }}>
                    <StatusGlyph status={task.status} />
                    <span class="name">{task.title}</span>
                    <small>{formatDuration(task.actualMinutes ?? task.expectedMinutes)} <span><Currency kind="coin" size={9} /> {task.coins}</span></small>
                  </button>
                  <IconButton icon="edit" label="Edit {task.title}" onclick={() => game.editing = task} />
                  {#if next}
                    <button class="link" title="Go to session" onclick={() => jump(next.day,next.start)}>
                      {short(next.day)} · {time(next.start)}{slots && slots.length > 1 ? ' · ' + slots.length + ' sessions' : ''}
                    </button>
                  {/if}
                </div>
              {/each}
              {#if tasks.length > limit}<button class="more" onclick={() => limit += 60}>Show more</button>{/if}
            {/if}
          {/each}
        {/if}
      {/if}
    {/each}
    {#if !rows.length}
      <p>{game.tasks.length ? 'No matching tasks. Check the filters above.' : 'Create a task to schedule your first session.'}</p>
    {/if}
  </div>
  <footer>Choose a task or drag it onto the week.</footer>
</aside>

<style>
  aside { flex: none; width: clamp(260px,22vw,340px); display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; background: var(--plate); border: 1px solid var(--edge); border-radius: var(--radius-l); box-shadow: inset 0 1px var(--bevel), var(--shadow-plate); }
  header, .section, .project, small, small span { display: flex; align-items: center; gap: 4px; }
  header strong { font: var(--title-weight) 16px var(--font-title); margin-right: 6px; }
  header span { flex: 1; }
  .filters { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  input, select { min-width: 0; padding: 7px 9px; font: inherit; color: var(--text); font-size: 13px; }
  .list { min-height: 0; flex: 1; overflow-y: auto; margin: 0 -5px; padding: 0 5px; }
  .section, .project { width: 100%; justify-content: space-between; padding: 6px 4px; font-size: 13px; font-weight: 600; }
  .section { border-bottom: 1px solid var(--line); margin-top: 6px; }
  .section[aria-expanded=false] { color: var(--text-soft); }
  .missed { color: var(--danger); }
  .section span, .project span, small, footer, p { color: var(--text-soft); font-size: 12px; font-weight: 400; }
  .project { color: var(--tone); margin: 4px 0 1px; }
  .project b { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-weight: 500; }
  .row { display: grid; grid-template-columns: 1fr auto; align-items: center; border-radius: var(--radius-s); padding: 6px 2px 6px 6px; }
  .row:hover, .project:hover, .section:hover { background: var(--tint); }
  .task { min-width: 0; text-align: left; display: grid; grid-template-columns: 14px 1fr; align-items: baseline; gap: 3px 8px; cursor: grab; font-size: 13px; }
  .task :global(svg) { align-self: center; }
  .name { overflow-wrap: anywhere; }
  small { grid-column: 2; gap: 9px; }
  small span { color: var(--coin); }
  .link, .more { text-align: left; color: var(--text-soft); font-size: 12px; margin: 3px 0 0 22px; }
  .link:hover, .more:hover { color: var(--text); text-decoration: underline; }
  footer { border-top: 1px solid var(--line); padding-top: 8px; }
  @media (max-width:960px) {
    aside { position: absolute; inset: 0 0 0 auto; width: min(100%,350px); z-index: 5; box-shadow: var(--shadow-lifted); }
    footer { display: none; }
  }
</style>
