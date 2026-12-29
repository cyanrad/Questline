<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { game, Status, type Project, type Task } from '../game.svelte.js';
  import { formatDuration } from '../lib/duration.js';
  import { toneOf } from '../projects/verticals.js';
  import Currency from '../ui/Currency.svelte';
  import {
    carry, clamp, DAYS, end, fresh, layers, minute, put, range, snap, spoken, stretch, time, upcoming, workOn,
    type Block, type Change, type Outlook, type Stretch,
  } from './calendar.ts';
  import Slot from './Slot.svelte';

  let {
    days, shown, today, now, blocks, work, tasks, projects, openId, draft, selected = $bindable(), hover = $bindable(),
    open, compose, save, session, dismissed, pickDay, plans,
  }: {
    /** The whole week, and the part of it that there is room for. */
    days: string[]; shown: string[];
    today: string; now: Date; blocks: Block[]; work: Stretch[]; tasks: Map<number, Task>; projects: Map<number, Project>;
    /** The block that is being looked at. */
    openId: string | null;
    /** A block that is still being named. */
    draft: Block | null;
    /** What the agent would like to do. */
    plans: Outlook;
    selected: string[]; hover: { day: string; start: number } | null;
    open: (block: Block) => void; compose: (draft: Block, drawn: boolean) => void; save: (changes: Change[]) => void;
    session: (task: Task, day: string, start: number) => Block;
    /** Whether this press already closed something. */
    dismissed: (e: MouseEvent) => boolean;
    pickDay: (day: string) => void;
  } = $props();

  const ZOOM = 'planner.zoom';
  const [LEAST, MOST] = [34, 240];
  let zoom = $state(clamp(Number(localStorage.getItem(ZOOM)) || 76, LEAST, MOST));
  const px = $derived(zoom / 60);
  const current = $derived(minute(now));

  let scroller: HTMLDivElement;
  let grid: HTMLDivElement;

  type Mode = 'move' | 'top' | 'bottom' | 'draw' | 'task';
  interface Drag {
    mode: Mode; source: Block; group: Block[]; task?: Task; pointer: number;
    x: number; y: number; scroll: number; moved: boolean; idle: boolean;
  }
  let drag = $state.raw<Drag | null>(null);
  let frame = 0;
  /** Blocks as they are being dragged. */
  let moving = $state.raw<Block[]>([]);
  /** A task on its way to the calendar. */
  let carried = $state.raw<{ task: Task; x: number; y: number } | null>(null);

  const visible = $derived.by(() => {
    // A draft keeps its id when it is saved, so for a moment it is both.
    const ids = new Set([...moving, ...(draft ? [draft] : [])].map((b) => b.id));
    return [...blocks.filter((b) => !ids.has(b.id)), ...moving, ...(draft && !moving.some((b) => b.id === draft.id) ? [draft] : [])];
  });
  const running = $derived([...tasks.values()].filter((t) => t.runningSince !== null));
  const proposed = $derived(new Set(plans.proposed));
  const columns = $derived(days.map((day) => {
    const mine = visible.filter((b) => b.day === day);
    const planned = mine.filter((b) => b.taskId && b.id !== draft?.id);
    const stretches = [...work, ...running.map((t) => ({ taskId: t.id, since: t.runningSince!, until: Math.max(now.getTime(), t.runningSince! + 1) }))];
    // A task pays once, on the day that it is planned to be finished.
    const due = [...new Set(planned.map((b) => b.taskId))].flatMap((id) => {
      const task = tasks.get(id);
      return task && game.plans.get(id)?.at(-1)?.day === day ? [task] : [];
    });
    return {
      day,
      items: layers(visible, plans, day),
      work: workOn(day, stretches),
      minutes: planned.reduce((n, b) => n + b.minutes, 0),
      coins: due.reduce((n, t) => n + t.coins, 0),
      cleared: due.length > 0 && due.every((t) => t.status === Status.Done),
    };
  }));
  const inView = $derived(columns.filter((c) => shown.includes(c.day)));

  const over = (b: Block) => b.day < today || (b.day === today && end(b) <= current);
  const missed = (b: Block, task: Task | undefined) =>
    !!task && over(b) && (task.status === Status.Todo || task.status === Status.Blocked) && !!upcoming(game.plans.get(task.id), today, current)?.missed;
  const hidden = (b: Block) => !!b.taskId && !game.shownProjects.some((p) => p.id === tasks.get(b.taskId)?.projectId);

  /** Scrolls to a moment, a third of the way down. */
  export function reveal(start: number): void {
    scroller.scrollTo({ top: Math.max(0, start * px - scroller.clientHeight * 0.3) });
  }

  export function cancel(): boolean {
    const was = !!drag;
    drag = null;
    moving = [];
    carried = null;
    cancelAnimationFrame(frame);
    return was;
  }

  /** The day and minute under the pointer, or null outside of the grid. */
  function spot(e: PointerEvent): { day: string; minute: number } | null {
    const box = grid.getBoundingClientRect();
    const view = scroller.getBoundingClientRect();
    const top = view.top + grid.offsetTop;
    if (e.clientX < box.left || e.clientX >= box.right || e.clientY < top || e.clientY > view.bottom) return null;
    const column = clamp(Math.floor(((e.clientX - box.left) / box.width) * shown.length), 0, shown.length - 1);
    return { day: shown[column], minute: clamp((e.clientY - box.top) / px, 0, 1440) };
  }

  function begin(e: PointerEvent, mode: Mode, source: Block, task?: Task): void {
    // A finger scrolls. It taps to open and to plan.
    if (e.button !== 0 || drag || e.pointerType === 'touch') return;
    e.preventDefault();
    e.stopPropagation();
    (document.activeElement as HTMLElement | null)?.blur();
    const group = mode === 'move' && selected.includes(source.id) ? blocks.filter((b) => selected.includes(b.id)) : [source];
    drag = {
      mode, source, group, task, pointer: e.pointerId, x: e.clientX, y: e.clientY, scroll: scroller.scrollTop, moved: false,
      idle: mode === 'draw' && (dismissed(e) || selected.length > 0),
    };
    // The block itself moves from day to day, so something that stays has to hold the pointer.
    scroller.setPointerCapture(e.pointerId);
  }

  export function pick(e: PointerEvent, task: Task): void {
    begin(e, 'task', session(task, days[0], 0), task);
  }

  function draw(e: PointerEvent): void {
    const at = spot(e);
    if (at) begin(e, 'draw', fresh(at.day, Math.min(Math.floor(at.minute / 5) * 5, 1435)));
  }

  function onpointermove(e: PointerEvent): void {
    const at = spot(e);
    hover = at && { day: at.day, start: snap(at.minute) };
    if (!drag || drag.pointer !== e.pointerId) return;
    cancelAnimationFrame(frame);
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
    drag.moved = true;
    const { mode, source, group, task } = drag;
    const by = (e.clientY - drag.y + scroller.scrollTop - drag.scroll) / px;
    if (mode === 'task') {
      moving = at ? [{ ...source, day: at.day, start: clamp(snap(at.minute), 0, 1440 - source.minutes) }] : [];
      carried = at ? null : { task: task!, x: e.clientX, y: e.clientY };
    } else if (mode === 'draw') {
      const other = clamp(snap(source.start + by), 0, 1440);
      moving = [{ ...source, start: Math.min(source.start, other), minutes: Math.max(5, Math.abs(other - source.start)) }];
    } else if (mode === 'move') {
      moving = carry(group, source, at?.day ?? moving[group.indexOf(source)]?.day ?? source.day, by);
    } else moving = [stretch(source, mode, by)];
    // Near an edge the day scrolls along.
    const view = scroller.getBoundingClientRect();
    const inside = e.clientX > view.left && e.clientX < view.right;
    const speed = !inside ? 0 : e.clientY < view.top + grid.offsetTop + 24 ? -8 : e.clientY > view.bottom - 24 ? 8 : 0;
    if (speed) {
      frame = requestAnimationFrame(() => {
        const before = scroller.scrollTop;
        scroller.scrollTop += speed;
        if (before !== scroller.scrollTop) onpointermove(e);
      });
    }
  }

  function onpointerup(e: PointerEvent): void {
    if (!drag || drag.pointer !== e.pointerId) return;
    const { mode, source, group, task, moved, idle } = drag;
    const result = moving;
    cancel();
    if (moved) {
      if (!result.length) return;
      if (mode === 'draw') compose(result[0], true);
      else if (mode === 'task') save([put(result[0])]);
      else {
        const changed = result.filter((b, i) => b.day !== group[i].day || b.start !== group[i].start || b.minutes !== group[i].minutes);
        if (changed.length) save(changed.map(put));
      }
    } else if (mode === 'task') game.editing = task!;
    else if (mode === 'draw') {
      if (selected.length) selected = [];
      else if (!idle) compose({ ...source, minutes: Math.min(30, 1440 - source.start) }, false);
    } else if (e.ctrlKey || e.metaKey) {
      const all = new Set(selected);
      if (!all.delete(source.id)) all.add(source.id);
      selected = [...all];
    } else {
      selected = [];
      open(source);
    }
  }

  const fingered = (e: MouseEvent): boolean => !e.detail || (e as PointerEvent).pointerType === 'touch';

  async function onwheel(e: WheelEvent): Promise<void> {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const y = e.clientY - scroller.getBoundingClientRect().top - grid.offsetTop;
    const at = (scroller.scrollTop + y) / px;
    zoom = clamp(zoom * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)), LEAST, MOST);
    localStorage.setItem(ZOOM, zoom.toFixed(1));
    await tick();
    scroller.scrollTop = at * px - y;
  }

  onMount(() => {
    reveal(days.includes(today) ? current : 540);
    // Svelte listens to the wheel passively, and then the page would zoom too.
    scroller.addEventListener('wheel', onwheel, { passive: false });
    return cancel;
  });
