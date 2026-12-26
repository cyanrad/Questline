<script lang="ts">
  import PixelNumber from '../../ui/PixelNumber.svelte';
  import { RARITY_TONES, describe, figures } from '../data/describe.ts';
  import { ITEMS, ITEM_IDS, RARITIES, statsAt, topOf, wearer, type ItemId, type Rarity, type Slot } from '../data/items.ts';
  import { STYLES } from '../data/styles.ts';
  import { orbFor, raise, wear, type Hero } from '../rules/hero.ts';
  import ItemIcon from './ItemIcon.svelte';
  import OrbIcon from './OrbIcon.svelte';
  import RarityLights from './Rarity.svelte';
  import Splat from './Splat.svelte';

  let { hero, slot, locked, onchange }: { hero: Hero; slot: Slot; locked: boolean; onchange: () => void } = $props();

  const ids = $derived(ITEM_IDS.filter((id) => ITEMS[id].slot === slot && wearer(id) === hero.class));
  /** What is looked at, which is what is worn until something else is clicked. */
  let picked = $state<ItemId | null>(null);
  const id = $derived(picked && ids.includes(picked) ? picked : hero.worn[slot]);
  const item = $derived(ITEMS[id]);
  const rarity = $derived(hero.items[id] ?? null);
  const orb = $derived(orbFor(hero, id));
  const stats = $derived(statsAt(item, rarity ?? item.from));
  /** What is left after the large numbers. */
  const others = $derived(describe({ ...stats, damage: undefined, more: undefined, health: undefined, stamina: undefined, guard: undefined }));
  /** Flashes once when it became rarer. */
  let raised = $state(0);

  function pick(id: ItemId): void {
    if (picked !== id) raised = 0;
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

<div class={['gear', slot, { missing: rarity === null }]} style:--style="var({STYLES[item.style].tone})" style:--tone={RARITY_TONES[rarity ?? 0]}>
  <div class="look">
    {#key id}
      <div class="stage">
        <Splat style={item.style} size={560} />
        {#key raised}<div class={['item', { raised }]}><ItemIcon item={id} size="100%" gone={rarity === null} inked /></div>{/key}
      </div>
    {/key}
  </div>

  <section>
    <h3>{item.name}</h3>
    <p class="kind"><b>{STYLES[item.style].name}</b>{#if rarity !== null}<span>{RARITIES[rarity]}</span>{/if}</p>

    {#if rarity === null}
      <p class="feat">{item.feat}{item.level ? `, from level ${item.level}` : ''}</p>
    {:else}
      <div class="figures">
        {#each figures(stats) as { sign, range, unit }, i (i)}
          <p>
            {#if sign}<i class="plus"></i>{/if}
            {#each range as n, j (j)}{#if j}<i class="to"></i>{/if}<PixelNumber value={n} tone="var(--text)" size={4} />{/each}
            <span>{unit}</span>
          </p>
        {/each}
      </div>
      {#if others.length}<p class="others">{#each others as line (line)}<span>{line}</span>{/each}</p>{/if}
    {/if}

    <ol>
      {#each item.tiers as tier, i (i)}
        {const at = $derived((item.from + i) as Rarity)}
        {const has = $derived(rarity !== null && at <= rarity)}
        <li class={{ has, lit: rarity !== null && at < rarity, next: orb === at }} style:--tone={RARITY_TONES[at]}>
          <span class="socket" title={RARITIES[at]}>{#if has}<OrbIcon orb={at} size={18} />{/if}</span>
          <div class="what">
            <b>{tier.trait?.name || RARITIES[at]}</b>
            {#if tier.trait}<p>{tier.trait.text}</p>{/if}
          </div>
          <div class="numbers">
            {#each describe({ ...tier, trait: undefined } as typeof tier) as line (line)}<span>{line}</span>{/each}
            {#if orb === at && !locked}
              {#if hero.orbs[at]}
                <button type="button" onclick={improve}><OrbIcon orb={at} size={14} />Raise</button>
              {:else}
                <span class="needs">Needs {at === 1 || at === 3 ? 'an' : 'a'} {RARITIES[at].toLowerCase()} orb</span>
              {/if}
            {/if}
          </div>
        </li>
      {/each}
    </ol>
  </section>

  <ul class="rack">
    {#each ids as one (one)}
      {const has = $derived(hero.items[one] ?? null)}
      <li>
        <button type="button" title={ITEMS[one].name} class={{ worn: hero.worn[slot] === one, picked: id === one, missing: has === null }} style:--style="var({STYLES[ITEMS[one].style].tone})" aria-pressed={hero.worn[slot] === one} onclick={() => pick(one)}>
          <span class="stand">
            {#if has !== null}<Splat style={ITEMS[one].style} size={110} />{/if}
            <ItemIcon item={one} size="58%" gone={has === null} />
          </span>
          <span class="name">{ITEMS[one].name}</span>
          <RarityLights from={ITEMS[one].from} to={topOf(ITEMS[one])} rarity={has} />
        </button>
      </li>
    {/each}
  </ul>
</div>

<style>
  .gear {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template: minmax(0, 1fr) auto / minmax(0, 9fr) minmax(0, 11fr);
    gap: 14px 30px;
    max-width: 1380px;
    margin-inline: auto;
  }

  ul,
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  p {
    margin: 0;
  }

  /* The item itself, as large as there is room for. */
  .look {
    container-type: size;
    display: grid;
    place-items: center;
  }

  .stage {
    position: relative;
    display: grid;
    place-items: center;
    width: min(100cqw, 100cqh, 640px);
    aspect-ratio: 1;
  }

  .stage :global(img) {
    animation: stamp 260ms cubic-bezier(0.2, 1.4, 0.4, 1);
  }

  .item {
    position: relative;
    width: 66%;
    aspect-ratio: 1;
    filter: drop-shadow(0 10px 14px #0008);
    animation: land 260ms cubic-bezier(0.2, 1, 0.4, 1);
  }

  .armor .item,
  .ring .item {
    width: 50%;
  }

  .missing .stage :global(img) {
    filter: grayscale(1) brightness(0.62);
  }

  .item.raised {
    animation: raise 800ms ease-out;
  }

  @keyframes stamp {
    from { opacity: 0; transform: scale(0.72); }
  }

  @keyframes land {
    from { opacity: 0; transform: translate(-14px, 14px) scale(1.08); }
  }

  @keyframes raise {
    from { filter: brightness(5) drop-shadow(0 0 40px var(--tone)); transform: scale(1.16); }
  }

  section {
    align-self: center;
    min-height: 0;
    max-height: 100%;
    overflow: auto;
    scrollbar-width: none;
    padding: 4px;
  }

  h3 {
    margin: 0;
    font-size: 34px;
    font-weight: 700;
    line-height: 1.05;
    letter-spacing: -0.02em;
  }

  .kind {
    display: flex;
    gap: 14px;
    margin-top: 7px;
    font-size: 15px;
    font-weight: 500;
    color: var(--tone);
  }

  .kind b {
    font-weight: 600;
    color: var(--style);
  }

  .feat {
    margin-top: 18px;
    font-size: 18px;
    font-weight: 500;
    text-wrap: balance;
  }

  .figures {
    display: flex;
    flex-wrap: wrap;
    gap: 12px 30px;
    margin-top: 20px;
  }

  .figures p {
    display: flex;
    align-items: flex-end;
    gap: 8px;
  }

  .figures span {
    margin-left: 4px;
    line-height: 1;
    color: var(--text-soft);
  }

  /* Drawn, so that they match the digits. */
  .to,
  .plus {
    align-self: center;
    width: 12px;
    height: 4px;
    background: var(--text-faint);
  }

  .plus {
    background: linear-gradient(var(--text) 0 0) center / 12px 4px no-repeat, linear-gradient(var(--text) 0 0) center / 4px 12px no-repeat;
    height: 12px;
  }

  .others {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 18px;
    margin-top: 12px;
    color: var(--text-soft);
  }

  /* The same sockets and lit grooves as in the skill tree. */
  ol {
    display: grid;
    gap: 14px;
    margin-top: 24px;
  }

  ol li {
    position: relative;
    display: grid;
    grid-template-columns: 34px minmax(0, 1fr) auto;
    gap: 16px;
    min-height: 34px;
    color: color-mix(in srgb, var(--text-soft) 60%, var(--text-faint));
  }

  ol li:not(:last-child)::before {
    content: '';
    position: absolute;
    top: 30px;
    bottom: -18px;
    left: 13px;
    width: 8px;
    background: radial-gradient(circle, var(--led-off) 1.3px, transparent 1.8px) 0 2px / 8px 8px var(--edge);
    box-shadow: 1px 0 0 var(--line);
  }

  ol li.lit::before {
    background-image: radial-gradient(circle, var(--tone) 1.3px, transparent 1.8px);
  }

  .socket {
    position: relative;
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border: 5px solid var(--plate);
    border-radius: 50%;
    background: var(--well);
    box-shadow: 0 0 0 1.5px var(--edge), var(--shadow-icon), inset 0 2px 4px var(--recess), inset 0 0 0 1px var(--edge);
  }

  .next .socket {
    box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--tone) 60%, var(--edge)), var(--shadow-icon), inset 0 2px 4px var(--recess), inset 0 0 0 1px var(--edge);
  }

  .what b {
    display: block;
    font-weight: 600;
    font-size: 15px;
    line-height: 34px;
  }

  .what p {
    margin-top: -6px;
    max-width: 52ch;
    text-wrap: pretty;
  }

  .has {
    color: var(--text-soft);
  }

  .has b {
    color: var(--text);
  }

  .numbers {
    display: grid;
    align-content: start;
    justify-items: end;
    padding-top: 7px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .numbers button {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 5px;
    padding: 5px 14px 5px 9px;
    border: 1px solid color-mix(in srgb, var(--tone) 60%, var(--edge));
    border-radius: var(--radius-m);
    background: color-mix(in srgb, var(--tone) 16%, var(--plate));
    box-shadow: var(--shadow-plate);
    color: var(--text);
    font-weight: 600;
    transition: background var(--quick), box-shadow var(--quick);
  }

  .numbers button:hover {
    background: color-mix(in srgb, var(--tone) 30%, var(--plate));
    box-shadow: var(--shadow-plate), 0 0 16px color-mix(in srgb, var(--tone) 35%, transparent);
  }

  .needs {
    color: color-mix(in srgb, var(--tone) 60%, var(--text-faint));
  }

  /* Everything there is of this kind, side by side. */
  .rack {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 148px));
    justify-content: center;
    gap: 10px;
  }

  .rack button {
    display: grid;
    justify-items: center;
    width: 100%;
    padding: 4px 4px 12px;
    border: 1px solid transparent;
    border-radius: var(--radius-l);
    transition: background var(--quick);
  }

  .rack button:hover {
    background: var(--tint);
  }

  .rack .picked {
    border-color: var(--edge);
    background: var(--plate);
    box-shadow: var(--shadow-plate), inset 0 1px 0 var(--bevel);
  }

  .stand {
    position: relative;
    display: grid;
    place-items: center;
    width: 96px;
    aspect-ratio: 1;
  }

  .stand :global(svg) {
    position: relative;
  }

  .stand :global(img) {
    opacity: 0.5;
    transition: opacity 200ms;
  }

  .rack button:hover .stand :global(img),
  .worn .stand :global(img) {
    opacity: 1;
  }

  .name {
    margin-bottom: 7px;
    font-weight: 500;
    line-height: 1.2;
    text-align: center;
    color: var(--text-soft);
  }

  .worn .name {
    color: var(--text);
  }

  .rack .missing .name {
    color: var(--text-faint);
  }

  @media (max-height: 760px) {
    .stand {
      width: 74px;
    }

    h3 {
      font-size: 27px;
    }

    .figures {
      margin-top: 14px;
    }

    ol {
      gap: 6px;
      margin-top: 14px;
    }

    .what p,
    .numbers {
      line-height: 1.32;
    }

    ol li::before {
      bottom: -12px;
    }
  }

  /* The rack moves under the item, so that the text has the whole height. */
  @media (max-width: 1000px), (max-height: 520px) {
    .gear {
      grid-template: minmax(0, 1fr) auto / minmax(0, 5fr) minmax(0, 8fr);
      gap: 10px 20px;
    }

    section {
      grid-area: 1 / 2 / 3 / 3;
      padding-bottom: 26px;
      mask-image: linear-gradient(#000 calc(100% - 30px), transparent);
    }

    .rack {
      grid-column: 1;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 0;
    }

    .rack button {
      padding: 0 0 8px;
      border-radius: var(--radius-m);
    }

    .stand {
      width: min(100%, 52px);
    }

    .rack .name {
      display: none;
    }

    .rack button > :global(:last-child) {
      gap: 2px;
    }

    h3 {
      font-size: 24px;
    }

    .figures {
      gap: 8px 20px;
      margin-top: 12px;
    }

    .others {
      margin-top: 6px;
    }

    ol {
      gap: 4px;
      margin-top: 12px;
    }

    ol li {
      gap: 0 12px;
    }

    .what b {
      line-height: 28px;
      margin-top: 3px;
    }

    .what p {
      margin-top: -4px;
      line-height: 1.3;
    }

    .numbers {
      grid-column: 2;
      display: flex;
      flex-wrap: wrap;
      gap: 0 14px;
      padding: 0 0 4px;
      line-height: 1.3;
    }
  }
</style>
