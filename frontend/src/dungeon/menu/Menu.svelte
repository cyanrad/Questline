<script lang="ts">
  import { ABILITIES, CLASSES, type AbilitySlot } from '../data/abilities.ts';
  import AbilityIcon from './AbilityIcon.svelte';
  import { RARITIES, type Slot } from '../data/items.ts';
  import { TREES } from '../data/nodes.ts';
  import { ORB_KINDS, pointsLeft, type Hero } from '../rules/hero.ts';
  import Preview from './Preview.svelte';
  import Roster from './Roster.svelte';
  import { settings } from '../settings.svelte.js';
  import Belt from './Belt.svelte';
  import Emblem from './Emblem.svelte';
  import Figure from './Figure.svelte';
  import Gear from './Gear.svelte';
  import Options from './Options.svelte';
  import OrbIcon from './OrbIcon.svelte';
  import Press from './Press.svelte';
  import Tree from './Tree.svelte';

  let { hero, running, onchange, onresume, onleave, extras }: {
    hero: Hero;
    running: boolean;
    onchange: () => void;
    onresume: () => void;
    onleave: () => void;
    /** Options that only test builds have. */
    extras?: import('svelte').Snippet;
  } = $props();

  let page = $state<'tree' | 'options' | 'belt' | Slot>('tree');
  let roster: Roster;
  const abilities = $derived(Object.entries(CLASSES[hero.class].abilities) as [AbilitySlot, keyof typeof ABILITIES][]);
  const points = $derived(pointsLeft(hero));
  /** The helms of the ways to go. */
  const ways = $derived(TREES[hero.class].length > 1 ? TREES[hero.class].slice(1, 4) : TREES[hero.class]);

  function focus(node: HTMLButtonElement): void {
    node.focus({ focusVisible: false } as FocusOptions);
  }
</script>

