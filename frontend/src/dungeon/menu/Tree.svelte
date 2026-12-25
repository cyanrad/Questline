<script lang="ts">
  import { inkBitmap, inkImage } from '../../bosses/image.js';
  import { ringPoints } from '../../lib/tree.js';
  import { DIVISIONS, EMBLEMS } from '../data/divisions.ts';
  import { NODE_GLYPHS } from '../data/glyphs.ts';
  import { LINES, NODES, TREES, nodesOf, type Division, type NodeId } from '../data/nodes.ts';
  import { canOpen, close, closing, open, type Hero } from '../rules/hero.ts';
  import Glyph from './Glyph.svelte';

  let { hero, locked, onchange }: { hero: Hero; /** Nothing can be changed in the middle of a run. */ locked: boolean; onchange: () => void } = $props();

  const UNIT = 72;
  const LIGHTS = 20;
  const tone = (division: Division): string => `var(${DIVISIONS[division].tone})`;
  /** The middle and the size of the emblem behind the nodes of each division. */
  const PLACES = [[0, 0, 350], [-392, 0, 400], [392, 0, 400], [0, 292, 350]];
  const divisions = $derived<readonly Division[]>(TREES[hero.class]);
  const ids = $derived(nodesOf(hero.class));
  const lines = $derived(LINES.filter(([a]) => divisions.includes(NODES[a].division)));
  const points = ringPoints(LIGHTS, 25, false);

  let tree = $state<HTMLElement>();
  let hovered = $state<NodeId | null>(null);
  const shown = $derived(hovered ? NODES[hovered] : null);
  const isOpen = (id: NodeId): boolean => hero.nodes.includes(id);
  /** What a click would take away. */
  const falling = $derived(hovered && !locked ? closing(hero, hovered) : []);

  const at = (id: NodeId): [number, number] => [NODES[id].at[0] * UNIT, NODES[id].at[1] * UNIT];
  function line([a, b]: [NodeId, NodeId]): string {
    const [[x1, y1], [x2, y2]] = [at(a), at(b)];
    // The two far ends meet above everything else.
    if (x2 - x1 > 800) return `M${x1} ${y1}V-122Q${x1} -158 ${x1 + 36} -158H${x2 - 36}Q${x2} -158 ${x2} -122V${y2}`;
    return `M${x1} ${y1}L${x2} ${y2}`;
  }

  function press(id: NodeId): void {
    if (locked) return;
    if (isOpen(id)) close(hero, id);
    else if (!open(hero, id)) return;
    onchange();
  }
</script>

