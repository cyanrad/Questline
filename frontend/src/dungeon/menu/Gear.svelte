<script lang="ts">
  import { RARITY_TONES, STYLE_NAMES, describe } from '../data/describe.ts';
  import { ITEMS, ITEM_IDS, RARITIES, statsAt, topOf, type ItemId, type Rarity, type Slot } from '../data/items.ts';
  import { orbFor, raise, wear, type Hero } from '../rules/hero.ts';
  import ItemIcon from './ItemIcon.svelte';
  import OrbIcon from './OrbIcon.svelte';
  import RarityLights from './Rarity.svelte';

  let { hero, slot, locked, onchange }: { hero: Hero; slot: Slot; locked: boolean; onchange: () => void } = $props();

  const ids = $derived(ITEM_IDS.filter((id) => ITEMS[id].slot === slot));
  /** What is looked at, which is what is worn until something else is clicked. */
  let picked = $state<ItemId | null>(null);
  const id = $derived(picked && ids.includes(picked) ? picked : hero.worn[slot]);
  const item = $derived(ITEMS[id]);
  const rarity = $derived(hero.items[id] ?? null);
  const orb = $derived(orbFor(hero, id));
  const lines = $derived(describe(statsAt(item, rarity ?? item.from)));
  /** Flashes once when it became rarer. */
  let raised = $state(0);

  function pick(id: ItemId): void {
    picked = id;
    if (locked || hero.items[id] === undefined || hero.worn[slot] === id) return;
    wear(hero, id);
    onchange();
  }

  function improve(): void {
    if (locked || !raise(hero, id)) return;
    raised++;
    onchange();
  }
</script>

