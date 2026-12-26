<script lang="ts">
  import Lights from '../screens/Lights.svelte';
  import PixelNumber from '../../ui/PixelNumber.svelte';
  import { ABILITIES, CLASSES, type AbilitySlot } from '../data/abilities.ts';
  import { RARITY_TONES } from '../data/describe.ts';
  import { ABILITY_GLYPHS } from '../data/glyphs.ts';
  import { ITEMS, RARITIES, topOf, type Slot } from '../data/items.ts';
  import { keyName } from '../data/keys.ts';
  import { ORB_KINDS, canBrew, has, needed, orbFor, pointsLeft, type Hero } from '../rules/hero.ts';
  import Preview from './Preview.svelte';
  import Roster from './Roster.svelte';
  import { settings } from '../settings.svelte.js';
  import { LEVELS } from '../tuning.ts';
  import { CONSUMABLES } from '../data/goods.ts';
  import Belt from './Belt.svelte';
  import Gear from './Gear.svelte';
  import GoodIcon from './GoodIcon.svelte';
  import Glyph from './Glyph.svelte';
  import ItemIcon from './ItemIcon.svelte';
  import Options from './Options.svelte';
  import OrbIcon from './OrbIcon.svelte';
  import RarityLights from './Rarity.svelte';
  import Splat from './Splat.svelte';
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
  const GEAR: [slot: Slot, name: string][] = [['sword', 'Weapon'], ['armor', 'Armor'], ['ring', 'Accessory']];
  const abilities = $derived(Object.entries(CLASSES[hero.class].abilities) as [AbilitySlot, keyof typeof ABILITIES][]);
  const next = $derived(needed(hero.level));
  const points = $derived(pointsLeft(hero));
  /** What hangs at the belt, as long as there is any of it. */
  const belt = $derived(hero.belt && has(hero, hero.belt) ? hero.belt : null);
  const brews = Object.keys(CONSUMABLES) as (keyof typeof CONSUMABLES)[];
  /** Whether an orb is waiting for this item. */
  const better = (slot: Slot): boolean => {
    const orb = orbFor(hero, hero.worn[slot]);
    return !!orb && hero.orbs[orb] > 0;
  };

  function focus(node: HTMLButtonElement): void {
    node.focus({ focusVisible: false } as FocusOptions);
  }
</script>

