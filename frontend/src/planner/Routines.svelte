<script lang="ts">
  import type { Habit } from '../../bindings/questline/core/planner/models.js';
  import { formatDuration } from '../lib/duration.js';
  import Icon from '../ui/Icon.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import { colors, DAYS, short, time, weekDays, type Block } from './calendar.ts';

  let { habits, rules, today, open, jump, add }: {
    habits: Habit[] | null; rules: Block[]; today: string; open: (rule: Block) => void;
    jump: (day: string, start: number) => void; add: () => void;
  } = $props();
  const shown = $derived(habits ? rules.filter(r => r.minimum) : rules);
  function schedule(rule: Block) {
    const days = weekDays(rule.cron);
    if (!days) return rule.cron;
    return time(rule.start) + ' · ' + (days.length === 7 ? 'Every day' : days.map(d => DAYS[d]).join(', '));
  }
</script>

<div class="routines">
  {#if !shown.length}
    <button class="empty" onclick={add}>
      <Icon name={habits ? 'hobby' : 'repeat'} size={28} />
      {habits ? 'Add a habit' : 'Set up a repeating block'}
      <small>{habits ? 'Check off sessions to reach a daily minimum.' : 'Pick weekdays or enter a cron expression.'}</small>
    </button>
  {:else}
    {#if habits}
      <header>
        <strong>Last 12 weeks</strong>
        {#each ['done','partial','missed','pending','planned','off'] as status}
          <span><i class={status}></i>{status === 'pending' ? 'Today' : status}</span>
        {/each}
      </header>
    {/if}
    {#each shown as rule (rule.id)}
      {const habit = $derived(habits?.find(h => h.series === rule.id))}
      <article style:--tone={colors[rule.color]}>
        <div class="name">
          <strong>{rule.title}</strong>
          <small>{schedule(rule)} · {formatDuration(rule.minutes)}</small>
          {#if rule.minimum}<small>Daily minimum · {formatDuration(rule.minimum)}</small>{/if}
          {#if rule.day > today}<small>Starts {short(rule.day)}</small>{/if}
        </div>
        {#if habit}
          <div class="chart">
            {#each DAYS as day}<small>{day[0]}</small>{/each}
            {#each habit.days ?? [] as d}
              {const info = $derived(d.day + ' · ' + d.status + (d.minimum ? ' · ' + formatDuration(d.minutes) + ' / ' + formatDuration(d.minimum) : ''))}
              <button class={[d.status, { today: d.day === today }]} title={info} aria-label={info} onclick={() => jump(d.day, rule.start)}></button>
            {/each}
          </div>
          <div class="stats">
            <span><b>{habit.streak}</b>Streak</span>
            <span><b>{habit.best}</b>Best</span>
            <span><b>{habit.done}/{habit.total}</b>Last 30 days</span>
          </div>
        {:else}
          <small>{rule.note}</small>
        {/if}
        <div class="edit"><IconButton icon="edit" label="Edit repeat for {rule.title}" onclick={() => open(rule)} /></div>
      </article>
    {/each}
  {/if}
</div>

<style>
  .routines { overflow-y: auto; flex: 1; }
  .empty { display: grid; gap: 10px; justify-items: center; margin: 15vh auto; color: var(--text); font: var(--title-weight) 18px var(--font-title); }
  .empty:hover { color: var(--ember); }
  header, header span, article, .stats { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
  header { padding: 8px 4px 16px; --tone: var(--status-done); }
  header span { gap: 6px; text-transform: capitalize; }
  small, header span, .stats span { font: 400 12px var(--font); color: var(--text-soft); }
  article { position: relative; margin: 0 2px 12px; padding: 16px 50px 16px 18px; border: 1px solid var(--edge); border-left: 3px solid var(--tone); border-radius: var(--radius-l); background: var(--plate); box-shadow: inset 0 1px var(--bevel),var(--shadow-plate); gap: 24px; }
  article > small { overflow-wrap: anywhere; max-width: 50%; }
  .name { flex: 1 1 200px; display: grid; gap: 3px; overflow-wrap: anywhere; }
  .name strong { font: var(--title-weight) 17px var(--font-title); }
  .chart { display: grid; grid-template-rows: repeat(7,1fr); grid-auto-flow: column; gap: 3px; }
  .chart button, i { display: block; width: 14px; height: 14px; border-radius: 3px; background: var(--well); box-shadow: inset 0 0 0 1px var(--line); }
  .chart small { font-size: 10px; padding-right: 4px; }
  .chart .done, i.done { background: var(--tone); }
  .chart .partial, i.partial { background: linear-gradient(135deg,var(--tone) 50%,var(--well) 50%); }
  .chart .missed, i.missed { background: color-mix(in srgb,var(--danger) 45%,var(--well)); }
  .chart .planned, i.planned { border: 1px dashed var(--text-soft); }
  .chart .today, i.pending { outline: 1px solid var(--ember); }
  .chart button:hover { outline: 1px solid var(--text); }
  .stats { justify-content: space-around; flex: 0 1 310px; }
  .stats span { display: grid; text-align: center; }
  b { font: var(--title-weight) 20px var(--font-title); color: var(--text); }
  .stats span:first-child b { color: var(--tone); }
  .edit { position: absolute; top: 10px; right: 10px; }
  @media (max-width:640px) {
    article { padding: 14px; gap: 15px; }
    .name { flex-basis: 100%; padding-right: 32px; }
    .chart { margin: auto; }
    .stats { margin: auto; }
  }
</style>
