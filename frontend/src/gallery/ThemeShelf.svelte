<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { Theme } from '../../bindings/questline/core/gallery/models.js';
  import { game } from '../game.svelte.js';
  import { dress } from '../themes/dress.js';
  import Tile from './Tile.svelte';

  let {
    themes,
    buy,
  }: { themes: Theme[]; buy: (t: Theme, tile: HTMLElement) => void } = $props();

  const middle = (tile: HTMLElement) => {
    const box = tile.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };

  async function use(theme: Theme, tile: HTMLElement): Promise<void> {
    if (game.theme === theme.key && !game.trying) return;
    await dress(middle(tile), () => {
      game.trying = theme.key;
    });
    await game.attempt(() => game.useTheme(theme.key));
    game.trying = null;
  }

  function tryOn(theme: Theme, tile: HTMLElement): void {
    void dress(middle(tile), () => {
      game.trying = game.trying === theme.key ? null : theme.key;
    });
  }

  // Trying it on ends with the visit to the shelf.
  onDestroy(() => (game.trying = null));
</script>

{#each themes as theme (theme.key)}
  <Tile
    name={theme.name}
    note={theme.owned ? undefined : 'click to try'}
    price={theme.owned ? null : theme.price}
    lit={game.theme === theme.key}
    tone="var(--led)"
    act={(tile) => (theme.owned ? void use(theme, tile) : buy(theme, tile))}
    ontap={theme.owned ? undefined : (tile) => tryOn(theme, tile)}
  >
    <!-- A small piece of the app, wearing the theme. -->
    <span class={['swatch', { tall: theme.owned }]} data-theme={theme.key}>
      <span class="page">
        <b>Aa</b>
        <span class="column">
          {#each [[4, 2], [2, 5]] as [importance, impedance] (importance)}
            <span class="card">
              <i style:width="{importance * 9 + 12}px"></i>
              <span class="dots">
                {#each { length: importance }, n}<em style:background="var(--importance-{n + 1})"></em>{/each}
                {#each { length: impedance }, n}<em style:background="var(--impedance-{n + 1})"></em>{/each}
              </span>
            </span>
          {/each}
        </span>
      </span>
    </span>
  </Tile>
{/each}

<style>
  .swatch {
    display: block;
    width: 138px;
    height: 88px;
    overflow: hidden;
    border-radius: var(--radius-s);
    background: var(--bg);
    color: var(--text);
    font-family: var(--font);
  }

  .swatch.tall {
    height: 111px;
  }

  .page {
    display: flex;
    gap: 8px;
    height: 100%;
    padding: 8px;
    background: var(--page);
    background-size: 32px;
  }

  .swatch:not([data-theme='overworld']) .page {
    background-size: auto;
  }

  b {
    font-size: 19px;
    font-weight: 500;
    line-height: 1.2;
  }

  .column {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 5px;
    border: 1px solid var(--edge);
    border-radius: calc(var(--radius-s) * 0.7);
    background: var(--well);
  }

  .card {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 5px;
    padding: 0 6px;
    border: 1px solid var(--line);
    border-radius: calc(var(--radius-s) * 0.5);
    background: var(--plate);
  }

  i {
    height: 3px;
    background: var(--text);
    opacity: 0.8;
  }

  .dots {
    display: flex;
    gap: 2px;
  }

  em {
    width: 4px;
    height: 4px;
    border-radius: 50%;
  }
</style>
