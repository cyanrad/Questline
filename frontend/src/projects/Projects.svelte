<script lang="ts">
  import { flip } from 'svelte/animate';
  import { game, ProjectStatus } from '../game.svelte.js';
  import Currency from '../ui/Currency.svelte';
  import Icon from '../ui/Icon.svelte';
  import Leds from '../ui/Leds.svelte';
  import { PROJECT_STATUSES } from '../ui/StatusGlyph.svelte';
  import StatusGlyph from '../ui/StatusGlyph.svelte';
  import { toneOf } from './verticals.js';

  // What is being worked on comes first, and what is finished last.
  const ORDER: string[] = [
    ProjectStatus.InProgress, ProjectStatus.Todo, ProjectStatus.Blocked, ProjectStatus.Indefinite, ProjectStatus.Done,
  ];
  const projects = $derived(
    game.shownProjects.toSorted(
      (a, b) =>
        ORDER.indexOf(a.status) - ORDER.indexOf(b.status) ||
        b.importance - a.importance ||
        a.title.localeCompare(b.title),
    ),
  );
  const labelOf = (status: string) => PROJECT_STATUSES.find((s) => s.value === status)!.label;
</script>

<main>
  {#each projects as p (p.id)}
    <!-- The name is the button for the keyboard. With the mouse, all of the card is. -->
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div
      class="card"
      style:--vertical={toneOf(p.vertical)}
      data-project={p.id}
      animate:flip={{ duration: 220 }}
      onclick={() => (game.editingProject = p)}
    >
      <span class="head">
        <button type="button" class="title" aria-label="Edit {p.title}">{p.title}</button>
        <span title={labelOf(p.status)}><StatusGlyph status={p.status} /></span>
      </span>
      <span class="foot">
        <span class="ratings">
          <span title="Importance {p.importance}"><Leds rating="importance" value={p.importance} /></span>
          {#if p.scale}<span title="Scale {p.scale}"><Leds rating="scale" value={p.scale} /></span>{/if}
        </span>
        <button
          type="button"
          class="tickets"
          title="Finished tasks. Click to see its board"
          aria-label="Open the board of {p.title}, {p.tickets} finished tasks"
          onclick={(e) => {
            e.stopPropagation();
            game.openProjectId = p.id;
          }}
        >
          <Icon name="ticket" size={14} />{p.tickets}
        </button>
        {#if p.scale}
          <span class="gems" title={p.status === ProjectStatus.Done ? 'Earned gems' : 'Gems if finished now'}>
            <Currency kind="gem" size={12} />{p.gems}
          </span>
        {/if}
      </span>
    </div>
  {/each}
  <button
    type="button"
    class="new"
    title="New project"
    aria-label="New project"
    onclick={() => (game.editingProject = 'new')}
  >
    <Icon name="add" size={18} />
  </button>
</main>

<style>
  main {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
    grid-auto-rows: 116px;
    align-content: start;
    gap: var(--board-gap);
    padding: 10px 20px 20px;
  }

  .card,
  .new {
    border-radius: var(--radius-l);
    transition: border-color var(--quick), color var(--quick);
  }

  .card {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 16px 17px;
    cursor: pointer;
    background: var(--plate);
    border: 1.5px solid color-mix(in srgb, var(--vertical) 62%, transparent);
    box-shadow: var(--shadow-plate);
  }

  .card:hover {
    border-color: var(--vertical);
  }

  .new {
    display: grid;
    place-items: center;
    background: var(--well);
    border: 1px solid var(--edge);
    box-shadow: var(--shadow-well);
    color: var(--groove);
  }

  .new:hover {
    color: var(--text);
  }

  .head {
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }

  .title {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    font-size: 16px;
    font-family: var(--font-title);
    font-stretch: var(--title-stretch);
    font-weight: var(--title-weight);
    line-height: 1.3;
    overflow-wrap: anywhere;
    text-align: left;
  }

  .foot,
  .ratings,
  .tickets,
  .gems {
    display: flex;
    align-items: center;
  }

  .foot {
    gap: 16px;
    line-height: 1;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .ratings {
    gap: 12px;
    margin-right: auto;
  }

  .ratings > span {
    display: flex;
  }

  .tickets {
    gap: 6px;
    /* Easy to hit, without taking up more room. */
    margin: -8px;
    padding: 8px;
    border-radius: var(--radius-s);
    color: var(--text-soft);
    font-weight: inherit;
    transition: color var(--quick), background var(--quick);
  }

  .tickets:is(:hover, :focus-visible) {
    color: var(--text);
    background: var(--tint);
  }

  .gems {
    gap: 6px;
    color: var(--gem);
  }
</style>
