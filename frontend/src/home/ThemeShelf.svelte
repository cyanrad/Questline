<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { Theme } from '../../bindings/questline/core/home/models.js';
  import { game } from '../game.svelte.js';
  import { dress } from '../themes/dress.js';
  import Swatch from './Swatch.svelte';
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
    was={theme.was}
    lit={game.theme === theme.key}
    tone="var(--led)"
    act={(tile) => (theme.owned ? void use(theme, tile) : buy(theme, tile))}
    ontap={theme.owned ? undefined : (tile) => tryOn(theme, tile)}
  >
    <Swatch theme={theme.key} tall={theme.owned} />
  </Tile>
{/each}
