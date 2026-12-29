<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { game, messageOf, type Page } from './game.svelte.js';
  import { isShortcut } from './lib/keys.js';
  import { touch } from './lib/phone.js';
  import { attend, matchBars } from './shell/phone.js';
  import { preload } from './home/art.js';
  import { paintForRobot } from './robot/paint.js';
  import Robot from './robot/Robot.svelte';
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
  import { planAgent } from './planner/agent.svelte.js';
  import Planner from './planner/Planner.svelte';
  import TaskDialog from './tasks/TaskDialog.svelte';
  import { run } from './dungeon/run.svelte.js';
  import Dialog from './ui/Dialog.svelte';
  import IconButton from './ui/IconButton.svelte';
  import ServerForm from './shell/ServerForm.svelte';

  const PAGE_KEYS: [key: string, page: Page][] = [
    ['t', 'tasks'],
    ['b', 'planner'],
    ['p', 'projects'],
    ['l', 'skills'],
    ['r', 'rewards'],
    ['h', 'home'],
    ['o', 'robot'],
    ['g', 'dungeon'],
  ];

  onMount(() => {
    const offs = [game.start(), robot.start(), planAgent.start(), paintForRobot(), connection.start(), attend()];
    return () => offs.forEach((off) => off());
  });

  // Everything comes from the server, and is read again whenever it was out of reach.
  $effect(() => {
    if (!connection.round) return;
    untrack(() => {
      void game.load();
      void game.attempt(() => robot.refresh());
      void game.attempt(() => planAgent.refresh());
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
    matchBars();
  });

  // Runs in the capture phase, before the markdown editor or the webview can act on the key.
  function onkeydowncapture(e: KeyboardEvent): void {
    // While somebody fights, every key belongs to the fight.
    if (run.active) return;
    const page = PAGE_KEYS.find(([key]) => isShortcut(e, key))?.[1];
    if (!page && !isShortcut(e, 'n')) return;
    // Ctrl+B belongs to Bold while writing Markdown.
    if (page === 'planner' && (e.target as Element)?.closest?.('[contenteditable]')) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat || game.popupOpen || (!game.ready && page !== 'dungeon') || (touch && page === 'dungeon')) return;
    if (page) game.go(page);
    else game.editing = 'new';
  }
</script>

<svelte:window {onkeydowncapture} />

<div class={['app', { behind: game.award }]} bind:this={app}>
  <Titlebar />
  {#if game.page === 'dungeon'}
    <!-- It is played on this device alone, so it needs no server. -->
    {#await import('./dungeon/Dungeon.svelte') then { default: Dungeon }}<Dungeon />{/await}
  {:else if game.ready}
    {#if game.page === 'tasks'}
      <Board />
    {:else if game.page === 'planner'}
      <Planner />
    {:else if game.page === 'skills'}
      <SkillTree {shake} />
    {:else if game.page === 'rewards'}
      <Rewards />
    {:else if game.page === 'home'}
      <Home />
    {:else if game.page === 'robot'}
      <Robot />
    {:else if game.openProject}
      {#key game.openProject.id}<ProjectBoard project={game.openProject} />{/key}
    {:else}
      <Projects />
    {/if}
    {#if touch && (game.page === 'tasks' || game.openProject)}
      <span class="new"><IconButton icon="add" label="New task" lit onclick={() => (game.editing = 'new')} /></span>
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
    padding: var(--cover-top) var(--cover-right) var(--cover-bottom) var(--cover-left);
  }

  /* Without a keyboard there is no shortcut for it. */
  .new {
    position: absolute;
    z-index: 3;
    right: calc(var(--cover-right) + 18px);
    bottom: calc(var(--cover-bottom) + 18px);
    display: grid;
    border: 1px solid var(--edge);
    border-radius: var(--radius-l);
    background: var(--plate);
    box-shadow: var(--shadow-lifted), 0 1px 0 var(--bevel) inset;
  }

  .new > :global(button) {
    width: 54px;
    height: 54px;
  }

  .new :global(svg) {
    width: 21px;
    height: 21px;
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
    top: calc(var(--cover-top) + 50px);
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
    bottom: calc(var(--cover-bottom) + 22px);
    transform: translateX(-50%);
    max-width: 70vw;
    padding: 9px 16px;
    border-radius: var(--radius-m);
    background: var(--plate);
    box-shadow: var(--shadow-lifted);
    color: var(--danger);
  }

  /* The pages are at the bottom, where the thumb is. See Titlebar.svelte. */
  @media (max-width: 640px) {
    .app {
      --tabs: 58px;
      padding-bottom: calc(var(--cover-bottom) + var(--tabs));
    }

    .new,
    .error {
      bottom: calc(var(--cover-bottom) + var(--tabs) + 16px);
    }

    .error {
      width: max-content;
      max-width: calc(100vw - 32px);
    }
  }
</style>