{#snippet flask()}<svg class="flask" viewBox="0 0 12 16"><path d="M4.4 1h3.2M5 1v4.2L2.2 10a3.4 3.4 0 0 0 3 5h1.6a3.4 3.4 0 0 0 3-5L7 5.2V1" /></svg>{/snippet}

<div class="menu">
  <Preview who={hero.class} />
  <aside>
    <div class="level">
      <PixelNumber value={hero.level} tone="var(--text)" size={6} />
      <span>{hero.level < LEVELS.most ? `${hero.xp.toLocaleString('en')} / ${next.toLocaleString('en')} XP` : 'Highest level'}</span>
      <Lights label="XP" value={hero.level < LEVELS.most ? hero.xp : 1} most={hero.level < LEVELS.most ? next : 1} tone="var(--ember)" count={22} />
    </div>

    <Roster {hero} {running} {onchange} />

    <div class="slots">
      {#each GEAR as [slot, name] (slot)}
        {const item = $derived(hero.worn[slot])}
        {const rarity = $derived(hero.items[item] ?? 0)}
        <button type="button" class={['well', { on: page === slot, better: better(slot) }]} style:--tone={RARITY_TONES[rarity]} title="{name}: {ITEMS[item].name}, {RARITIES[rarity].toLowerCase()}" aria-pressed={page === slot} onclick={() => (page = page === slot ? 'tree' : slot)}>
          <span class="held"><Splat style={ITEMS[item].style} size={64} /><ItemIcon {item} size={34} /></span>
          <RarityLights from={ITEMS[item].from} to={topOf(ITEMS[item])} {rarity} />
        </button>
      {/each}
      {#if brews.length}
        <button type="button" class={['well belt', { on: page === 'belt', better: !belt && brews.some((id) => canBrew(hero, id)) }]} style:--tone="var(--ember)" title="Belt{belt ? `: ${CONSUMABLES[belt].name}` : ''}" aria-pressed={page === 'belt'} onclick={() => (page = page === 'belt' ? 'tree' : 'belt')}>
          {#if belt}<GoodIcon what={belt} size={34} /><b>{has(hero, belt)}</b>{:else}{@render flask()}{/if}
        </button>
      {:else}
        <span class="well empty" title="Nothing to brew yet">{@render flask()}</span>
      {/if}
    </div>

    <div class="pages">
      <button type="button" class={['tree', { on: page === 'tree', some: points }]} aria-pressed={page === 'tree'} onclick={() => (page = 'tree')}>
        <svg viewBox="0 0 16 16"><path d="M6.3 3.5a1.7 1.7 0 1 0 3.4 0 1.7 1.7 0 1 0-3.4 0M8 5.2V8M8 8l-3.6 2.6M8 8l3.6 2.6M1.6 12a1.7 1.7 0 1 0 3.4 0 1.7 1.7 0 1 0-3.4 0M11 12a1.7 1.7 0 1 0 3.4 0 1.7 1.7 0 1 0-3.4 0" /></svg>
        Skill tree
        {#if points}<b>{points}</b>{/if}
      </button>
      <button type="button" class={['tree', { on: page === 'options' }]} title="Options" aria-pressed={page === 'options'} onclick={() => (page = 'options')}>
        <svg viewBox="0 0 16 16"><path d="M2 4.6h5.4M11.4 4.6H14M2 11.4h2.6M8.6 11.4H14M7.4 4.6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M4.6 11.4a2 2 0 1 0 4 0 2 2 0 1 0-4 0" /></svg>
        <span>Options</span>
      </button>
    </div>

    <ul class="abilities">
      {#each abilities as [slot, id] (slot)}
        {const open = $derived(hero.level >= CLASSES[hero.class].levels[slot])}
        <li><button type="button" class={{ open }} data-lesson={id} aria-label="{ABILITIES[id].name}. {ABILITIES[id].text}">
          <span class="round"><Glyph glyph={ABILITY_GLYPHS[id]} size={19} /></span>
          {ABILITIES[id].name}
          <em>{open ? keyName(settings.keys[slot]) : `Level ${CLASSES[hero.class].levels[slot]}`}</em>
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
    grid-template-columns: 268px minmax(0, 1fr);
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
    gap: 14px;
    min-height: 0;
    padding: 24px 6px 22px 18px;
    overflow: auto;
    scrollbar-width: none;
  }

  main {
    display: flex;
    min-width: 0;
    min-height: 0;
    padding: 24px 66px 20px 34px;
  }

  .level {
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: end;
    gap: 15px 18px;
  }

  .level :global(.lights) {
    grid-column: 1 / -1;
  }

  .level span {
    padding-bottom: 1px;
    color: var(--text-soft);
    font-variant-numeric: tabular-nums;
  }

  .slots {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
  }

  .slots .well {
    position: relative;
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 5px;
    height: 68px;
    transition: border-color var(--quick);
  }

  button.well:hover {
    border-color: color-mix(in srgb, var(--tone) 45%, var(--edge));
  }

  button.well.on {
    border-color: var(--tone);
  }

  /* An orb would fit. */
  .better::after {
    content: '';
    position: absolute;
    top: 6px;
    right: 6px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--ember);
    box-shadow: 0 0 6px var(--ember);
  }

  aside svg {
    width: 17px;
    height: 17px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .slots :global(svg) {
    position: relative;
    width: 34px;
    height: 34px;
  }

  .held {
    position: relative;
    display: grid;
    place-items: center;
    width: 48px;
    height: 48px;
    margin-block: -2px -6px;
  }

  .empty {
    color: var(--led-off);
  }

  .belt {
    color: var(--text-faint);
  }

  .belt b {
    position: absolute;
    right: 7px;
    bottom: 4px;
    font-size: 13px;
    font-weight: 700;
    color: var(--text);
  }

  .slots .flask {
    width: 24px;
    height: 24px;
    stroke-width: 1;
  }

  .pages {
    display: grid;
    gap: 2px;
  }

  .tree {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 9px 12px;
    border: 1px solid transparent;
    border-radius: var(--radius-s);
    font-weight: 500;
    color: var(--text-soft);
    text-align: left;
    transition: background var(--quick), color var(--quick);
  }

  .tree:hover,
  .tree.on {
    background: var(--tint);
    color: var(--text);
  }

  .tree b {
    margin-left: auto;
    min-width: 22px;
    padding: 0 6px;
    border-radius: 11px;
    background: var(--ember);
    color: var(--edge);
    font-weight: 700;
    line-height: 22px;
    text-align: center;
  }

  ul {
    display: grid;
    gap: 7px;
    margin: 0;
    padding: 0 12px 0 5px;
    list-style: none;
  }

  li button {
    width: 100%;
    cursor: help;
    display: flex;
    align-items: center;
    gap: 11px;
    color: var(--text-faint);
    font-weight: 500;
  }

  .round {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: var(--well);
    box-shadow: inset 0 1px 3px var(--recess), 0 0 0 1px var(--edge), 0 1px 0 1px var(--bevel);
    color: var(--groove);
  }

  li button:hover,
  .open,
  .open .round {
    color: var(--text);
  }

  .abilities :global(svg) {
    width: 19px;
    height: 19px;
    stroke: none;
  }

  em {
    margin-left: auto;
    font-style: normal;
    font-weight: 400;
    color: var(--text-faint);
  }

  .orbs {
    display: flex;
    gap: 17px;
    padding: 2px 0 0 8px;
  }

  .orbs span {
    display: flex;
    align-items: center;
    gap: 7px;
    font-weight: 500;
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

  @media (max-width: 1000px) {
    .menu {
      grid-template-columns: 252px minmax(0, 1fr);
    }

    main {
      padding: 42px 18px 14px 22px;
    }

    .orbs {
      gap: 0;
      justify-content: space-between;
      padding-inline: 4px;
    }

    .orbs span {
      gap: 5px;
    }
  }

  @media (max-height: 640px) {
    aside {
      gap: 9px;
      padding-block: 14px 12px;
    }

    .slots .well {
      height: 60px;
    }

    .tree {
      padding-block: 6px;
    }

    ul {
      gap: 2px;
    }

    .round {
      width: 28px;
      height: 28px;
    }

    .main {
      height: 36px;
    }
  }

  /* Low and wide, like half of a screen: two columns instead of one. */
  @media (max-height: 520px) and (min-width: 1001px) {
    .menu {
      grid-template-columns: 494px minmax(0, 1fr);
    }

    main {
      padding: 12px 62px 12px 30px;
    }

    aside {
      display: grid;
      grid-template: auto auto auto auto 1fr / 232px minmax(0, 1fr);
      gap: 7px 22px;
    }

    .pages {
      grid-template-columns: minmax(0, 1fr) auto;
    }

    .pages span {
      display: none;
    }

    .abilities {
      grid-area: 1 / 2 / 5 / 3;
      align-content: start;
    }

    .orbs {
      align-self: start;
    }

    .go {
      grid-area: 5 / 2;
      align-self: end;
    }
  }
</style>
