<script lang="ts">
  import { game, ProjectStatus } from '../game.svelte.js';
  import IconButton from '../ui/IconButton.svelte';
  import Kanban from '../ui/Kanban.svelte';
  import { PROJECT_STATUSES } from '../ui/StatusGlyph.svelte';
  import ProjectCard from './ProjectCard.svelte';
  import { toneOf } from './verticals.js';

  const columns = $derived(
    PROJECT_STATUSES.map((s) => ({
      ...s,
      items: game.shownProjects
        .filter((p) => p.status === s.value)
        .sort((a, b) => b.importance - a.importance || a.title.localeCompare(b.title)),
    })),
  );
</script>

<Kanban
  {columns}
  nameOf={(p) => `Edit ${p.title}`}
  data={(p) => ({ 'data-project': p.id })}
  rim={(p) => toneOf(p.vertical)}
  open={(p) => (game.editingProject = p)}
  move={(p, status) => void game.moveProject(p, status as ProjectStatus)}
>
  {#snippet tools(column)}
    {#if column.value === ProjectStatus.Todo}<IconButton icon="add" label="New project" onclick={() => (game.editingProject = 'new')} />{/if}
  {/snippet}
  {#snippet card(project)}
    <ProjectCard {project} />
  {/snippet}
</Kanban>