<div class="menu">
  <Preview who={hero.class} />
  <aside>
    <Figure {hero} {running} {page} onpick={(to) => (page = page === to ? 'tree' : to)} onclass={() => roster.show()} />
    <Roster {hero} {running} {onchange} bind:this={roster} />

    <div class="pages">
      <button type="button" class="tree" aria-pressed={page === 'tree'} onclick={() => (page = 'tree')}>
        <span class="ways">{#each ways as division (division)}<Emblem {division} size={72} />{/each}</span>
        <strong>Skill tree</strong>
        {#if points}<em>{points} {points === 1 ? 'point' : 'points'}</em>{/if}
      </button>
      <button type="button" class="options" aria-label="Options" title="Options" aria-pressed={page === 'options'} onclick={() => (page = page === 'options' ? 'tree' : 'options')}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4.6h5.4M11.4 4.6H14M2 11.4h2.6M8.6 11.4H14M7.4 4.6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M4.6 11.4a2 2 0 1 0 4 0 2 2 0 1 0-4 0" /></svg>
      </button>
    </div>

    <ul class="abilities">
      {#each abilities as [slot, id] (slot)}
        {const level = $derived(CLASSES[hero.class].levels[slot])}
        {const open = $derived(hero.level >= level)}
        <li><button type="button" data-lesson={id} aria-label="{ABILITIES[id].name}{open ? '' : `, from level ${level}`}. {ABILITIES[id].text}">
          <span class="sign"><AbilityIcon {id} size={46} ready={open ? 1 : 0} /></span>
          {#if open}<Press code={settings.keys[slot]} />{:else}<small>Level {level}</small>{/if}
        </button></li>
      {/each}
    </ul>

    <div class="orbs">
      {#each ORB_KINDS as orb (orb)}
        <span class={{ none: !hero.orbs[orb] }} title="{RARITIES[orb]} orbs"><OrbIcon {orb} dim={!hero.orbs[orb]} />{hero.orbs[orb]}</span>
      {/each}
    </div>

    {#if running}
      <div class="go">
        <button type="button" class="main" onclick={onresume} {@attach focus}><svg viewBox="0 0 12 14" aria-hidden="true"><path d="M1 0 12 7 1 14Z" /></svg>Resume</button>
        <button type="button" class="other" onclick={onleave}>Leave dungeon</button>
      </div>
    {/if}
  </aside>

  <main>
    {#if page === 'tree'}
      {#key hero.class}<Tree {hero} locked={running} {onchange} />{/key}
    {:else if page === 'options'}
      <Options id={hero.class} extras={running ? undefined : extras} />
    {:else if page === 'belt'}
      <Belt {hero} locked={running} {onchange} />
    {:else}
      {#key page}<Gear {hero} slot={page} locked={running} {onchange} />{/key}
    {/if}
  </main>
</div>

<style>
  .menu {
    position: absolute;
    inset: 0;
    z-index: 2;
    display: grid;
    grid-template-columns: 308px minmax(0, 1fr);
    background: var(--bg);
    border-radius: inherit;
    animation: show 160ms ease;
  }

  @keyframes show {
    from { opacity: 0; }
  }

  aside {
    display: flex;
    flex-direction: column;
    gap: 17px;
    min-height: 0;
    padding: 20px 14px 22px 22px;
    overflow: hidden auto;
    scrollbar-width: none;
  }

  /* In the middle like the tree beside it, as long as there is nothing below. */
  aside > :global(.figure) {
    margin-top: auto;
  }

  .orbs {
    margin-bottom: auto;
  }

  main {
    display: flex;
    min-width: 0;
    min-height: 0;
    padding: 24px 66px 20px 26px;
  }

  .pages {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 58px;
    gap: 8px;
  }

  .tree,
  .options {
    position: relative;
    height: 58px;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: var(--radius-m);
    background: var(--plate);
    box-shadow: var(--shadow-plate), inset 0 1px 0 var(--bevel);
    color: var(--text-soft);
    transition: background var(--quick), color var(--quick), box-shadow var(--quick);
  }

  .tree {
    display: grid;
    align-content: center;
    justify-items: start;
    gap: 1px;
    padding: 0 14px;
    text-align: left;
  }

  .tree strong {
    font-size: 16px;
    font-weight: 600;
    color: var(--text);
  }

  .tree em {
    font-size: 13px;
    font-style: normal;
    font-weight: 500;
    color: var(--ember);
  }

  .tree strong,
  .tree em {
    position: relative;
    text-shadow: 0 0 6px var(--plate), 0 0 6px var(--plate);
  }

  /* Larger than their place, like the ink behind the tree itself. */
  .ways {
    position: absolute;
    top: 50%;
    right: 2px;
    display: flex;
    translate: 0 -50%;
    opacity: 0.6;
    transition: opacity 200ms, scale 260ms cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  .ways :global(img ~ img) {
    margin-left: -14px;
  }

  .tree:hover .ways,
  .tree[aria-pressed='true'] .ways {
    opacity: 1;
  }

  .tree:hover .ways {
    scale: 1.06;
  }

  .options {
    display: grid;
    place-items: center;
  }

  .options svg {
    width: 21px;
    height: 21px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linecap: round;
  }

  .options:hover {
    color: var(--text);
  }

  .pages [aria-pressed='true'] {
    color: var(--text);
    box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--text) 75%, transparent);
  }

  /* The same row as in the game. */
  ul {
    display: flex;
    justify-content: space-between;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li button {
    display: grid;
    grid-template: auto 18px / 46px;
    place-items: center;
    gap: 6px;
    cursor: help;
  }

  .sign {
    border-radius: 11px;
    box-shadow: 0 2px 6px #0008;
    transition: translate 200ms cubic-bezier(0.2, 0.9, 0.3, 1.3), filter var(--quick);
  }

  li button:hover .sign {
    translate: 0 -3px;
    filter: brightness(1.15);
  }

  small {
    font-size: 12px;
    white-space: nowrap;
    color: var(--text-faint);
  }

  .orbs {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    padding: 8px 0;
    border-radius: 20px;
    background: var(--well);
    box-shadow: inset 0 1px 4px var(--recess), 0 1px 0 var(--bevel);
  }

  .orbs span {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .none {
    color: var(--text-faint);
  }

  .go {
    display: grid;
    gap: 8px;
    margin-top: auto;
    /* Always in reach, even where the rest has to scroll. */
    position: sticky;
    bottom: 0;
    padding-block: 5px;
    z-index: 1;
    background: var(--bg);
  }

  .main,
  .other {
    height: 42px;
    border-radius: var(--radius-m);
    font-weight: 600;
    font-size: 15px;
    outline-offset: 2px;
    transition: background var(--quick), color var(--quick), box-shadow var(--quick);
  }

  .main {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    background: var(--ember);
    color: #18181b;
    box-shadow: inset 0 1px #fff4, inset 0 -2px #0003;
  }

  .main svg { width: 12px; height: 14px; fill: currentColor; stroke: none; }
  .main:hover { background: color-mix(in srgb, var(--ember) 84%, white); }
  .main:active { box-shadow: inset 0 2px 4px #0004; }
  .main:focus-visible { outline: 2px solid var(--text); }

  .other {
    height: 34px;
    color: var(--text-faint);
    font-size: 14px;
    font-weight: 500;
  }

  .other:hover {
    color: var(--danger);
  }

  @media (min-height: 900px) and (min-width: 1500px) {
    .menu {
      grid-template-columns: 370px minmax(0, 1fr);
    }

    aside {
      zoom: 1.2;
    }
  }

  @media (max-width: 1000px) {
    .menu {
      grid-template-columns: 292px minmax(0, 1fr);
    }

    aside {
      padding-inline: 14px 6px;
    }

    main {
      padding: 42px 18px 14px 18px;
    }
  }

  @media (max-height: 680px) {
    aside {
      gap: 10px;
      padding-block: 12px;
    }

    .tree,
    .options {
      height: 48px;
    }

    .orbs {
      padding-block: 6px;
    }

    .main {
      height: 36px;
    }

    .go {
      grid-template-columns: 1fr auto;
      gap: 14px;
      padding-block: 0;
    }

    .other {
      height: 36px;
    }
  }

  /* The smallest window in a run: a little smaller, so that nothing hides behind the way back. */
  @media (max-height: 610px) and (max-width: 1000px) {
    aside:has(.go) {
      gap: 9px;
      padding-block: 8px;
      zoom: 0.95;
    }
  }

  /* Low and wide, like half of a screen: two columns instead of one. */
  @media (max-height: 560px) and (min-width: 1001px) {
    .menu {
      grid-template-columns: 590px minmax(0, 1fr);
    }

    main {
      padding: 12px 62px 12px 24px;
    }

    aside {
      display: grid;
      grid-template: auto auto auto 1fr / 272px 272px;
      align-items: start;
      gap: 12px 18px;
    }

    aside > :global(.figure) {
      grid-area: 1 / 1 / 4 / 2;
    }

    aside > :global(.name) {
      grid-area: 4 / 1;
      margin-top: -8px;
    }

    .pages, .abilities, .orbs, .go {
      grid-column: 2;
    }
  }
</style>
