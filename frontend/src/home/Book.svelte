<script lang="ts">
  import { untrack } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { MediaQuery } from 'svelte/reactivity';
  import type { Medal } from '../../bindings/questline/core/home/models.js';
  import { NARROW } from '../lib/phone.js';
  import { sparks } from '../rewards/flights.js';
  import Dialog from '../ui/Dialog.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import { LINGER_MS } from './label.svelte.js';
  import MedalCard, { SHINE } from './MedalCard.svelte';

  // A collector's album: two pages of six pockets each, and a leaf that really turns.
  let {
    medals,
    at = '',
    worn,
    busy,
    buy,
    wear,
    onclose,
  }: {
    medals: Medal[];
    /** The medal to open the book at. */
    at?: string;
    worn: string;
    busy: boolean;
    buy: (m: Medal, card: HTMLElement, show: () => Promise<void>) => Promise<boolean>;
    wear: (key: string) => void;
    onclose: () => void;
  } = $props();

  const POCKETS = 6;
  const TURN_MS = 560;
  const NOTHING = -1;

  // On a phone it is a pad with one page at a time, and its leaves have nothing on the back.
  const narrow = new MediaQuery(NARROW);
  const sides = $derived(narrow.current ? 1 : 2);
  const leftOf = (spread: number): number => (sides === 1 ? NOTHING : spread * 2);
  const rightOf = (spread: number): number => (sides === 1 ? spread : spread * 2 + 1);

  const pages = $derived(Array.from({ length: Math.ceil(medals.length / POCKETS) }, (_, i) => medals.slice(i * POCKETS, (i + 1) * POCKETS)));
  const spreads = $derived(Math.ceil(pages.length / sides));
  let spread = $state(untrack(() => Math.max(Math.floor(medals.findIndex((m) => m.key === at) / (POCKETS * sides)), 0)));
  /** The medal under the pointer, and where its story is told. */
  let told = $state.raw<{ story: string; x: number; y: number } | null>(null);
  /** The leaf in the air: which way it goes, and what is printed on its two sides. */
  let leaf = $state<{ way: 1 | -1; front: number; back: number; under: number } | null>(null);
  let book: HTMLElement;

  const left = $derived(leftOf(leaf?.way === -1 ? leaf.under : spread));
  const right = $derived(rightOf(leaf?.way === 1 ? leaf.under : spread));

  /** Above the card, or below it when there is no room. */
  function placeOf(medal: Medal, card: HTMLElement): { story: string; x: number; y: number } {
    const [at, whole] = [card.getBoundingClientRect(), book.getBoundingClientRect()];
    return { story: medal.story, x: Math.min(Math.max(at.x - whole.x + at.width / 2, 140), whole.width - 140), y: at.y - whole.y };
  }

  function turn(way: 1 | -1): void {
    told = null;
    const next = spread + way;
    if (leaf || busy || next < 0 || next >= spreads) return;
    if (prefersReducedMotion.current) {
      spread = next;
      return;
    }
    leaf = way === 1 ? { way, front: rightOf(spread), back: leftOf(next), under: next } : { way, front: rightOf(next), back: leftOf(spread), under: next };
    setTimeout(() => {
      spread = next;
      leaf = null;
    }, TURN_MS);
  }

  function onkeydown(e: KeyboardEvent): void {
    if (e.key === 'ArrowLeft') turn(-1);
    if (e.key === 'ArrowRight') turn(1);
  }

  let wheeledAt = 0;
  function onwheel(e: WheelEvent): void {
    const at = performance.now();
    if (at - wheeledAt > 220) turn((e.deltaY || e.deltaX) > 0 ? 1 : -1);
    wheeledAt = at;
  }

  // A finger turns the page.
  let swiped = 0;
  const onpointerdown = (e: PointerEvent): void => void (swiped = e.pointerType === 'touch' ? e.clientX : 0);
  function onpointermove(e: PointerEvent): void {
    if (!swiped || Math.abs(e.clientX - swiped) < 44) return;
    turn(e.clientX < swiped ? 1 : -1);
    swiped = 0;
  }

  let hushing = 0;
  function tell(medal: Medal, card: HTMLElement | null): void {
    clearTimeout(hushing);
    if (card) told = leaf ? null : placeOf(medal, card);
    else hushing = window.setTimeout(() => (told = null), LINGER_MS * 1.6);
  }

  /** The new card comes out of its pocket, turns over in the light and drops back in. */
  async function reveal(m: Medal, card: HTMLElement): Promise<void> {
    if (prefersReducedMotion.current) return;
    const [from, whole] = [card.getBoundingClientRect(), book.getBoundingClientRect()];
    const x = whole.x + whole.width / 2 - (from.x + from.width / 2);
    const y = whole.y + whole.height / 2 - (from.y + from.height / 2);
    const grand = m.tier >= 5;
    const size = grand ? 1.95 : 1.6;
    card.classList.add('shown');
    try {
      await card.animate(
        [
          { transform: 'none' },
          { transform: `translate(${x}px, ${y}px) scale(${size}) rotateY(${grand ? 720 : 360}deg)`, easing: 'ease-out' },
        ],
        { duration: grand ? 1050 : 720, easing: 'cubic-bezier(0.3, 0, 0.2, 1)', fill: 'forwards' },
      ).finished;
      for (let i = 0; i < (grand ? 3 : 1); i++) setTimeout(() => sparks(card.getBoundingClientRect(), SHINE[m.tier], grand ? 34 : 20), i * 170);
      await new Promise((done) => setTimeout(done, grand ? 1500 : 750));
      await card.animate(
        [{ transform: `translate(${x}px, ${y}px) scale(${size})` }, { transform: 'scale(0.94)', offset: 0.86, easing: 'ease-out' }, { transform: 'none' }],
        { duration: 440, easing: 'cubic-bezier(0.6, 0, 0.8, 0.6)' },
      ).finished;
    } finally {
      card.getAnimations().forEach((a) => a.cancel());
      card.classList.remove('shown');
    }
  }