<div class="gear">
  <ul>
    {#each ids as one (one)}
      {const has = $derived(hero.items[one] ?? null)}
      <li>
        <button type="button" class={{ worn: hero.worn[slot] === one, picked: id === one, missing: has === null }} style:--tone={RARITY_TONES[has ?? 0]} aria-pressed={hero.worn[slot] === one} onclick={() => pick(one)}>
          <span class="well"><ItemIcon item={one} size={38} gone={has === null} /></span>
          <span class="name">
            {ITEMS[one].name}
            <RarityLights from={ITEMS[one].from} to={topOf(ITEMS[one])} rarity={has} />
          </span>
        </button>
      </li>
    {/each}
  </ul>

  <section style:--tone={RARITY_TONES[rarity ?? 0]}>
    <header>
      {#key raised}<div class={['icon', { raised }]}><ItemIcon item={id} size={96} gone={rarity === null} /></div>{/key}
      <div>
        <h3>{item.name}</h3>
        <p class="kind"><b>{rarity === null ? 'Not found yet' : RARITIES[rarity]}</b>{STYLE_NAMES[item.style]}</p>
        {#if rarity === null}
          <p class="feat">{item.feat}{item.level ? `, from level ${item.level}` : ''}</p>
        {:else}
          <ul class="stats">{#each lines as line (line)}<li>{line}</li>{/each}</ul>
        {/if}
      </div>
    </header>

    <ol>
      {#each item.tiers as tier, i (i)}
        {const at = $derived((item.from + i) as Rarity)}
        <li class={{ has: rarity !== null && at <= rarity }} style:--tone={RARITY_TONES[at]}>
          <i title={RARITIES[at]}></i>
          <div>
            {#if tier.trait}<p>{#if tier.trait.name}<b>{tier.trait.name}.</b>{/if} {tier.trait.text}</p>{/if}
            {#if i || rarity === null}<p class="numbers">{describe({ ...tier, trait: undefined } as typeof tier).join(', ')}</p>{/if}
            {#if !i && rarity !== null && !tier.trait}<p class="numbers">{RARITIES[at]}</p>{/if}
          </div>
        </li>
      {/each}
    </ol>

    {#if orb}
      <button type="button" class="raise" style:--tone={RARITY_TONES[orb]} disabled={locked || !hero.orbs[orb]} onclick={improve}>
        <OrbIcon {orb} size={17} dim={!hero.orbs[orb]} />Raise to {RARITIES[orb].toLowerCase()}
      </button>
    {/if}
  </section>
</div>

<style>
  .gear {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(190px, 236px) minmax(0, 1fr);
    gap: 26px;
  }

  ul,
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .gear > ul {
    display: grid;
    align-content: start;
    gap: 6px;
    overflow: auto;
  }

  li > button {
    display: flex;
    align-items: center;
    gap: 13px;
    width: 100%;
    padding: 7px;
    border-radius: var(--radius-m);
    text-align: left;
    transition: background var(--quick);
  }

  li > button:hover {
    background: var(--tint);
  }

  .picked {
    background: var(--tint);
  }

  .well {
    flex: none;
    display: grid;
    place-items: center;
    width: 54px;
    height: 54px;
    transition: border-color var(--quick), box-shadow var(--quick);
  }

  .worn .well {
    border-color: color-mix(in srgb, var(--tone) 75%, transparent);
    box-shadow: var(--shadow-well), 0 0 12px color-mix(in srgb, var(--tone) 28%, transparent);
  }

  .name {
    display: grid;
    gap: 7px;
    font-weight: 500;
    line-height: 1.2;
  }

  .missing .name {
    color: var(--text-faint);
  }

  section {
    display: flex;
    flex-direction: column;
    gap: 18px;
    min-height: 0;
    overflow: auto;
    padding: 4px 4px 4px 0;
  }

  header {
    display: flex;
    gap: 24px;
    align-items: center;
  }

  .icon {
    flex: none;
    padding: 6px;
  }

  .raised {
    animation: raise 700ms ease-out;
  }

  @keyframes raise {
    from { filter: brightness(4) drop-shadow(0 0 24px var(--tone)); transform: scale(1.25); }
  }

  h3 {
    margin: 0;
    font-size: 21px;
    font-weight: 600;
    line-height: 1.2;
  }

  p {
    margin: 0;
  }

  .kind {
    display: flex;
    gap: 11px;
    margin: 3px 0 9px;
    color: var(--text-faint);
  }

  .kind b {
    font-weight: 600;
    color: var(--tone);
  }

  .feat {
    font-size: 15px;
    color: var(--text);
  }

  .stats {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 18px;
    font-size: 15px;
  }

  ol {
    display: grid;
    gap: 11px;
  }

  ol li {
    display: grid;
    grid-template-columns: 12px minmax(0, 1fr);
    gap: 12px;
    color: var(--text-faint);
  }

  ol p {
    max-width: 62ch;
  }

  ol b {
    font-weight: 600;
  }

  ol i {
    width: 9px;
    height: 9px;
    margin-top: 6px;
    border-radius: 50%;
    background: var(--led-off);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--tone) 35%, transparent);
  }

  .has {
    color: var(--text-soft);
  }

  .has b {
    color: var(--text);
  }

  .has i {
    background: var(--tone);
    box-shadow: 0 0 7px color-mix(in srgb, var(--tone) 65%, transparent);
  }

  .raise {
    align-self: start;
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: auto;
    padding: 9px 16px 9px 12px;
    border: 1px solid color-mix(in srgb, var(--tone) 55%, var(--edge));
    border-radius: var(--radius-m);
    background: color-mix(in srgb, var(--tone) 12%, var(--plate));
    font-weight: 500;
    box-shadow: var(--shadow-plate);
    transition: background var(--quick);
  }

  .raise:hover:enabled {
    background: color-mix(in srgb, var(--tone) 24%, var(--plate));
  }

  @media (max-width: 1000px) {
    .gear {
      grid-template-columns: 176px minmax(0, 1fr);
      gap: 16px;
    }

    li > button {
      gap: 10px;
      padding: 5px;
    }

    .well {
      width: 46px;
      height: 46px;
    }

    header {
      gap: 14px;
    }

    .icon {
      width: 64px;
      padding: 0;
    }

    .icon :global(svg) {
      width: 64px;
      height: 64px;
    }
  }

  .raise:disabled {
    border-color: var(--edge);
    background: none;
    color: var(--text-faint);
    cursor: default;
  }
</style>
