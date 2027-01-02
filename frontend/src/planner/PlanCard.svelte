<script lang="ts">
  import type { Line } from '../../bindings/questline/core/planner/models.js';
  import { groupBy } from '../lib/group.js';
  import { messageOf, type Project, type Task } from '../game.svelte.js';
  import { toneOf } from '../projects/verticals.js';
  import Icon from '../ui/Icon.svelte';
  import type { IconName } from '../ui/icons.js';
  import { PlanStatus, planAgent, type Plan } from './agent.svelte.js';
  import { range, short, spoken, toneOfKind } from './calendar.ts';

  // What the agent did to the calendar, or would like to do. Like an idea of the robot, its edge is only sketched
  // until the user says yes.
  let { plan, today, tasks, projects, look }: {
    plan: Plan; today: string; tasks: Map<number, Task>; projects: Map<number, Project>;
    look: (day: string, start: number) => void;
  } = $props();

  const MARKS: Record<string, IconName> = { add: 'add', change: 'right', remove: 'less' };
  const WORDS: Record<string, string> = { add: 'New', change: 'Changed', remove: 'Removed' };

  let deciding = $state(false);
  let error = $state('');

  const waits = $derived(plan.status === PlanStatus.Open);
  const gone = $derived(plan.status === PlanStatus.Discarded || plan.status === PlanStatus.Replaced);
  const days = $derived(
    [...groupBy(plan.lines ?? [], (l) => l.day)]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, lines]) => ({ day, lines: lines.sort((a, b) => a.start - b.start) })),
  );
  const trouble = $derived(error || (planAgent.waiting?.id === plan.id ? planAgent.stale : ''));

  const tone = (l: Line): string =>
    l.taskId ? toneOf(projects.get(tasks.get(l.taskId)?.projectId ?? 0)?.vertical ?? '') : toneOfKind(l.color);
  const was = (l: Line): string => (l.was ? `from ${l.was.day === l.day ? '' : `${short(l.was.day)} `}${range(l.was)}` : '');

  async function decide(action: (id: number) => Promise<void>): Promise<void> {
    deciding = true;
    error = '';
    try {
      await action(plan.id);
    } catch (e) {
      error = messageOf(e);
    }
    deciding = false;
  }
</script>

{#if gone}
  <p><Icon name="close" size={11} />{plan.status === PlanStatus.Discarded ? 'Discarded' : 'Replaced by a newer plan'}</p>
{:else}
  <article class={{ waits }}>
    {#each days as { day, lines } (day)}
      <h4>{spoken(day, today)}</h4>
      {#each lines as l}
        <button type="button" class={['line', l.do]} style:--tone={tone(l)} title="Show it in the week" onclick={() => look(l.day, l.start)}>
          <span class="mark" title={WORDS[l.do]}><Icon name={MARKS[l.do]} size={10} /></span>
          <time>{range(l)}</time>
          <span class="title">{tasks.get(l.taskId)?.title ?? l.title}</span>
          {#if l.was || l.detail}<small>{[was(l), l.detail].filter(Boolean).join(', ')}</small>{/if}
        </button>
      {/each}
    {/each}
    {#if waits}
      <footer>
        <button type="button" disabled={deciding} onclick={() => void decide(planAgent.discard)}>Discard</button>
        <button type="button" class="yes" disabled={deciding || !!planAgent.stale} onclick={() => void decide(planAgent.approve)}>Approve</button>
      </footer>
    {/if}
    {#if waits && trouble}<p role="alert">{trouble}</p>{/if}
  </article>
{/if}

<style>
  article {
    width: 100%;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: var(--radius-m);
    background: var(--plate);
    user-select: none;
  }

  .waits {
    border: 1.5px dashed var(--led);
  }

  h4 {
    margin: 0;
    padding: 8px 10px 2px;
    color: var(--text-faint);
    font: 500 11.5px var(--font);
  }

  .line {
    display: grid;
    grid-template-columns: 10px auto minmax(0, 1fr);
    align-items: baseline;
    column-gap: 7px;
    width: 100%;
    padding: 4px 10px;
    font-size: 12.5px;
    line-height: 1.35;
    text-align: left;
  }

  .line:last-of-type {
    padding-bottom: 8px;
  }

  .line:hover {
    background: var(--tint);
  }

  .mark {
    align-self: center;
    display: grid;
    color: var(--tone);
  }

  time {
    color: var(--text-soft);
    font-variant-numeric: tabular-nums;
  }

  .title {
    overflow-wrap: anywhere;
    font-weight: 500;
  }

  small {
    grid-column: 2 / -1;
    color: var(--text-faint);
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .remove .title {
    color: var(--text-soft);
    text-decoration: line-through;
  }

  footer {
    display: flex;
    border-top: 1px solid var(--edge);
  }

  footer button {
    flex: 1;
    padding: 8px 6px;
    color: var(--text-soft);
    font-size: 13px;
    font-weight: 500;
    transition: background var(--quick), color var(--quick);
  }

  footer button + button {
    border-left: 1px solid var(--edge);
  }

  footer button:hover:enabled {
    background: var(--tint);
    color: var(--text);
  }

  .yes,
  .yes:hover:enabled {
    color: var(--status-done);
  }

  footer button:disabled {
    opacity: 0.4;
    cursor: default;
  }

  p {
    display: flex;
    align-items: center;
    gap: 7px;
    margin: 0;
    color: var(--text-faint);
    font-size: 12px;
  }

  [role='alert'] {
    padding: 0 10px 9px;
    color: var(--danger);
  }

  @media (hover: none) {
    .line {
      padding-block: 8px;
    }

    footer button {
      padding-block: 12px;
    }
  }
</style>
