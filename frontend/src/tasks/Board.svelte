<script lang="ts">
  import { onMount } from 'svelte';
  import { game, Status, type Task } from '../game.svelte.js';
  import { asSortKey, sortTasks } from '../lib/sort.js';
  import { burn } from '../ui/burn.js';
  import Kanban from '../ui/Kanban.svelte';
  import { STATUSES } from '../ui/StatusGlyph.svelte';
  import Card from './Card.svelte';
  import FinishingCard from './FinishingCard.svelte';
  import Rehearsal from './Rehearsal.svelte';
  import SortMenu from './SortMenu.svelte';

  /** With a project, only its tasks show. */
  let { projectId }: { projectId?: number } = $props();

  // A burning card keeps its place in the column until it is gone. Only then do the others close the gap.
  const present = $derived([...game.tasks, ...game.burning]);
  const onShow = $derived(new Set(projectId === undefined ? game.shownProjects.map((p) => p.id) : [projectId]));
  const tasks = $derived(present.filter((t) => onShow.has(t.projectId)));
  const isAsking = (t: Task) => t.id === game.finishing?.id;
  const sortOf = (status: string) => asSortKey(game.ui.sort?.[status]);

  const columns = $derived(
    STATUSES.map((s) => {
      // A card that is asking how long it took is already in Done, on top where it can be seen.
      const asking = s.value === Status.Done ? tasks.filter(isAsking) : [];
      return { ...s, items: [...asking, ...sortTasks(tasks.filter((t) => t.status === s.value && !isAsking(t)), sortOf(s.value))] };
    }),
  );

  const isBurning = (id: number) => game.burning.some((t) => t.id === id);

  const flammable = (id: number) => (node: HTMLElement) => {
    const lit = $derived(isBurning(id));
    $effect(() => {
      if (!lit) return;
      const putOut = burn(node, () => game.burnt(id));
      return () => {
        putOut();
        // Leaving the board leaves nothing behind that would still be burning on the way back.
        queueMicrotask(() => game.burnt(id));
      };
    });
  };

  onMount(() => () => (game.finishing = null));
</script>

<Kanban
  {columns}
  nameOf={(t) => t.title}
  data={(t) => ({ 'data-task': t.id, 'data-boss': t.boss || undefined })}
  boss={(t) => !!t.boss}
  fixed={isAsking}
  inert={isBurning}
  attach={flammable}
  open={(t) => (game.editing = t)}
  move={(t, status) => void game.move(t, status as Status)}
>
  {#snippet tools(column)}
    <SortMenu value={sortOf(column.value)} onchange={(key) => game.setSort(column.value as Status, key)} />
  {/snippet}
  {#snippet card(task)}
    {#if isAsking(task)}<FinishingCard {task} />{:else}<Card {task} />{/if}
  {/snippet}
</Kanban>

<Rehearsal />
