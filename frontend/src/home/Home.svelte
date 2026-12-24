<script module lang="ts">
  // Coming back finds the visitor where they left.
  let lastRoom = 0;
</script>

<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { cubicInOut } from 'svelte/easing';
  import { prefersReducedMotion } from 'svelte/motion';
  import type { Furniture, Medal, PursuitKind, Room, State, Theme } from '../../bindings/questline/core/home/models.js';
  import { UnlockKind, game, type Vertical } from '../game.svelte.js';
  import { pay, sparks } from '../rewards/flights.js';
  import { dress } from '../themes/dress.js';
  import Currency from '../ui/Currency.svelte';
  import { HOLD_MS, holdable } from '../ui/holdable.js';
  import IconButton from '../ui/IconButton.svelte';
  import type { IconName } from '../ui/icons.js';
  import PixelNumber from '../ui/PixelNumber.svelte';
  import { arrive } from './arrive.js';
  import { load, preload } from './art.js';
  import Book from './Book.svelte';
  import { now } from './daylight.js';
  import ExploreShelf from './ExploreShelf.svelte';
  import FurnitureShelf from './FurnitureShelf.svelte';
  import { NARROWEST } from './geometry.js';
  import { label } from './label.svelte.js';
  import RoomView from './RoomView.svelte';
  import ThemeShelf from './ThemeShelf.svelte';

  type Shelf = 'furniture' | 'explore' | 'themes';
  const SHELVES: { shelf: Shelf; icon: IconName; name: string }[] = [
    { shelf: 'furniture', icon: 'furniture', name: 'Furniture' },
    { shelf: 'explore', icon: 'explore', name: 'Explore' },
    { shelf: 'themes', icon: 'theme', name: 'Themes' },
  ];

  let width = $state(0);
  let height = $state(0);
  let dock = $state(0);
  let index = $state(lastRoom);
  /** Which way the visitor is walking. */
  let way = $state(1);
  let shelf = $state<Shelf | null>(null);
  let reading = $state(false);
  let light = $state.raw(now());
  let pointer = $state({ x: 0, y: 0 });
  /** While something is being unlocked, everything shown stays as it was before. */
  let busy = $state(false);
  let shown = $state.raw<State>(game.home!);
  /** The room whose lights are being switched on for the first time. */
  let opening = $state<string | null>(null);
  let view = $state<ReturnType<typeof RoomView>>();
  let main: HTMLElement;
  let hinting = $state(false);

  $effect(() => {
    if (!busy && game.home) shown = game.home;
  });

  onMount(() => {
    const timer = setInterval(() => (light = now()), 60_000);
    return () => {
      clearInterval(timer);
      label.current = null;
    };
  });

  const rooms = $derived(shown.rooms ?? []);
  const room = $derived(rooms[index]);
  const standing = $derived((shown.furniture ?? []).filter((f) => f.room === room.key && f.owned));
  const wanted = $derived((shown.furniture ?? []).filter((f) => f.room === room.key && !f.owned && !f.fixture));
  // The rooms next door are ready by the time anybody gets there.
  $effect(() => {
    for (const next of [rooms[index - 1], rooms[index + 1]]) if (next) preload(next.key, shown.furniture ?? []);
  });

  const stageWidth = $derived(Math.max(width, height * NARROWEST));
  /** The room moves up a little for a shelf, so that what stands in it stays in sight. */
  const lift = $derived(shelf ? Math.max(dock - 60, 0) * 0.72 : 0);

  function go(to: number): void {
    if (busy || to === index || to < 0 || to >= rooms.length) return;
    way = Math.sign(to - index);
    index = lastRoom = to;
    label.current = null;
  }

  const walk = (_: Element, { from }: { from: number }) => ({
    duration: prefersReducedMotion.current ? 0 : 620,
    easing: cubicInOut,
    css: (t: number) => `transform: translateX(${(1 - t) * from * 100}%)`,
  });

  function onkeydown(e: KeyboardEvent): void {
    if (game.popupOpen || reading || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === 'Escape' && shelf) shelf = null;
    else if (!(e.target instanceof HTMLInputElement)) {
      if (e.key === 'ArrowLeft') go(index - 1);
      if (e.key === 'ArrowRight') go(index + 1);
    }
  }

  let wheeledAt = 0;
  function onwheel(e: WheelEvent): void {
    // One push of the wheel or the trackpad is one room.
    const at = performance.now();
    const fresh = at - wheeledAt > 220;
    wheeledAt = at;
    if (fresh) go(index + Math.sign(e.deltaY || e.deltaX));
  }

  function onhover(piece: Furniture | null, element: HTMLElement | null): void {
    if (!piece || !element || piece.fixture || busy) {
      label.current = null;
      return;
    }
    const box = element.getBoundingClientRect();
    label.current = { text: piece.name, x: box.x + box.width / 2, y: Math.max(box.y, 80) };
  }

  /** Buys something, pays for it in sight, and only then lets the home change. */
  async function unlock(price: number, tile: HTMLElement, buy: () => Promise<void>, show: () => Promise<void>): Promise<boolean> {
    if (busy) return false;
    busy = true;
    label.current = null;
    let bought = false;
    await game.attempt(async () => {
      await buy();
      bought = true;
      await pay('pearl', price, tile);
      sparks(tile.getBoundingClientRect(), getComputedStyle(tile).getPropertyValue('--tone') || 'var(--pearl)');
      shown = game.home!;
      await tick();
      await show();
    });
    busy = false;
    return bought;
  }

  function buyFurniture(f: Furniture, tile: HTMLElement): void {
    void load(f.art);
    void unlock(f.price, tile, () => game.unlock(UnlockKind.KindFurniture, f.key), async () => {
      // Its picture may take a frame or two to be stood up.
      let element = view?.find(f.key);
      for (let i = 0; i < 30 && !element; i++) {
        await new Promise(requestAnimationFrame);
        element = view?.find(f.key);
      }
      if (element) await arrive(element, f.place.on, main);
    });
  }

  function buyRoom(r: Room, sign: HTMLElement): void {
    void unlock(r.price, sign, () => game.unlock(UnlockKind.KindRoom, r.key), async () => {
      opening = r.key;
      await new Promise((done) => setTimeout(done, 1500));
      opening = null;
    });
  }

  function buyTheme(t: Theme, tile: HTMLElement): void {
    const box = tile.getBoundingClientRect();
    void unlock(t.price, tile, () => game.unlock(UnlockKind.KindTheme, t.key), async () => {
      if (game.trying !== t.key) await dress({ x: box.x + box.width / 2, y: box.y + box.height / 2 }, () => (game.trying = t.key));
      await game.useTheme(t.key);
      game.trying = null;
    });
  }

  const buyMedal = (m: Medal, card: HTMLElement, show: () => Promise<void>) =>
    unlock(m.price, card, () => game.unlock(UnlockKind.KindMedal, m.key), show);

  const start = (kind: PursuitKind, name: string, vertical: Vertical, tile: HTMLElement) =>
    unlock(shown.explorePrice, tile, () => game.explore(kind, name, vertical), async () => {});

  let hintTimer = 0;
  function hint(): void {
    clearTimeout(hintTimer);
    hinting = true;
    hintTimer = window.setTimeout(() => (hinting = false), 1300);
  }

  /** A mouse wheel only goes up and down, and a shelf only left and right. */
  const sideways = (node: HTMLElement): (() => void) => {
    const turn = (e: WheelEvent) => {
      if (e.deltaX) return;
      e.preventDefault();
      node.scrollLeft += e.deltaY;
      label.current = null;
    };
    node.addEventListener('wheel', turn, { passive: false });
    return () => node.removeEventListener('wheel', turn);
  };
