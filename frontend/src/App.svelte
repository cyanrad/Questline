<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { game, messageOf, type Page } from './game.svelte.js';
  import { isShortcut } from './lib/keys.js';
  import { preload } from './home/art.js';
  import { paintForRobot } from './robot/paint.js';
  import { robot } from './robot/robot.svelte.js';
  import { hangUp } from './themes/custom.js';
  import Home from './home/Home.svelte';
  import ProjectBoard from './projects/ProjectBoard.svelte';
  import ProjectDialog from './projects/ProjectDialog.svelte';
  import Projects from './projects/Projects.svelte';
  import Rewards from './rewards/Rewards.svelte';
  import Reward from './reward/Reward.svelte';
  import { Status, connection } from './shell/connection.svelte.js';
  import Titlebar from './shell/Titlebar.svelte';
  import Welcome from './shell/Welcome.svelte';
  import SkillTree from './skills/SkillTree.svelte';
  import Board from './tasks/Board.svelte';
  import TaskDialog from './tasks/TaskDialog.svelte';
  import Dialog from './ui/Dialog.svelte';
  import ServerForm from './shell/ServerForm.svelte';

  const PAGE_KEYS: [key: string, page: Page][] = [
    ['t', 'tasks'],
    ['p', 'projects'],
    ['l', 'skills'],
    ['r', 'rewards'],
    ['h', 'home'],
  ];

  onMount(() => {
    const offs = [game.start(), robot.start(), paintForRobot(), connection.start()];
    return () => offs.forEach((off) => off());
  });

  // Everything comes from the server, and is read again whenever it was out of reach.
  $effect(() => {
    if (!connection.round) return;
    untrack(() => {
      void game.load();
      void game.attempt(() => robot.refresh());
    });
  });

  // The pictures of the first room are ready before anybody opens the door to it.
  $effect(() => {
    if (!game.ready) return;
    const idle = requestIdleCallback(() => {
      const room = game.home?.rooms?.[0];
      if (room) preload(room.key, game.home?.furniture ?? []);
    });
    return () => cancelIdleCallback(idle);
  });

  let app: HTMLElement;
  const shake = (x: number, y: number, zoom = 1): void => {
    app.style.transform = x || y || zoom !== 1 ? `translate(${x}px, ${y}px) scale(${zoom})` : '';
  };

  // Before anything else reacts to a new theme, so that whoever reads its colors gets the new ones.
  $effect.pre(() => {
    // Themes that were made up, and those that are only an idea and can be tried on.
    const made = game.home?.themes?.filter((t) => t.tokens) ?? [];
    hangUp([...made, ...game.ideas.flatMap((i) => (i.theme && (i.approved || !i.decided) ? [i.theme] : []))]);
    document.documentElement.dataset.theme = game.theme;
    document.documentElement.dataset.layout = game.ui.layout;
  });

  // Runs in the capture phase, before the markdown editor or the webview can act on the key.
  function onkeydowncapture(e: KeyboardEvent): void {
    const page = PAGE_KEYS.find(([key]) => isShortcut(e, key))?.[1];
    if (!page && !isShortcut(e, 'n')) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat || !game.ready || game.popupOpen) return;
    if (page) game.go(page);
    else game.editing = 'new';
  }
</script>

<svelte:window {onkeydowncapture} />

<div class={['app', { behind: game.award }]} bind:this={app}>
  <Titlebar />
  {#if game.ready}
    {#if game.page === 'tasks'}
      <Board />
    {:else if game.page === 'skills'}
      <SkillTree {shake} />
    {:else if game.page === 'rewards'}
      <Rewards />
    {:else if game.page === 'home'}
      <Home />
    {:else if game.openProject}
      {#key game.openProject.id}<ProjectBoard project={game.openProject} />{/key}
    {:else}
      <Projects />
    {/if}
  {:else if connection.state.status !== Status.Online}
    <Welcome />
  {/if}
  {#if game.ready && connection.state.status !== Status.Online}
    <button type="button" class="lost" title={messageOf(connection.state.message)} onclick={() => (connection.settings = true)}>{connection.state.status === Status.Login ? 'Log in again' : 'Reconnecting'}</button>
  {/if}
  {#if game.error}
    <div class="error" role="alert"><button title="Dismiss" onclick={() => (game.error = '')}>{game.error}</button></div>
  {/if}
</div>

{#if connection.settings}
  <Dialog label="Server" width="440px" onclose={() => (connection.settings = false)}><div class="settings"><ServerForm /></div></Dialog>
{/if}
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

  /* While a reward plays, the app is one flat picture that can be shaken without being redrawn. */
  .behind {
    will-change: transform;
  }

  .settings {
    padding: 20px;
  }

  /* Whatever is on the screen can still be read, so it only says so quietly. */
  .lost {
    position: fixed;
    z-index: 10;
    left: 50%;
    top: 50px;
    transform: translateX(-50%);
    padding: 6px 14px;
    border: 1px solid var(--edge);
    border-radius: var(--radius-m);
    background: var(--plate);
    box-shadow: var(--shadow-lifted);
    color: var(--ember);
    font-size: 13px;
    font-weight: 500;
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
