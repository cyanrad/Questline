<script lang="ts">
  import type { Artifact } from '../../bindings/questline/core/gallery/models.js';
  import type { GalleryScene } from './scene.js';
  import { GLOW, type Rarity } from './sculpt.js';
  import { pictureOf } from './pictures.js';
  import Tile from './Tile.svelte';

  let { artifacts, scene, buy }: { artifacts: Artifact[]; scene: GalleryScene; buy: (a: Artifact, tile: HTMLElement) => void } = $props();

  const left = $derived(artifacts.filter((a) => a.position === null));
</script>

{#each left as artifact (artifact.key)}
  <Tile name={artifact.name} price={artifact.price} tone={GLOW[artifact.rarity as Rarity]} act={(tile) => buy(artifact, tile)}>
    <span class="picture" style:--glow={GLOW[artifact.rarity as Rarity]}>
      {#await pictureOf(scene, artifact.key, artifact.rarity as Rarity) then url}<img src={url} alt="" draggable="false" />{/await}
    </span>
  </Tile>
{/each}

<style>
  .picture {
    display: block;
    width: 88px;
    height: 88px;
    background: radial-gradient(closest-side, color-mix(in srgb, var(--glow) 20%, transparent), transparent);
  }

  img {
    display: block;
    width: 100%;
    height: 100%;
    animation: appear 260ms ease;
  }

  @keyframes appear {
    from { opacity: 0; }
  }
</style>
