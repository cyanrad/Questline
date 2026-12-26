<script lang="ts">
  import { game, messageOf, UnlockKind } from '../../game.svelte.js';
  import Currency from '../../ui/Currency.svelte';
  import { CLASS_IDS, CLASSES, type ClassId } from '../data/abilities.ts';
  import { DIVISIONS } from '../data/divisions.ts';
  import { TREES } from '../data/nodes.ts';
  import { prefersReducedMotion } from 'svelte/motion';
  import { STARTS } from '../data/items.ts';
  import { turnInto, type Hero } from '../rules/hero.ts';
  import { available, canBuy, rememberClasses } from '../save/classes.svelte.js';
  import { progress } from '../save/progress.svelte.js';
  import Cell from './Cell.svelte';
  import Emblem from './Emblem.svelte';

  let { hero, running, onchange }: { hero: Hero; running: boolean; onchange: () => void } = $props();

  /** How much wider the cell is that is looked at. */
  const WIDER = 1.45;
  /** How far the walls between the cells lean. */
  const LEANS = 64;
  /** How long the chosen one gets to show it, and how long the bars take. */
  const [CHEER, RISE] = [620, 900];

  let dialog: HTMLDialogElement;
  let open = $state(false);
  let looked = $state<ClassId | null>(null);
  let chosen = $state<ClassId | null>(null);
  /** Those that were behind bars when this was opened. The bars go up as soon as one is unlocked. */
  let barred = $state.raw<ClassId[]>([]);
  let busy = $state(false);
  let error = $state('');
  let [width, height] = $state([0, 0]);

  const stacked = $derived(width < 700);
  const lit = $derived(looked ?? hero.class);
  /** The size of a cell while somebody looks at it. The picture never changes its size, only how much of it shows. */
  const most = $derived.by(() => {
    const part = WIDER / (CLASS_IDS.length - 1 + WIDER);
    return stacked ? { wide: width, high: Math.ceil(height * part), shown: width } : { wide: Math.ceil(width * part + LEANS), high: height, shown: width * part - LEANS };
  });
  const shares = $derived(CLASS_IDS.map((id) => `minmax(0, ${id === looked ? WIDER : 1}fr)`).join(' '));
  const price = (id: ClassId) => game.home?.classes?.[id]?.price;
  const wait = (ms: number) => new Promise((done) => setTimeout(done, prefersReducedMotion.current ? 0 : ms));
  const buildOf = (id: ClassId) => (id === hero.class ? hero : hero.others[id]);

  function show(): void {
    [looked, chosen, error] = [null, null, ''];
    barred = CLASS_IDS.filter((id) => !available(id));
    open = true;
    dialog.showModal();
  }

  async function select(id: ClassId): Promise<void> {
    if (busy || chosen || running || progress.running || !available(id)) return;
    if (hero.class !== id) {
      turnInto(hero, id);
      onchange();
    }
    chosen = id;
    await wait(CHEER);
    dialog.close();
  }

  async function buy(id: ClassId): Promise<void> {
    if (busy || running || !canBuy() || available(id) || !price(id)) return;
    busy = true;
    error = '';
    try {
      await game.unlock(UnlockKind.KindClass, id);
      rememberClasses();
      await wait(RISE);
    } catch (e) {
      error = messageOf(e);
      return;
    } finally {
      busy = false;
    }
    if (dialog.open && progress.hero === hero) await select(id);
  }

  /** Whoever comes by with the keyboard gets to see them as well. */
  const focused = (e: FocusEvent, id: ClassId): void => {
    if ((e.currentTarget as HTMLElement).matches(':focus-visible')) looked = id;
  };
</script>

