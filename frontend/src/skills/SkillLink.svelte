<script lang="ts">
  import type { EdgeProps } from '@xyflow/svelte';
  import { game } from '../game.svelte.js';
  import { tree } from './tree.svelte.js';

  // Links run from the branch to its parent, the way shared XP does.
  let { source, sourceX, sourceY, targetX, targetY }: EdgeProps = $props();

  const child = $derived(game.tags.find((t) => String(t.id) === source));
  const tone = $derived(tree.toneOf(child?.id ?? tree.draft?.parentId ?? null));
  // The selected skill lights the path its XP travels: to its parent, then its grandparent.
  const sharing = $derived(!!child && tree.sharing.indexOf(child.id) >= 0 && tree.sharing.at(-1) !== child.id);
  const path = $derived(`M${sourceX} ${sourceY}L${targetX} ${targetY}`);
</script>

<g class={{ sharing, grown: child && child.level > 0 }} style:--tone={tone}>
  <path class="lip" d={path} transform="translate(0 1.5)" />
  <path class="channel" d={path} />
  <path class="lights" d={path} />
</g>

<style>
  path {
    fill: none;
    stroke-linecap: round;
  }

  .lip {
    stroke: var(--line);
    stroke-width: 9;
  }

  .channel {
    stroke: var(--edge);
    stroke-width: 9;
  }

  .lights {
    stroke: var(--led-off);
    stroke-width: 3;
    stroke-dasharray: 0.01 9;
    transition: stroke var(--quick);
  }

  .grown .lights {
    stroke: color-mix(in srgb, var(--tone) 60%, var(--edge));
  }

  .sharing .lights {
    stroke: var(--tone);
    filter: drop-shadow(0 0 3px var(--tone));
    animation: flow 700ms linear infinite;
  }

  @keyframes flow {
    to {
      stroke-dashoffset: -9.01;
    }
  }
</style>
