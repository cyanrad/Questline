<script lang="ts">
  import { apart } from '../rules/made/svg.ts';
  import type { WorldData } from '../data/worlds.ts';
  import village from './village.svg';

  let { world }: { world: WorldData } = $props();

  // Its shapes were checked before they came into the game: there is nothing in them that could run or load anything.
  const made = $derived(world.island && `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 570">${apart(world.island, world.id)}</svg>`)}`);
</script>

<img src={made || village} alt={made ? world.name : 'Burning cottages on a floating island beneath the bell tower'} draggable="false" />

<style>
  img { display: block; width: 100%; }
</style>
