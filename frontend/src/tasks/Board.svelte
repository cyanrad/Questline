<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { flip } from 'svelte/animate';
  import { game, Status, type Task } from '../game.svelte.js';
  import { asSortKey, sortTasks } from '../lib/sort.js';
  import { burn } from '../ui/burn.js';
  import IconButton from '../ui/IconButton.svelte';
  import { PointerEffects } from '../ui/pointer.js';
  import StatusGlyph, { STATUSES } from '../ui/StatusGlyph.svelte';
  import Card from './Card.svelte';
  import FinishingCard from './FinishingCard.svelte';
  import Rehearsal from './Rehearsal.svelte';
  import SortMenu from './SortMenu.svelte';

  /** With a project, only its tasks show. */
  let { projectId }: { projectId?: number } = $props();

  // Done grows without end, so cards are only rendered as they are scrolled to.
  const PAGE = 40;
  const pages = $state<Record<string, number>>({});

  // A burning card keeps its place in the column until it is gone. Only then do the others close the gap.
  const present = $derived([...game.tasks, ...game.burning]);
  const onShow = $derived(new Set(projectId === undefined ? game.shownProjects.map((p) => p.id) : [projectId]));
  const tasks = $derived(present.filter((t) => onShow.has(t.projectId)));

  const columns = $derived(
    STATUSES.map((s) => {
      const sort = asSortKey(game.ui.sort?.[s.value]);
      // A card that is asking how long it took is already in Done, on top where it can be seen.
      const asking = tasks.filter((t) => s.value === Status.Done && t.id === game.finishing?.id);
      const sorted = [...asking, ...sortTasks(tasks.filter((t) => t.status === s.value && t.id !== game.finishing?.id), sort)];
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

  const isBurning = (id: number) => game.burning.some((t) => t.id === id);

  const flammable = (id: number) => (node: HTMLElement) => {
    const lit = $derived(isBurning(id));
    $effect(() => {
      if (!lit) return;
      const putOut = burn(node, () => game.burnt(id));
      return () => {
        putOut();
        // Leaving the board leaves nothing behind that would still be burning on the way back.
        queueMicrotask(() => game.burnt(id));
      };
    });
  };

  const THRESHOLD = 5;

  interface Drag {
    task: Task;
    width: number;
    /** Set once the card has actually moved. Until then it is only pressed. */
    moving: boolean;
    over: Status | null;
  }

  interface Column {
    status: Status;
    box: DOMRect;
  }

  let press: { task: Task; x: number; y: number; box: DOMRect } | null = null;
  let drag = $state<Drag | null>(null);
  let wasDragged = false;

  // Where the carried card is. It changes with every pointer event, so it goes straight to the
  // element and never through the component's state.
  let carried: HTMLElement | null = null;
  let carry = { gripX: 0, gripY: 0, x: 0, y: 0, tilt: 0 };
  let stops: Column[] = [];

  let board: HTMLElement;
  let effects: PointerEffects | undefined;

  onMount(() => {
    effects = new PointerEffects(board);
    return () => {
      effects?.stop();
      game.finishing = null;
    };
  });

  function moveCarried(): void {
    if (!carried) return;
    const { gripX, gripY, x, y, tilt } = carry;
    carried.style.transform = `translate(${x - gripX}px, ${y - gripY}px) rotate(${tilt.toFixed(2)}deg) scale(1.03)`;
  }

  const holdCarried = (node: HTMLElement) => {
    carried = node;
    node.style.transformOrigin = `${carry.gripX}px ${carry.gripY}px`;
    moveCarried();
    return () => {
      carried = null;
    };
  };

  function columnAt(x: number, y: number): Status | null {
    const at = stops.find(({ box }) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom);
    return at?.status ?? null;
  }

  function onpointerdown(e: PointerEvent, task: Task): void {
    if (e.button !== 0) return;
    wasDragged = false;
    if (task.id === game.finishing?.id) return;
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    press = { task, x: e.clientX, y: e.clientY, box };
    carry = { gripX: e.clientX - box.x, gripY: e.clientY - box.y, x: e.clientX, y: e.clientY, tilt: 0 };
    // The carried card is made now, unseen, so that it is ready by the time it moves.
    drag = { task, width: box.width, moving: false, over: task.status };
  }

  function pickUp(): void {
    wasDragged = true;
    effects?.release();
    stops = [...board.querySelectorAll<HTMLElement>('[data-status]')].map((el) => ({
      status: el.dataset.status as Status,
      box: el.getBoundingClientRect(),
    }));
    drag!.moving = true;
  }

  function onpointermove(e: PointerEvent): void {
    if (!press) {
      effects?.move(e);
      return;
    }
    if (!drag?.moving) {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < THRESHOLD) return;
      pickUp();
    }
    // The card leans into the direction it is being carried.
    const lean = Math.max(-7, Math.min(7, e.movementX * 0.7));
    carry.tilt += (lean - carry.tilt) * 0.25;
    carry.x = e.clientX;
    carry.y = e.clientY;
    moveCarried();
    const over = columnAt(e.clientX, e.clientY);
    if (drag && drag.over !== over) drag.over = over;
  }

  function drop(): void {
    const dropped = drag;
    press = null;
    drag = null;
    if (dropped?.moving && dropped.over) void game.move(dropped.task, dropped.over);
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

<main bind:this={board} onpointerleave={() => effects?.release()}>
  {#each columns as column (column.value)}
    <section
      class={['well', { over: drag?.moving && drag.over === column.value && drag.task.status !== column.value }]}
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
          <!-- The timer on a card is a button of its own, so the card itself can't be one. The one inside it is for the keyboard. -->
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
          <div
            class={['card tiltable', { lifted: drag?.moving && drag.task.id === task.id, boss: task.boss }]}
            data-task={task.id}
            data-boss={task.boss || undefined}
            animate:flip={{ duration: 220 }}
            inert={isBurning(task.id)}
            {@attach flammable(task.id)}
            onpointerdown={(e) => onpointerdown(e, task)}
            onclick={() => !wasDragged && task.id !== game.finishing?.id && (game.editing = task)}
          >
            <button
              type="button"
              class="open"
              aria-label={task.title}
              onkeydown={(e) => {
                // A click from the keyboard is never the end of a drag. Escape is not a click.
                if (e.key === 'Enter' || e.key === ' ') wasDragged = false;
              }}
            ></button>
            {#if task.id === game.finishing?.id}<FinishingCard {task} />{:else}<Card {task} />{/if}
          </div>
        {/each}
        {#if column.more}
          <!-- Rebuilt for each page, so it reports again even if it never left the view. -->
          {#key column.shown}<i class="more" {@attach moreWhenSeen(column.value)}></i>{/key}
        {/if}
      </div>
    </section>
  {/each}
</main>

<Rehearsal />

{#if drag}
  <!-- Covers the board so that nothing under the card reacts to it passing over. -->
  <div class={['grabbing', { moving: drag.moving }]}>
    <div class={['card carried', { boss: drag.task.boss }]} style:width="{drag.width}px" {@attach holdCarried}>
      <Card task={drag.task} />
    </div>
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
    background: radial-gradient(circle 0.75px, var(--dots) 100%, transparent) 0 0 / 7px 7px;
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
    /* Cards scrolled out of view cost nothing, animations included. */
    content-visibility: auto;
    contain-intrinsic-size: auto 84px;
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
    transition: transform 160ms ease-out, border-color var(--quick), opacity var(--quick), box-shadow 160ms ease-out;
  }

  .open {
    position: absolute;
    inset: -1px;
    border-radius: inherit;
    cursor: inherit;
  }

  .boss {
    min-height: 132px;
    border-color: transparent;
  }

  /* Cards tilt toward the pointer, and bosses loom. */
  .boss {
    --tilt: 15deg;
  }

  .boss:global(.tilted) {
    box-shadow: var(--shadow-tilted);
  }

  .card:not(.boss):hover {
    border-color: var(--line-strong);
  }

  .lifted {
    opacity: 0.25;
  }

  .grabbing {
    position: fixed;
    inset: 0;
    z-index: 15;
    pointer-events: none;
    /* Barely there rather than hidden, because a hidden card wouldn't be prepared. */
    opacity: 0.01;
  }

  .grabbing.moving {
    pointer-events: auto;
    opacity: 1;
    cursor: grabbing;
  }

  .carried {
    content-visibility: visible;
    position: absolute;
    top: 0;
    left: 0;
    pointer-events: none;
    transition: none;
    will-change: transform;
    border-color: transparent;
    box-shadow: var(--shadow-lifted);
  }
</style>
