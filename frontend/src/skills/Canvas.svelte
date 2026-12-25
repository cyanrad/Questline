<script lang="ts">
  import { Background, BackgroundVariant, SvelteFlow, useSvelteFlow, useViewport, type Edge } from '@xyflow/svelte';
  import { onMount, untrack } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { game } from '../game.svelte.js';
  import { DOT, type Point, placeRoot, snap } from '../lib/placement.js';
  import IconButton from '../ui/IconButton.svelte';
  import SkillLink from './SkillLink.svelte';
  import SkillNode, { type SkillNodeType } from './SkillNode.svelte';
  import { tree } from './tree.svelte.js';

  const DRAFT = 'draft';
  // Its corner snaps to the dots, so half of it has to be a whole number of them for its middle to do the same.
  const NODE_SIZE = 4 * DOT;
  const nodeTypes = { skill: SkillNode };
  const edgeTypes = { skill: SkillLink };

  const flow = useSvelteFlow();
  const view = useViewport();

  let nodes = $state.raw<SkillNodeType[]>([]);
  let edges = $state.raw<Edge[]>([]);
  let root: HTMLElement;
  let pointer = $state({ x: 0, y: 0 });
  let dragging = $state(false);

  // The flow keeps its own measurements on each node, so update nodes instead of replacing them.
  $effect(() => {
    const { tags } = game;
    const { draft } = tree;
    untrack(() => {
      const known = new Map(nodes.map((n) => [n.id, n]));
      const node = (id: string, { x, y }: Point, tag: SkillNodeType['data']['tag']): SkillNodeType => ({
        ...known.get(id),
        id,
        type: 'skill',
        position: { x, y },
        data: { tag },
        // Known sizes keep a new node from being hidden, and unfocusable, until it is measured.
        width: NODE_SIZE,
        height: NODE_SIZE,
        draggable: !!tag,
        ariaLabel: tag?.name,
      });
      nodes = tags.map((t) => node(String(t.id), snap(t), t));
      edges = tags
        .filter((t) => t.parentId !== null)
        .map((t) => ({ id: `${t.id}`, type: 'skill', source: String(t.id), target: String(t.parentId) }));
      if (!draft) return;
      nodes = [...nodes, node(DRAFT, draft, null)];
      if (draft.parentId !== null) {
        edges = [...edges, { id: DRAFT, type: 'skill', source: DRAFT, target: String(draft.parentId) }];
      }
    });
  });

  // A new branch may land outside the view, and what can be done with a skill is above it. Glide just far enough
  // to bring it in.
  $effect(() => {
    const { draft, selected } = tree;
    untrack(() => {
      const tag = game.tags.find((t) => t.id === selected);
      const spot = draft ?? (tag && snap(tag));
      if (!spot) return;
      const { x, y, zoom } = view.current;
      const margin = 110;
      const nudge = (at: number, size: number) =>
        Math.min(Math.max(at, Math.min(margin, size / 2)), Math.max(size - margin, size / 2)) - at;
      const dx = nudge(spot.x * zoom + x, root.clientWidth);
      const dy = nudge(spot.y * zoom + y, root.clientHeight);
      if (dx || dy) void flow.setViewport({ x: x + dx, y: y + dy, zoom }, { duration: prefersReducedMotion.current ? 0 : 260 });
    });
  });

  // The line that follows the pointer while a new parent is being chosen, in screen pixels.
  const loose = $derived.by(() => {
    const tag = game.tags.find((t) => t.id === tree.linking);
    if (!tag) return null;
    const { x, y, zoom } = view.current;
    const at = snap(tag);
    return { x: at.x * zoom + x, y: at.y * zoom + y, tone: tree.toneOf(tag.id) };
  });

  function track(e: PointerEvent): void {
    const box = root.getBoundingClientRect();
    pointer = { x: e.clientX - box.x, y: e.clientY - box.y };
  }

  function addInView(): void {
    const box = root.getBoundingClientRect();
    tree.startRoot(placeRoot(flow.screenToFlowPosition({ x: box.x + box.width / 2, y: box.y + box.height / 2 }), game.tags.map(snap)));
  }

  onMount(() => () => tree.reset());
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key !== 'Escape' || game.popupOpen) return;
    if (tree.linking !== null || tree.draft) e.preventDefault();
    if (tree.linking !== null) tree.linking = null;
    else tree.reset();
  }}
