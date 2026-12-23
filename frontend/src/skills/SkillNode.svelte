<script lang="ts" module>
  import type { Node } from '@xyflow/svelte';
  import type { Tag } from '../game.svelte.js';

  /** A node without a tag is the draft waiting for a name. */
  export type SkillNodeType = Node<{ tag: Tag | null }, 'skill'>;
</script>

<script lang="ts">
  import { Handle, NodeToolbar, Position, type NodeProps } from '@xyflow/svelte';
  import { formatDuration } from '../lib/duration.js';
  import { ringPoints } from '../lib/tree.js';
  import IconButton from '../ui/IconButton.svelte';
  import PixelNumber from '../ui/PixelNumber.svelte';
  import { tree } from './tree.svelte.js';

  let { data }: NodeProps<SkillNodeType> = $props();

  const LIGHTS = 24;
  const XP_SCALE = 1000;

  const tag = $derived(data.tag);
  const parentId = $derived(tag ? tag.parentId : (tree.draft?.parentId ?? null));
  const root = $derived(parentId === null);
  const tone = $derived(tree.toneOf(tag?.id ?? parentId));
  const lit = $derived(tag ? Math.floor((tag.into / tag.next) * LIGHTS) : 0);
  // Every tenth level adds a rank mark above the skill.
  const rank = $derived(tag ? Math.floor(tag.level / 10) : 0);
  const naming = $derived(!tag || tree.renaming === tag.id);
  const selected = $derived(!!tag && tree.selected === tag.id);
  const refused = $derived(!!tag && tree.linking !== null && !tree.canLinkTo(tag.id));
  const hint = $derived(
    tag ? `${formatDuration(Math.ceil((tag.next - tag.into) / XP_SCALE))} to level ${tag.level + 1}` : undefined,
  );

  let deleting = $state(false);

  const outline = (radius: number) =>
    root
      ? `M${ringPoints(6, radius, true).map((p) => `${p.x} ${p.y}`).join('L')}Z`
      : `M0 ${-radius}A${radius} ${radius} 0 1 1 0 ${radius}A${radius} ${radius} 0 1 1 0 ${-radius}Z`;

  function nameField(node: HTMLInputElement): void {
    node.focus();
    node.select();
  }
</script>

<div
  class={['skill', { selected, refused, target: tag && tree.linking !== null && !refused, grown: tag && tag.level > 0 }]}
  style:--tone={tone}
  data-skill={tag?.name ?? ''}
  title={hint}
>
  <svg viewBox="-44 -44 88 88" aria-hidden="true">
    <path class="plate" d={outline(41)} />
    <path class="bevel" d={outline(40)} />
    {#each ringPoints(LIGHTS, 33, root) as p, i (i)}
      <circle class={{ on: i < lit }} cx={p.x} cy={p.y} r="1.9" />
    {/each}
    <path class="core" d={outline(25)} />
    {#each { length: Math.min(rank, 5) }, i}
      <path class="rank" transform="translate({(i - (Math.min(rank, 5) - 1) / 2) * 13} -41)" d="M0-6 6 0 0 6-6 0Z" />
    {/each}
  </svg>
  <div class="level">
    {#if tag}<PixelNumber value={tag.level} tone={tag.level ? 'var(--text)' : 'var(--groove)'} />{/if}
  </div>
  {#if naming}
    <input
      class="nodrag nopan"
      type="text"
      aria-label="Skill name"
      maxlength="40"
      autocomplete="off"
      spellcheck="false"
      value={tag?.name ?? ''}
      {@attach nameField}
      onkeydown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') void tree.submitName(e.currentTarget.value);
        else if (e.key === 'Escape') tree.draft = tree.renaming = null;
      }}
      onblur={(e) => {
        if (naming) void tree.submitName(e.currentTarget.value);
      }}
    />
  {:else}
    <span class="name">{tag!.name}</span>
  {/if}
</div>

{#if tag}
  <NodeToolbar isVisible={selected && !naming && tree.linking === null} position={Position.Top} offset={8}>
    <div class="tools" role="toolbar" aria-label={tag.name}>
      <IconButton icon="add" label="Add a branch" onclick={() => tree.startBranch(tag)} />
      <IconButton icon="edit" label="Rename" onclick={() => (tree.renaming = tag.id)} />
      <IconButton icon="link" label="Move under another skill" onclick={() => (tree.linking = tag.id)} />
      <IconButton
        icon="trash"
        label={deleting ? 'Click again to delete' : 'Delete'}
        tone="var(--danger)"
        lit={deleting}
        onclick={() => {
          if (deleting) void tree.remove(tag.id);
          deleting = !deleting;
        }}
        onblur={() => (deleting = false)}
      />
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
    transition: opacity var(--quick);
  }

  svg {
    position: absolute;
    inset: 0;
    overflow: visible;
  }

  .plate {
    fill: var(--plate);
    stroke: var(--edge);
    stroke-width: 2;
    filter: drop-shadow(0 5px 9px #0009);
  }

  .bevel {
    fill: none;
    stroke: color-mix(in srgb, var(--tone) 40%, transparent);
    transition: stroke var(--quick);
  }

  circle {
    fill: var(--led-off);
  }

  .on {
    fill: var(--tone);
    filter: drop-shadow(0 0 2.5px var(--tone));
  }

  .core {
    fill: var(--well);
    stroke: var(--edge);
    stroke-width: 1.5;
  }

  .grown .core {
    fill: color-mix(in srgb, var(--tone) 24%, var(--well));
    stroke: color-mix(in srgb, var(--tone) 55%, var(--edge));
  }

  .rank {
    fill: var(--tone);
    stroke: var(--bg);
    stroke-width: 1.5;
  }

  .skill:hover .bevel {
    stroke: color-mix(in srgb, var(--tone) 80%, transparent);
  }

  .selected .bevel,
  .target:hover .bevel {
    stroke: var(--tone);
    stroke-width: 2;
    filter: drop-shadow(0 0 6px var(--tone));
  }

  .target {
    cursor: pointer;
  }

  .refused {
    opacity: 0.3;
  }

  .level {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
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

  .tools {
    display: flex;
    padding: 4px;
    background: var(--plate);
    border-radius: var(--radius-m);
    box-shadow: var(--shadow-lifted);
  }
</style>
