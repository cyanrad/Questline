<script lang="ts">
  import { inkBitmap, inkImage } from '../../bosses/image.js';
  import { ringPoints } from '../../lib/tree.js';
  import PixelNumber from '../../ui/PixelNumber.svelte';
  import { CLASSES } from '../data/abilities.ts';
  import { RARITY_TONES } from '../data/describe.ts';
  import { CONSUMABLES } from '../data/goods.ts';
  import { ITEMS, RARITIES, topOf, type Slot } from '../data/items.ts';
  import { STYLES } from '../data/styles.ts';
  import { canBrew, has, needed, orbFor, type Hero } from '../rules/hero.ts';
  import { available } from '../save/classes.svelte.js';
  import { LEVELS } from '../tuning.ts';
  import Cell from './Cell.svelte';
  import GoodIcon from './GoodIcon.svelte';
  import ItemIcon from './ItemIcon.svelte';
  import OrbIcon from './OrbIcon.svelte';

  /**
   * Whoever is played, as the largest socket of all: in the flesh in the middle, with what they have learned as a ring
   * of lights around them, and wired to what they carry.
   */
  let { hero, running, page, onpick, onclass }: {
    hero: Hero;
    running: boolean;
    page: string;
    onpick: (page: Slot | 'belt') => void;
    onclass: () => void;
  } = $props();

  const [WIDE, HIGH] = [272, 212];
  const [X, Y] = [136, 100];
  /** The hero's plate, its lights, and the hole in it. */
  const [PLATE, RING, HOLE] = [84, 75, 64];
  /** The same for what they carry. */
  const [SMALL, RIM, CORE] = [29, 24.7, 20.5];
  const PLACES: Record<Slot | 'belt', [number, number]> = { sword: [30, 32], armor: [242, 32], ring: [30, 172], belt: [242, 172] };
  const NAMES: Record<Slot, string> = { sword: 'Weapon', armor: 'Armor', ring: 'Accessory' };
  const GEAR: Slot[] = ['sword', 'armor', 'ring'];

  const next = $derived(needed(hero.level));
  const full = $derived(hero.level >= LEVELS.most);
  /** The lights leave out where the level is written. They begin on its left and end on its right. */
  const lights = ringPoints(48, RING, false).map((p, i) => ({ ...p, i: (i + 24) % 48 })).sort((a, b) => a.i - b.i).slice(5, 44);
  const lit = $derived((full ? 1 : hero.xp / next) * lights.length);
  /** One light for each rarity, along the lower rim. */
  const rim = (count: number): { x: number; y: number }[] => Array.from({ length: count }, (_, i) => {
    const a = Math.PI / 2 - (i - (count - 1) / 2) * 0.33;
    return { x: Math.cos(a) * RIM, y: Math.sin(a) * RIM };
  });

  const worn = $derived({ ...hero.worn });
  const brews = Object.keys(CONSUMABLES) as (keyof typeof CONSUMABLES)[];
  /** What hangs at the belt, as long as there is any of it. */
  const belt = $derived(hero.belt && has(hero, hero.belt) ? hero.belt : null);
  /** The orb that waits for an item, if there is one. */
  const waits = (slot: Slot) => {
    const orb = orbFor(hero, hero.worn[slot]);
    return orb && hero.orbs[orb] > 0 ? orb : null;
  };
  let box = $state<HTMLElement>();
</script>

