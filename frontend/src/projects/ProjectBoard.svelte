<script lang="ts">
  import { game, type Project } from '../game.svelte.js';
  import Board from '../tasks/Board.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import StatusGlyph from '../ui/StatusGlyph.svelte';

  let { project }: { project: Project } = $props();
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key !== 'Escape' || e.defaultPrevented || game.popupOpen) return;
    e.preventDefault();
    game.openProjectId = null;
  }}
/>

<header>
  <IconButton icon="back" label="All projects" onclick={() => (game.openProjectId = null)} />
  <StatusGlyph status={project.status} />
  <h1>{project.title}</h1>
  <IconButton icon="edit" label="Edit project" onclick={() => (game.editingProject = project)} />
</header>
<Board projectId={project.id} />

<style>
  header {
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px 20px 2px 16px;
  }

  h1 {
    min-width: 0;
    margin: 0 0 0 4px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 17px;
    font-family: var(--font-title);
    font-stretch: var(--title-stretch);
    font-weight: var(--title-weight);
  }

  @media (max-width: 640px) {
    header {
      padding: 0 8px 0 4px;
    }

    h1 {
      flex: 1;
    }
  }
</style>
