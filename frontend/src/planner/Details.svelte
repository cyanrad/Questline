<script lang="ts">
  import { game, Status, type Input, type Task } from '../game.svelte.js';
  import { touch } from '../lib/phone.js';
  import Card from '../tasks/Card.svelte';
  import FinishingCard from '../tasks/FinishingCard.svelte';
  import TaskDialog from '../tasks/TaskDialog.svelte';
  import { toneOf } from '../projects/verticals.js';
  import DurationInput from '../ui/DurationInput.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import {
    DAYS, forget, fresh, KINDS, occurrence, put, remove, repeat, revise, revisedFrom, spoken, time, weekDays, weekday, weekly,
    type Block, type Change,
  } from './calendar.ts';
  import When from './When.svelte';

  // Everything about a block, right beside it. What is changed here is saved at once and can be undone.
  let { block, task, rule, today, now, eager, save, close, look, convert }: {
    block: Block; task: Task | undefined;
    /** What it repeats by, if that still goes on. */
    rule: Block | undefined;
    today: string; now: number;
    /** It was only just made, so its name may not be right yet. */
    eager: boolean;
    save: (changes: Change[], then?: string) => void;
    close: () => void;
    look: (day: string, start: number, id?: string) => void;
    convert: (block: Block, input: Input) => Promise<void>;
  } = $props();

  /** Changes count for all the others from here on. */
  let all = $state(false);
  let converting = $state(false);
  let cron = $state(false);

  const project = $derived(game.projects.find((p) => p.id === task?.projectId));
  const others = $derived((game.plans.get(block.taskId) ?? []).filter((s) => s.day !== block.day || s.start !== block.start));
  const days = $derived(rule ? weekDays(rule.cron) : []);
  const from = $derived(rule ? revisedFrom(block, rule, today) : block.day);

  function change(patch: Partial<Block>): void {
    if (rule && all) save(revise(block, rule, today, patch));
    else save([put({ ...block, ...patch })]);
  }

  function toggleDay(day: number): void {
    if (!rule) {
      const chosen = [...new Set([weekday(block.day), day])].sort();
      const changes = repeat(block, chosen);
      save(changes, occurrence(changes[1].block.id, block.day));
      return;
    }
    const next = days!.includes(day) ? days!.filter((d) => d !== day) : [...days!, day].sort();
    if (next.length) save(revise(block, rule, today, { cron: weekly(block.start, next) }));
    else {
      // Without a day it is a single block again.
      const single = { ...fresh(block.day, block.start, block.minutes), title: block.title, note: block.note, color: block.color };
      save([{ action: 'stop', block: { ...rule, day: from } }, forget(block), put(single)], single.id);
    }
  }

  function setCron(node: HTMLInputElement): void {
    const text = node.value.trim();
    if (rule && text && text !== rule.cron) save(revise(block, rule, today, { cron: text }));
    else node.value = rule?.cron ?? '';
  }

  function erase(): void {
    if (rule && all) save([{ action: 'stop', block: { ...rule, day: from } }, ...(block.checked || block.day < from ? [] : [forget(block)])]);
    else save([remove(block)]);
    close();
  }

  const focus = (node: HTMLInputElement): void => {
    if (!eager || touch) return;
    node.focus({ preventScroll: true });
    node.select();
  };
</script>