</script>

<svelte:window {onkeydown} />

{#snippet page(index: number)}
  <div class="pockets">
    {#each pages[index] ?? [] as medal (medal.key)}
      <MedalCard
        {medal}
        worn={worn === medal.key}
        {busy}
        buy={(card) => void buy(medal, card, () => reveal(medal, card))}
        wear={() => wear(worn === medal.key ? '' : medal.key)}
        tell={(card) => tell(medal, card)}
      />
    {/each}
    {#each { length: POCKETS - (pages[index]?.length ?? 0) }}<i class="blank"></i>{/each}
  </div>
{/snippet}

<Dialog label="Medals" width={sides === 1 ? 'max-content' : 'min(1080px, calc(100vw - 48px))'} bare {onclose}>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="book limelight" bind:this={book} {onwheel} {onpointerdown} {onpointermove} style:--turn="{TURN_MS}ms">
    {#if sides === 2}<div class="page left">{@render page(left)}</div>{/if}
    <div class="page right">{@render page(right)}</div>
    {#if leaf}
      <div class={['leaf', leaf.way === 1 ? 'forward' : 'backward']}>
        <div class="page right">{@render page(leaf.front)}</div>
        <div class="page left back">{#if sides === 2}{@render page(leaf.back)}{/if}</div>
      </div>
    {/if}
    {#if sides === 2}<i class="spine"></i>{/if}
    {#if told && !busy}<p class="told" style:left="{told.x}px" style:top="{told.y}px" role="tooltip">{told.story}</p>{/if}
  </div>
  {#if spread > 0}<span class="turn previous"><IconButton icon="left" label="Previous page" onclick={() => turn(-1)} /></span>{/if}
  {#if spread < spreads - 1}<span class="turn next"><IconButton icon="right" label="Next page" onclick={() => turn(1)} /></span>{/if}
</Dialog>

<style>
  /* Its own thing whatever the theme: bottle-green leather around pages of dark plum paper. */
  .book {
    position: relative;
    display: grid;
    grid-template-columns: 1fr 1fr;
    height: min(660px, calc(100vh - 56px));
    padding: 13px 15px 16px;
    border-radius: 12px;
    background:
      radial-gradient(circle at 13px 13px, #d9a648 0 9px, #0000 9.6px), radial-gradient(circle at calc(100% - 13px) 13px, #d9a648 0 9px, #0000 9.6px),
      radial-gradient(circle at 13px calc(100% - 13px), #b98634 0 9px, #0000 9.6px), radial-gradient(circle at calc(100% - 13px) calc(100% - 13px), #b98634 0 9px, #0000 9.6px),
      linear-gradient(#2f5f50, #234a40);
    box-shadow: 0 30px 70px #000000a6, inset 0 1px 0 #6fa28d73, inset 0 0 0 5px #1f41384d;
    perspective: 2200px;
  }

  .page {
    position: relative;
    min-width: 0;
    padding: 18px;
    background: #382a40;
  }

  .left {
    border-radius: 6px 0 0 6px;
    background: linear-gradient(90deg, #3b2d44, #382a40 76%, #221828);
    box-shadow: -2px 1px 0 #2a1f31, -4px 2px 0 #46364f;
  }

  .right {
    border-radius: 0 6px 6px 0;
    background: linear-gradient(270deg, #3b2d44, #382a40 76%, #221828);
    box-shadow: 2px 1px 0 #2a1f31, 4px 2px 0 #46364f;
  }

  .pockets {
    display: grid;
    grid-template: repeat(2, minmax(0, 1fr)) / repeat(3, minmax(0, 1fr));
    gap: 13px;
    height: 100%;
  }

  .blank {
    border-radius: 8px;
    background: #2a1e31;
    box-shadow: inset 0 2px 7px #100a14b3, 0 1px 0 #ffffff14;
  }

  .leaf {
    position: absolute;
    top: 13px;
    bottom: 16px;
    left: 50%;
    width: calc(50% - 15px);
    transform-origin: 0 50%;
    transform-style: preserve-3d;
    pointer-events: none;
    z-index: 2;
  }

  .leaf .page {
    position: absolute;
    inset: 0;
    backface-visibility: hidden;
  }

  .leaf .back {
    transform: rotateY(180deg);
  }

  .forward {
    animation: turn var(--turn) cubic-bezier(0.4, 0.1, 0.3, 1) both;
  }

  .backward {
    animation: turn var(--turn) cubic-bezier(0.4, 0.1, 0.3, 1) reverse both;
  }

  .spine {
    position: absolute;
    top: 13px;
    bottom: 16px;
    left: 50%;
    width: 2px;
    margin-left: -1px;
    background: #150e1a;
    pointer-events: none;
  }

  /* The moment that a medal stands for. */
  .told {
    position: absolute;
    z-index: 4;
    width: max-content;
    max-width: 268px;
    margin: 0;
    padding: 9px 13px 10px;
    border-radius: 7px;
    background: #f3e6cf;
    box-shadow: 0 8px 22px #0b060eb3;
    color: #33243b;
    font-size: 13.5px;
    font-weight: 500;
    line-height: 1.4;
    text-wrap: balance;
    pointer-events: none;
    transform: translate(-50%, -34%);
    animation: tell 170ms cubic-bezier(0.2, 0.9, 0.3, 1.2);
  }

  .turn {
    position: absolute;
    top: 50%;
    margin-top: -20px;
    padding: 6px 0;
    border-radius: var(--radius-m);
    background: var(--plate);
    box-shadow: var(--shadow-lifted);
    z-index: 3;
  }

  .previous {
    left: -10px;
  }

  .next {
    right: -10px;
  }

  @keyframes tell {
    from { opacity: 0; transform: translate(-50%, -20%); }
  }

  @keyframes turn {
    to { transform: rotateY(-180deg); }
  }

  @media (max-width: 640px) {
    .book {
      grid-template: minmax(0, 1fr) / minmax(0, 1fr);
      width: calc(100vw - 28px);
      height: min(690px, calc(100dvh - var(--cover-top) - var(--cover-bottom) - 28px));
      touch-action: none;
    }

    .page {
      padding: 14px;
    }

    .pockets {
      grid-template: repeat(3, minmax(0, 1fr)) / repeat(2, minmax(0, 1fr));
    }

    .leaf {
      left: 15px;
      width: calc(100% - 30px);
    }

    .turn {
      display: none;
    }
  }
</style>
