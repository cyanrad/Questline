<script lang="ts">
  import { onMount } from 'svelte';
  import { game } from './game.svelte.js';
  import { isShortcut } from './lib/keys.js';
  import ProjectBoard from './projects/ProjectBoard.svelte';
  import ProjectDialog from './projects/ProjectDialog.svelte';
  import Projects from './projects/Projects.svelte';
  import Reward from './reward/Reward.svelte';
  import Titlebar from './shell/Titlebar.svelte';
  import SkillTree from './skills/SkillTree.svelte';
  import Board from './tasks/Board.svelte';
  import FinishDialog from './tasks/FinishDialog.svelte';
  import TaskDialog from './tasks/TaskDialog.svelte';

  onMount(() => game.start());

  let app: HTMLElement;
  const shake = (x: number, y: number): void => {
    app.style.translate = x || y ? `${x}px ${y}px` : '';
  };

  $effect(() => {
    document.documentElement.dataset.theme = game.ui.theme;
    document.documentElement.dataset.layout = game.ui.layout;
  });

  // Runs in the capture phase, before the markdown editor or the webview can act on the key.
  function onkeydowncapture(e: KeyboardEvent): void {
    const create = isShortcut(e, 'n');
    if (!create && !isShortcut(e, 't')) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat || !game.ready || game.popupOpen) return;
    if (create) game.editing = 'new';
    else game.page = 'tasks';
  }
</script>

<svelte:window {onkeydowncapture} />

<div class="app" bind:this={app}>
  <Titlebar />
  {#if game.ready}
    {#if game.page === 'tasks'}
      <Board />
    {:else if game.page === 'skills'}
      <SkillTree />
    {:else if game.openProject}
      {#key game.openProject.id}<ProjectBoard project={game.openProject} />{/key}
    {:else}
      <Projects />
    {/if}
  {/if}
  {#if game.error}
    <div class="error" role="alert"><button title="Dismiss" onclick={() => (game.error = '')}>{game.error}</button></div>
  {/if}
</div>

{#if game.editing}
  {#key game.editing}
    <TaskDialog task={game.editing === 'new' ? null : game.editing} onclose={() => (game.editing = null)} />
  {/key}
{/if}
{#if game.editingProject}
  <ProjectDialog
    project={game.editingProject === 'new' ? null : game.editingProject}
    onclose={() => (game.editingProject = null)}
  />
{/if}
{#if game.finishing}
  <FinishDialog task={game.finishing} onclose={() => (game.finishing = null)} />
{/if}
{#if game.award}
  {#key game.award}
    <Reward award={game.award} {shake} onland={() => game.settle()} onend={() => game.finishAward()} />
  {/key}
{/if}

<style>
  .app {
    height: 100%;
    display: flex;
    flex-direction: column;
  }

  .error {
    position: fixed;
    z-index: 10;
    left: 50%;
    bottom: 22px;
    transform: translateX(-50%);
    max-width: 70vw;
    padding: 9px 16px;
    border-radius: var(--radius-m);
    background: var(--plate);
    box-shadow: var(--shadow-lifted);
    color: var(--danger);
  }
</style>