{#snippet socket(on: boolean)}
  <svg class="socket" viewBox="-40 -40 80 80" aria-hidden="true">
    <circle class={['brackets', { on }]} r="34" />
    <circle class="plate" r={SMALL} />
    <circle class="bevel" r={SMALL - 1} />
    <circle class="core" r={CORE} />
  </svg>
{/snippet}

<div class="figure" bind:this={box} style:width="{WIDE}px" style:height="{HIGH}px">
  {#if box}
    {#each GEAR as slot (slot)}
      {const style = $derived(STYLES[ITEMS[hero.worn[slot]].style])}
      {#await inkBitmap(inkImage(style.ink, style.tone, true, box), 108) then src}<img class="splat" {src} alt="" style:left="{PLACES[slot][0]}px" style:top="{PLACES[slot][1]}px" draggable="false" />{/await}
    {/each}
  {/if}

  <svg class="wires" viewBox="0 0 {WIDE} {HIGH}" aria-hidden="true">
    {#each Object.entries(PLACES) as [slot, [x, y]] (slot)}
      {const tone = $derived(slot === 'belt' ? (belt ? 'var(--ember)' : null) : RARITY_TONES[hero.items[hero.worn[slot as Slot]] ?? 0])}
      <g class={{ live: tone }} style:--tone={tone}>
        <path class="lip" d="M{x} {y}L{X} {Y}" transform="translate(0 1.5)" /><path class="channel" d="M{x} {y}L{X} {Y}" /><path class="lights" d="M{x} {y}L{X} {Y}" />
      </g>
    {/each}
    <g transform="translate({X} {Y})">
      <circle class="plate" r={PLATE} />
      <circle class="bevel" r={PLATE - 1} />
      {#each lights as { x, y, i }, n (i)}<circle class="led" cx={x} cy={y} r="2.3" style:--part={Math.min(1, Math.max(0, lit - n))} />{/each}
    </g>
  </svg>

  <button class="who" type="button" aria-haspopup="dialog" aria-label="Change class, now {CLASSES[hero.class].name}, level {hero.level}" disabled={running} onclick={onclass}
    style:left="{X - HOLE}px" style:top="{Y - HOLE}px" style:width="{HOLE * 2}px" style:height="{HOLE * 2}px">
    {#key hero.class}<Cell id={hero.class} {worn} performs={false} cheers={false} wide={HOLE * 2} high={HOLE * 2} shown={HOLE * 2} close={78} fine={2} />{/key}
  </button>

  <div class="level" role="meter" aria-label="XP" aria-valuenow={hero.xp} aria-valuemin={0} aria-valuemax={next} style:left="{X}px" style:top="{Y + RING + 4}px">
    <PixelNumber value={hero.level} tone="var(--text)" size={4} />
  </div>

  {#each GEAR as slot (slot)}
    {const id = $derived(hero.worn[slot])}
    {const item = $derived(ITEMS[id])}
    {const rarity = $derived(hero.items[id] ?? 0)}
    {const orb = $derived(waits(slot))}
    <button class="gear" type="button" style:left="{PLACES[slot][0]}px" style:top="{PLACES[slot][1]}px" style:--tone={RARITY_TONES[rarity]} aria-pressed={page === slot} title="{NAMES[slot]}: {item.name}, {RARITIES[rarity].toLowerCase()}" onclick={() => onpick(slot)}>
      {@render socket(page === slot)}
      <svg class="rim" viewBox="-40 -40 80 80" aria-hidden="true">
        {#each rim(topOf(item) - item.from + 1) as { x, y }, i (i)}<circle class={['tier', { on: item.from + i <= rarity }]} cx={x} cy={y} r="1.9" />{/each}
      </svg>
      {#key id}<span class="held"><ItemIcon item={id} size={36} /></span>{/key}
      {#if orb}<span class={['orb', { right: PLACES[slot][0] > X }]}><OrbIcon {orb} size={13} /></span>{/if}
    </button>
  {/each}

  <button class={['gear', { bare: !belt }]} type="button" style:left="{PLACES.belt[0]}px" style:top="{PLACES.belt[1]}px" style:--tone="var(--ember)" aria-pressed={page === 'belt'} disabled={!brews.length} title={belt ? `Belt: ${CONSUMABLES[belt].name}` : brews.length ? 'Belt' : 'Nothing to brew yet'} onclick={() => onpick('belt')}>
    {@render socket(page === 'belt')}
    <span class="held">
      {#if belt}<GoodIcon what={belt} size={34} />{:else}<svg class="flask" viewBox="0 0 12 16" aria-hidden="true"><path d="M4.4 1h3.2M5 1v4.2L2.2 10a3.4 3.4 0 0 0 3 5h1.6a3.4 3.4 0 0 0 3-5L7 5.2V1" /></svg>{/if}
    </span>
    {#if belt}<b>{has(hero, belt)}</b>{:else if brews.some((id) => canBrew(hero, id))}<i class="pip"></i>{/if}
  </button>
</div>

<button class="name" type="button" tabindex="-1" aria-hidden="true" disabled={running} onclick={onclass}>
  <strong>{CLASSES[hero.class].name}{#if !running}<svg viewBox="0 0 16 16"><path d="M2.500 5.500h10M9.500 2.500l3 3-3 3M13.500 10.500h-10M6.500 7.500l-3 3 3 3" /></svg>{/if}</strong>
  <span>{#if !available(hero.class)}Locked{:else if full}Highest level{:else}{hero.xp.toLocaleString('en')} / {next.toLocaleString('en')} XP{/if}</span>
</button>

<style>
  .figure {
    position: relative;
    flex: none;
    margin-inline: auto;
  }

  .splat {
    position: absolute;
    width: 108px;
    height: 108px;
    translate: -50% -50%;
    opacity: 0.62;
    pointer-events: none;
  }

  .wires {
    position: absolute;
    inset: 0;
    overflow: visible;
    pointer-events: none;
  }

  /* The same plates, lights and channels as in the skill tree. */
  .wires path {
    fill: none;
    stroke-linecap: round;
    stroke-width: 8;
  }

  .lip { stroke: var(--line); }
  .channel { stroke: var(--edge); }

  .wires .lights {
    stroke: var(--led-off);
    stroke-width: 2.8;
    stroke-dasharray: 0.01 8.4;
    transition: stroke 300ms;
  }

  .live .lights {
    stroke: var(--tone);
    filter: drop-shadow(0 0 3px var(--tone));
  }

  .plate {
    fill: var(--plate);
    stroke: var(--edge);
    stroke-width: 2;
    filter: drop-shadow(var(--shadow-icon));
  }

  .bevel {
    fill: none;
    stroke: var(--line);
    transition: stroke var(--quick);
  }

  .core {
    fill: var(--well);
    stroke: var(--edge);
    stroke-width: 1.5;
  }

  .led {
    fill: color-mix(in srgb, var(--ember) calc(var(--part) * 100%), var(--led-off));
    transition: fill 300ms;
  }

  .who {
    position: absolute;
    overflow: hidden;
    border-radius: 50%;
    background: #060607;
    isolation: isolate;
  }

  /* The edge of the hole throws a shadow on whoever stands in it. */
  .who::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    box-shadow: inset 0 0 0 1.5px var(--edge), inset 0 5px 12px #000c, inset 0 0 26px #0009;
    transition: box-shadow var(--quick);
  }

  .who:enabled:hover::after,
  .figure:has(+ .name:enabled:hover) .who::after {
    box-shadow: inset 0 0 0 2px var(--ember), inset 0 5px 12px #0009, inset 0 0 20px #0006;
  }

  .who:focus-visible {
    outline: 2px solid var(--text);
    outline-offset: 2px;
  }

  .level {
    position: absolute;
    display: grid;
    place-items: center;
    min-width: 62px;
    height: 42px;
    padding: 0 11px;
    translate: -50% -50%;
    border: 1px solid var(--edge);
    border-radius: 21px;
    background: var(--plate);
    box-shadow: inset 0 1px 0 var(--bevel), 0 3px 6px #0007;
    pointer-events: none;
  }

  .gear {
    position: absolute;
    display: grid;
    place-items: center;
    width: 60px;
    height: 60px;
    translate: -50% -50%;
    border-radius: 50%;
    outline: 0;
  }

  .socket,
  .rim {
    position: absolute;
    inset: -10px;
    width: 80px;
    height: 80px;
    pointer-events: none;
  }

  /* They close in on what is looked at. */
  .brackets {
    fill: none;
    stroke: var(--text);
    stroke-width: 2.4;
    stroke-dasharray: 32 21.4;
    stroke-dashoffset: 16;
    opacity: 0;
    transform: rotate(45deg) scale(1.16);
    transition: opacity var(--quick), transform 220ms cubic-bezier(0.2, 0.9, 0.3, 1.2);
  }

  .brackets.on {
    opacity: 0.85;
    transform: rotate(45deg);
  }

  .gear:enabled:hover .bevel,
  .gear:focus-visible .bevel {
    stroke: var(--tone);
    stroke-width: 2;
    filter: drop-shadow(0 0 5px var(--tone));
  }

  .tier {
    fill: var(--led-off);
  }

  .tier.on {
    fill: var(--tone);
  }

  .held {
    position: relative;
    animation: land 260ms cubic-bezier(0.2, 1.3, 0.4, 1);
    transition: scale 200ms cubic-bezier(0.2, 0.9, 0.3, 1.3);
  }

  .gear:enabled:hover .held {
    scale: 1.12;
  }

  @keyframes land {
    from { opacity: 0; transform: scale(1.5); }
  }

  .orb {
    position: absolute;
    top: 0;
    left: 1px;
  }

  .orb.right {
    left: auto;
    right: 1px;
  }

  .flask {
    display: block;
    width: 22px;
    height: 26px;
    fill: none;
    stroke: var(--groove);
    stroke-width: 1;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .gear b {
    position: absolute;
    right: 1px;
    bottom: 1px;
    display: grid;
    place-items: center;
    min-width: 20px;
    height: 20px;
    padding: 0 5px;
    border-radius: 10px;
    background: var(--text);
    color: var(--edge);
    font-size: 12px;
    font-weight: 700;
  }

  .pip {
    position: absolute;
    top: 4px;
    right: 4px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--ember);
  }

  .name {
    display: grid;
    justify-items: center;
    gap: 3px;
    margin-top: -4px;
  }

  .name strong {
    display: flex;
    align-items: center;
    gap: 9px;
    font: 650 23px/1.1 var(--font-title);
    letter-spacing: -0.015em;
    color: var(--text);
  }

  /* As wide again on the other side, so that the name stays in the middle. */
  .name:enabled strong::before {
    content: '';
    width: 16px;
  }

  .name span {
    color: var(--text-soft);
    font-variant-numeric: tabular-nums;
  }

  .name svg {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: var(--text-faint);
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition: stroke var(--quick);
  }

  .name:enabled:hover svg,
  .figure:has(.who:enabled:hover) + .name svg {
    stroke: var(--text);
  }

  @media (prefers-reduced-motion: reduce) {
    .held { animation: none; }
    .brackets, .held { transition: none; }
  }
</style>