{#if task}
  {const finishing = $derived(game.finishing?.id === task.id)}
  <!-- A click anywhere on it opens the task, as on the board. The button inside is for the keyboard. -->
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div
    class={['card tiltable', { boss: task.boss, opens: !finishing }]}
    style:--rim={toneOf(project?.vertical ?? '')}
    onclick={() => !finishing && (game.editing = task)}
  >
    {#if finishing}
      <FinishingCard {task} />
    {:else}
      <button type="button" class="face" aria-label="Edit {task.title}"></button>
      <Card {task} />
    {/if}
  </div>
{:else}
  <input
    class="title"
    type="text"
    aria-label="Title"
    autocomplete="off"
    value={block.title}
    {@attach focus}
    onchange={(e) => {
      const title = e.currentTarget.value.trim();
      if (title) change({ title });
      else e.currentTarget.value = block.title;
    }}
    onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
  />
  <div class="kinds" role="radiogroup" aria-label="Kind">
    {#each Object.entries(KINDS) as [kind, tone] (kind)}
      <button type="button" role="radio" style:--tone={tone} title={kind} aria-label={kind} aria-checked={kind === block.color} onclick={() => kind !== block.color && change({ color: kind })}></button>
    {/each}
    <span>{block.color}</span>
  </div>
{/if}

{#if rule}
  <div class="scope well">
    <button type="button" aria-pressed={!all} onclick={() => (all = false)}>Only this one</button>
    <button type="button" aria-pressed={all} onclick={() => (all = true)}>All from {spoken(from, today).replace(/^To/, 'to')}</button>
  </div>
{/if}

{#if !rule || !all || days}
  <When {block} fixed={all && !!rule} onpick={(slot) => change(all && rule ? { start: slot.start, minutes: slot.minutes } : slot)} />
{/if}

{#if !task && (rule ? all : !block.series)}
  <div class="repeat">
    {#if days && !cron}
      {#each DAYS as day, i}
        <button type="button" class="day" aria-label="Every {day}" aria-pressed={!!rule && days.includes(i)} onclick={() => toggleDay(i)}>{day[0]}</button>
      {/each}
    {:else}
      <input
        class="well cron" type="text" spellcheck="false" aria-label="Repeat" title="Minute, hour, day of the month, month, weekday"
        value={rule?.cron} onchange={(e) => setCron(e.currentTarget)} onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
    {/if}
    {#if rule}
      {#if days}<button type="button" class="more" aria-pressed={cron} title="Repeat by a cron expression" onclick={() => (cron = !cron)}>cron</button>{/if}
      <IconButton
        icon="hobby" label={rule.minimum ? 'A habit' : 'Make it a habit'} lit={!!rule.minimum} aria-pressed={!!rule.minimum} tone="var(--status-done)"
        onclick={() => save(revise(block, rule, today, { minimum: rule.minimum ? 0 : block.minutes }))}
      />
    {/if}
  </div>
  {#if rule?.minimum}
    {#key rule.minimum}
      <label class="least" onchange={(e) => e.stopPropagation()}>
        At least
        <DurationInput bind:minutes={() => rule.minimum, (m) => { if (m && m !== rule.minimum) save(revise(block, rule, today, { minimum: m })); }} label="Least time for a day to count" />
        a day
      </label>
    {/key}
  {/if}
{/if}

<textarea
  rows="1" placeholder="Note" aria-label="Note" value={block.note}
  onchange={(e) => change({ note: e.currentTarget.value.trim() })}
></textarea>

{#if others.length}
  <div class="others">
    {#each others as s}
      <button type="button" class={{ past: s.day < today || (s.day === today && s.start + s.minutes <= now) }} onclick={() => look(s.day, s.start)}>{spoken(s.day, today)} {time(s.start)}</button>
    {/each}
  </div>
{/if}

<footer>
  {#if task}
    {#if task.status !== Status.Done}
      {#if task.status !== Status.InProgress}
        <IconButton icon="play" label="Start" tone="var(--status-in-progress)" onclick={() => void game.move(task, Status.InProgress)} />
      {/if}
      <IconButton icon="check" label="Finish" tone="var(--status-done)" onclick={() => void game.move(task, Status.Done)} />
    {/if}
    <IconButton icon="edit" label="Edit task" onclick={() => (game.editing = task)} />
  {:else if !block.series}
    <IconButton icon="tasks" label="Make it a task" onclick={() => (converting = true)} />
  {/if}
  <span></span>
  <IconButton icon="trash" label={task ? 'Take it out of the calendar' : rule && all ? 'End the repeat' : 'Remove'} tone="var(--danger)" onclick={erase} />
</footer>

{#if converting}
  <TaskDialog task={null} conversion={{ block, save: (input) => convert(block, input) }} onclose={() => (converting = false)} />
{/if}

<style>
  .card {
    position: relative;
    flex: none;
    display: flex;
    flex-direction: column;
    padding: 13px 14px 12px;
    border: 1.5px solid color-mix(in srgb, var(--rim) 62%, transparent);
    border-radius: var(--radius-m);
    background: var(--plate);
    box-shadow: var(--shadow-plate);
    container-type: inline-size;
  }

  .opens {
    cursor: pointer;
  }

  .opens:not(.boss):hover {
    border-color: var(--rim);
  }

  .face {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    outline: 0;
  }

  .card:has(.face:focus-visible) {
    outline: 1.5px solid var(--line-strong);
    outline-offset: 2px;
  }

  .boss {
    min-height: 132px;
    border-color: transparent;
  }

  .title {
    width: 100%;
    padding: 0;
    border: 0;
    outline: 0;
    background: none;
    font: var(--title-weight) 17px var(--font-title);
    font-stretch: var(--title-stretch);
  }

  .kinds {
    display: flex;
    align-items: center;
    margin: -6px 0 -4px -6px;
  }

  .kinds span {
    margin-left: 6px;
    color: var(--text-soft);
    font-size: 12px;
    text-transform: capitalize;
  }

  .kinds button {
    display: grid;
    place-items: center;
    width: 24px;
    height: 26px;
  }

  .kinds button::before {
    content: '';
    width: 11px;
    height: 11px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--tone) 38%, var(--led-off));
    transition: background var(--quick), box-shadow var(--quick);
  }

  .kinds button:hover::before {
    background: var(--tone);
  }

  .kinds button[aria-checked='true']::before {
    background: var(--tone);
    box-shadow: 0 0 0 2px var(--panel), 0 0 0 3.5px var(--tone);
  }

  .scope {
    display: flex;
    padding: 2px;
  }

  .scope button {
    flex: 1;
    padding: 4px 0;
    border-radius: max(var(--radius-s) - 3px, 0px);
    color: var(--text-soft);
    font-size: 12px;
    font-weight: 500;
  }

  .scope button[aria-pressed='true'] {
    background: var(--plate);
    box-shadow: inset 0 1px var(--bevel), var(--shadow-plate);
    color: var(--text);
  }

  .repeat {
    display: flex;
    align-items: center;
    gap: 3px;
  }

  .day {
    width: 26px;
    height: 26px;
    border-radius: 50%;
    color: var(--text-faint);
    font-size: 12px;
    font-weight: 600;
  }

  .day:hover {
    background: var(--tint);
    color: var(--text);
  }

  .day[aria-pressed='true'] {
    background: color-mix(in srgb, var(--led) 15%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--led) 45%, transparent);
    color: var(--text);
  }

  .more {
    margin-left: auto;
    padding: 4px 6px;
    color: var(--text-faint);
    font-size: 11.5px;
  }

  .more:is(:hover, [aria-pressed='true']) {
    color: var(--text);
  }

  .cron {
    flex: 1;
    min-width: 0;
    height: 28px;
    padding: 0 9px;
    font-size: 13px;
  }

  .least {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--text-soft);
    font-size: 13px;
  }

  textarea {
    flex: none;
    field-sizing: content;
    max-height: 130px;
    padding: 0;
    border: 0;
    outline: 0;
    resize: none;
    background: none;
    color: var(--text-soft);
    font: inherit;
    font-size: 13px;
  }

  textarea::placeholder {
    color: var(--text-faint);
  }

  .others {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .others button {
    padding: 2px 8px;
    border-radius: 99px;
    background: var(--tint);
    color: var(--text-soft);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  .others button:hover {
    color: var(--text);
  }

  .others .past {
    background: none;
    box-shadow: inset 0 0 0 1px var(--line);
    color: var(--text-faint);
  }

  footer {
    display: flex;
    align-items: center;
    gap: 2px;
    margin: -2px -7px -6px;
  }

  footer span {
    flex: 1;
  }

  @media (hover: none) {
    .day {
      width: 34px;
      height: 34px;
    }

    .kinds button {
      width: 36px;
      height: 38px;
    }
  }
</style>
