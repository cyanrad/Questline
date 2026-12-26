<script lang="ts" module>
  import type { AbilityId, AbilitySlot } from '../data/abilities.ts';
  import type { ItemId } from '../data/items.ts';
  import type { Made } from '../data/made.ts';
  import type { Orb } from '../rules/hero.ts';

  /** What the lights show. Whole numbers are enough for them, and spare the page most of the work. */
  export interface Shown {
    health: number;
    most: number;
    stamina: number;
    mostStamina: number;
    resolve: number;
    flasks: number;
    allFlasks: number;
    level: number;
    /** How far each ability is, from 0 to 1 in twelfths, or null for the ones that aren't there yet. */
    abilities: Record<Exclude<AbilitySlot, 'slash'>, number | null>;
    /** How many hooks there are to throw. */
    hooks: number;
    /** What hangs at the belt, and how many of them. */
    belt: { what: Made; left: number } | null;
    /** Who it is all about, once he has stood up. */
    boss: { name: string; health: number; most: number } | null;
  }
  export type Notice = { id: number } & ({ type: 'level'; level: number; ability: [AbilitySlot, AbilityId] | null } | { type: 'item'; item: ItemId } | { type: 'orb'; orb: Orb } | { type: 'good'; good: Made });
</script>

<script lang="ts">
  import PixelNumber from '../../ui/PixelNumber.svelte';
  import { ABILITIES, type ClassData } from '../data/abilities.ts';
  import { ITEMS, RARITIES } from '../data/items.ts';
  import { keyName } from '../data/keys.ts';
  import { RARITY_TONES } from '../data/describe.ts';
  import { RESOURCES } from '../data/goods.ts';
  import AbilityIcon from '../menu/AbilityIcon.svelte';
  import GoodIcon from '../menu/GoodIcon.svelte';
  import ItemIcon from '../menu/ItemIcon.svelte';
  import OrbIcon from '../menu/OrbIcon.svelte';
  import { SLOT_ORDER } from '../rules/abilities.ts';
  import { settings } from '../settings.svelte.js';
  import { RESOLVE } from '../tuning.ts';
  import Level from './Level.svelte';
  import Lights from './Lights.svelte';

  let { shown, of, notice, xp }: { shown: Shown; /** Who is playing. */ of: ClassData; notice: Notice | null; /** How much of the level is there. */ xp: number } = $props();

  /** The button of a mouse that is meant. Its name would be wider than the picture above it. */
  const BUTTONS: Record<string, string> = { Mouse0: 'M5.300 1.700V7H1.700V6A4.300 4.300 0 0 1 5.300 1.700Z', Mouse1: 'M5 3.200h2v3.600H5Z', Mouse2: 'M6.700 1.700V7h3.600V6A4.300 4.300 0 0 0 6.700 1.700Z' };
  const abilities = $derived(SLOT_ORDER.filter((slot) => shown.abilities[slot] !== null).sort((a, b) => of.levels[a] - of.levels[b]));
</script>

