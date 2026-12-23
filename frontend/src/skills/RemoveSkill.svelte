<script lang="ts">
  import { untrack } from 'svelte';
  import { game, type Move, type Tag } from '../game.svelte.js';
  import { lineage } from '../lib/tree.js';
  import Dialog from '../ui/Dialog.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import Picker from '../ui/Picker.svelte';
  import { ROOT } from './parents.js';

  let {
    tag,
    children,
    onback,
    onconfirm,
  }: {
    tag: Tag;
    children: Tag[];
    onback: () => void;
    onconfirm: (moves: Move[]) => Promise<void>;
  } = $props();

  // Unless told otherwise, sub-skills move up to where the deleted skill was.
  let moves = $state<Record<number, number>>(
    untrack(() => Object.fromEntries(children.map((c) => [c.id, tag.parentId ?? ROOT.id]))),
  );
  let busy = $state(false);

  const everywhere = $derived([ROOT, ...game.tags.filter((t) => t.id !== tag.id)]);
  const inside = (id: number, branch: number) => lineage(game.tags, id).some((t) => t.id === branch);
  const placesFor = (child: Tag) => everywhere.filter((p) => !inside(p.id, child.id));
  const placeOf = (id: number) => everywhere.find((p) => p.id === moves[id]) ?? ROOT;
  /** The parent they all share, if they do. */
  const shared = $derived(new Set(Object.values(moves)).size === 1 ? placeOf(children[0].id) : null);

  function moveAll(to: number): void {
    // One of the sub-skills can take over the others. It keeps its own place.
    for (const child of children) if (!inside(to, child.id)) moves[child.id] = to;
  }

  async function confirm(): Promise<void> {
    if (busy) return;
    busy = true;
    await onconfirm(children.map((c) => ({ id: c.id, parentId: moves[c.id] || null })));
    busy = false;
  }
</script>

<Dialog label="Delete {tag.name}" width="480px" onclose={onback}>
  <div class="body">
    <header>
      <IconButton icon="back" label="Back" onclick={onback} />
      <h2>Move its sub-skills to</h2>
      <IconButton
        icon="trash"
        label="Move them and delete {tag.name}"
        tone="var(--danger)"
        lit
        disabled={busy}
        onclick={confirm}
      />
    </header>
    {#if children.length > 1}
      <div class="all">
        <Picker
          options={everywhere}
          labelOf={(p) => p.name}
          icon="skills"
          label="All of them"
          selected={shared}
          onpick={(p) => moveAll(p.id)}
        />
      </div>
    {/if}
    <ul>
      {#each children as child (child.id)}
        <li>
          <span>{child.name}</span>
          <Picker
            options={placesFor(child)}
            labelOf={(p) => p.name}
            icon="skills"
            label="Parent of {child.name}"
            selected={placeOf(child.id)}
            onpick={(p) => (moves[child.id] = p.id)}
          />
        </li>
      {/each}
    </ul>
  </div>
</Dialog>

<style>
  .body {
    padding: 14px 18px 18px;
  }

  header {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-left: -8px;
  }

  h2 {
    flex: 1;
    margin: 0;
    font-size: 17px;
    font-weight: 500;
  }

  .all {
    margin-top: 8px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--line);
  }

  ul {
    margin: 8px 0 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-items: center;
    gap: 16px;
    min-height: 34px;
  }

  li > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
