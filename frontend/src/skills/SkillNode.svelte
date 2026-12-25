<script lang="ts" module>
  import type { Node } from '@xyflow/svelte';
  import type { Tag } from '../game.svelte.js';

  /** A node without a tag is the draft waiting for a name. */
  export type SkillNodeType = Node<{ tag: Tag | null }, 'skill'>;
</script>

<script lang="ts">
  import { Handle, NodeToolbar, Position, type NodeProps } from '@xyflow/svelte';
  import { formatDuration } from '../lib/duration.js';
  import { game } from '../game.svelte.js';
  import Currency from '../ui/Currency.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import PixelNumber from '../ui/PixelNumber.svelte';
  import SkillBadge from './SkillBadge.svelte';
  import { tree } from './tree.svelte.js';

  let { data }: NodeProps<SkillNodeType> = $props();

  const XP_SCALE = 1000;

  const tag = $derived(data.tag);
  const parentId = $derived(tag ? tag.parentId : (tree.draft?.parentId ?? null));
  const root = $derived(parentId === null);
  const tone = $derived(tree.toneOf(tag?.id ?? parentId));
  const naming = $derived(!tag);
  const selected = $derived(!!tag && tree.selected === tag.id);
  const refused = $derived(!!tag && tree.linking !== null && !tree.canLinkTo(tag.id));
  const target = $derived(!!tag && tree.linking !== null && !refused);
  let hovered = $state(false);
  /** What naming this one will cost. The first few skills are free. */
  const price = $derived(game.home?.skillPrice ?? 0);
  const hint = $derived(
    tag ? `${formatDuration(Math.ceil((tag.next - tag.into) / XP_SCALE))} to level ${tag.level + 1}` : undefined,
  );

  function nameField(node: HTMLInputElement): void {
    node.focus();
    node.select();
  }
</script>

<div
  class={['skill', { selected, refused, target, grown: tag && tag.level > 0 }]}
  onpointerenter={() => (hovered = true)}
  onpointerleave={() => (hovered = false)}
  role="presentation"
  data-skill={tag?.name ?? ''}
  title={hint}
>
  <SkillBadge
    level={tag?.level ?? null}
    fill={tag ? tag.into / tag.next : 0}
    {tone}
    {root}
    glow={selected || (target && hovered)}
  />
  {#if naming}
    <input
      class="nodrag nopan"
      type="text"
      aria-label="Skill name"
      maxlength="40"
      autocomplete="off"
      spellcheck="false"
      {@attach nameField}
      onkeydown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') void tree.submitName(e.currentTarget.value);
        else if (e.key === 'Escape') {
          e.preventDefault();
          tree.draft = null;
        }
      }}
      onblur={(e) => {
        // Clicking away may finish a free one, but it never spends anything.
        if (naming && (price === 0 || !e.currentTarget.value.trim())) void tree.submitName(e.currentTarget.value);
      }}
    />
    {#if price > 0}
      <span class="price" title="Enter to buy">
        <Currency kind="pearl" size={12} />
        <PixelNumber value={price} tone={game.balances.pearls >= price ? 'var(--pearl)' : 'var(--danger)'} still />
      </span>
    {/if}
  {:else}
    <span class="name">{tag!.name}</span>
  {/if}
</div>

{#if tag}
  <NodeToolbar isVisible={selected && !naming && tree.linking === null} position={Position.Top} offset={4}>
    <div class="tools" role="toolbar" aria-label={tag.name}>
      <IconButton icon="add" label="Add a branch" onclick={() => tree.startBranch(tag)} />
      <IconButton icon="edit" label="Edit" onclick={() => (game.editingSkill = tag.id)} />
      <IconButton icon="link" label="Move under another skill" onclick={() => (tree.linking = tag.id)} />
    </div>
  </NodeToolbar>
{/if}

<!-- Links attach at the center and are drawn underneath, so these only mark a position. -->
<Handle type="source" position={Position.Top} isConnectable={false} />
<Handle type="target" position={Position.Top} isConnectable={false} />

<style>
  .skill {
    position: relative;
    width: 88px;
    height: 88px;
    margin: 4px;
    transition: opacity var(--quick);
  }

  .target {
    cursor: pointer;
  }

  .refused {
    opacity: 0.3;
  }

  .name,
  input {
    position: absolute;
    top: calc(100% + 5px);
    left: 50%;
    transform: translateX(-50%);
    font-size: 14px;
    font-weight: 500;
    line-height: 1.25;
    text-align: center;
  }

  .name {
    width: max-content;
    max-width: 150px;
    overflow-wrap: anywhere;
    color: var(--text-soft);
    text-shadow: 0 0 4px var(--bg), 0 0 4px var(--bg), 0 1px 6px var(--bg);
  }

  .grown .name,
  .selected .name {
    color: var(--text);
  }

  input {
    width: 150px;
    padding: 3px 8px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-s);
    outline: 0;
    background: var(--well);
  }

  .price {
    position: absolute;
    top: calc(100% + 40px);
    left: 50%;
    display: flex;
    align-items: center;
    gap: 7px;
    transform: translateX(-50%);
  }

  .tools {
    display: flex;
    padding: 4px;
    background: var(--plate);
    border-radius: var(--radius-m);
    box-shadow: var(--shadow-lifted);
  }
</style>
