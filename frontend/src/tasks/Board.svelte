<script lang="ts">
  import { untrack } from 'svelte';
  import { flip } from 'svelte/animate';
  import { game, Status, type Task } from '../game.svelte.js';
  import { asSortKey, sortTasks } from '../lib/sort.js';
  import { burn } from '../ui/burn.js';
  import IconButton from '../ui/IconButton.svelte';
  import StatusGlyph, { STATUSES } from '../ui/StatusGlyph.svelte';
  import Card from './Card.svelte';
  import SortMenu from './SortMenu.svelte';

  /** With a project, only its tasks show. */
  let { projectId }: { projectId?: number } = $props();

  // Done grows without end, so cards are only rendered as they are scrolled to.
  const PAGE = 40;
  const pages = $state<Record<string, number>>({});

  const tasks = $derived(projectId === undefined ? game.tasks : game.tasks.filter((t) => t.projectId === projectId));

  const columns = $derived(
    STATUSES.map((s) => {
      const sort = asSortKey(game.ui.sort?.[s.value]);
      const sorted = sortTasks(tasks.filter((t) => t.status === s.value), sort);
      const shown = (pages[s.value] ?? 1) * PAGE;
      return { ...s, sort, shown, more: sorted.length > shown, tasks: sorted.slice(0, shown) };
    }),
  );

  const moreWhenSeen = (status: Status) => (node: HTMLElement) => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) pages[status] = untrack(() => pages[status] ?? 1) + 1;
      },
      { root: node.parentElement, rootMargin: '400px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  };

  const THRESHOLD = 5;

  interface Drag {
    task: Task;
    /** Where on the card it was grabbed. */
    grip: { x: number; y: number };
    x: number;
    y: number;
    width: number;
    tilt: number;
    over: Status | null;
  }

  let press: { task: Task; x: number; y: number; box: DOMRect } | null = null;
  let drag = $state<Drag | null>(null);
  let wasDragged = false;

  function columnAt(x: number, y: number): Status | null {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-status]');
    return (el?.dataset.status as Status) ?? null;
  }

  function onpointerdown(e: PointerEvent, task: Task): void {
    if (e.button !== 0) return;
    wasDragged = false;
    press = { task, x: e.clientX, y: e.clientY, box: (e.currentTarget as HTMLElement).getBoundingClientRect() };
  }

  let light = 0;
  /** Polished coins catch the light from wherever the pointer is. */
  function moveLight(e: PointerEvent): void {
    if (light) return;
    const [x, y] = [e.clientX / window.innerWidth, e.clientY / window.innerHeight];
    const foil = (e.target as Element).closest?.<HTMLElement>('[data-boss="king"]');
    light = requestAnimationFrame(() => {
      light = 0;
      board?.style.setProperty('--light', x.toFixed(3));
      board?.style.setProperty('--light-y', y.toFixed(3));
      if (!foil) return;
      const box = foil.getBoundingClientRect();
      foil.style.setProperty('--on-x', ((e.clientX - box.x) / box.width).toFixed(3));
      foil.style.setProperty('--on-y', ((e.clientY - box.y) / box.height).toFixed(3));
    });
  }

  let board: HTMLElement | undefined;

  function onpointermove(e: PointerEvent): void {
    moveLight(e);
    if (!press) return;
    if (!drag) {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < THRESHOLD) return;
      const { task, box } = press;
      wasDragged = true;
      drag = {
        task,
        grip: { x: press.x - box.x, y: press.y - box.y },
        x: e.clientX,
        y: e.clientY,
        width: box.width,
        tilt: 0,
        over: task.status,
      };
    }
    // The card leans into the direction it is being carried.
    const lean = Math.max(-7, Math.min(7, e.movementX * 0.7));
    drag.tilt += (lean - drag.tilt) * 0.25;
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.over = columnAt(e.clientX, e.clientY);
  }

  function drop(): void {
    const dropped = drag;
    press = null;
    drag = null;
    if (dropped?.over) void game.move(dropped.task, dropped.over);
  }

  function cancel(): void {
    press = null;
    drag = null;
  }
</script>

<svelte:window
  {onpointermove}
  onpointerup={drop}
  onpointercancel={cancel}
  onblur={cancel}
  onkeydown={(e) => e.key === 'Escape' && drag && cancel()}
