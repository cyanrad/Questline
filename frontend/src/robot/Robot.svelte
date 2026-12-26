<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { Idea } from '../../bindings/questline/core/ideas/models.js';
  import { game } from '../game.svelte.js';
  import { dress } from '../themes/dress.js';
  import RobotRoom from './RobotRoom.svelte';

  // The page of the robot. What it makes for the house is looked at in the house, what is for the dungeon
  // is played there, and a theme is tried on right here.
  let pointer = $state({ x: 0, y: 0 });
  let main: HTMLElement;

  const worn = $derived(game.ideas.find((i) => i.theme && i.theme.key === game.trying) ?? null);
  $effect(() => {
    if (worn?.decided && !worn.approved) game.trying = null;
  });
  onDestroy(() => (game.trying = null));

  function look(idea: Idea): void {
    if (idea.dungeon) return void game.attempt(async () => (await import('./dungeon.js')).play(idea));
    if (!idea.theme) {
      game.looking = idea.id;
      game.go('home');
      return;
    }
    const { key } = idea.theme;
    const box = main.getBoundingClientRect();
    void dress({ x: box.width / 2, y: box.height / 2 }, () => (game.trying = game.trying === key ? null : key));
  }
</script>

<main
  bind:this={main}
  onpointermove={(e) => (pointer = { x: (e.clientX / innerWidth) * 2 - 1, y: (e.clientY / innerHeight) * 2 - 1 })}
  onpointerleave={() => (pointer = { x: 0, y: 0 })}
>
  <RobotRoom {pointer} onlook={look} />
</main>

<style>
  main {
    flex: 1;
    min-height: 0;
    position: relative;
    overflow: hidden;
  }
</style>
