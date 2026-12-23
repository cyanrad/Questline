<script lang="ts">
  import { onMount } from 'svelte';
  import { game } from './game.svelte.js';
  import { isShortcut } from './lib/keys.js';
  import Reward from './shell/Reward.svelte';
  import Titlebar from './shell/Titlebar.svelte';
  import Board from './tasks/Board.svelte';
  import FinishDialog from './tasks/FinishDialog.svelte';
  import TaskDialog from './tasks/TaskDialog.svelte';

  type Page = 'tasks';
  let page = $state<Page>('tasks');

  onMount(() => game.start());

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
    if (e.repeat || !game.ready || game.editing || game.finishing) return;
    page = 'tasks';
    if (create) game.editing = 'new';
  }
</script>

<svelte:window {onkeydowncapture} />

<div class="app">
  <Titlebar />
  {#if game.ready && page === 'tasks'}
    <Board />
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
{#if game.finishing}
  <FinishDialog task={game.finishing} onclose={() => (game.finishing = null)} />
{/if}
{#if game.award}
  {#key game.award}
    <Reward award={game.award} onland={() => game.settle()} onend={() => game.finishAward()} />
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
