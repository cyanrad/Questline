<script lang="ts">
  import { game, ProjectStatus, type Project } from '../game.svelte.js';
  import Currency from '../ui/Currency.svelte';
  import Icon from '../ui/Icon.svelte';
  import Leds from '../ui/Leds.svelte';

  let { project }: { project: Project } = $props();
</script>

<span class="title">{project.title}</span>
<span class="foot">
  <span class="ratings">
    <span title="Importance {project.importance}"><Leds rating="importance" value={project.importance} /></span>
    {#if project.scale}<span title="Scale {project.scale}"><Leds rating="scale" value={project.scale} /></span>{/if}
  </span>
  <span class="counts">
    <!-- It keeps its clicks to itself, so it neither opens the card nor picks it up. -->
    <button
      type="button"
      class="tickets"
      title="Finished tasks. Click to see its board"
      aria-label="Open the board of {project.title}, {project.tickets} finished tasks"
      onpointerdown={(e) => e.stopPropagation()}
      onclick={(e) => {
        e.stopPropagation();
        game.openProjectId = project.id;
      }}
    >
      <Icon name="ticket" size={14} />{project.tickets}
    </button>
    {#if project.scale}
      <span class="gems" title={project.status === ProjectStatus.Done ? 'Earned gems' : 'Gems if finished now'}>
        <Currency kind="gem" size={12} />{project.gems}
      </span>
    {/if}
  </span>
</span>

<style>
  .title {
    font-size: 15px;
    font-family: var(--font-title);
    font-stretch: var(--title-stretch);
    font-weight: var(--title-weight);
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .foot,
  .ratings,
  .counts,
  .tickets,
  .gems {
    display: flex;
    align-items: center;
  }

  /* What doesn't fit beside the ratings goes below them, on the right. */
  .foot {
    position: relative;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 9px 14px;
    margin-top: auto;
    padding-top: 14px;
    line-height: 1;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .ratings {
    gap: 5px 12px;
    margin-right: auto;
  }

  .counts {
    gap: 14px;
  }

  .ratings > span {
    display: flex;
  }

  .tickets {
    position: relative;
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