<button class="current" type="button" aria-haspopup="dialog" aria-label="Change class, now {CLASSES[hero.class].name}" disabled={running} onclick={show}>
  <span><Emblem division={TREES[hero.class][0]} size={112} /></span>
  <strong>{CLASSES[hero.class].name}</strong>
  {#if !available(hero.class)}<small>Locked</small>{/if}
  {#if !running}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 5.5h10M9.5 2.5l3 3-3 3M13.5 10.500h-10M6.5 7.500l-3 3 3 3" /></svg>{/if}
</button>

<dialog bind:this={dialog} aria-label="Choose class" closedby="any" onclose={() => (open = false)}>
  {#if open}
    <div class={['cells', { stacked, several: CLASS_IDS.length > 2, many: CLASS_IDS.length > 3 }]} bind:clientWidth={width} bind:clientHeight={height} style:--leans="{stacked ? 0 : LEANS}px" style:grid-template={stacked ? `${shares} / 100%` : `100% / ${shares}`}>
      {#each CLASS_IDS as id (id)}
        {const locked = $derived(!available(id))}
        {const { name } = CLASSES[id]}
        <div class={['cell', { lit: id === lit, locked, worn: id === hero.class && !locked }]} role="presentation" onpointerenter={() => (looked = id)} onpointerleave={() => (looked = null)}>
          {#if width}<Cell {id} worn={buildOf(id)?.worn ?? STARTS[id]} performs={id === looked} cheers={id === chosen} {...most} />{/if}
          <i class="veil"></i>
          {#if barred.includes(id)}
            <svg class={['bars', { up: !locked }]} aria-hidden="true">
              <defs>
                <linearGradient id="iron"><stop stop-color="#101013" /><stop offset=".3" stop-color="#6d6e78" /><stop offset=".45" stop-color="#3c3d45" /><stop offset="1" stop-color="#0c0c0f" /></linearGradient>
                <linearGradient id="strap" x2="0" y2="1"><stop stop-color="#62636c" /><stop offset=".25" stop-color="#3a3b43" /><stop offset="1" stop-color="#0f0f12" /></linearGradient>
                <pattern id="lattice" width="74" height="236" patternUnits="userSpaceOnUse">
                  <rect x="30" width="14" height="236" fill="url(#iron)" />
                  <rect y="60" width="74" height="17" fill="url(#strap)" />
                  <circle cx="37" cy="68.5" r="4.5" fill="#8a8b95" /><circle cx="37" cy="69.5" r="4" fill="#4a4b54" />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill="url(#lattice)" />
            </svg>
          {/if}
          <i class="floor"></i>
          {#if !locked}
            <button class="pick" type="button" aria-label="{name}, level {buildOf(id)?.level ?? 0}" aria-pressed={id === hero.class} disabled={busy} onclick={() => void select(id)} onfocus={(e) => focused(e, id)} onblur={() => (looked = null)}></button>
          {/if}
          <div class="about">
            <h2>{name}</h2>
            {#if !locked}
              <p>Level {buildOf(id)?.level ?? 0}</p>
            {:else if !canBuy()}
              <p>Connect to unlock this class.</p>
            {:else if !price(id)}
              <p>Update the server to unlock this class.</p>
            {:else if game.balances.pearls < price(id)!}
              <p><Currency kind="pearl" size={15} />{game.balances.pearls} of {price(id)} pearls</p>
            {:else}
              <button class="buy" type="button" disabled={busy} onclick={() => void buy(id)} onfocus={(e) => focused(e, id)}><Currency kind="pearl" size={15} />Unlock for {price(id)} pearls</button>
            {/if}
            {#if error && locked}<p role="alert">{error}</p>{/if}
            <ul>
              {#each TREES[id].slice(1) as division (division)}
                <li style:--tone="var({DIVISIONS[division].tone})"><Emblem {division} size={58} /><span>{DIVISIONS[division].name}</span></li>
              {/each}
            </ul>
          </div>
        </div>
      {/each}
    </div>
    <button class="close" type="button" aria-label="Close" onclick={() => dialog.close()}><svg viewBox="0 0 16 16"><path d="M3.5 3.500l9 9M12.5 3.500l-9 9" /></svg></button>
  {/if}
</dialog>

<style>
  .current {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 58px;
    padding: 0 14px 0 78px;
    overflow: hidden;
    border-radius: var(--radius-m);
    background: var(--well);
    box-shadow: inset 0 1px 4px var(--recess), 0 1px 0 var(--bevel);
    text-align: left;
    transition: background var(--quick);
  }

  /* Larger than its place, like somebody who stands right behind a window. */
  .current span {
    position: absolute;
    left: -7px;
    top: 50%;
    translate: 0 -50%;
    transition: scale 260ms cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  .current span :global(img) {
    display: block;
  }

  .current strong {
    font-size: 16px;
    font-weight: 600;
  }

  .current small {
    color: var(--text-soft);
  }

  .current > svg {
    width: 17px;
    height: 17px;
    margin-left: auto;
    fill: none;
    stroke: var(--text-faint);
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition: stroke var(--quick);
  }

  .current:hover:enabled span {
    scale: 1.1;
  }

  .current:hover:enabled > svg {
    stroke: var(--text);
  }

  dialog {
    width: min(1120px, calc(100vw - 48px));
    height: min(640px, calc(100vh - 72px));
    max-width: none;
    max-height: none;
    padding: 0;
    overflow: hidden;
    border: 0;
    border-radius: var(--radius-l);
    background: #060607;
    color: #f4f4f5;
    box-shadow: 0 0 0 1px #ffffff1c, 0 30px 90px #000c;
  }

  dialog[open] {
    animation: arrive 220ms ease-out;
  }

  @keyframes arrive {
    from { opacity: 0; scale: 0.985; }
  }

  dialog::backdrop {
    background: var(--scrim);
  }

  .cells {
    display: grid;
    height: 100%;
    transition: grid-template 520ms cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  .cell {
    --from: calc(var(--leans) / 2 - 4px);
    position: relative;
    margin-inline: calc(var(--from) * -1);
    overflow: hidden;
    clip-path: polygon(var(--leans) 0, 100% 0, calc(100% - var(--leans)) 100%, 0 100%);
  }

  .cell:first-child {
    margin-left: 0;
    clip-path: polygon(0 0, 100% 0, calc(100% - var(--leans)) 100%, 0 100%);
  }

  .cell:last-child {
    margin-right: 0;
    clip-path: polygon(var(--leans) 0, 100% 0, 100% 100%, 0 100%);
  }

  .stacked .cell {
    margin: 0;
    clip-path: inset(0 0 3px);
  }

  /* The light goes out in the cells that nobody looks at, and never quite comes on in those that are locked. */
  .veil {
    position: absolute;
    inset: 0;
    background: #06060794;
    transition: background-color 420ms;
  }

  /* The words need a calm ground, also in front of the bars. */
  .floor {
    position: absolute;
    inset: 45% 0 0;
    background: linear-gradient(#06060700, #060607e6 68%);
  }

  .lit .veil {
    background-color: #0000;
  }

  .locked .veil {
    background-color: #060607c4;
  }

  .locked.lit .veil {
    background-color: #06060770;
  }

  .bars {
    position: absolute;
    inset: -8px 0 0;
    width: 100%;
    height: calc(100% + 8px);
    filter: drop-shadow(7px 10px 5px #000b);
  }

  .up {
    transform: translateY(-104%);
    transition: transform 900ms cubic-bezier(0.6, 0, 0.3, 1);
  }

  @starting-style {
    .up { transform: none; }
  }

  .pick {
    position: absolute;
    inset: 0;
    cursor: pointer;
  }

  .pick:focus-visible {
    outline: none;
  }

  .pick:focus-visible ~ .about h2 {
    text-decoration: underline;
    text-decoration-thickness: 2px;
    text-underline-offset: 8px;
  }

  .about {
    position: absolute;
    inset: auto 40px 30px 34px;
    pointer-events: none;
    text-shadow: 0 1px 8px #000;
  }

  .about h2 {
    margin: 0;
    font: 650 38px/1.05 var(--font-title);
    letter-spacing: -0.02em;
    white-space: nowrap;
    color: #c9c9d1;
    transition: color 420ms;
  }

  .lit .about h2 {
    color: #fff;
  }

  .about p {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 8px 0 0;
    font-size: 16px;
    color: #a1a1aa;
  }

  .worn .about p {
    color: var(--ember);
  }

  .buy {
    display: flex;
    align-items: center;
    gap: 9px;
    margin-top: 12px;
    height: 40px;
    padding: 0 18px;
    border-radius: var(--radius-m);
    background: #1c1a21;
    color: #e4d8f2;
    box-shadow: inset 0 0 0 1.5px #e4d8f2a6;
    font-weight: 600;
    text-shadow: none;
    pointer-events: auto;
    transition: background var(--quick), box-shadow var(--quick);
  }

  .buy:hover {
    background: #38333f;
    box-shadow: inset 0 0 0 1.5px #e4d8f2;
  }

  .buy:focus-visible {
    outline: 2px solid #fff;
    outline-offset: 3px;
  }

  ul {
    display: flex;
    gap: 6px 20px;
    margin: 16px 0 0 -7px;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: 5px;
    font-weight: 500;
    color: color-mix(in srgb, var(--tone) 72%, white);
  }

  /* Side by side there is only room for all of it in the one that is looked at. */
  .several:not(.stacked) .cell:not(.lit) li span {
    display: none;
  }

  .several:not(.stacked) .cell:not(.lit) ul {
    gap: 4px;
  }

  .about h2 {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .many:not(.stacked) .cell:not(.lit) h2 {
    font-size: 24px;
  }

  .close {
    position: absolute;
    top: 14px;
    right: 14px;
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: #060607a6;
    color: #a1a1aa;
  }

  .close:hover {
    color: #fff;
  }

  .close svg {
    width: 16px;
    height: 16px;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
  }

  @media (max-height: 640px) {
    .current { min-height: 46px; }
  }

  @media (max-width: 1000px), (max-height: 520px) {
    .about { inset: auto 24px 18px 22px; }
    .about h2 { font-size: 28px; }
    ul { gap: 2px 10px; margin-top: 8px; font-size: 14px; }
  }

  @media (prefers-reduced-motion: reduce) {
    .cells, .veil, .up, .current span, dialog[open] { transition: none; animation: none; }
  }
</style>