</script>

<svelte:window {onkeydown} />

<main
  bind:this={main}
  bind:clientWidth={width}
  bind:clientHeight={height}
  onpointermove={(e) => (pointer = { x: (e.clientX / innerWidth) * 2 - 1, y: (e.clientY / innerHeight) * 2 - 1 })}
  onpointerleave={() => (pointer = { x: 0, y: 0 })}
>
  <div class="house" style:transform="translateY({-lift}px)" {onwheel}>
    {#if width && height}
      {#key room.key}
        <div class="visit" style:width="{stageWidth}px" style:left="{(width - stageWidth) / 2}px" in:walk={{ from: way }} out:walk={{ from: -way }}>
          <RoomView
            bind:this={view}
            {room}
            furniture={standing}
            width={stageWidth}
            {height}
            {light}
            {pointer}
            {onhover}
            onmove={(key, x, y, z) => {
              void game.attempt(() => game.moveFurniture(key, x, y, z)).then(() => {
                // A refusal puts it back.
                if (game.error) shown = { ...shown, furniture: [...(shown.furniture ?? [])] };
              });
            }}
          />
          {#if !room.owned || opening === room.key}
            {const affordable = $derived(game.balances.pearls >= room.price)}
            <div class={['unlit', { opening: opening === room.key }]}>
              {#if !room.owned}
                <button
                  type="button"
                  class={['sign', { affordable }]}
                  style:--hold="{HOLD_MS}ms"
                  aria-label="Hold to move into the {room.name} for {room.price} pearls"
                  {@attach holdable(() => ({ enabled: affordable && !busy, onhold: () => buyRoom(room, document.querySelector('.sign')!), ontap: () => affordable && hint() }))}
                >
                  <i class="fill"></i>
                  <b>{room.name}</b>
                  <span class="price">
                    {#if hinting}Hold to move in{:else}<Currency kind="pearl" size={13} /><PixelNumber value={room.price} tone={affordable ? 'var(--pearl)' : 'var(--text-faint)'} still />{/if}
                  </span>
                </button>
              {/if}
            </div>
          {/if}
        </div>
      {/key}
    {/if}
    <i class={['foot', { raised: lift }]}></i>
  </div>

  {#if index > 0}
    <span class="way left"><IconButton icon="left" label={rooms[index - 1].name} onclick={() => go(index - 1)} /></span>
  {/if}
  {#if index < rooms.length - 1}
    <span class="way right"><IconButton icon="right" label={rooms[index + 1].name} onclick={() => go(index + 1)} /></span>
  {/if}

  <div class={['dock', { busy }]} bind:clientHeight={dock}>
    {#if shelf}
      {#key shelf}
        <div class="shelf" {@attach sideways}>
          {#if shelf === 'furniture'}
            <FurnitureShelf furniture={wanted} open={room.owned} buy={buyFurniture} />
          {:else if shelf === 'explore'}
            <ExploreShelf pursuits={shown.pursuits ?? []} price={shown.explorePrice} {start} />
          {:else}
            <ThemeShelf themes={shown.themes ?? []} buy={buyTheme} />
          {/if}
        </div>
      {/key}
    {/if}
    <nav>
      {#each SHELVES as s, i (s.shelf)}
        <IconButton icon={s.icon} label={s.name} lit={shelf === s.shelf} aria-expanded={shelf === s.shelf} onclick={() => (shelf = shelf === s.shelf ? null : s.shelf)} />
        {#if i === 0}
          <IconButton icon="book" label="Medals" onclick={() => (reading = true)} />
        {/if}
      {/each}
      <!-- The front of the house: a window for each room, lit where somebody lives. -->
      <span class="windows">
        {#each rooms as r, i (r.key)}
          <button
            type="button"
            class={{ lived: r.owned, here: i === index }}
            aria-label={r.name}
            aria-current={i === index ? 'location' : undefined}
            onclick={() => go(i)}
            {@attach label.on(() => ({ text: r.name }))}
          ></button>
        {/each}
      </span>
    </nav>
  </div>

  {#if label.current}
    <p class="label" style:left="{label.current.x}px" style:top="{label.current.y}px" aria-hidden="true">
      {label.current.text}{#if label.current.note}<small>{label.current.note}</small>{/if}
    </p>
  {/if}
</main>

{#if reading}
  <Book medals={shown.medals ?? []} worn={shown.ui.medal} {busy} buy={buyMedal} wear={(key) => void game.attempt(() => game.wear(key))} onclose={() => (reading = false)} />
{/if}

<style>
  main {
    flex: 1;
    min-height: 0;
    position: relative;
    overflow: hidden;
    user-select: none;
    background: #1a1220;
  }

  .house {
    position: absolute;
    inset: 0;
    transition: transform 420ms cubic-bezier(0.3, 0.9, 0.3, 1);
  }

  .visit {
    position: absolute;
    top: 0;
    bottom: 0;
  }

  /* Hides the front edge of the floor when the room moves up. */
  .foot {
    position: absolute;
    inset: auto 0 -2px;
    height: 30%;
    background: linear-gradient(#1a122000, #1a1220 92%);
    pointer-events: none;
    opacity: 0;
    transition: opacity 320ms ease;
  }

  .raised {
    opacity: 1;
  }

  /* Nobody lives here yet. */
  .unlit {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    background: radial-gradient(ellipse at 50% 40%, #150e2299, #0d0916d6);
  }

  /* The lights stutter on. */
  .opening {
    pointer-events: none;
    animation: lights 1.5s linear both;
  }

  .sign {
    position: relative;
    display: grid;
    justify-items: center;
    gap: 11px;
    margin-top: -12%;
    padding: 18px 34px 17px;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: var(--radius-m);
    background: var(--plate);
    box-shadow: var(--shadow-lifted);
    color: var(--text-soft);
  }

  .sign b {
    position: relative;
    font-size: 21px;
    font-family: var(--font-title);
    font-stretch: var(--title-stretch);
    font-weight: var(--title-weight);
  }

  .affordable b {
    color: var(--text);
  }

  .fill {
    position: absolute;
    inset: 0;
    background: color-mix(in srgb, var(--pearl) 34%, transparent);
    transform: translateY(101%);
    transition: transform 160ms ease-out;
  }

  .sign:global(.holding) .fill {
    transform: none;
    transition: transform var(--hold) linear;
  }

  .price {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 18px;
    color: var(--pearl);
    font-weight: 500;
  }

  .way {
    position: absolute;
    top: 42%;
    border-radius: var(--radius-m);
    background: var(--plate);
    box-shadow: var(--shadow-plate);
    opacity: 0.82;
    transition: opacity var(--quick);
  }

  .way:hover {
    opacity: 1;
  }

  .left {
    left: 12px;
  }

  .right {
    right: 12px;
  }

  .dock {
    position: absolute;
    left: 50%;
    bottom: 14px;
    transform: translateX(-50%);
    max-width: calc(100% - 32px);
    border: 1px solid var(--edge);
    border-radius: var(--radius-l);
    background: var(--plate);
    box-shadow: var(--shadow-plate), 0 1px 0 var(--bevel) inset;
  }

  .busy {
    pointer-events: none;
  }

  nav {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 6px 12px 6px 8px;
  }

  .windows {
    display: flex;
    margin-left: 6px;
    padding-left: 9px;
    border-left: 1px solid var(--line);
  }

  .windows button {
    padding: 9px 3.5px;
  }

  .windows button::before {
    content: '';
    display: block;
    width: 9px;
    height: 11px;
    border-radius: 2px 2px 0 0;
    background: var(--led-off);
    transition: background var(--quick), box-shadow var(--quick);
  }

  .windows .lived::before {
    background: #e2ac5c;
    box-shadow: 0 0 6px #e2ac5c80;
  }

  .windows .here::before {
    outline: 1.5px solid var(--led);
    outline-offset: 2px;
  }

  .shelf {
    display: flex;
    gap: 8px;
    min-height: 145px;
    padding: 10px 10px 4px;
    overflow-x: auto;
    animation: rise 200ms cubic-bezier(0.2, 0.9, 0.3, 1.1);
  }

  .label {
    position: fixed;
    z-index: 5;
    display: flex;
    align-items: baseline;
    gap: 8px;
    width: max-content;
    max-width: 380px;
    margin: 0;
    padding: 5px 11px;
    border-radius: var(--radius-s);
    background: var(--plate);
    box-shadow: var(--shadow-lifted);
    font-weight: 500;
    pointer-events: none;
    transform: translate(-50%, calc(-100% - 9px));
  }

  small {
    color: var(--text-soft);
    font-size: 12px;
  }

  @keyframes rise {
    from { opacity: 0; transform: translateY(14px); }
  }

  @keyframes lights {
    0%, 14% { opacity: 1; }
    16%, 20% { opacity: 0.25; }
    22%, 36% { opacity: 0.95; }
    38%, 42% { opacity: 0.1; }
    44%, 56% { opacity: 0.7; }
    60%, 100% { opacity: 0; }
  }
</style>