<div class="bars">
  <div class="mine">
    <div class="level"><Level level={shown.level} part={xp} /></div>
    <div class="rows">
      <Lights label="Health" value={shown.health} most={shown.most} tone="#f0454b" size={9} />
      <Lights label="Stamina" value={shown.stamina} most={shown.mostStamina} tone="#4ade80" size={9} />
      {#if shown.level >= of.levels.special}<Lights label="Resolve" value={shown.resolve} most={RESOLVE.most} tone="#ffb04a" size={9} />{/if}
    </div>
    <div class="flasks" role="img" aria-label="{shown.flasks} flasks">
      {#each { length: shown.allFlasks }, i}
        <svg viewBox="0 0 12 16" class={{ empty: i >= shown.flasks }}><path d="M4.4 1h3.2M5 1v4.2L2.2 10a3.4 3.4 0 0 0 3 5h1.6a3.4 3.4 0 0 0 3-5L7 5.2V1" /><path class="drink" d="M3 10.2h6a2.4 2.4 0 0 1-2.2 3.6H5.2A2.4 2.4 0 0 1 3 10.2" /></svg>
      {/each}
      {#if shown.belt}
        <span class={['belt', { gone: !shown.belt.left }]}><GoodIcon what={shown.belt.what} size={24} dim={!shown.belt.left} />{shown.belt.left}<kbd>{keyName(settings.keys.use)}</kbd></span>
      {/if}
    </div>
  </div>
  {#if shown.boss}
    <div class="boss">
      <span>{shown.boss.name}</span>
      <Lights label={shown.boss.name} value={shown.boss.health} most={shown.boss.most} tone="#ff9a3c" size={8} />
    </div>
  {/if}
  {#key notice?.id}
    {#if notice}
      <div class="notice" role="status">
        {#if notice.type === 'level'}
          <strong>Level</strong>
          <PixelNumber value={notice.level} tone="#ffd9a8" size={5} still />
          {#if notice.ability}
            <AbilityIcon id={notice.ability[1]} size={46} />
            <p><strong>{ABILITIES[notice.ability[1]].name}</strong><span>{keyName(settings.keys[notice.ability[0]])}</span></p>
          {/if}
        {:else if notice.type === 'item'}
          <ItemIcon item={notice.item} size={44} />
          <p><strong>{ITEMS[notice.item].name}</strong><span>{ITEMS[notice.item].feat}</span></p>
        {:else if notice.type === 'good'}
          <GoodIcon what={notice.good} size={30} />
          <p><strong>{RESOURCES[notice.good]?.name}</strong></p>
        {:else}
          <OrbIcon orb={notice.orb} size={24} />
          <p><strong style:color={RARITY_TONES[notice.orb]}>{RARITIES[notice.orb]} orb</strong></p>
        {/if}
      </div>
    {/if}
  {/key}
</div>
{#if abilities.length}
  <div class="abilities">
    {#each abilities as slot (slot)}
      {const id = $derived(of.abilities[slot])}
      {const part = $derived(shown.abilities[slot]!)}
      <div class={{ ready: part >= 1 }} role="img" aria-label="{ABILITIES[id].name}{part >= 1 ? ', ready' : ''}">
        <span><AbilityIcon {id} size={50} ready={part} />{#if slot === 'ranged' && shown.hooks > 1}<b>{shown.hooks}</b>{/if}</span>
        {const code = $derived(settings.keys[slot])}
        {#if code in BUTTONS}
          <svg class="mouse" viewBox="0 0 12 16" aria-label={keyName(code)}><rect x="1" y="1" width="10" height="14" rx="5" /><path d={BUTTONS[code]} /></svg>
        {:else}<kbd>{keyName(code)}</kbd>{/if}
      </div>
    {/each}
  </div>
{/if}

<style>
  .bars {
    isolation: isolate;
    position: absolute;
    top: 18px;
    left: 0;
    right: 0;
    display: grid;
    justify-items: center;
    justify-content: center;
    gap: 7px;
    pointer-events: none;
  }

  /* So that nothing that burns behind them makes them hard to read. */
  .bars::before {
    content: '';
    position: absolute;
    z-index: -1;
    top: -60px;
    height: 150px;
    left: 0;
    right: 0;
    background: radial-gradient(closest-side, #060607f2, #060607a6 55%, transparent);
    width: 760px;
    margin: auto;
  }

  .mine {
    position: relative;
  }

  .rows {
    display: grid;
    gap: 7px;
  }

  .level,
  .flasks {
    position: absolute;
    top: 50%;
    translate: 0 -50%;
    display: flex;
    align-items: center;
  }

  .level {
    right: calc(100% + 14px);
  }

  .flasks {
    left: calc(100% + 14px);
    gap: 5px;
  }

  .flasks svg {
    width: 13px;
    height: 17px;
    fill: none;
    stroke: #a1a1aa;
    stroke-width: 1.1;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .belt {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-left: 11px;
    font-size: 13px;
    font-weight: 700;
    color: #f4f4f5;
  }

  .belt.gone {
    color: #6b6b76;
  }

  .belt kbd {
    font-size: 11px;
  }

  .drink {
    fill: #ff7a45;
    stroke: none;
    filter: drop-shadow(0 0 3px #ff7a4599);
    transition: opacity 300ms;
  }

  .empty {
    opacity: 0.4;
  }

  .empty .drink {
    opacity: 0;
  }

  /* It burns in from the middle. */
  .boss {
    display: grid;
    justify-items: center;
    gap: 6px;
    margin-top: 10px;
    animation: burn 1.1s ease-out;
  }

  .boss span {
    font-size: 13px;
    font-weight: 600;
    color: #ffd9a8;
  }

  @keyframes burn {
    from { opacity: 0; clip-path: inset(-10px 50%); filter: brightness(3); }
    to { clip-path: inset(-10px -10px); }
  }

  .notice {
    display: flex;
    align-items: center;
    gap: 16px;
    margin-top: 16px;
    padding: 10px 26px;
    background: radial-gradient(closest-side, #060607e6, #06060799 60%, transparent);
    animation: burn 500ms ease-out, leave 400ms ease-in 2700ms forwards;
  }

  .notice p {
    display: grid;
    margin: 0;
    font-size: 13px;
    line-height: 1.35;
    color: #a1a1aa;
  }

  strong {
    font-size: 17px;
    font-weight: 600;
    color: #f4f4f5;
  }

  @keyframes leave {
    to { opacity: 0; }
  }

  .abilities {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 14px;
    display: flex;
    justify-content: center;
    gap: 12px;
    pointer-events: none;
  }

  .abilities div {
    display: grid;
    grid-template: auto 20px / 50px;
    place-items: center;
    gap: 5px;
    white-space: nowrap;
  }

  .mouse {
    width: 13px;
    fill: #f4f4f5;
    opacity: 0.55;
    filter: drop-shadow(0 0 2px #000) drop-shadow(0 0 2px #000);
  }

  .mouse rect {
    fill: #0606078c;
    stroke: #a1a1aa;
    stroke-width: 1.2;
  }

  .ready .mouse {
    opacity: 1;
  }

  .abilities span {
    position: relative;
    border-radius: 12px;
    box-shadow: 0 2px 7px #000a;
  }

  /* It is there again. */
  .ready span {
    animation: ready 320ms ease-out;
  }

  @keyframes ready {
    from { filter: brightness(1.9); scale: 1.12; }
  }

  .abilities kbd {
    font-size: 11px;
    opacity: 0.6;
  }

  .ready kbd {
    opacity: 1;
  }

  .abilities b {
    position: absolute;
    right: -5px;
    bottom: -5px;
    display: grid;
    place-items: center;
    width: 19px;
    height: 19px;
    font-size: 12px;
    font-weight: 700;
    color: #18181b;
    background: #f4f4f5;
    border-radius: 50%;
    box-shadow: 0 1px 3px #000a;
  }
</style>
