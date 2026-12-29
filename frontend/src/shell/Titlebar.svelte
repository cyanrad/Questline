<script lang="ts">
  import { Window } from '@wailsio/runtime';
  import { onMount } from 'svelte';
  import { game, type Page } from '../game.svelte.js';
  import { phone, touch } from '../lib/phone.js';
  import { depict } from '../home/art.js';
  import { connection } from './connection.svelte.js';
  import Currency from '../ui/Currency.svelte';
  import VerticalFilter from '../projects/VerticalFilter.svelte';
  import PixelNumber from '../ui/PixelNumber.svelte';
  import IconButton from '../ui/IconButton.svelte';

  const PAGES: { page: Page; label: string }[] = [
    { page: 'tasks', label: 'Tasks (Ctrl+T)' },
    { page: 'planner', label: 'Time blocks (Ctrl+B)' },
    { page: 'projects', label: 'Projects (Ctrl+P)' },
    { page: 'skills', label: 'Skills (Ctrl+L)' },
    { page: 'rewards', label: 'Rewards (Ctrl+R)' },
    { page: 'home', label: 'Home (Ctrl+H)' },
    { page: 'robot', label: 'Robot (Ctrl+O)' },
    // It needs a mouse and a keyboard.
    ...(touch ? [] : [{ page: 'dungeon' as const, label: 'Dungeon (Ctrl+G)' }]),
  ];

  /** Without a server there is only the dungeon, and the way back to where the server is chosen. */
  const away = (page: Page): boolean => !game.ready && page !== 'dungeon' && !(game.page === 'dungeon' && page === 'tasks');

  let maximised = $state(false);

  const sync = async () => {
    maximised = await Window.IsMaximised();
  };
  const toggleMaximise = async () => {
    await Window.ToggleMaximise();
    await sync();
  };

  onMount(() => {
    if (!phone) void sync();
  });

  const counters = $derived([
    { kind: 'coin' as const, label: 'Coins', value: game.balances.coins },
    { kind: 'gem' as const, label: 'Gems', value: game.balances.gems },
    { kind: 'pearl' as const, label: 'Pearls', value: game.balances.pearls },
  ]);
</script>

<svelte:window onresize={phone ? undefined : sync} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<header ondblclick={(e) => e.target === e.currentTarget && toggleMaximise()}>
  <!-- Until the server has answered, only the game that is played on this device has something to show. -->
  <div class="left">
  <nav>
    {#each PAGES as { page, label } (page)}
      <span class={{ fresh: game.fresh.has(page), unknown: away(page) }} inert={away(page)} data-tab={page}><IconButton
        icon={page === 'projects' ? 'project' : page}
        {label}
        lit={game.page === page}
        aria-current={game.page === page ? 'page' : undefined}
        onclick={() => game.go(page)}
      /></span>
    {/each}
  </nav>
    {#if game.ready && (game.page === 'tasks' || game.page === 'planner' || (game.page === 'projects' && !game.openProject))}
      <span class="filter"><VerticalFilter /></span>
    {/if}
  </div>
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
    <!-- It restarts the app, which would end a run in the dungeon. -->
    {#if connection.state.update && game.page !== 'dungeon'}
      <button
        type="button"
        class="update"
        title={`Restart as version ${connection.state.update}`}
        disabled={connection.updating}
        onclick={() => void game.attempt(connection.update)}
      >{connection.updating ? 'Updating' : 'Update'}</button>
    {/if}
    <IconButton icon="server" label="Server" lit={connection.settings} onclick={() => (connection.settings = true)} />
    {#if !phone}
    <IconButton icon="minimise" label="Minimize" onclick={() => Window.Minimise()} />
    <IconButton
      icon={maximised ? 'restore' : 'maximise'}
      label={maximised ? 'Restore' : 'Maximize'}
      tone="var(--status-done)"
      onclick={toggleMaximise}
    />
    <IconButton icon="close" label="Close to tray" tone="var(--danger)" onclick={() => Window.Close()} />
    {/if}
  </div>
</header>

<style>
  header {
    flex: none;
    display: grid;
    /* Equal sides keep the balances in the middle of the window. */
    grid-template-columns: 1fr auto 1fr;
    column-gap: 12px;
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
  .left,
  .controls {
    display: flex;
    gap: 4px;
    --wails-draggable: no-drag;
  }

  .left {
    justify-self: start;
    margin-left: 4px;
  }

  .filter {
    margin-left: 8px;
  }

  [data-tab] {
    position: relative;
  }

  .update {
    align-self: center;
    height: 24px;
    margin-right: 6px;
    padding: 0 10px;
    border: 1px solid color-mix(in srgb, var(--ember) 45%, transparent);
    border-radius: var(--radius-s);
    background: color-mix(in srgb, var(--ember) 12%, transparent);
    color: var(--ember);
    font-size: 12.5px;
    font-weight: 500;
    transition: border-color var(--quick), background var(--quick);
  }

  .update:is(:hover, :focus-visible):enabled {
    border-color: var(--ember);
    background: color-mix(in srgb, var(--ember) 20%, transparent);
  }

  .update:disabled {
    opacity: 0.6;
    cursor: default;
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
    nav,
    .left {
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

  /* On a phone the pages move to the bottom, where the thumb is. */
  @media (max-width: 640px) {
    header {
      /* The balances stay where they are, whether or not there is something on the left. */
      grid-template-columns: 1fr auto auto;
      gap: 8px;
      height: 50px;
      padding: 2px 6px 0;
    }

    .filter {
      margin-left: 4px;
    }

    .counters {
      gap: 16px;
    }

    .counter {
      gap: 6px;
    }

    .controls {
      align-items: center;
    }

    .medal {
      margin-right: 2px;
    }

    /* There isn't room for both. */
    .left:has(.filter) ~ .controls .medal,
    .controls:has(.update) .medal {
      display: none;
    }

    .update {
      height: 30px;
      margin-right: 0;
      padding: 0 8px;
    }

    nav {
      position: absolute;
      z-index: 3;
      inset: auto 0 0;
      height: calc(var(--tabs) + var(--cover-bottom));
      padding: 0 calc(6px + var(--cover-right)) var(--cover-bottom) calc(6px + var(--cover-left));
      border-top: 1px solid var(--edge);
      background: var(--plate);
      box-shadow: 0 1px 0 var(--bevel) inset;
    }

    [data-tab] {
      flex: 1;
      display: grid;
    }

    [data-tab] > :global(button) {
      width: 100%;
      height: 100%;
    }

    [data-tab] :global(svg) {
      width: 21px;
      height: 21px;
    }

    [data-tab].fresh::after {
      top: 12px;
      right: calc(50% - 17px);
    }
  }
</style>
