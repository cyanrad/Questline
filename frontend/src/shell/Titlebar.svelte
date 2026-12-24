<script lang="ts">
  import { Window } from '@wailsio/runtime';
  import { onMount } from 'svelte';
  import { game, type Page } from '../game.svelte.js';
  import { depict } from '../home/art.js';
  import { connection } from './connection.svelte.js';
  import Currency from '../ui/Currency.svelte';
  import VerticalFilter from '../projects/VerticalFilter.svelte';
  import PixelNumber from '../ui/PixelNumber.svelte';
  import IconButton from '../ui/IconButton.svelte';

  const PAGES: { page: Page; label: string }[] = [
    { page: 'tasks', label: 'Tasks (Ctrl+T)' },
    { page: 'projects', label: 'Projects (Ctrl+P)' },
    { page: 'skills', label: 'Skills (Ctrl+L)' },
    { page: 'rewards', label: 'Rewards (Ctrl+R)' },
    { page: 'home', label: 'Home (Ctrl+H)' },
  ];

  let maximised = $state(false);

  const sync = async () => {
    maximised = await Window.IsMaximised();
  };
  const toggleMaximise = async () => {
    await Window.ToggleMaximise();
    await sync();
  };

  onMount(() => {
    void sync();
  });

  const counters = $derived([
    { kind: 'coin' as const, label: 'Coins', value: game.balances.coins },
    { kind: 'gem' as const, label: 'Gems', value: game.balances.gems },
    { kind: 'pearl' as const, label: 'Pearls', value: game.balances.pearls },
  ]);
</script>

<svelte:window onresize={sync} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<header ondblclick={(e) => e.target === e.currentTarget && toggleMaximise()}>
  <!-- Until the server has answered, there is nowhere to go and nothing to show. -->
  <nav class={{ unknown: !game.ready }} inert={!game.ready}>
    {#each PAGES as { page, label } (page)}
      <span class={{ fresh: game.fresh.has(page) }} data-tab={page}><IconButton
        icon={page === 'projects' ? 'project' : page}
        {label}
        lit={game.page === page}
        aria-current={game.page === page ? 'page' : undefined}
        onclick={() => game.go(page)}
      /></span>
    {/each}
    {#if game.page === 'tasks' || (game.page === 'projects' && !game.openProject)}
      <span class="filter"><VerticalFilter /></span>
    {/if}
  </nav>
  <div class={['counters', { unknown: !game.ready }]}>
    {#each counters as c (c.kind)}
      <span class="counter" title={c.label} data-counter={c.kind}>
        <Currency kind={c.kind} size={13} />
        <PixelNumber value={c.value} tone={c.value < 0 ? 'var(--danger)' : `var(--${c.kind})`} />
      </span>
    {/each}
  </div>
  <div class="controls">
    {#if game.medal}
      <img class="medal" {@attach depict(`medal-${game.medal.key}`)} alt={game.medal.name} title={game.medal.name} draggable="false" />
    {/if}
    <IconButton icon="server" label="Server" lit={connection.settings} onclick={() => (connection.settings = true)} />
    <IconButton icon="minimise" label="Minimize" onclick={() => Window.Minimise()} />
    <IconButton
      icon={maximised ? 'restore' : 'maximise'}
      label={maximised ? 'Restore' : 'Maximize'}
      tone="var(--status-done)"
      onclick={toggleMaximise}
    />
    <IconButton icon="close" label="Close to tray" tone="var(--danger)" onclick={() => Window.Close()} />
  </div>
</header>

<style>
  header {
    flex: none;
    display: grid;
    /* Equal sides keep the balances in the middle of the window. */
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    height: 46px;
    /* Clear of the frameless window's resize edges. */
    padding: 4px 12px 0;
    user-select: none;
    --wails-draggable: drag;
  }

  .unknown {
    visibility: hidden;
  }

  .counters {
    display: flex;
    gap: 26px;
  }

  .counter {
    display: flex;
    align-items: center;
    gap: 9px;
  }

  nav,
  .controls {
    display: flex;
    gap: 4px;
    --wails-draggable: no-drag;
  }

  nav {
    justify-self: start;
    margin-left: 4px;
  }

  .filter {
    margin-left: 8px;
  }

  [data-tab] {
    position: relative;
  }

  /* Something new is waiting there. */
  .fresh::after {
    content: '';
    position: absolute;
    top: 3px;
    right: 3px;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--ember);
    box-shadow: 0 0 6px var(--ember);
    pointer-events: none;
  }

  /* Small windows need every pixel between the pages and the balances. */
  @media (max-width: 760px) {
    nav {
      gap: 0;
      margin-left: 0;
    }

    .filter {
      margin-left: 4px;
    }

    .counters {
      gap: 18px;
    }
  }

  .controls {
    justify-self: end;
  }

  .medal {
    height: 42px;
    margin: -7px 10px -7px 0;
  }
</style>
