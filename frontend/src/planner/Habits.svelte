<script lang="ts">
  import { formatDuration } from '../lib/duration.js';
  import Icon from '../ui/Icon.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import { short, time, toneOfKind, type Block, type Habit } from './calendar.ts';

  let { habits, rules, today, add, look }: {
    habits: Habit[]; rules: Block[]; today: string; add: () => void;
    look: (day: string, start: number, series?: string) => void;
  } = $props();

  const WORDS: Record<string, string> = {
    done: 'Done', partial: 'Not enough', missed: 'Missed', pending: 'Today', planned: 'Planned', off: '',
  };
</script>

<header>
  <strong>Habits</strong>
  <IconButton icon="add" label="New habit" onclick={add} />
</header>
<div class="list">
  {#each habits as h (h.series)}
    {const rule = $derived(rules.find((r) => r.id === h.series))}
    {#if rule}
      {const next = $derived(h.days?.find((d) => d.day >= today && d.status !== 'off'))}
      <article style:--tone={toneOfKind(rule.color)}>
        <div class="top">
          <button type="button" class="name" title="Show it in the week" onclick={() => look(next?.day ?? today, rule.start, h.series)}>{rule.title}</button>
          {#if h.streak}
            <span class="streak" title="In a row. The best was {h.best}"><Icon name="flame" size={14} />{h.streak}</span>
          {/if}
        </div>
        <!-- One lamp for each day of the last twelve weeks, and a column for each week. -->
        <div class="lamps">
          {#each h.days ?? [] as d (d.day)}
            <button
              type="button"
              class={[d.status, { today: d.day === today }]}
              title={[short(d.day), WORDS[d.status], d.minimum && d.minutes ? `${formatDuration(d.minutes)} of ${formatDuration(d.minimum)}` : ''].filter(Boolean).join(' · ')}
              aria-label="{short(d.day)} {WORDS[d.status]}"
              tabindex={d.day === today ? 0 : -1}
              onclick={() => look(d.day, rule.start)}
            ></button>
          {/each}
        </div>
        <div class="foot">
          <span>{time(rule.start)}, at least {formatDuration(rule.minimum)}</span>
          {#if h.total}<span title="In the last 30 days">{h.done} of {h.total}</span>{/if}
        </div>
      </article>
    {/if}
  {:else}
    <button type="button" class="none" onclick={add}><Icon name="hobby" size={26} />Start a habit</button>
  {/each}
</div>

<style>
  header {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 50px;
    padding: 0 8px 0 15px;
    border-bottom: 1px solid var(--edge);
    background: radial-gradient(circle 0.75px, var(--dots) 100%, transparent) 0 0 / 7px 7px;
  }

  strong {
    font: var(--title-weight) 15px var(--font-title);
    font-stretch: var(--title-stretch);
  }

  .list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
  }

  article {
    flex: none;
    padding: 12px 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-m);
    background: var(--plate);
    box-shadow: var(--shadow-plate);
  }

  .top,
  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .name {
    min-width: 0;
    text-align: left;
    font-weight: 500;
    overflow-wrap: anywhere;
  }

  .name:hover {
    color: var(--tone);
  }

  .streak {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--ember);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .lamps {
    display: grid;
    grid-template-rows: repeat(7, 1fr);
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    margin: 9px -4px 7px;
  }

  .lamps button {
    display: grid;
    place-items: center;
    height: 14px;
  }

  .lamps button::before {
    content: '';
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--led-off);
    opacity: 0.4;
  }

  .lamps .done::before {
    background: var(--tone);
    box-shadow: 0 0 6px color-mix(in srgb, var(--tone) 60%, transparent);
    opacity: 1;
  }

  .lamps .partial::before {
    background: linear-gradient(to top, var(--tone) 50%, var(--led-off) 50%);
    opacity: 1;
  }

  .lamps .missed::before {
    background: color-mix(in srgb, var(--danger) 62%, var(--led-off));
    opacity: 1;
  }

  .lamps .planned::before {
    background: none;
    box-shadow: inset 0 0 0 1px var(--groove);
    opacity: 1;
  }

  .lamps .pending::before {
    background: none;
    box-shadow: inset 0 0 0 1.5px var(--ember);
    opacity: 1;
  }

  .lamps .today.done::before {
    box-shadow: 0 0 0 2px var(--plate), 0 0 0 3px var(--ember);
  }

  .lamps button:hover::before {
    opacity: 1;
    outline: 1px solid var(--text);
    outline-offset: 1px;
  }

  .foot {
    color: var(--text-faint);
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
  }

  .none {
    display: grid;
    justify-items: center;
    gap: 10px;
    margin: 60px auto;
    color: var(--text-faint);
    font-size: 13px;
  }

  .none:hover {
    color: var(--text);
  }
</style>
