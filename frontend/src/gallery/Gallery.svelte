<script module lang="ts">
  import { GalleryScene, type Thing } from './scene.js';

  /** Built on the first visit and kept, so coming back is instant. */
  let kept: GalleryScene | null = null;
  let prepared = false;
</script>

<script lang="ts">
  import { onMount } from 'svelte';
  import type { Artifact, Pursuit, PursuitKind, State, Theme, Title } from '../../bindings/questline/core/gallery/models.js';
  import { UnlockKind, game } from '../game.svelte.js';
  import { pay, sparks } from '../rewards/flights.js';
  import { dress } from '../themes/dress.js';
  import IconButton from '../ui/IconButton.svelte';
  import type { IconName } from '../ui/icons.js';
  import ArtifactShelf from './ArtifactShelf.svelte';
  import ExploreShelf from './ExploreShelf.svelte';
  import { label } from './label.svelte.js';
  import type { Rarity } from './sculpt.js';
  import ThemeShelf from './ThemeShelf.svelte';
  import TitleShelf from './TitleShelf.svelte';

  type Shelf = 'artifacts' | 'titles' | 'explore' | 'themes';
  const SHELVES: { shelf: Shelf; icon: IconName; name: string }[] = [
    { shelf: 'artifacts', icon: 'sculpture', name: 'Artifacts' },
    { shelf: 'titles', icon: 'banner', name: 'Titles' },
    { shelf: 'explore', icon: 'explore', name: 'Explore' },
    { shelf: 'themes', icon: 'theme', name: 'Themes' },
  ];

  const scene = (kept ??= new GalleryScene());
  let view: HTMLElement;
  let ready = $state(false);
  let shelf = $state<Shelf | null>(null);
  let room = $state(scene.room);
  let dock = $state(0);
  let width = $state(0);
  let height = $state(0);
  let hovered = $state.raw<Thing | null>(null);
  /** While something is being unlocked, everything shown stays as it was before. */
  let busy = $state(false);
  let shown = $state.raw<State>(game.gallery!);

  $effect(() => {
    if (busy || !game.gallery) return;
    shown = game.gallery;
    scene.show(world(shown));
  });

  function world(state: State) {
    return {
      rooms: state.rooms ?? [],
      exhibits: (state.artifacts ?? [])
        .filter((a) => a.position !== null)
        .map((a) => ({ key: a.key, rarity: a.rarity as Rarity, position: a.position! })),
      banners: (state.titles ?? []).filter((t) => t.owned).map((t) => ({ key: t.key, icon: t.icon, worn: t.key === state.ui.title })),
      lanterns: (state.pursuits ?? []).map((p) => ({ id: p.id, lit: p.endedAt === null })),
    };
  }

  $effect(() => {
    if (width && height) scene.resize(width, height, shelf ? dock + 30 : 64);
  });

  $effect(() => {
    void game.theme;
    const style = getComputedStyle(document.documentElement);
    const color = (name: string) => style.getPropertyValue(`--hall-${name}`).trim();
    scene.paint({ wall: color('wall'), stone: color('stone'), air: color('air'), lamp: color('lamp'), strip: color('strip') });
  });

  onMount(() => {
    view.prepend(scene.canvas);
    let gone = false;
    void (async () => {
      if (!prepared) await scene.prepare();
      prepared = true;
      if (gone) return;
      scene.start();
      ready = true;
    })();
    return () => {
      gone = true;
      scene.stop();
      label.current = null;
    };
  });

  const rooms = $derived(shown.rooms?.length ?? 1);

  function go(to: number): void {
    if (busy) return;
    scene.go(to);
    room = scene.room;
  }

  function open(next: Shelf): void {
    shelf = shelf === next ? null : next;
  }

  function onkeydown(e: KeyboardEvent): void {
    if (game.popupOpen || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === 'Escape' && shelf) shelf = null;
    else if (!(e.target instanceof HTMLInputElement)) {
      if (e.key === 'ArrowLeft') go(room - 1);
      if (e.key === 'ArrowRight') go(room + 1);
    }
  }

  let wheeledAt = 0;
  function onwheel(e: WheelEvent): void {
    // One push of the wheel or the trackpad is one room.
    const now = performance.now();
    const fresh = now - wheeledAt > 220;
    wheeledAt = now;
    if (fresh) go(room + Math.sign(e.deltaY || e.deltaX));
  }

  // Pointing at things

  let pressed: { x: number; y: number; thing: Thing; carrying: boolean } | null = null;
  let carrying = $state(false);

  function onpointermove(e: PointerEvent): void {
    if (pressed && !pressed.carrying && pressed.thing.kind === 'exhibit' && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > 6) {
      pressed.carrying = carrying = true;
      scene.grab(pressed.thing.key);
    }
    hovered = busy ? null : scene.point(e.clientX, e.clientY);
  }

  function onpointerdown(e: PointerEvent): void {
    if (e.button !== 0 || busy) return;
    const thing = scene.point(e.clientX, e.clientY);
    if (!thing) return;
    pressed = { x: e.clientX, y: e.clientY, thing, carrying: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function onpointerup(): void {
    const was = pressed;
    pressed = null;
    carrying = false;
    if (!was) return;
    if (was.carrying) {
      const stand = scene.drop();
      if (stand !== null) void game.attempt(() => game.placeArtifact(was.thing.key, stand));
      return;
    }
    if (was.thing.kind === 'stand') shelf = 'artifacts';
    if (was.thing.kind === 'lantern') shelf = 'explore';
    if (was.thing.kind === 'banner') wear(was.thing.key === shown.ui.title ? '' : was.thing.key);
  }

  function nameOf(thing: Thing): string {
    if (thing.kind === 'exhibit') return shown.artifacts?.find((a) => a.key === thing.key)?.name ?? '';
    if (thing.kind === 'banner') return shown.titles?.find((t) => t.key === thing.key)?.name ?? '';
    if (thing.kind === 'lantern') return shown.pursuits?.find((p) => String(p.id) === thing.key)?.name ?? '';
    return '';
  }

  // The label rides along as the view leans.
  $effect(() => {
    const thing = hovered;
    const text = thing && !carrying ? nameOf(thing) : '';
    if (!thing || !text) return;
    let frame = requestAnimationFrame(function follow() {
      const at = scene.where(thing);
      if (at) label.current = { text, ...at };
      frame = requestAnimationFrame(follow);
    });
    return () => {
      cancelAnimationFrame(frame);
      label.current = null;
    };
  });

  // Unlocking things

  /** Buys something, pays for it in sight, and only then lets the gallery change. */
  async function unlock(price: number, tile: HTMLElement, buy: () => Promise<void>, show: () => Promise<void>): Promise<boolean> {
    if (busy) return false;
    busy = true;
    label.current = null;
    let bought = false;
    await game.attempt(async () => {
      await buy();
      bought = true;
      await pay('pearl', price, tile);
      sparks(tile.getBoundingClientRect(), getComputedStyle(tile).getPropertyValue('--tone'));
      shown = game.gallery!;
      scene.show(world(shown));
      await show();
    });
    busy = false;
    return bought;
  }

  function visit(thing: Thing): void {
    scene.go(scene.roomOf(thing));
    room = scene.room;
  }

  function buyArtifact(a: Artifact, tile: HTMLElement): void {
    const before = shown.rooms?.length ?? 0;
    void unlock(a.price, tile, () => game.unlock(UnlockKind.KindArtifact, a.key), async () => {
      visit({ kind: 'exhibit', key: a.key });
      await scene.arrive(a.key);
      const now = shown.rooms?.length ?? 0;
      if (now === before) return;
      await scene.open(now - 1);
      room = scene.room;
    });
  }

  function buyTitle(t: Title, tile: HTMLElement): void {
    void unlock(t.price, tile, () => game.unlock(UnlockKind.KindTitle, t.key), async () => {
      visit({ kind: 'banner', key: t.key });
      await scene.unfurl(t.key);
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

  function start(kind: PursuitKind, name: string, tile: HTMLElement): Promise<boolean> {
    return unlock(shown.explorePrice, tile, () => game.explore(kind, name), async () => {
      const id = Math.max(...(shown.pursuits ?? []).map((p) => p.id));
      visit({ kind: 'lantern', key: String(id) });
      await scene.ignite(id);
    });
  }

  function end(p: Pursuit): void {
    void game.attempt(() => game.conclude(p.id));
  }

  function wear(key: string): void {
    void game.attempt(() => game.wear(key));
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

<main class={{ ready, carrying, pointing: hovered && !carrying }}>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="view"
    bind:this={view}
    bind:clientWidth={width}
    bind:clientHeight={height}
    {onpointermove}
    {onpointerdown}
    {onpointerup}
    {onwheel}
    onpointercancel={() => {
      pressed = null;
      carrying = false;
      scene.drop();
    }}
    onpointerleave={() => {
      hovered = null;
      scene.leave();
    }}
  ></div>

  {#if room > 0}
    <span class="way left"><IconButton icon="left" label="Previous room" onclick={() => go(room - 1)} /></span>
  {/if}
  {#if room < rooms - 1}
    <span class="way right"><IconButton icon="right" label="Next room" onclick={() => go(room + 1)} /></span>
  {/if}

  <div class={['dock', { open: shelf, busy }]} bind:clientHeight={dock}>
    {#if shelf}
      {#key shelf}
        <div class="shelf" {@attach sideways}>
          {#if shelf === 'artifacts'}
            <ArtifactShelf artifacts={shown.artifacts ?? []} {scene} buy={buyArtifact} />
          {:else if shelf === 'titles'}
            <TitleShelf titles={shown.titles ?? []} worn={shown.ui.title} buy={buyTitle} {wear} />
          {:else if shelf === 'explore'}
            <ExploreShelf pursuits={shown.pursuits ?? []} price={shown.explorePrice} {start} {end} />
          {:else}
            <ThemeShelf themes={shown.themes ?? []} buy={buyTheme} />
          {/if}
        </div>
      {/key}
    {/if}
    <nav>
      {#each SHELVES as s (s.shelf)}
        <IconButton icon={s.icon} label={s.name} lit={shelf === s.shelf} aria-expanded={shelf === s.shelf} onclick={() => open(s.shelf)} />
      {/each}
    </nav>
  </div>

  {#if label.current}
    <p class="label" style:left="{label.current.x}px" style:top="{label.current.y}px" aria-hidden="true">
      {label.current.text}{#if label.current.note}<small>{label.current.note}</small>{/if}
    </p>
  {/if}
</main>

<style>
  main {
    flex: 1;
    min-height: 0;
    position: relative;
    overflow: hidden;
    user-select: none;
    background: var(--hall-air);
  }

  .view {
    position: absolute;
    inset: 0;
    opacity: 0;
    touch-action: none;
  }

  .ready .view {
    opacity: 1;
    transition: opacity 420ms ease;
  }

  .view :global(canvas) {
    display: block;
    width: 100%;
    height: 100%;
  }

  .pointing .view {
    cursor: pointer;
  }

  .carrying .view {
    cursor: grabbing;
  }

  .way {
    position: absolute;
    top: 42%;
    padding: 12px 6px;
    transition: opacity var(--quick);
  }

  .left {
    left: 10px;
  }

  .right {
    right: 10px;
  }

  .dock {
    position: absolute;
    left: 50%;
    bottom: 16px;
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
    justify-content: center;
    gap: 6px;
    padding: 6px 8px;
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
    max-width: 320px;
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
</style>