<div class="tree" bind:this={tree}>
  <svg viewBox="-552 -196 1104 640" role="group" aria-label="Skill tree">
    {#if tree}
      {#each divisions as division, i (division)}
        {const [x, y, size] = $derived(PLACES[i])}
        {#await inkBitmap(inkImage(division, EMBLEMS[division], DIVISIONS[division].tone, true, tree), size) then src}
          <image class="emblem" href={src} x={x - size / 2} y={y - size / 2} width={size} height={size} />
        {/await}
      {/each}
    {/if}
    {#each lines as pair (pair.join())}
      <g class={['link', { on: isOpen(pair[0]) && isOpen(pair[1]), near: isOpen(pair[0]) !== isOpen(pair[1]) }]} style:--tone={tone(NODES[pair[1]].division === divisions[0] ? NODES[pair[0]].division : NODES[pair[1]].division)}>
        <path class="lip" d={line(pair)} transform="translate(0 1.5)" />
        <path class="channel" d={line(pair)} />
        <path class="lights" d={line(pair)} />
      </g>
    {/each}
    {#each ids as id (id)}
      {const [x, y] = $derived(at(id))}
      {const on = $derived(isOpen(id))}
      <g
        class={['node', { on, colored: NODES[id].division !== divisions[0], can: !locked && canOpen(hero, id), falls: falling.includes(id) && falling.length > 1, hovered: hovered === id }]}
        transform="translate({x} {y})"
        style:--tone={tone(NODES[id].division)}
        role="button"
        tabindex="0"
        aria-label={NODES[id].name}
        aria-pressed={on}
        onclick={() => press(id)}
        onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), press(id))}
        onpointerenter={() => (hovered = id)}
        onpointerleave={() => (hovered = null)}
        onfocus={() => (hovered = id)}
        onblur={() => (hovered = null)}
      >
        <circle class="plate" r="33" />
        <circle class="bevel" r="32" />
        {#each points as p, i (i)}<circle class="led" cx={p.x} cy={p.y} r="1.7" style:transition-delay="{i * 14}ms" />{/each}
        <circle class="core" r="20" />
        <g class="glyph" transform="translate(-13.5 -13.5)"><Glyph glyph={NODE_GLYPHS[id]} size={27} /></g>
      </g>
    {/each}
  </svg>

  <div class="about" aria-live="polite">
    {#if shown}
      <h3 style:--tone={tone(shown.division)}>{shown.name}{#if DIVISIONS[shown.division].name}<small>{DIVISIONS[shown.division].name}</small>{/if}</h3>
      <p>{shown.text}</p>
    {/if}
  </div>
</div>

<style>
  .tree {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  svg {
    flex: 1;
    min-height: 0;
    width: 100%;
    overflow: visible;
  }

  .emblem {
    opacity: 0.4;
    pointer-events: none;
  }

  path {
    fill: none;
    stroke-linecap: round;
  }

  .lip {
    stroke: var(--line);
    stroke-width: 8;
  }

  .channel {
    stroke: var(--edge);
    stroke-width: 8;
  }

  .lights {
    stroke: var(--led-off);
    stroke-width: 2.8;
    stroke-dasharray: 0.01 8.4;
    transition: stroke 300ms;
  }

  .near .lights {
    stroke: color-mix(in srgb, var(--tone) 45%, var(--led-off));
  }

  .link.on .lights {
    stroke: var(--tone);
    filter: drop-shadow(0 0 3px var(--tone));
  }

  .node {
    cursor: default;
    outline: 0;
    color: var(--groove);
    transition: color 200ms;
  }

  /* Even closed nodes show whose they are. */
  .colored {
    color: color-mix(in srgb, var(--tone) 42%, var(--groove));
  }

  .colored .led {
    fill: color-mix(in srgb, var(--tone) 24%, var(--led-off));
  }

  .can,
  .node.on {
    cursor: pointer;
  }

  .plate {
    fill: var(--plate);
    stroke: var(--edge);
    stroke-width: 2;
    filter: drop-shadow(var(--shadow-icon));
  }

  .bevel {
    fill: none;
    stroke: var(--line);
    transition: stroke var(--quick);
  }

  .led {
    fill: var(--led-off);
    transition: fill 120ms;
  }

  .core {
    fill: var(--well);
    stroke: var(--edge);
    stroke-width: 1.5;
    transition: fill 200ms;
  }

  .can {
    color: var(--text-soft);
  }

  .can .bevel {
    stroke: color-mix(in srgb, var(--tone) 55%, transparent);
  }

  .node.on {
    color: color-mix(in srgb, var(--tone) 45%, #fff);
  }

  .node.on .led {
    fill: var(--tone);
  }

  .node.on .core {
    fill: color-mix(in srgb, var(--tone) 24%, var(--well));
    stroke: color-mix(in srgb, var(--tone) 55%, var(--edge));
  }

  .hovered .bevel {
    stroke: var(--tone);
    stroke-width: 2;
    filter: drop-shadow(0 0 6px var(--tone));
  }

  .hovered {
    color: var(--text);
  }

  /* They would go along with the one under the pointer. */
  .node.falls .led {
    fill: color-mix(in srgb, var(--tone) 30%, var(--led-off));
    transition-delay: 0ms !important;
  }

  .about {
    flex: none;
    height: 66px;
    text-align: center;
  }

  /* Low and wide, like half of a screen: the text goes beside the tree. */
  @media (max-height: 520px) and (min-width: 1001px) {
    .tree {
      flex-direction: row;
      align-items: center;
      gap: 24px;
    }

    svg {
      height: 100%;
    }

    .about {
      width: 230px;
      height: auto;
      text-align: left;
    }
  }

  h3 {
    margin: 0 0 3px;
    font-size: 16px;
    font-weight: 600;
    color: color-mix(in srgb, var(--tone) 60%, #fff);
  }

  small {
    margin-left: 9px;
    font-size: 13px;
    font-weight: 500;
    color: var(--text-faint);
  }

  p {
    max-width: 68ch;
    margin: 0 auto;
    color: var(--text-soft);
    text-wrap: balance;
  }
</style>