/>

<main bind:this={board} class={{ dragging: drag }}>
  {#each columns as column (column.value)}
    <section
      class={['well', { over: drag && drag.over === column.value && drag.task.status !== column.value }]}
      style:--tone={column.tone}
      data-status={column.value}
      aria-label={column.label}
    >
      <header>
        <span class="status" title={column.label}><StatusGlyph status={column.value} /></span>
        {#if column.value === Status.Todo}
          <IconButton icon="add" label="New task (Ctrl+N)" onclick={() => (game.editing = 'new')} />
        {/if}
        <SortMenu value={column.sort} onchange={(key) => game.setSort(column.value, key)} />
      </header>
      <div class="cards">
        {#each column.tasks as task (task.id)}
          <button
            type="button"
            class={['card', { lifted: drag?.task.id === task.id, boss: task.boss }]}
            data-task={task.id}
            data-boss={task.boss || undefined}
            animate:flip={{ duration: 220 }}
            out:burn={{ lit: () => game.burning === task.id }}
            onpointerdown={(e) => onpointerdown(e, task)}
            onclick={() => !wasDragged && (game.editing = task)}
            onkeydown={() => (wasDragged = false)}
          >
            <Card {task} />
          </button>
        {/each}
        {#if column.more}
          <!-- Rebuilt for each page, so it reports again even if it never left the view. -->
          {#key column.shown}<i class="more" {@attach moreWhenSeen(column.value)}></i>{/key}
        {/if}
      </div>
    </section>
  {/each}
</main>

{#if drag}
  <div
    class={['card carried', { boss: drag.task.boss }]}
    style:width="{drag.width}px"
    style:transform="translate({drag.x - drag.grip.x}px, {drag.y - drag.grip.y}px) rotate({drag.tilt}deg) scale(1.03)"
    style:transform-origin="{drag.grip.x}px {drag.grip.y}px"
  >
    <Card task={drag.task} />
  </div>
{/if}

<style>
  main {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: repeat(4, minmax(150px, 1fr));
    overflow-x: auto;
    gap: var(--board-gap);
    padding: 10px 20px 20px;
    user-select: none;
  }

  main.dragging {
    cursor: grabbing;
  }

  section {
    min-height: 0;
    display: flex;
    flex-direction: column;
    border-radius: var(--radius-l);
    transition: border-color var(--quick), box-shadow var(--quick);
  }

  .over {
    border-color: var(--tone);
    box-shadow: var(--shadow-well), 0 0 18px color-mix(in srgb, var(--tone) 22%, transparent);
  }

  section > header {
    flex: none;
    display: flex;
    align-items: center;
    height: 44px;
    padding: 0 8px 0 15px;
    border-bottom: 1px solid var(--line);
    /* Perforated plate. */
    background: radial-gradient(circle 0.75px, #ffffff17 100%, transparent) 0 0 / 7px 7px;
  }

  .status {
    margin-right: auto;
  }

  .cards {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
    container-type: inline-size;
  }

  .more {
    flex: none;
    height: 1px;
  }

  .card {
    flex: none;
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    padding: 13px 14px 12px;
    text-align: left;
    background: var(--plate);
    border: 1px solid var(--line);
    border-radius: var(--radius-m);
    box-shadow: var(--shadow-plate);
    cursor: grab;
    transition: border-color var(--quick), opacity var(--quick);
  }

  .boss {
    min-height: 132px;
    border-color: transparent;
  }

  /* The king's card tilts toward the pointer like a trading card held to the light. */
  .cards [data-boss='king']:hover {
    transform: perspective(620px) rotateX(calc((0.5 - var(--on-y, 0.5)) * 13deg)) rotateY(calc((var(--on-x, 0.5) - 0.5) * 15deg));
    z-index: 1;
  }

  .cards [data-boss='king'] {
    transition: transform 160ms ease-out;
  }

  .card:not(.boss):hover {
    border-color: var(--line-strong);
  }

  .dragging .card {
    cursor: grabbing;
  }

  .lifted {
    opacity: 0.25;
  }

  .carried {
    position: fixed;
    z-index: 15;
    top: 0;
    left: 0;
    pointer-events: none;
    border-color: transparent;
    box-shadow: var(--shadow-lifted);
  }
</style>
