<script lang="ts">
  import { untrack } from 'svelte';
  import { game, messageOf, Status, type Input } from '../game.svelte.js';
  import { formatDuration } from '../lib/duration.js';
  import { isShortcut } from '../lib/keys.js';
  import { touch } from '../lib/phone.js';
  import CardTimer from '../tasks/CardTimer.svelte';
  import TaskDialog from '../tasks/TaskDialog.svelte';
  import Icon from '../ui/Icon.svelte';
  import Dialog from '../ui/Dialog.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import ConfirmButton from '../ui/ConfirmButton.svelte';
  import DurationInput from '../ui/DurationInput.svelte';
  import Estimate from '../ui/Estimate.svelte';
  import StatusGlyph from '../ui/StatusGlyph.svelte';
  import Picker from '../ui/Picker.svelte';
  import { colors, DAYS, put, range, remove, short, time, weekday, weekDays, weekly, type Block, type Change, type Session } from './calendar.ts';

  let { block, existing, rules, sessions, today, tab, close, save, jump, stale, convert }: {
    block: Block; existing: boolean; rules: Block[]; sessions: Session[]; today: string; tab: string; close: () => void;
    save: (change: Change) => Promise<void>; jump: (day: string, start: number) => void; stale: boolean;
    convert: (block: Block, input: Input) => Promise<void>;
  } = $props();
  const initial = untrack(() => block);
  const startTab = untrack(() => tab);
  const source = untrack(() => rules.find(r => r.id === block.series));
  const current = untrack(() => today);
  const seriesDay = [initial.origin,source?.day ?? '',current].sort().at(-1)!;
  let whole = $state(!!initial.cron);
  let draft = $state({...initial});
  let duration = $state<number | null>(initial.minutes);
  let minimum = $state<number | null>(initial.minimum || initial.minutes);
  let start = $state(time(initial.start));
  let weekdays = $state<number[]>(weekDays(initial.cron) ?? [weekday(initial.day)]);
  let custom = $state(!!initial.cron && !weekDays(initial.cron));
  let cron = $state(initial.cron);
  let repeat = $state(!!initial.cron || startTab !== 'Week');
  let habit = $state(!!initial.minimum || startTab === 'Habits');
  let link = $state(!!initial.taskId);
  let busy = $state(false);
  let converting = $state.raw<Block>();
  let error = $state('');
  let picker = $state<ReturnType<typeof Picker>>();
  const task = $derived(game.tasks.find(t => t.id === draft.taskId));
  const projects = $derived(new Map(game.projects.map(p => [p.id,p.title])));
  const slots = $derived(sessions.filter(s => s.taskId === draft.taskId));
  const options = $derived(game.tasks.filter(t => t.status !== Status.Done));
  const startMinute = $derived(Number(start.split(':')[0])*60 + Number(start.split(':')[1]));
  const until = $derived(startMinute + (duration ?? 0));
  const advanced = $derived(repeat && custom);
  const lockedCheck = $derived((repeat && habit) || (!whole && !!source?.minimum));
  const name = $derived(whole ? 'Repeat' : link ? 'Task session' : existing ? 'Edit block' : 'New block');
  const focusTitle = (input: HTMLInputElement) => {
    if (!touch && !existing) input.focus();
  };

  function scope(all: boolean) {
    if (all && !source) return;
    whole = all;
    const b = all ? source! : initial;
    draft = {...b};
    duration = b.minutes;
    start = time(b.start);
    weekdays = weekDays(b.cron) ?? [weekday(b.day)];
    custom = !!b.cron && !weekDays(b.cron);
    cron = b.cron;
    repeat = all;
    habit = !!b.minimum;
    minimum = b.minimum || b.minutes;
    error = '';
  }

  function advancedMode() {
    if (!custom) cron = weekly(startMinute,weekdays);
    custom = !custom;
  }

  async function perform(action: () => Promise<void>) {
    if (busy) return;
    busy = true;
    error = '';
    try {
      if (stale) throw new Error('The calendar changed. Reopen this block to edit it.');
      await action();
    } catch (e) {
      error = messageOf(e);
    } finally {
      busy = false;
    }
  }

  function build(): Block {
    if (link && !task) throw new Error('Choose a task');
    if (!link && !draft.title.trim()) throw new Error('Give the block a title');
    if (!whole && !draft.day) throw new Error('Choose a date');
    if (!duration || duration % 5 || duration > 1440) throw new Error('Use a duration in five-minute steps');
    if (!advanced && (!Number.isFinite(startMinute) || startMinute % 5 || until > 1440)) throw new Error('Use five-minute steps and end by midnight');
    if (repeat && !custom && !weekdays.length) throw new Error('Choose at least one weekday');
    if (advanced && !cron.trim()) throw new Error('Enter a five-field cron expression');
    if (repeat && habit && (!minimum || minimum > 1440)) throw new Error('Choose a daily minimum between 1 and 1440 minutes');
    const checkable = !link && (draft.checkable || lockedCheck);
    return {
      ...draft, day: whole ? seriesDay : draft.day, taskId: link ? draft.taskId : 0,
      start: advanced ? 0 : startMinute, minutes: duration, checkable, checked: checkable && !repeat && draft.checked,
      series: repeat ? draft.id : draft.series, minimum: repeat && habit ? minimum! : 0,
      cron: repeat ? (custom ? cron.trim() : weekly(startMinute,weekdays)) : '',
    };
  }

  async function submit() {
    await picker?.commit();
    const b = build();
    await save(whole ? {block:b,action:'revise'} : put(b));
  }

  function startConversion() {
    try {
      converting = build();
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  function erase() {
    return save(whole ? {block:{...source!,day:seriesDay},action:'stop'} : remove(initial));
  }

  function keys(e: KeyboardEvent) {
    if (!converting && isShortcut(e,'Enter')) {
      e.preventDefault();
      if (!e.repeat) void perform(submit);
    }
  }
</script>

<svelte:window onkeydown={keys} />
{#if converting}
  <TaskDialog task={null} conversion={{ block: converting, save: input => convert(converting!, input) }}
    onclose={() => converting = undefined} />
{:else}
<Dialog label={name} width="510px" onclose={() => !busy && close()}>
  <form onsubmit={e => {e.preventDefault(); void perform(submit);}}>
    <header>
      <strong>{name}</strong>
      {#if existing}
        <ConfirmButton icon="trash" openIcon="trashOpen" label={whole ? 'End repeat' : link ? 'Unschedule session' : 'Remove block'}
          disabled={busy || stale} confirm={() => void perform(erase)} />
      {/if}
      <IconButton icon="close" label="Cancel" onclick={close} disabled={busy} />
    </header>
    {#if initial.origin && source}
      <div class="choice">
        <button type="button" aria-pressed={!whole} onclick={() => !whole || scope(false)}>This block</button>
        <button type="button" aria-pressed={whole} onclick={() => whole || scope(true)}>Repeat from {short(seriesDay)}</button>
      </div>
    {:else if !existing && startTab === 'Week'}
      <div class="choice">
        <button type="button" aria-pressed={!link} onclick={() => link = false}>Personal block</button>
        <button type="button" aria-pressed={link} onclick={() => {link = true; repeat = false;}}>Task session</button>
      </div>
    {/if}
    {#if link}
      {#if !existing}
        <div class="picker well">
          <Picker bind:this={picker} options={options} icon="tasks" label="Choose a task" selected={task ?? null}
            labelOf={t => (projects.get(t.projectId) ?? '') + ' · ' + t.title} onpick={t => draft.taskId = t.id} />
        </div>
      {/if}
      {#if task}
        <div class="task">
          <div class="line">
            <StatusGlyph status={task.status} />
            <b>{task.title}</b>
            <IconButton icon="edit" label="Edit task" onclick={() => {game.editing = task!; close();}} />
          </div>
          <div class="line">
            <small>{projects.get(task.projectId)} · {formatDuration(task.expectedMinutes)} estimated</small>
            <Estimate kind="coin" amount={task.coins} bonus={task.bonus} xp={task.xp} size={2} />
          </div>
          {#if existing && task.status !== Status.Done}
            <div class="line controls">
              {#if task.status === Status.InProgress}
                <CardTimer task={task} />
              {:else}
                <button type="button" disabled={busy} onclick={() => perform(() => game.move(task!,Status.InProgress))}>
                  {task.status === Status.Blocked ? 'Unblock & start' : 'Start timer'}
                </button>
              {/if}
              <button type="button" disabled={busy} onclick={() => perform(async () => {await game.move(task!,Status.Done); close();})}>Finish task</button>
            </div>
          {/if}
          {#if slots.length}
            <div class="links">
              {#each slots as s}
                <button type="button" onclick={() => {close(); jump(s.day,s.start);}}>{short(s.day)} · {range(s)}</button>
              {/each}
            </div>
          {/if}
        </div>
      {:else if !options.length}
        <small>Create an unfinished task in the task list first.</small>
      {/if}
    {:else}
      <input class="title" aria-label="Block title" placeholder="Block title" required bind:value={draft.title} {@attach focusTitle} />
      <div class="colors">
        {#each Object.entries(colors) as [color,tone]}
          <button type="button" style:--tone={tone} aria-pressed={color === draft.color} onclick={() => draft.color = color}>{color}</button>
        {/each}
      </div>
    {/if}
    <div class="line fields">
      {#if whole}
        <span>From <b>{short(seriesDay)}</b></span>
      {:else}
        <label>Date<input class="well" type="date" required bind:value={draft.day} /></label>
      {/if}
      {#if !advanced}
        <label>Start<input type="time" class="well" required step="300" bind:value={start} /></label>
      {/if}
      <div>Duration<DurationInput bind:minutes={duration} label="Block duration" /></div>
      {#if !advanced && duration && until <= 1440}<span>Ends <b>{time(until)}</b></span>{/if}
    </div>
    {#if !link}
      <div class="line options">
        {#if !existing && startTab === 'Week'}
          <label><input type="checkbox" bind:checked={repeat} /> Repeat</label>
        {/if}
        {#if repeat}
          <label><input type="checkbox" bind:checked={habit} /> Habit</label>
        {/if}
        {#if !lockedCheck}
          <label><input type="checkbox" bind:checked={draft.checkable} /> Checkable</label>
        {/if}
        {#if !repeat && (draft.checkable || lockedCheck)}
          <label><input type="checkbox" bind:checked={draft.checked} /> Done</label>
        {/if}
        {#if repeat && habit}
          Daily minimum <DurationInput bind:minutes={minimum} label="Daily minimum" />
        {/if}
      </div>
      {#if repeat}
        <div class="line">
          {#if custom}
            <input class="well cron" aria-label="Cron expression" placeholder="0 9 * * MON-FRI" bind:value={cron} />
          {:else}
            <div class="choice days">
              {#each DAYS as label,i}
                <button type="button" aria-pressed={weekdays.includes(i)}
                  onclick={() => weekdays = weekdays.includes(i) ? weekdays.filter(d => d !== i) : [...weekdays,i].sort()}>{label}</button>
              {/each}
            </div>
          {/if}
          <button type="button" class="switch" onclick={advancedMode}>{custom ? 'Weekdays' : 'Cron'}</button>
        </div>
        {#if custom}<small>Minute · hour · day of month · month · weekday (Sun = 0)</small>{/if}
        {#if whole}<small>Saving or ending this repeat preserves earlier days and individually edited blocks.</small>{/if}
      {/if}
    {/if}
    <textarea class="well" aria-label="Session notes" placeholder={link ? 'What will you work on this session?' : 'Notes'} rows="2" bind:value={draft.note}></textarea>
    {#if stale || error}<small role="alert">{stale ? 'The calendar changed. Close and reopen this block.' : error}</small>{/if}
    <footer>
      {#if existing && !initial.taskId && !initial.series}
        <button class="convert" type="button" disabled={busy || stale} onclick={startConversion}>
          <Icon name="tasks" size={14} /> Convert to task
        </button>
      {/if}
      <button type="button" disabled={busy} onclick={close}>Cancel</button>
      <button class="save" type="submit" title="Ctrl+Enter" disabled={busy || stale}>{existing ? 'Save changes' : link ? 'Schedule' : repeat ? 'Set repeat' : 'Add block'}</button>
    </footer>
  </form>
</Dialog>
{/if}

<style>
  form { max-height: 88dvh; overflow-y: auto; display: flex; flex-direction: column; padding: 18px 20px; gap: 14px; }
  form > * { flex-shrink: 0; }
  header, .line, footer, .choice, .colors, .links { display: flex; align-items: center; gap: 8px; }
  strong, .title { flex: 1; font: var(--title-weight) 19px var(--font-title); font-stretch: var(--title-stretch); }
  .title { flex: none; border: 0; border-bottom: 1px solid var(--line); background: transparent; padding: 6px 0; }
  .title:focus { outline: none; border-color: var(--line-strong); }
  .fields, .options, .colors, .links { flex-wrap: wrap; }
  .fields { align-items: flex-end; gap: 10px; }
  .fields > * { display: grid; gap: 4px; font-size: 12px; color: var(--text-soft); min-width: 0; }
  .fields b { line-height: 30px; font-size: 13px; color: var(--text); }
  input.well, textarea, .picker { padding: 4px 8px; font: 400 13px var(--font); color: var(--text); min-width: 0; }
  input.well { height: 30px; }
  textarea { resize: vertical; padding: 10px; }
  .choice { padding: 3px; background: var(--well); border-radius: var(--radius-s); gap: 2px; }
  .choice button, .controls button, .colors button, footer button { padding: 6px 10px; font-size: 13px; font-weight: 500; border-radius: var(--radius-s); color: var(--text-soft); }
  button:hover, .choice button[aria-pressed=true], .controls button { background: var(--tint); color: var(--text); }
  .choice button { flex: 1; }
  .colors { gap: 4px; }
  .colors button { padding: 4px 6px; font-size: 12px; text-transform: capitalize; }
  .colors button::before { content: ''; display: inline-block; width: 7px; height: 7px; margin-right: 4px; border-radius: 50%; background: var(--tone); }
  .colors button[aria-pressed=true] { color: var(--text); background: color-mix(in srgb,var(--tone) 18%,transparent); box-shadow: inset 0 0 0 1px var(--tone); }
  .options { font-size: 13px; }
  .options label { display: flex; align-items: center; gap: 4px; cursor: pointer; }
  input[type=checkbox] { accent-color: var(--status-done); }
  .days, .cron { flex: 1; }
  .days button { padding: 6px 1px; font-size: 12px; }
  .days button[aria-pressed=true] { color: var(--status-in-progress); }
  small, .switch, .links button { color: var(--text-soft); font-size: 12px; }
  .switch:hover, .links button:hover { text-decoration: underline; }
  .task { display: grid; gap: 6px; }
  .task b { flex: 1; overflow-wrap: anywhere; }
  .controls { margin: 5px 0; justify-content: space-between; }
  .controls button:last-child { color: var(--status-done); }
  [role=alert] { color: var(--danger); }
  footer { justify-content: flex-end; flex-wrap: wrap; }
  footer .convert { display: inline-flex; align-items: center; gap: 6px; margin-right: auto; color: var(--status-in-progress); }
  footer .save { color: var(--text); background: var(--tint); box-shadow: inset 0 1px var(--bevel); padding: 8px 16px; }
  footer .save:hover { background: var(--tint-strong); }
  button:disabled { opacity: .5; }
  @media (max-width:480px) {
    footer .convert { flex-basis: 100%; }
    form { padding: 14px; gap: 11px; }
    .fields > label:first-child { flex-basis: 100%; }
    .days button { font-size: 11px; }
  }
</style>