/>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class={['canvas', { linking: tree.linking !== null, dragging }]}
  bind:this={root}
  onpointermove={track}
  ondblclick={(e) => {
    if ((e.target as Element).closest('.svelte-flow__pane') && !(e.target as Element).closest('.svelte-flow__node')) {
      tree.startRoot(flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
    }
  }}
>
  <SvelteFlow
    bind:nodes
    bind:edges
    {nodeTypes}
    {edgeTypes}
    nodeOrigin={[0.5, 0.5]}
    snapGrid={[DOT, DOT]}
    fitView={!tree.viewport}
    fitViewOptions={{ padding: 0.25, maxZoom: 1 }}
    initialViewport={tree.viewport}
    minZoom={0.2}
    maxZoom={2}
    nodesConnectable={false}
    nodesDraggable={tree.linking === null}
    elementsSelectable={false}
    zoomOnDoubleClick={false}
    deleteKey={[]}
    selectionKey={[]}
    proOptions={{ hideAttribution: true }}
    onnodeclick={({ node }) => {
      const id = Number(node.id);
      if (tree.linking === null) {
        if (node.id !== DRAFT) tree.select(id);
      } else if (tree.canLinkTo(id)) void tree.linkTo(id);
    }}
    onpaneclick={() => {
      // Empty space means no parent.
      if (tree.linking !== null) void tree.linkTo(null);
      else if (!tree.draft) tree.select(null);
    }}
    onnodedragstart={() => (dragging = true)}
    onnodedragstop={({ targetNode }) => {
      dragging = false;
      if (targetNode) void tree.place(Number(targetNode.id), targetNode.position);
    }}
    onmoveend={(_, viewport) => (tree.viewport = viewport)}
  >
    <Background variant={BackgroundVariant.Dots} gap={DOT} size={1.4} bgColor="transparent" patternColor="var(--dots)" />
  </SvelteFlow>

  {#if loose}
    <svg class="loose" style:--tone={loose.tone} aria-hidden="true">
      <line x1={loose.x} y1={loose.y} x2={pointer.x} y2={pointer.y} />
    </svg>
  {/if}

  {#if game.tags.length === 0 && !tree.draft}
    <button class="first" type="button" title="New skill" aria-label="New skill" onclick={addInView}>
      <svg viewBox="-44 -44 88 88" aria-hidden="true">
        <path d="M0-41 35.5-20.5V20.5L0 41-35.5 20.5V-20.5Z" />
        <path class="plus" d="M0-9V9M-9 0H9" />
      </svg>
    </button>
  {:else}
    <div class="corner"><IconButton icon="add" label={game.home?.skillPrice ? `New skill (${game.home.skillPrice} pearls)` : 'New skill'} onclick={addInView} /></div>
  {/if}
</div>

<style>
  .canvas {
    position: absolute;
    inset: 0;
    user-select: none;
  }

  .canvas :global {
    .svelte-flow {
      background: none;
    }

    .svelte-flow__handle {
      top: 50%;
      left: 50%;
      width: 1px;
      height: 1px;
      min-width: 0;
      min-height: 0;
      border: 0;
      opacity: 0;
      transform: translate(-50%, -50%);
      pointer-events: none;
    }

    .svelte-flow__node:focus-visible {
      outline: none;
    }

    .svelte-flow__node:focus-visible .bevel {
      stroke: var(--text);
      stroke-width: 2;
    }
  }

  .canvas :global(.svelte-flow__background circle) {
    transition: fill var(--quick);
  }

  /* The dots light up to show where it can go. */
  .dragging :global(.svelte-flow__background circle) {
    fill: var(--groove);
  }

  .linking :global(.svelte-flow__pane) {
    cursor: crosshair;
  }

  .loose {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }

  line {
    stroke: var(--tone);
    stroke-width: 3;
    stroke-linecap: round;
    stroke-dasharray: 0.01 9;
    filter: drop-shadow(0 0 3px var(--tone));
  }

  .corner {
    position: absolute;
    top: 10px;
    right: 10px;
  }

  .first {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 88px;
    height: 88px;
    transform: translate(-50%, -50%);
    color: var(--groove);
    transition: color var(--quick);
  }

  .first:hover {
    color: var(--text);
  }

  .first path {
    fill: var(--plate);
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linejoin: round;
    stroke-dasharray: 4 5;
  }

  .first .plus {
    fill: none;
    stroke-width: 2.5;
    stroke-linecap: round;
    stroke-dasharray: none;
  }
</style>
