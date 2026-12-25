<script lang="ts" module>
  export interface Column<T> {
    value: string;
    label: string;
    tone: string;
    /** In the order they are shown. */
    items: T[];
  }
</script>

<script lang="ts" generics="T extends { id: number; status: string }">
  import { onMount, untrack, type Snippet } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import { flip } from 'svelte/animate';
  import { LIFT_MS, SLIP, phone } from '../lib/phone.js';
  import { PointerEffects } from './pointer.js';
  import StatusGlyph from './StatusGlyph.svelte';

  // Columns of cards that are carried from one status to another.
  let {
    columns: all,
    tools,
    card,
    nameOf,
    open,
    move,
    data,
    boss,
    rim,
    fixed,
    inert,
    attach,
  }: {
    columns: Column<T>[];
    /** What is on the right of a column's header. */
    tools: Snippet<[column: Column<T>]>;
    card: Snippet<[item: T]>;
    /** What a card is called for the keyboard and for screen readers. */
    nameOf: (item: T) => string;
    open: (item: T) => void;
    /** Called with whichever column a card is dropped on, even its own. */
    move: (item: T, status: string) => void;
    data?: (item: T) => Record<`data-${string}`, string | number | undefined>;
    /** A taller card that looms. */
    boss?: (item: T) => boolean;
    /** The color of its border, if it has one of its own. */
    rim?: (item: T) => string;
    /** Neither opened nor carried for now. */
    fixed?: (item: T) => boolean;
    inert?: (id: number) => boolean;
    attach?: (id: number) => Attachment<HTMLElement>;
  } = $props();

  // A column can grow without end, so cards are only rendered as they are scrolled to.
  const PAGE = 40;
  const pages = $state<Record<string, number>>({});
  const columns = $derived(
    all.map((c) => {
      const shown = (pages[c.value] ?? 1) * PAGE;
      return { ...c, shown, more: c.items.length > shown, items: c.items.slice(0, shown) };
    }),
  );

  const moreWhenSeen = (status: string) => (node: HTMLElement) => {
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
    item: T;
    width: number;
    /** Set once the card has actually moved. Until then it is only pressed. */
    moving: boolean;
    over: string | null;
  }

  interface Stop {
    status: string;
    box: DOMRect;
  }

  let press: { item: T; x: number; y: number; box: DOMRect } | null = null;
  let drag = $state<Drag | null>(null);
  let wasDragged = false;

  // Where the carried card is. It changes with every pointer event, so it goes straight to the
  // element and never through the component's state.
  let carried: HTMLElement | null = null;
  let carry = { gripX: 0, gripY: 0, x: 0, y: 0, tilt: 0 };
  let stops: Stop[] = [];
  /** How far the board was scrolled when the columns were measured. */
  let scrolled = 0;
  /** Runs while a finger rests on a card. */
  let lifting = 0;
  /** Runs while a card is held at an edge of the board, and turns to the next column. */
  let turning = 0;

  let board: HTMLElement;
  let effects: PointerEffects | undefined;

  onMount(() => {
    effects = new PointerEffects(board);
    // Once a finger has picked up a card, moving it no longer scrolls. The browser only asks here.
    const keep = (e: TouchEvent) => {
      if (drag?.moving && e.cancelable) e.preventDefault();
    };
    board.addEventListener('touchmove', keep, { passive: false });
    return () => {
      letGo();
      effects?.stop();
      board.removeEventListener('touchmove', keep);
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

  function columnAt(x: number, y: number): string | null {
    const across = x + board.scrollLeft - scrolled;
    const at = stops.find(({ box }) => across >= box.left && across <= box.right && y >= box.top && y <= box.bottom);
    return at?.status ?? null;
  }

  function onpointerdown(e: PointerEvent, item: T): void {
    if (e.button !== 0) return;
    wasDragged = false;
    if (fixed?.(item)) return;
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    press = { item, x: e.clientX, y: e.clientY, box };
    carry = { gripX: e.clientX - box.x, gripY: e.clientY - box.y, x: e.clientX, y: e.clientY, tilt: 0 };
    // The carried card is made now, unseen, so that it is ready by the time it moves.
    drag = { item, width: box.width, moving: false, over: item.status };
    if (e.pointerType !== 'touch') return;
    lifting = window.setTimeout(() => {
      phone?.tick();
      pickUp();
    }, LIFT_MS);
  }

  /** Forgets everything that was waiting to happen. */
  function letGo(): void {
    clearTimeout(lifting);
    clearInterval(turning);
    turning = 0;
  }

  /** Turns to the next column for as long as a card is held at the edge. */
  function turn(x: number): void {
    const edge = 44;
    const way = x < edge ? -1 : x > window.innerWidth - edge ? 1 : 0;
    if (!way) {
      clearInterval(turning);
      turning = 0;
    } else if (!turning) {
      const step = () => board.scrollBy({ left: way * stops[0].box.width, behavior: 'smooth' });
      turning = window.setInterval(step, 800);
      step();
    }
  }

  function aim(): void {
    const over = columnAt(carry.x, carry.y);
    if (drag && drag.over !== over) drag.over = over;
  }

  function pickUp(): void {
    wasDragged = true;
    effects?.release();
    stops = [...board.querySelectorAll<HTMLElement>('[data-status]')].map((el) => ({
      status: el.dataset.status!,
      box: el.getBoundingClientRect(),
    }));
    scrolled = board.scrollLeft;
    drag!.moving = true;
  }

  function onpointermove(e: PointerEvent): void {
    if (!press) {
      effects?.move(e);
      return;
    }
    if (!drag?.moving) {
      const far = Math.hypot(e.clientX - press.x, e.clientY - press.y);
      if (e.pointerType === 'touch') {
        // It scrolls instead.
        if (far > SLIP) cancel();
        return;
      }
      if (far < THRESHOLD) return;
      pickUp();
    }
    // The card leans into the direction it is being carried.
    const lean = Math.max(-7, Math.min(7, e.movementX * 0.7));
    carry.tilt += (lean - carry.tilt) * 0.25;
    carry.x = e.clientX;
    carry.y = e.clientY;
    moveCarried();
    aim();
    if (e.pointerType === 'touch' && board.scrollWidth > board.clientWidth) turn(e.clientX);
  }

  function drop(): void {
    const dropped = drag;
    letGo();
    press = null;
    drag = null;
    if (dropped?.moving && dropped.over) move(dropped.item, dropped.over);
  }

  function cancel(): void {
    letGo();
    press = null;
    drag = null;
  }
</script>

<svelte:window
  {onpointermove}
  onpointerup={drop}
  onpointercancel={cancel}
  onblur={cancel}
  onkeydown={(e) => {
    if (e.key !== 'Escape' || !drag) return;
    e.preventDefault();
    cancel();
  }}
/>

<main bind:this={board} style:--columns={columns.length} onpointerleave={() => effects?.release()} onscroll={() => drag?.moving && aim()}>
  {#each columns as column (column.value)}
    <section
      class={['well', { over: drag?.moving && drag.over === column.value && drag.item.status !== column.value }]}
      style:--tone={column.tone}
      data-status={column.value}
      aria-label={column.label}
    >
      <header>
        <span class="status" title={column.label}><StatusGlyph status={column.value} /></span>
        {@render tools(column)}
      </header>
      <div class="cards">
        {#each column.items as item (item.id)}
          <!-- Cards have buttons of their own, so the card itself can't be one. The first one inside is for the keyboard. -->
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
          <div
            class={['card tiltable', { lifted: drag?.moving && drag.item.id === item.id, boss: boss?.(item), rimmed: rim }]}
            style:--rim={rim?.(item)}
            {...data?.(item)}
            animate:flip={{ duration: 220 }}
            inert={inert?.(item.id)}
            {@attach attach?.(item.id)}
            onpointerdown={(e) => onpointerdown(e, item)}
            onclick={() => !wasDragged && !fixed?.(item) && open(item)}
          >
            <button
              type="button"
              class="open"
              aria-label={nameOf(item)}
              onkeydown={(e) => {
                // A click from the keyboard is never the end of a drag. Escape is not a click.
                if (e.key === 'Enter' || e.key === ' ') wasDragged = false;
              }}
            ></button>
            {@render card(item)}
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

{#if drag}
  <!-- Covers the board so that nothing under the card reacts to it passing over. -->
  <div class={['grabbing', { moving: drag.moving }]}>
    <div class={['card carried', { boss: boss?.(drag.item), rimmed: rim }]} style:--rim={rim?.(drag.item)} style:width="{drag.width}px" {@attach holdCarried}>
      {@render card(drag.item)}
    </div>
  </div>
{/if}

<style>
  main {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: repeat(var(--columns), minmax(150px, 1fr));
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

  @media (hover: hover) {
    .card:not(.boss):hover {
      border-color: var(--line-strong);
    }

    .rimmed:not(.boss):hover {
      border-color: var(--rim);
    }
  }

  /* With a color of its own around it. */
  .rimmed {
    border: 1.5px solid color-mix(in srgb, var(--rim) 62%, transparent);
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
    box-shadow: var(--shadow-lifted);
  }

  .carried:not(.rimmed) {
    border-color: transparent;
  }

  /* On a phone there is one column at a time, with the edge of the next one in sight. */
  @media (max-width: 640px) {
    main {
      grid-template-columns: repeat(var(--columns), 88%);
      padding: 4px 12px 12px;
      scroll-padding: 0 12px;
      scroll-snap-type: x mandatory;
      overscroll-behavior-x: contain;
      scrollbar-width: none;
    }

    section {
      scroll-snap-align: start;
      scroll-snap-stop: always;
    }

    section:last-child {
      scroll-snap-align: end;
    }

    /* The last card can be scrolled out from under the button for a new one. */
    .cards {
      padding-bottom: 76px;
      overscroll-behavior-y: contain;
    }
  }
</style>
