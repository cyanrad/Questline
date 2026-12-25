<script lang="ts">
  import { SvelteFlowProvider } from '@xyflow/svelte';
  import '@xyflow/svelte/dist/base.css';
  import { game } from '../game.svelte.js';
  import Canvas from './Canvas.svelte';
  import LevelShow from './LevelShow.svelte';
  import SkillDialog from './SkillDialog.svelte';

  let { shake }: { shake: (x: number, y: number) => void } = $props();

  const editing = $derived(game.tags.find((t) => t.id === game.editingSkill));
  const leveled = $derived(game.tags.filter((t) => t.gained > 0));
</script>

<main>
  <SvelteFlowProvider><Canvas /></SvelteFlowProvider>
  <!-- After a reward from a task finished right here, not on top of it. -->
  {#if leveled.length && !game.award && !game.popupOpen}
    <LevelShow tags={leveled} {shake} onseen={() => game.attempt(() => game.markLevelsSeen())} />
  {/if}
</main>

{#if editing}
  <SkillDialog tag={editing} onclose={() => (game.editingSkill = null)} />
{/if}

<style>
  main {
    flex: 1;
    min-height: 0;
    margin: 10px 20px 20px;
    overflow: hidden;
    position: relative;
    background: var(--well);
    border: 1px solid var(--edge);
    border-radius: var(--radius-l);
    box-shadow: var(--shadow-well);
  }

  @media (max-width: 640px) {
    main {
      margin: 6px 10px 10px;
    }
  }
</style>
