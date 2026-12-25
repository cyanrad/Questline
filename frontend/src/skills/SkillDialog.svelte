<script lang="ts">
  import { untrack } from 'svelte';
  import type { Detail } from '../../bindings/questline/core/tags/models.js';
  import { Tags } from '../../bindings/questline/api/index.js';
  import { game, messageOf, type Tag } from '../game.svelte.js';
  import { lineage } from '../lib/tree.js';
  import EditForm from '../ui/EditForm.svelte';
  import Icon from '../ui/Icon.svelte';
  import Picker from '../ui/Picker.svelte';
  import { preview } from '../ui/preview.svelte.js';
  import ColorPicker from './ColorPicker.svelte';
  import RemoveSkill from './RemoveSkill.svelte';
  import { ROOT } from './parents.js';
  import { tree } from './tree.svelte.js';

  let { tag, onclose }: { tag: Tag; onclose: () => void } = $props();

  const before = untrack(() => ({ name: tag.name, parentId: tag.parentId, color: tag.color }));
  let name = $state(before.name);
  let parentId = $state(before.parentId);
  let color = $state(before.color);
  let error = $state('');
  let removing = $state(false);

  const children = $derived(game.tags.filter((t) => t.parentId === tag.id));
  // A skill can't grow from itself or from one of its own branches.
  const parents = $derived([ROOT, ...game.tags.filter((t) => !lineage(game.tags, t.id).some((a) => a.id === tag.id))]);
  const parent = $derived(parents.find((p) => p.id === parentId) ?? ROOT);

  const detail = preview<Detail | null>(null, () => Tags.Detail(tag.id));
  const remaining = $derived(tag.next - tag.into);
  const points = (xp: number) => `${Math.round(xp / 1000).toLocaleString('en')} XP`;

  async function remove(): Promise<void> {
    await game.removeTag(tag.id, []);
  }

  async function removeAnd(moves: { id: number; parentId: number | null }[]): Promise<void> {
    try {
      await game.removeTag(tag.id, moves);
      onclose();
    } catch (e) {
      removing = false;
      error = messageOf(e);
    }
  }
</script>

{#if removing}
  <RemoveSkill {tag} {children} onback={() => (removing = false)} onconfirm={removeAnd} />
{:else}
  <EditForm
    label="Edit skill"
    bind:title={name}
    bind:error
    dirty={name !== before.name || parentId !== before.parentId || color !== before.color}
    save={() => game.saveTag(tag.id, name, parentId, color)}
    {remove}
    askRemove={children.length ? () => (removing = true) : undefined}
    {onclose}
  >
    <div class="row belongs">
      <Picker
        options={parents}
        labelOf={(p) => p.name}
        icon="skills"
        label="Parent"
        selected={parent}
        onpick={(p) => (parentId = p.id || null)}
      />
      {#if detail.value}
        <span class="total" title="{(remaining / 1000).toLocaleString('en')} XP to level {tag.level + 1}">
          {Math.floor(detail.value.xp / 1000).toLocaleString('en')} / {points(detail.value.xp + remaining)}
        </span>
      {/if}
    </div>

    <ColorPicker
      value={color}
      auto={tree.autoToneOf(tag.id, parentId)}
      autoLabel={parentId === null ? 'Automatic' : `Same as ${parent.name}`}
      onpick={(c) => (color = c)}
    />

    {#if detail.value?.branches?.length}
      <ul class="well" aria-label="Sub-skills">
        {#each detail.value.branches as branch (branch.id)}
          <li>
            <span class="name">{branch.name}</span>
            <span class="level" title="Level {branch.level}">{branch.level}</span>
            <span class="xp">{points(branch.xp)}</span>
          </li>
        {/each}
      </ul>
    {/if}

    {#if detail.value?.tasks?.length}
      <details>
        <summary title="Tasks behind this level">
          <Icon name="tasks" size={13} />{detail.value.tasks.length}
          <span class="arrow"><Icon name="back" size={12} /></span>
        </summary>
        <ul class="well">
          {#each detail.value.tasks as task (task.taskId)}
            <li><span class="name">{task.title}</span><span class="xp">{points(task.xp)}</span></li>
          {/each}
        </ul>
      </details>
    {/if}
  </EditForm>
{/if}

<style>
  .belongs {
    margin-top: -8px;
    justify-content: space-between;
  }

  .total {
    white-space: nowrap;
    color: var(--pearl);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  ul {
    flex: 0 1 auto;
    min-height: 40px;
    max-height: 216px;
    overflow-y: auto;
    margin: 0;
    padding: 6px 0;
    list-style: none;
    border-radius: var(--radius-m);
  }

  li {
    display: flex;
    align-items: baseline;
    gap: 12px;
    padding: 5px 14px;
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .level {
    font-weight: 600;
  }

  .level,
  .xp {
    font-variant-numeric: tabular-nums;
  }

  .xp {
    min-width: 72px;
    text-align: right;
    color: var(--text-soft);
    font-size: 13px;
  }

  details {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  summary {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    width: fit-content;
    color: var(--text-soft);
    cursor: pointer;
    list-style: none;
    border-radius: var(--radius-s);
  }

  summary:hover {
    color: var(--text);
  }

  .arrow {
    display: flex;
    transform: rotate(180deg);
    transition: transform var(--quick);
  }

  details[open] .arrow {
    transform: rotate(-90deg);
  }

  details[open] ul {
    margin-top: 9px;
  }
</style>
