<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { Status, type Project, type Task } from '../game.svelte.js';
  import { formatDuration } from '../lib/duration.js';
  import { isShortcut } from '../lib/keys.js';
  import { toneOf } from '../projects/verticals.js';
  import Icon from '../ui/Icon.svelte';
  import { DAYS, clamp, colors, copyAt, fresh, layout, minute, place, plus, put, range, remove, snap, time, type Block, type Change } from './calendar.ts';

  let { first, today, now, blocks, tasks, projects, open, save, session, create, disabled }: {
    first: string; today: string; now: Date; blocks: Block[]; tasks: Map<number, Task>; projects: Map<number, Project>;
    open: (block: Block, existing?: boolean) => void; save: (changes: Change[]) => Promise<void>;
    session: (task: Task, day: string, start: number) => Block; create: (task: Task) => void; disabled: boolean;
  } = $props();

  const days = $derived(Array.from({length:7}, (_,i) => plus(first,i)));
  const columns = $derived(days.map(day => layout(blocks.filter(b => b.day === day))));
  const current = $derived(minute(now));
  const title = (b: Block) => tasks.get(b.taskId)?.title ?? b.title;
  const project = (b: Block) => projects.get(tasks.get(b.taskId)?.projectId ?? 0);
  const tone = (b: Block) => b.taskId ? toneOf(project(b)?.vertical ?? '') : colors[b.color];
  const done = (b: Block) => b.checked || tasks.get(b.taskId)?.status === Status.Done;
  let scroller: HTMLDivElement;
  let grid: HTMLDivElement;
  let zoom = $state(clamp(Number(localStorage.getItem('planner.zoom')) || 76, 30, 240));
  const px = $derived(zoom / 60);
  let selected = $state.raw<string[]>([]);
  let clipboard: Block[] = [];
  let hover: { day: string; start: number } | undefined;
  let preview = $state.raw<Block>();
  type Drag = {
    mode: 'move' | 'top' | 'bottom' | 'draw' | 'task';
    source: Block; x: number; y: number; scroll: number; pointer: number;
    moved: boolean;
  };
  let drag: Drag | undefined;
  let frame = 0;

  export function reveal(day: string, start = 540) {
    const column = grid.children[days.indexOf(day)] as HTMLElement | undefined;
    if (column) scroller.scrollLeft = column.offsetLeft + column.offsetWidth / 2 - scroller.clientWidth / 2;
    scroller.scrollTop = Math.max(0, start * px - scroller.clientHeight * 0.3);
  }

  export function clear() {
    selected = [];
    drag = undefined;
    preview = undefined;
    cancelAnimationFrame(frame);
  }

  function point(e: PointerEvent) {
    const r = grid.getBoundingClientRect();
    const bounds = scroller.getBoundingClientRect();
    if (e.clientX < Math.max(r.left, bounds.left) || e.clientX >= Math.min(r.right, bounds.right) ||
        e.clientY < Math.max(r.top, bounds.top + grid.offsetTop) || e.clientY > Math.min(r.bottom, bounds.bottom)) return;
    const i = clamp(Math.floor((e.clientX - r.left) * 7 / r.width),0,6);
    return { day: days[i], start: clamp(snap((e.clientY - r.top) / px), 0, 1435) };
  }

  function begin(e: PointerEvent, mode: Drag['mode'], source: Block) {
    if (e.button !== 0 || disabled || e.pointerType === 'touch' || drag) return;
    e.preventDefault();
    drag = { mode, source, x:e.clientX, y:e.clientY, scroll:scroller.scrollTop, pointer:e.pointerId, moved:false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  export function pick(e: PointerEvent, task: Task) {
    begin(e, 'task', session(task, first, 0));
  }

  function draw(e: PointerEvent) {
    const p = point(e);
    if (p) begin(e, 'draw', fresh(p.day, p.start));
  }

  function move(e: PointerEvent) {
    const p = point(e);
    hover = p;
    cancelAnimationFrame(frame);
    if (!drag || drag.pointer !== e.pointerId) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
    drag.moved = true;
    const { source, mode } = drag;
    if (!p) {
      preview = undefined;
      return;
    }
    const delta = (e.clientY - drag.y + scroller.scrollTop - drag.scroll) / px;
    if (mode === 'draw') {
      const other = clamp(source.start + snap(delta), 0, 1440);
      preview = { ...source, start: Math.min(source.start, other), minutes: Math.max(5, Math.abs(other - source.start)) };
    } else if (mode === 'task') {
      preview = { ...source, day:p.day, start:Math.min(p.start, 1440-source.minutes) };
    } else preview = place(source,mode,p.day,delta);
    const bounds = scroller.getBoundingClientRect();
    const speed = e.clientY < bounds.top + grid.offsetTop + 30 ? -9 : e.clientY > bounds.bottom - 30 ? 9 : 0;
    if (speed) frame = requestAnimationFrame(() => {
      const y = scroller.scrollTop;
      scroller.scrollTop += speed;
      if (y !== scroller.scrollTop) move(e);
    });
  }

  function up(e: PointerEvent) {
    if (!drag || drag.pointer !== e.pointerId) return;
    const {source, mode, moved} = drag;
    if (moved) move(e);
    const next = preview;
    cancelAnimationFrame(frame);
    drag = undefined;
    preview = undefined;
    if (disabled) return;
    if (moved) {
      if (!next) return;
      if (mode === 'draw') open(next,false);
      else void save([put(next)]);
    } else if (mode === 'task') {
      const task = tasks.get(source.taskId);
      if (task) create(task);
    } else if (mode === 'draw') {
      if (selected.length) clear();
      else open(source,false);
    } else if (e.ctrlKey || e.metaKey) {
      selected = selected.includes(source.id) ? selected.filter(id => id !== source.id) : [...selected,source.id];
    } else {
      clear();
      open(source);
    }
  }

  export function keys(e: KeyboardEvent) {
    const group = blocks.filter(b => selected.includes(b.id));
    if (e.key === 'Escape' && (drag || selected.length)) clear();
    else if (isShortcut(e,'c') && group.length) clipboard = group;
    else if (isShortcut(e,'v') && clipboard.length && hover) void save(copyAt(clipboard,hover.day,hover.start).map(put));
    else if (e.key === 'Delete' && group.length) void save(group.map(remove));
    else return;
    e.preventDefault();
  }

  async function wheel(e: WheelEvent) {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const at = e.clientY - grid.getBoundingClientRect().top;
    const offset = at / px;
    zoom = clamp(zoom + (e.deltaY < 0 ? 8 : -8),30,240);
    localStorage.setItem('planner.zoom',String(zoom));
    await tick();
    scroller.scrollTop += offset * px - at;
  }

  onMount(() => {
    reveal(today,current);
    scroller.addEventListener('wheel',wheel,{passive:false});
    return () => {
      scroller.removeEventListener('wheel',wheel);
      clear();
    };
  });
</script>

<svelte:window onpointermove={move} onpointerup={up} onpointercancel={clear} onblur={clear} />

<div class="calendar">
  <div class="scroll" bind:this={scroller}>
    <div class="sheet" style:--hour="{zoom}px">
      <div class="head">
        <span class="scale" title="Ctrl + scroll to zoom">{Math.round(zoom / 76 * 100)}%</span>
        {#each days as day,i}
          <button class={{ today: day === today }} title="Add a block on {day}" onclick={() => open(fresh(day,540),false)}>
            <span>{DAYS[i]} <b>{+day.slice(-2)}</b></span>
            <small>{columns[i].occupied ? formatDuration(columns[i].occupied) : '—'}</small>
          </button>
        {/each}
      </div>
      <div class="hours">
        {#each Array(24) as _, h}
          <span style:height="{zoom}px">{h ? time(h*60) : ''}</span>
        {/each}
      </div>
      <div class="grid" bind:this={grid} style:height="{24 * zoom}px">
        {#each days as day,i}
          <div class={['day', { today: today === day }]}>
            <button class="surface" aria-label="Plan time on {day}" onpointerdown={draw}
              onclick={e => {
                if (e.detail && !(e instanceof PointerEvent && e.pointerType === 'touch')) return;
                const y = e.clientY - grid.getBoundingClientRect().top;
                open(fresh(day,e.detail ? clamp(snap(y / px),0,1435) : 540),false);
              }}></button>
            {#each columns[i].items as {block:b,lane,count} (b.id)}
              {const height = $derived(b.minutes * px)}
              {const task = $derived(tasks.get(b.taskId))}
              {const label = $derived(title(b))}
              {const checked = $derived(done(b))}
              <div class={['slot', { selected: selected.includes(b.id), done: checked, tiny: height < 21, running: !!task?.runningSince }]}
                style:--tone={tone(b)}
                style:top="{b.start * px}px" style:height="{height}px"
                style:left="{lane * 100 / count}%" style:width="{100 / count}%">
                <button class="block" title="{range(b)} · {label}{b.note ? '\n' + b.note : ''}" aria-label="{label}, {range(b)}"
                  onpointerdown={e => begin(e,'move',b)}
                  onclick={e => { if (!e.detail || (e instanceof PointerEvent && e.pointerType === 'touch')) open(b); }}>
                  <span class="name">
                    {#if height > 20 && (b.series || task?.boss || task?.runningSince)}
                      <Icon name={b.series ? 'repeat' : task?.runningSince ? 'play' : 'skull'} size={11} />
                    {/if}
                    {label}
                  </span>
                  {#if height >= 39}<span class="time">{range(b)}</span>{/if}
                  {#if height >= 57 && task}<span class="project">{project(b)?.title}</span>{/if}
                  {#if height >= 78 && b.note}<span class="note">{b.note}</span>{/if}
                </button>
                {#if b.checkable && height > 21}
                  <button class="tick" aria-label="Check {label}" aria-pressed={checked}
                    onclick={() => void save([put({...b,checked:!checked})])}>{#if checked}<Icon name="check" size={12} />{/if}</button>
                {/if}
                {#each ['top','bottom'] as edge}
                  <button class="edge {edge}" tabindex="-1" aria-label="Resize {edge} of {label}"
                    onpointerdown={e => begin(e,edge as 'top' | 'bottom',b)}></button>
                {/each}
              </div>
            {/each}
            {#if day === today}<div class="now" style:top="{current * px}px"></div>{/if}
            {#if preview?.day === day}
              <div class="preview" style:top="{preview.start*px}px" style:height="{preview.minutes*px}px">
                <span>{range(preview)} · {formatDuration(preview.minutes)}</span>
              </div>
            {/if}
          </div>
        {/each}
      </div>
    </div>
  </div>
  <footer>
    {#if selected.length}
      <b>{selected.length} selected</b> Ctrl+C to copy · Delete to remove · Esc to clear
    {:else}
      <span>Drag to block time · Ctrl+click to select · Ctrl+scroll to zoom</span>
      <b>{formatDuration(columns.reduce((n,c) => n+c.occupied,0))} planned</b>
    {/if}
  </footer>
</div>

<style>
  .calendar { flex: 1; min-width: 0; display: flex; flex-direction: column; user-select: none; }
  .scroll { flex: 1; overflow: auto; overscroll-behavior: contain; border: 1px solid var(--edge); border-radius: var(--radius-l); box-shadow: var(--shadow-well); background: var(--well); }
  .sheet { --rail: 54px; display: grid; grid-template-columns: var(--rail) 1fr; position: relative; min-width: 700px; font-variant-numeric: tabular-nums; }
  .head { grid-column: 1 / -1; display: grid; grid-template-columns: var(--rail) repeat(7,minmax(0,1fr)); background: var(--plate); position: sticky; top: 0; z-index: 3; border-bottom: 1px solid var(--edge); box-shadow: inset 0 1px var(--bevel), var(--shadow-plate); }
  .head button { display: flex; flex-direction: column; align-items: center; gap: 1px; padding: 7px 0; color: var(--text-soft); border-left: 1px solid var(--line); font-size: 13px; }
  .head b { font-size: 16px; font-family: var(--font-title); color: var(--text); margin-left: 3px; }
  .head button:hover { background: var(--tint); }
  .head .today, .head .today b { color: var(--ember); }
  .head .today { box-shadow: inset 0 -2px var(--ember); }
  .head small, .scale, .hours, footer { font-size: 11px; color: var(--text-soft); }
  .scale { display: grid; place-items: center; background: var(--plate); position: sticky; left: 0; color: var(--text-faint); }
  .hours { position: sticky; left: 0; z-index: 2; background: var(--well); text-align: right; padding-right: 8px; }
  .hours span { display: block; transform: translateY(-8px); }
  .grid { display: grid; grid-template-columns: repeat(7,minmax(0,1fr)); }
  .day { position: relative; border-left: 1px solid var(--line); background: linear-gradient(to bottom,var(--line) 1px,transparent 1px) 0 0/100% var(--hour); }
  .day.today { background-color: color-mix(in srgb,var(--ember) 4%,transparent); }
  .surface { position: absolute; inset: 0; width: 100%; height: 100%; cursor: crosshair; }
  .day::before { content: ''; position: absolute; inset: 0; background: linear-gradient(to bottom,transparent 49%,var(--line) 49%,var(--line) 50%,transparent 50%) 0 0/100% var(--hour); opacity: .55; }
  .surface:hover { background-color: color-mix(in srgb,var(--text) 2%,transparent); }
  .slot { position: absolute; }
  .slot:hover, .slot:focus-within, .selected { z-index: 1; }
  .block { position: absolute; inset: 1px 2px 0; width: calc(100% - 4px); overflow: hidden; display: flex; flex-direction: column; align-items: stretch; text-align: left; gap: 2px; padding: 3px 5px; font-size: 12px; font-weight: 500; line-height: 1.3; border-radius: var(--radius-s); border-left: 3px solid var(--tone); background: color-mix(in srgb,var(--tone) 17%,var(--plate)); box-shadow: inset 0 0 0 1px color-mix(in srgb,var(--tone) 24%,transparent), inset 0 2px var(--bevel); cursor: grab; }
  .block > span { flex: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .slot:has(.tick) .name { padding-right: 17px; }
  .name :global(svg) { color: var(--tone); vertical-align: -1px; margin-right: 2px; }
  .block .note { white-space: normal; overflow-wrap: anywhere; }
  .time, .project, .note { font-size: 11px; color: color-mix(in srgb,var(--text) 73%,var(--tone)); font-weight: 400; }
  .tiny .block { font-size: 11px; line-height: 13px; padding: 0 3px; border-radius: 2px; }
  .tiny:hover .block, .tiny:focus-within .block { min-height: 16px; }
  .running .block, .block:hover, .selected .block { box-shadow: inset 0 0 0 1px var(--tone), 0 0 10px color-mix(in srgb,var(--tone) 20%,transparent); }
  .selected .block { outline: 1px solid var(--text); }
  .done .block { opacity: .62; }
  .done .name { text-decoration: line-through; }
  .tick { position: absolute; right: 7px; top: 5px; width: 14px; height: 14px; border: 1px solid var(--tone); color: var(--tone); border-radius: 4px; display: grid; place-items: center; }
  .tick:hover { background: var(--tint-strong); }
  .edge { position: absolute; width: 60%; left: 20%; height: 7px; cursor: ns-resize; pointer-events: none; }
  .top { top: -4px; }
  .bottom { bottom: -4px; }
  @media (hover:hover) {
    .slot:hover .edge, .selected .edge { pointer-events: auto; }
    .slot:hover .edge::before, .selected .edge::before { display: block; content: ''; margin: auto; width: 40%; height: 3px; border-radius: 2px; background: var(--tone); }
  }
  .now { position: absolute; pointer-events: none; height: 1px; background: var(--ember); width: 100%; box-shadow: 0 0 5px var(--ember); }
  .now::before { content: ''; display: block; width: 7px; height: 7px; background: inherit; border-radius: 50%; transform: translate(-3px,-3px); }
  .preview { position: absolute; inset-inline: 2px; border-radius: var(--radius-s); border: 1px dashed var(--led); background: var(--tint); pointer-events: none; z-index: 2; }
  .preview span { display: block; font-size: 11px; padding: 3px; background: var(--plate); box-shadow: var(--shadow-plate); }
  footer { display: flex; justify-content: space-between; padding: 9px 5px 0; }
  footer b { font-weight: 500; }
  @media (hover:none), (max-width:640px) {
    .sheet { min-width: 960px; --rail: 44px; }
    footer span { display: none; }
    .block { font-size: 13px; }
  }
</style>
