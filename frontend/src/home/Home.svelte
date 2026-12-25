<script module lang="ts">
  // Coming back finds the visitor where they left. The first visit starts in the first room.
  let lastRoom = 0;
  const ROBOT = -1;
</script>

<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { cubicInOut, cubicOut } from 'svelte/easing';
  import { Tween, prefersReducedMotion } from 'svelte/motion';
  import type { Furniture, Medal, PursuitKind, Room, State, Theme } from '../../bindings/questline/core/home/models.js';
  import type { Idea } from '../../bindings/questline/core/ideas/models.js';
  import type { Offer } from '../../bindings/questline/core/offers/models.js';
  import { SLIP, touch } from '../lib/phone.js';
  import { UnlockKind, game, type Mastery, type Prize, type Vertical } from '../game.svelte.js';
  import RewardIcon from '../rewards/RewardIcon.svelte';
  import { pay, sparks, toss } from '../rewards/flights.js';
  import Face from '../robot/Face.svelte';
  import { robot } from '../robot/robot.svelte.js';
  import RobotRoom from '../robot/RobotRoom.svelte';
  import { dress } from '../themes/dress.js';
  import Currency from '../ui/Currency.svelte';
  import { HOLD_MS, holdable } from '../ui/holdable.js';
  import IconButton from '../ui/IconButton.svelte';
  import type { IconName } from '../ui/icons.js';
  import PixelNumber from '../ui/PixelNumber.svelte';
  import { arrive } from './arrive.js';
  import { depict, load, preload } from './art.js';
  import Book from './Book.svelte';
  import ChestShelf from './ChestShelf.svelte';
  import ChestShow from './ChestShow.svelte';
  import { now } from './daylight.js';
  import ExploreShelf from './ExploreShelf.svelte';
  import FurnitureShelf from './FurnitureShelf.svelte';
  import { NARROWEST } from './geometry.js';
  import { LINGER_MS, label } from './label.svelte.js';
  import MasteryShelf from './MasteryShelf.svelte';
  import OffersShelf from './OffersShelf.svelte';
  import RoomView from './RoomView.svelte';
  import Swatch from './Swatch.svelte';
  import ThemeShelf from './ThemeShelf.svelte';

  type Shelf = 'furniture' | 'mastery' | 'chest' | 'offers' | 'explore' | 'themes';
  // The core decides which of them there are at all.
  const SHELVES: { shelf: Shelf; icon: IconName; name: string; off?: () => boolean }[] = [
    { shelf: 'furniture', icon: 'furniture', name: 'Furniture' },
    { shelf: 'mastery', icon: 'mastery', name: 'Mastery rewards', off: () => !shown.masteryOn },
    { shelf: 'chest', icon: 'chest', name: 'Mystery chest', off: () => !shownChest?.on },
    { shelf: 'offers', icon: 'tag', name: 'Offers', off: () => !shown.offersOn },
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
  /** The medal that the book opens at. */
  let bookmark = $state('');
  let light = $state.raw(now());
  let pointer = $state({ x: 0, y: 0 });
  /** While something is being unlocked, everything shown stays as it was before. */
  let busy = $state(false);
  let shown = $state.raw<State>(game.home!);
  let shownMastery = $state.raw(game.mastery);
  let shownChest = $state.raw(game.chest);
  let won = $state.raw<{ prize: Prize; land: (from: DOMRect) => void } | null>(null);
  /** The idea that is being tried: a piece standing in its room, a room to look around in, or a theme to wear. */
  let looking = $state<number | null>(null);
  /** The room whose lights are being switched on for the first time. */
  let opening = $state<string | null>(null);
  let view = $state<ReturnType<typeof RoomView>>();
  let main: HTMLElement;
  let hinting = $state(false);

  $effect(() => {
    if (busy || !game.home) return;
    [shown, shownMastery, shownChest] = [game.home, game.mastery, game.chest];
  });

  onMount(() => {
    const timer = setInterval(() => (light = now()), 60_000);
    return () => {
      clearInterval(timer);
      label.current = null;
    };
  });

  const tried = $derived(game.ideas.find((i) => i.id === looking && !i.decided) ?? null);
  // A room that is only imagined is at the end of the house.
  const rooms = $derived([...(shown.rooms ?? []), ...(tried?.room ? [tried.room] : [])]);
  /** Left of the first room lives the robot, where there is no room to speak of. */
  const room = $derived<Room | undefined>(rooms[index]);
  const standing = $derived.by(() => {
    if (!room) return [];
    const imagined = [tried?.furniture, tried?.window].filter((f) => f?.room === room.key) as Furniture[];
    return [...(shown.furniture ?? []).filter((f) => f.room === room.key && f.owned), ...imagined];
  });
  const wanted = $derived((shown.furniture ?? []).filter((f) => f.room === room?.key && !f.owned && !f.fixture));
  // The rooms next door are ready by the time anybody gets there.
  $effect(() => {
    for (const next of [rooms[index - 1], rooms[index + 1]]) if (next) preload(next.key, shown.furniture ?? []);
  });
  // Trying on a theme ends with the visit.
  $effect(() => {
    const key = tried?.theme?.key;
    if (!key) return;
    game.trying = key;
    return () => (game.trying = null);
  });
  // An imagined room is gone once it is turned down.
  $effect(() => {
    if (index >= rooms.length) walkTo(ROBOT);
  });

  const stageWidth = $derived(Math.max(width, height * NARROWEST));
  /** How far a finger has pushed the room to the side, in pixels. A phone only sees a part of it. */
  const push = new Tween(0, { easing: cubicOut });
  const reach = $derived(room ? (stageWidth - width) / 2 : 0);
  /** The room moves up a little for a shelf, so that what stands in it stays in sight. */
  const lift = $derived(shelf || (tried && index !== ROBOT) ? Math.max(dock - 60, 0) * 0.72 : 0);

  function go(to: number): void {
    if (busy || to === index || to < ROBOT || to >= rooms.length) return;
    if (!tried?.theme) looking = null;
    walkTo(to);
  }

  function walkTo(to: number): void {
    way = Math.sign(to - index);
    index = to;
    void push.set(0, { duration: prefersReducedMotion.current ? 0 : 620, easing: cubicInOut });
    // Neither the robot nor a room that doesn't exist yet is a place to start from.
    lastRoom = to >= 0 && to < (shown.rooms ?? []).length ? to : lastRoom;
    label.current = null;
    if (to === ROBOT) shelf = null;
  }

  /** Shows an idea where it would be. */
  function look(idea: Idea): void {
    if (busy) return;
    shelf = null;
    if (idea.theme) {
      const box = main.getBoundingClientRect();
      void dress({ x: box.width / 2, y: box.height / 2 }, () => (looking = looking === idea.id ? null : idea.id));
      return;
    }
    looking = idea.id;
    walkTo(idea.room ? (shown.rooms ?? []).length : rooms.findIndex((r) => r.key === idea.furniture?.room));
  }

  /** Takes a decision on what is being tried. The robot hears about it. */
  function decide(yes: boolean): void {
    const idea = tried!;
    void game.attempt(() => (yes ? game.approve(idea.id) : game.dismiss(idea.id))).then(() => {
      if (game.error) return;
      looking = null;
      if (!yes) walkTo(ROBOT);
    });
  }

  function toggle(s: Shelf): void {
    if (shelf === s) {
      shelf = null;
      return;
    }
    looking = null;
    // Shelves belong to the rooms. The robot has none.
    if (index === ROBOT) walkTo(0);
    shelf = s;
  }

  const walk = (_: Element, { from }: { from: number }) => ({
    duration: prefersReducedMotion.current ? 0 : 620,
    easing: cubicInOut,
    css: (t: number) => `transform: translateX(${(1 - t) * from * 100}%)`,
  });

  function onkeydown(e: KeyboardEvent): void {
    if (game.popupOpen || reading || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === 'Escape' && shelf) {
      e.preventDefault();
      shelf = null;
    } else if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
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

  // A finger pushes the room to the side, and beyond its walls into the next one.
  let swipe: { id: number; x: number; from: number; at: number; time: number; speed: number; beyond: number; moving: boolean } | null = null;

  function onswipestart(e: PointerEvent): void {
    if (e.pointerType !== 'touch' || !e.isPrimary || busy || (e.target as Element).closest('textarea, input')) return;
    swipe = { id: e.pointerId, x: e.clientX, from: push.current, at: e.clientX, time: e.timeStamp, speed: 0, beyond: 0, moving: false };
  }

  function onswipe(e: PointerEvent): void {
    if (swipe?.id !== e.pointerId) return;
    const moved = e.clientX - swipe.x;
    if (!swipe.moving) {
      if (Math.abs(moved) < SLIP) return;
      swipe.moving = true;
      label.current = null;
    }
    const passed = Math.max(e.timeStamp - swipe.time, 1);
    swipe.speed += ((e.clientX - swipe.at) / passed - swipe.speed) * 0.4;
    [swipe.at, swipe.time] = [e.clientX, e.timeStamp];
    const wanted = swipe.from + moved;
    const within = Math.min(Math.max(wanted, -reach), reach);
    swipe.beyond = wanted - within;
    // Beyond the wall it gives way less and less.
    void push.set(within + swipe.beyond * 0.35, { duration: 0 });
  }

  function onswipeend(e: PointerEvent): void {
    if (swipe?.id !== e.pointerId) return;
    const { moving, speed, beyond } = swipe;
    swipe = null;
    if (!moving) return;
    const next = index - Math.sign(beyond);
    // A flick against the wall is as good as a long pull.
    if (e.type === 'pointerup' && beyond && Math.abs(beyond) + Math.abs(speed) * 130 > 90 && next >= ROBOT && next < rooms.length) {
      go(next);
      return;
    }
    const rest = Math.min(Math.max(push.current + speed * 220, -reach), reach);
    void push.set(rest, { duration: prefersReducedMotion.current ? 0 : 420 });
  }

  function onhover(piece: Furniture | null, element: HTMLElement | null): void {
    if (!piece || !element || piece.fixture || busy) {
      const old = label.current;
      if (!LINGER_MS) label.current = null;
      else setTimeout(() => label.current === old && (label.current = null), LINGER_MS);
      return;
    }
    const box = element.getBoundingClientRect();
    label.current = { text: piece.name, x: box.x + box.width / 2, y: Math.max(box.y, 80) };
  }

  /** Buys something, pays for it in sight, and only then lets the home change. */
  async function unlock(price: number, tile: HTMLElement, buy: () => Promise<void>, show: () => Promise<void>, gems = 0): Promise<boolean> {
    if (busy) return false;
    busy = true;
    label.current = null;
    let bought = false;
    await game.attempt(async () => {
      await buy();
      bought = true;
      await Promise.all([pay('pearl', price, tile), gems ? pay('gem', gems, tile) : null]);
      sparks(tile.getBoundingClientRect(), getComputedStyle(tile).getPropertyValue('--tone') || 'var(--pearl)');
      [shown, shownMastery, shownChest] = [game.home!, game.mastery, game.chest];
      await tick();
      await show();
    });
    busy = false;
    return bought;
  }

  async function moveIn(f: Furniture): Promise<void> {
    // Its picture may take a frame or two to be stood up.
    let element = view?.find(f.key);
    for (let i = 0; i < 30 && !element; i++) {
      await new Promise(requestAnimationFrame);
      element = view?.find(f.key);
    }
    if (element) await arrive(element, f.place.on, main);
  }

  function buyFurniture(f: Furniture, tile: HTMLElement): void {
    void load(f.art);
    void unlock(f.price, tile, () => game.unlock(UnlockKind.KindFurniture, f.key), () => moveIn(f));
  }

  const rewardsTab = () => document.querySelector('[data-tab="rewards"]')!;

  /** What can be redeemed goes to the hotbar, which is on another page. */
  async function sendAway(picture: Element, from: DOMRect): Promise<void> {
    await toss(picture, from, rewardsTab());
    sparks(rewardsTab().getBoundingClientRect(), 'var(--pearl)', 9);
    game.fresh.add('rewards');
  }

  function claim(m: Mastery, tile: HTMLElement): void {
    const picture = tile.querySelector('.face svg')!;
    const from = picture.getBoundingClientRect();
    void unlock(m.pearls, tile, async () => void (await game.claim(m)), () => sendAway(picture, from), m.gems);
  }

  function openChest(tile: HTMLElement): void {
    const price = shownChest!.price;
    let prize: Prize;
    void unlock(price, tile, async () => void (prize = await game.openChest()), async () => {
      const piece = prize.kind === 'furniture' ? shown.furniture?.find((f) => f.key === prize.item) : undefined;
      if (piece) void load(piece.art);
      const from = await new Promise<DOMRect>((land) => (won = { prize, land }));
      const picture = document.querySelector('.prize > *');
      // It fades by itself while the prize is already on its way.
      setTimeout(() => (won = null), 280);
      if (prize.purchase && picture) await sendAway(picture, from);
      if (piece) {
        const to = rooms.findIndex((r) => r.key === piece.room);
        if (to !== index) {
          walkTo(to);
          await new Promise((done) => setTimeout(done, prefersReducedMotion.current ? 0 : 640));
        }
        await moveIn(piece);
      }
      if (prize.kind === 'medal') read(prize.item);
    });
  }

  /** How a prize is called and what it looks like. */
  function prizeOf({ kind, item, purchase }: Prize): { name: string; art?: string; icon?: string; theme?: string } {
    if (purchase) return { name: purchase.title, icon: purchase.icon };
    const list: { key: string; name: string }[] | null = kind === 'furniture' ? shown.furniture : kind === 'medal' ? shown.medals : shown.themes;
    const name = list?.find((t) => t.key === item)?.name ?? '';
    if (kind === 'theme') return { name: `${name} theme`, theme: item };
    return { name, art: kind === 'medal' ? `medal-${item}` : (shown.furniture?.find((f) => f.key === item)?.art ?? item) };
  }

  function read(medal = ''): void {
    bookmark = medal;
    reading = true;
  }

  /** Leads to where an offer is sold. */
  function visit({ kind, item }: Offer): void {
    if (kind === 'medal') read(item);
    else if (kind === 'room') {
      shelf = null;
      go(rooms.findIndex((r) => r.key === item));
    } else if (kind === 'furniture') {
      shelf = 'furniture';
      go(rooms.findIndex((r) => r.key === shown.furniture?.find((f) => f.key === item)?.room));
    } else shelf = kind === 'theme' ? 'themes' : (kind as Shelf);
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

  /** Keeps a label on the screen, however close to the edge what it names is. */
  const hang = (node: HTMLElement): void => {
    const half = node.offsetWidth / 2 + 8;
    node.style.left = `${Math.min(Math.max(label.current!.x, half), Math.max(innerWidth - half, half))}px`;
  };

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
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="house" style:transform="translateY({-lift}px)" {onwheel} onpointerdown={onswipestart} onpointermove={onswipe} onpointerup={onswipeend} onpointercancel={onswipeend}>
    {#if width && height}
      {#key room?.key}
        {#if room}
        <div class="visit" style:width="{stageWidth}px" style:left="{(width - stageWidth) / 2}px" style:translate="{push.current}px" in:walk={{ from: way }} out:walk={{ from: -way }}>
          <RoomView
            bind:this={view}
            {room}
            furniture={standing}
            width={stageWidth}
            {height}
            {light}
            pointer={touch ? { x: reach ? -push.current / reach : 0, y: 0 } : pointer}
            {onhover}
            onmove={(key, x, y, z) => {
              void game.attempt(() => game.moveFurniture(key, x, y, z)).then(() => {
                // A refusal puts it back.
                if (game.error) shown = { ...shown, furniture: [...(shown.furniture ?? [])] };
              });
            }}
          />
          {#if (!tried || tried.theme) && (!room.owned || opening === room.key)}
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
                    {#if hinting}Hold to move in{:else}<Currency kind="pearl" size={13} />{#if room.was}<s>{room.was}</s>{/if}<PixelNumber value={room.price} tone={affordable ? 'var(--pearl)' : 'var(--text-faint)'} still />{/if}
                  </span>
                </button>
              {/if}
            </div>
          {/if}
        </div>
        {:else}
          <div class="visit robot" style:translate="{push.current}px" in:walk={{ from: way }} out:walk={{ from: -way }}>
            <RobotRoom {pointer} below={dock} onlook={look} />
          </div>
        {/if}
      {/key}
    {/if}
    <i class={['foot', { raised: lift }]}></i>
  </div>

  {#if index >= 0}
    <span class="way left"><IconButton icon="left" label={rooms[index - 1]?.name ?? 'Robot'} onclick={() => go(index - 1)} /></span>
  {/if}
  {#if index < rooms.length - 1}
    <span class="way right"><IconButton icon="right" label={rooms[index + 1].name} onclick={() => go(index + 1)} /></span>
  {/if}

  <div class={['dock', { busy }]} bind:clientHeight={dock}>
    {#if tried}
      <div class="trial">
        {#if index !== ROBOT}<button type="button" class="back" title="Back to the robot" aria-label="Back to the robot" onclick={() => go(ROBOT)}><Face size={19} /></button>{/if}
        <b>{tried.name}</b>
        <span class="cost"><Currency kind="pearl" size={12} />{(tried.furniture ?? tried.room ?? tried.theme)?.price}</span>
        <IconButton icon="check" label="Yes" tone="var(--status-done)" onclick={() => decide(true)} />
        <IconButton icon="close" label="No, thanks" tone="var(--danger)" onclick={() => decide(false)} />
      </div>
    {:else if shelf && room}
      {#key shelf}
        <div class="shelf" {@attach sideways}>
          {#if shelf === 'furniture'}
            <FurnitureShelf furniture={wanted} open={room.owned} buy={buyFurniture} />
          {:else if shelf === 'mastery'}
            <MasteryShelf rewards={shownMastery} {claim} />
          {:else if shelf === 'chest'}
            {#if shownChest}<ChestShelf chest={shownChest} open={openChest} />{/if}
          {:else if shelf === 'offers'}
            <OffersShelf home={shown} mastery={shownMastery} chest={shownChest} {visit} />
          {:else if shelf === 'explore'}
            <ExploreShelf pursuits={shown.pursuits ?? []} price={shown.explorePrice} was={shown.exploreWas} {start} />
          {:else}
            <ThemeShelf themes={shown.themes ?? []} buy={buyTheme} />
          {/if}
        </div>
      {/key}
    {/if}
    <nav>
      {#each SHELVES.filter((s) => !s.off?.()) as s, i (s.shelf)}
        <IconButton icon={s.icon} label={s.name} lit={shelf === s.shelf} aria-expanded={shelf === s.shelf} onclick={() => toggle(s.shelf)} />
        {#if i === 0}
          <IconButton icon="book" label="Medals" onclick={() => read()} />
        {/if}
      {/each}
      <!-- The front of the house: a window for each room, lit where somebody lives. -->
      <span class="windows">
        <button
          type="button"
          class={['robot-door', { here: index === ROBOT, waiting: robot.waiting }]}
          aria-label="Robot"
          aria-current={index === ROBOT ? 'location' : undefined}
          onclick={() => go(ROBOT)}
          {@attach label.on(() => ({ text: 'Robot', note: robot.busy ? 'working' : robot.waiting ? 'done' : undefined }))}
        ><Face size={16} busy={robot.busy !== 0} /></button>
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
    <p class="label" {@attach hang} style:top="{label.current.y}px" aria-hidden="true">
      {label.current.text}{#if label.current.note}<small>{label.current.note}</small>{/if}
    </p>
  {/if}
</main>

{#if won}
  {const prize = $derived(prizeOf(won.prize))}
  <ChestShow rarity={won.prize.rarity} name={prize.name} onend={won.land}>
    {#if prize.icon}
      <RewardIcon name={prize.icon} size={190} />
    {:else if prize.theme}
      <span class="look"><Swatch theme={prize.theme} /></span>
    {:else if prize.art}
      <img class="look" alt="" {@attach depict(prize.art)} />
    {/if}
  </ChestShow>
{/if}
{#if reading}
  <Book medals={shown.medals ?? []} at={bookmark} worn={shown.ui.medal} {busy} buy={buyMedal} wear={(key) => void game.attempt(() => game.wear(key))} onclose={() => (reading = false)} />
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

  /* Fingers push it around. What scrolls inside of it still does. */
  .house {
    touch-action: none;
  }

  .visit {
    position: absolute;
    top: 0;
    bottom: 0;
  }

  .visit.robot {
    left: 0;
    right: 0;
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

  s {
    color: var(--text-faint);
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

  .windows .robot-door::before {
    display: none;
  }

  .robot-door {
    --shell: var(--groove);
    --eyes: var(--text-faint);
    --lamp: var(--groove);
    position: relative;
    margin-right: 5px;
    transition: transform var(--quick);
  }

  .robot-door:is(:hover, :focus-visible, .here, .waiting) {
    --shell: var(--text-soft);
    --eyes: #8fe3dc;
    --lamp: #e2ac5c;
  }

  .robot-door:hover {
    transform: translateY(-1px);
  }

  .robot-door.here {
    --shell: var(--text);
  }

  .robot-door.waiting::after {
    content: '';
    position: absolute;
    top: 2px;
    right: 4px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--ember);
    box-shadow: 0 0 6px var(--ember);
  }

  .trial {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 9px;
    padding: 9px 14px 3px;
  }

  .trial b {
    font-family: var(--font-title);
    font-stretch: var(--title-stretch);
    font-weight: var(--title-weight);
    font-size: 15px;
  }

  .back {
    --shell: var(--text-soft);
    padding: 2px 4px;
  }

  .back:hover {
    --shell: var(--text);
  }

  .cost {
    display: flex;
    align-items: center;
    gap: 5px;
    margin: 0 4px;
    color: var(--pearl);
    font-weight: 600;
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

  img.look {
    max-width: 60vw;
    height: min(34vh, 260px);
    object-fit: contain;
  }

  span.look {
    scale: 1.7;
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

  @media (hover: none) {
    /* A finger pushes the room aside instead. */
    .way {
      display: none;
    }

    .windows button {
      padding: 14px 5px;
    }
  }

  @media (max-width: 640px) {
    .dock {
      bottom: 10px;
      width: max-content;
      max-width: calc(100% - 16px);
    }

    nav {
      gap: 0;
      padding: 4px 6px 4px 4px;
    }

    /* A long street of windows can be scrolled. */
    .windows {
      min-width: 0;
      margin-left: 2px;
      padding-left: 3px;
      overflow-x: auto;
      scrollbar-width: none;
    }

    .windows button {
      flex: none;
      padding: 14px 3px;
    }

    .windows .robot-door {
      margin-right: 1px;
      padding: 9px 5px;
    }

    .label {
      max-width: calc(100vw - 24px);
    }
  }
</style>
