<script lang="ts">
  import { CONSUMABLES, RESOURCES } from '../data/goods.ts';
  import type { Made } from '../data/made.ts';
  import { brew, canBrew, has, type Hero } from '../rules/hero.ts';
  import GoodIcon from './GoodIcon.svelte';

  let { hero, locked, onchange }: { hero: Hero; locked: boolean; onchange: () => void } = $props();

  const ids = Object.keys(CONSUMABLES) as Made[];

  function hang(what: Made): void {
    if (locked || !has(hero, what)) return;
    hero.belt = hero.belt === what ? null : what;
    onchange();
  }

  function make(what: Made): void {
    if (!locked && brew(hero, what)) onchange();
  }
</script>

<ul>
  {#each ids as id (id)}
    {const one = $derived(CONSUMABLES[id])}
    {const left = $derived(has(hero, id))}
    {const hangs = $derived(hero.belt === id && left > 0)}
    <li class={{ hangs, none: !left }}>
      <button type="button" class="stand" title={left ? (hangs ? 'Take it off the belt' : 'Hang it on the belt') : one.name} aria-pressed={hangs} disabled={locked || !left} onclick={() => hang(id)}>
        <GoodIcon what={id} size={84} dim={!left} />
        <b>{left}</b>
      </button>
      <div class="about">
        <h3>{one.name}{#if hangs}<small>On the belt</small>{/if}</h3>
        <p>{one.text}</p>
        <div class="needs">
          {#each one.needs as { what, count } (what)}
            <span class={{ short: has(hero, what) < count }} title={RESOURCES[what].name}><GoodIcon {what} size={26} />{has(hero, what)} / {count}</span>
          {/each}
          {#if !locked}<button type="button" class="brew" disabled={!canBrew(hero, id)} onclick={() => make(id)}>Brew</button>{/if}
        </div>
      </div>
    </li>
  {/each}
</ul>

<style>
  ul {
    flex: 1;
    display: grid;
    align-content: start;
    gap: 12px;
    max-width: 760px;
    margin: 0 auto;
    padding: 4px;
    overflow: auto;
    scrollbar-width: none;
    list-style: none;
  }

  li {
    display: grid;
    grid-template-columns: 124px minmax(0, 1fr);
    align-items: center;
    gap: 22px;
    padding: 12px 20px 12px 12px;
    border: 1px solid transparent;
    border-radius: var(--radius-l);
  }

  .hangs {
    border-color: var(--edge);
    background: var(--plate);
    box-shadow: var(--shadow-plate), inset 0 1px 0 var(--bevel);
  }

  .stand {
    position: relative;
    display: grid;
    place-items: center;
    height: 124px;
    border-radius: var(--radius-m);
    background: var(--well);
    box-shadow: inset 0 1px 4px var(--recess), 0 1px 0 var(--bevel);
  }

  .stand:hover:enabled {
    box-shadow: inset 0 1px 4px var(--recess), 0 0 0 1.5px var(--ember);
  }

  .stand b {
    position: absolute;
    right: 11px;
    bottom: 7px;
    font-size: 17px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .none .stand b {
    color: var(--text-faint);
  }

  h3 {
    display: flex;
    align-items: baseline;
    gap: 14px;
    margin: 0;
    font-size: 21px;
    font-weight: 700;
    letter-spacing: -0.01em;
  }

  small {
    font-size: 14px;
    font-weight: 500;
    letter-spacing: 0;
    color: var(--ember);
  }

  p {
    margin: 5px 0 0;
    max-width: 58ch;
    color: var(--text-soft);
    text-wrap: pretty;
  }

  .needs {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 18px;
    margin-top: 11px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }

  .needs span {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .short {
    color: var(--text-faint);
  }

  .brew {
    margin-left: auto;
    padding: 6px 20px;
    border: 1px solid color-mix(in srgb, var(--ember) 60%, var(--edge));
    border-radius: var(--radius-m);
    background: color-mix(in srgb, var(--ember) 16%, var(--plate));
    box-shadow: var(--shadow-plate);
    font-weight: 600;
    transition: background var(--quick);
  }

  .brew:hover:enabled {
    background: color-mix(in srgb, var(--ember) 32%, var(--plate));
  }

  .brew:disabled {
    border-color: var(--edge);
    background: none;
    box-shadow: none;
    color: var(--text-faint);
  }
</style>