</script>

<svelte:window {onpointermove} {onpointerup} onpointercancel={cancel} onblur={cancel} />

<div class="well scroll" bind:this={scroller} style:--count={shown.length}>
  <div class="head">
    <i></i>
    {#each columns as c, i (c.day)}
      {const share = $derived(c.minutes ? Math.min(c.work.reduce((n, w) => n + w.end - w.start, 0) / c.minutes, 1) : 0)}
      <button
        type="button"
        class={['date', { today: c.day === today, past: c.day < today, away: !shown.includes(c.day), only: shown.length === 1 }]}
        tabindex={shown.length === 1 ? 0 : -1}
        aria-label={spoken(c.day, today)}
        onclick={() => pickDay(c.day)}
      >
        <span class="name">{DAYS[i]} <b>{Number(c.day.slice(-2))}</b></span>
        {#if c.minutes}
          <span class="sum">
            <span title="Planned for tasks">{formatDuration(c.minutes)}</span>
            {#if c.coins}<span class={['coins', { cleared: c.cleared }]} title={c.cleared ? 'Earned' : 'To earn'}><Currency kind="coin" size={9} />{c.coins}</span>{/if}
          </span>
          <i class="bar" title="Worked, out of what was planned"><i style:transform="scaleX({share})"></i></i>
        {/if}
      </button>
    {/each}
  </div>
  <div class="hours" aria-hidden="true">
    {#each { length: 23 }, h}<span style:top="{(h + 1) * zoom}px">{time((h + 1) * 60)}</span>{/each}
  </div>
  <!-- The click following a tap that dismissed the sheet must not open or check whatever was underneath. -->
  <div
    class="grid" bind:this={grid} style:height="{24 * zoom}px" style:--hour="{zoom}px"
    onclickcapture={(e) => { if (dismissed(e)) e.stopPropagation(); }}
  >
    {#each inView as c (c.day)}
      <div class={['day', { today: c.day === today, past: c.day < today }]} data-day={c.day}>
        <button
          type="button"
          class="surface"
          aria-label="Plan something on {spoken(c.day, today)}"
          onpointerdown={draw}
          onclick={(e) => {
            if (!fingered(e)) return;
            const y = e.clientY - grid.getBoundingClientRect().top;
            const start = e.detail ? clamp(Math.floor(y / px / 15) * 15, 0, 1425) : c.day === today ? Math.min(snap(current), 1425) : 540;
            compose(fresh(c.day, start, 30), false);
          }}
        ></button>
        {#each c.work as w}
          <i
            class={['work', { live: c.day === today && w.end >= current - 1 && tasks.get(w.taskId)?.runningSince }]}
            style:--tone={toneOf(projects.get(tasks.get(w.taskId)?.projectId ?? 0)?.vertical ?? '')}
            style:top="{w.start * px}px"
            style:height="{Math.max((w.end - w.start) * px, 2)}px"
            title="{tasks.get(w.taskId)?.title ?? ''} {time(Math.floor(w.start))}-{time(Math.floor(w.end))}"
          ></i>
        {/each}
        <div class="slots">
          {#each c.items as { block: b, lane, count } (b.id)}
            {const height = $derived(b.minutes * px)}
            {const task = $derived(tasks.get(b.taskId))}
            {#if proposed.has(b)}
              <div
                class="proposed" inert
                style:top="{b.start * px}px"
                style:height="{height}px"
                style:left="{(lane * 100) / count}%"
                style:width="calc({100 / count}% - {lane < count - 1 ? 2 : 0}px)"
              >
                <Slot block={b} {task} project={projects.get(task?.projectId ?? 0)} {height} slim={count > 1} over={false} missed={false} check={() => {}} />
              </div>
            {:else}
              <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
              <div
                class={['slot', { open: openId === b.id, selected: selected.includes(b.id), lifted: moving.includes(b), draft: b.id === draft?.id || (drag?.mode === 'draw' && moving.includes(b)), hidden: hidden(b), leaving: plans.leaving.has(b.id) }]}
                data-slot={b.id}
                style:top="{b.start * px}px"
                style:height="{height}px"
                style:left="{(lane * 100) / count}%"
                style:width="calc({100 / count}% - {lane < count - 1 ? 2 : 0}px)"
                onpointerdown={(e) => begin(e, 'move', b)}
                onclick={(e) => fingered(e) && open(b)}
              >
                <button type="button" class="face" aria-label="{task?.title ?? b.title}, {range(b)}"></button>
                {#if b.id === draft?.id || (!b.title && !task)}
                  <span class="ghost">{range(b)}</span>
                {:else}
                  <Slot
                    block={b} {task} project={projects.get(task?.projectId ?? 0)} {height} slim={count > 1}
                    over={over(b)} missed={missed(b, task)} check={() => save([put({ ...b, checked: !b.checked })])}
                  />
                {/if}
                {#if b.id !== draft?.id}
                  <i class="edge top" onpointerdown={(e) => begin(e, 'top', b)}></i>
                  <i class="edge bottom" onpointerdown={(e) => begin(e, 'bottom', b)}></i>
                {/if}
                {#if moving.includes(b) && drag?.mode !== 'draw'}<span class="when">{range(b)}</span>{/if}
              </div>
            {/if}
          {/each}
        </div>
        {#if c.day === today}<div class="now" style:top="{Math.round(current * px)}px"></div>{/if}
      </div>
    {/each}
  </div>
</div>

{#if carried}
  <div class="carried" style:transform="translate({carried.x + 8}px, {carried.y - 12}px)">{carried.task.title}</div>
{/if}

<style>
  .scroll {
    --rail: 50px;
    flex: 1;
    min-width: 0;
    display: grid;
    grid-template-columns: var(--rail) minmax(0, 1fr);
    grid-template-rows: auto auto;
    align-content: start;
    overflow: hidden auto;
    overscroll-behavior: contain;
    /* The same width with and without something to scroll, so that nothing covers Sunday. */
    scrollbar-gutter: stable;
    border-radius: var(--radius-l);
    user-select: none;
    font-variant-numeric: tabular-nums;
  }

  .head {
    grid-column: 1 / -1;
    position: sticky;
    top: 0;
    z-index: 4;
    display: grid;
    grid-template-columns: var(--rail) repeat(7, minmax(0, 1fr));
    border-bottom: 1px solid var(--edge);
    background: radial-gradient(circle 0.75px, var(--dots) 100%, transparent) 0 0 / 7px 7px, var(--well);
  }

  .date {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 1px;
    min-width: 0;
    height: 50px;
    padding: 0 9px;
    text-align: left;
    color: var(--text-soft);
    font-size: 12px;
    cursor: default;
  }

  .date.only {
    cursor: pointer;
  }

  .name b {
    margin-left: 2px;
    color: var(--text);
    font: var(--title-weight) 15px var(--font-title);
    font-stretch: var(--title-stretch);
  }

  .past .name b {
    color: var(--text-soft);
  }

  .date.today .name,
  .date.today .name b {
    color: var(--ember);
  }

  .sum {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    overflow: hidden;
    font-size: 11px;
    line-height: 1.3;
    white-space: nowrap;
  }

  .coins {
    display: flex;
    align-items: center;
    gap: 4px;
    color: color-mix(in srgb, var(--coin) 72%, var(--text-faint));
    font-weight: 600;
  }

  .cleared {
    color: var(--coin);
    text-shadow: 0 0 8px color-mix(in srgb, var(--coin) 60%, transparent);
  }

  /* Fills up with what was really worked. */
  .bar {
    position: absolute;
    inset: auto 9px 3px;
    height: 2px;
    border-radius: 1px;
    overflow: hidden;
    background: var(--led-off);
  }

  .bar > i {
    display: block;
    height: 100%;
    background: var(--status-done);
    transform-origin: left;
    transition: transform 300ms ease;
  }

  .hours {
    position: relative;
    color: var(--text-faint);
    font-size: 11px;
  }

  .hours span {
    position: absolute;
    right: 9px;
    line-height: 1;
    transform: translateY(-50%);
  }

  .grid {
    position: relative;
    display: grid;
    grid-template-columns: repeat(var(--count), minmax(0, 1fr));
  }

  .day {
    position: relative;
    border-left: 1px solid var(--line);
    background: linear-gradient(var(--line) 1px, transparent 1px) 0 0 / 100% var(--hour);
  }

  .day.today {
    background-color: color-mix(in srgb, var(--ember) 3.5%, transparent);
  }

  .surface {
    position: absolute;
    inset: 0;
    width: 100%;
    cursor: crosshair;
  }

  .surface:focus-visible {
    outline-offset: -3px;
  }

  .slots {
    position: absolute;
    /* Leave the day surface reachable beside even a full-width block. */
    inset: 0 3px 0 16px;
    pointer-events: none;
  }

  /* What it will look like, with an edge that is only sketched until the user says yes. */
  .proposed {
    position: absolute;
    z-index: 1;
    min-height: 5px;
  }

  .proposed::after {
    content: '';
    position: absolute;
    inset: 0 0 1px;
    border: 1.5px dashed var(--led);
    border-radius: min(var(--radius-s), 8px);
  }

  .proposed > :global(.task) {
    border-color: transparent;
    box-shadow: none;
  }

  .leaving {
    opacity: 0.3;
  }

  .slot {
    position: absolute;
    min-height: 5px;
    pointer-events: auto;
    cursor: grab;
  }

  .slot:is(:hover, :focus-within, .open, .selected) {
    z-index: 1;
  }

  .face {
    position: absolute;
    inset: 0 0 1px;
    border-radius: min(var(--radius-s), 8px);
    cursor: inherit;
  }

  .face:focus-visible {
    z-index: 1;
    outline-offset: 0;
  }

  .open .face,
  .selected .face {
    z-index: 1;
    box-shadow: 0 0 0 1.5px var(--led);
    pointer-events: none;
  }

  .hidden {
    opacity: 0.22;
  }

  .lifted {
    z-index: 3;
    cursor: grabbing;
    filter: drop-shadow(0 8px 12px #0007);
  }

  .ghost {
    position: absolute;
    inset: 0 0 1px;
    padding: 3px 7px;
    overflow: hidden;
    border: 1.5px dashed var(--led);
    border-radius: min(var(--radius-s), 8px);
    background: var(--tint);
    font-size: 11px;
    line-height: 1.2;
    white-space: nowrap;
  }

  .draft {
    z-index: 2;
  }

  .draft .face {
    box-shadow: none;
  }

  .when {
    position: absolute;
    left: 0;
    bottom: calc(100% + 3px);
    padding: 3px 7px;
    border-radius: 5px;
    background: var(--panel);
    box-shadow: var(--shadow-lifted);
    font-size: 11px;
    line-height: 1.2;
    white-space: nowrap;
  }

  .edge {
    position: absolute;
    left: 0;
    right: 0;
    height: min(7px, 30%);
    cursor: ns-resize;
  }

  .top {
    top: -1px;
  }

  .bottom {
    bottom: -1px;
  }

  /* When the timer of a task really ran, beside what was planned. */
  .work {
    position: absolute;
    z-index: 1;
    pointer-events: none;
    left: 2px;
    width: 4px;
    border-radius: 2px;
    background: var(--tone);
    box-shadow: 0 0 6px color-mix(in srgb, var(--tone) 70%, transparent);
  }

  .live {
    animation: breathe 2.4s ease-in-out infinite;
  }

  @keyframes breathe {
    50% { opacity: 0.45; }
  }

  .now {
    position: absolute;
    z-index: 2;
    left: 0;
    right: 0;
    height: 2px;
    background: var(--ember);
    box-shadow: 0 0 6px color-mix(in srgb, var(--ember) 80%, transparent);
    pointer-events: none;
  }

  .carried {
    position: fixed;
    z-index: 15;
    top: 0;
    left: 0;
    max-width: 220px;
    padding: 6px 10px;
    overflow: hidden;
    border-radius: var(--radius-s);
    background: var(--plate);
    box-shadow: var(--shadow-lifted);
    font-size: 13px;
    font-weight: 500;
    white-space: nowrap;
    text-overflow: ellipsis;
    pointer-events: none;
  }

  @media (hover: none) {
    .edge {
      display: none;
    }
  }

  /* One day at a time, and the head chooses which. */
  @media (max-width: 640px) {
    .scroll {
      --rail: 44px;
    }

    .head {
      grid-template-columns: repeat(7, minmax(0, 1fr));
    }

    .head > i {
      display: none;
    }

    .date {
      align-items: center;
      height: 52px;
      padding: 0;
    }

    .date:not(.away) {
      background: var(--tint);
    }

    .name {
      display: flex;
      flex-direction: column;
      align-items: center;
      line-height: 1.25;
    }

    .name b {
      margin: 0;
    }

    .sum {
      display: none;
    }
  }
</style>
