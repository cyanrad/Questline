<script lang="ts">
  import type { Title } from '../../bindings/questline/core/gallery/models.js';
  import { EMBLEMS } from './emblems.js';
  import Tile from './Tile.svelte';

  let {
    titles,
    worn,
    buy,
    wear,
  }: { titles: Title[]; worn: string; buy: (t: Title, tile: HTMLElement) => void; wear: (key: string) => void } = $props();

  const condition = (t: Title) => (t.skills === 1 ? `a skill at level ${t.level}` : `${t.skills} skills at level ${t.level}`);
</script>

{#each titles as title (title.key)}
  <Tile
    name={title.name}
    note={title.owned ? undefined : condition(title)}
    price={title.owned || !title.earned ? null : title.price}
    hold={!title.owned}
    ready={title.owned || title.earned}
    tone="var(--coin)"
    lit={worn === title.key}
    act={(tile) => (title.owned ? wear(worn === title.key ? '' : title.key) : buy(title, tile))}
  >
    <svg
      class={{ owned: title.owned, earned: title.earned }}
      viewBox="0 0 64 {title.owned || !title.earned ? 116 : 93}"
      width="60"
      aria-hidden="true"
      style:--missing="{(1 - title.progress) * 100}%"
    >
      <path class="cloth" d="M2 2H62V{title.owned || !title.earned ? 113 : 90}L32 {title.owned || !title.earned ? 96 : 75} 2 {title.owned || !title.earned ? 113 : 90}Z" />
      <svg x="12" y={title.owned || !title.earned ? 24 : 16} width="40" height="40" viewBox="0 0 512 512">
        <path class="emblem" d={EMBLEMS[title.icon]} />
        {#if !title.owned}<path class="emblem progress" d={EMBLEMS[title.icon]} />{/if}
      </svg>
    </svg>
  </Tile>
{/each}

<style>
  svg {
    display: block;
    overflow: visible;
  }

  .cloth {
    fill: color-mix(in srgb, var(--groove) 16%, var(--well));
    stroke: color-mix(in srgb, var(--groove) 60%, var(--well));
    stroke-width: 2;
  }

  .emblem {
    fill: color-mix(in srgb, var(--groove) 60%, var(--well));
  }

  /* How close the skills are to earning it. */
  .progress {
    fill: var(--text-soft);
    clip-path: inset(var(--missing) 0 0 0);
  }

  .earned:not(.owned) .progress {
    fill: var(--coin);
  }

  .owned .cloth {
    fill: #581a1a;
    stroke: var(--coin);
  }

  .owned .emblem {
    fill: #f2c654;
  }
</style>
