<script lang="ts">
  import { ringPoints } from '../../lib/tree.js';
  import { NODE_GLYPHS } from '../data/glyphs.ts';
  import { LINES, NODES, NODE_IDS, type Division, type NodeId } from '../data/nodes.ts';
  import { canOpen, close, closing, open, type Hero } from '../rules/hero.ts';
  import Glyph from './Glyph.svelte';

  let { hero, locked, onchange }: { hero: Hero; /** Nothing can be changed in the middle of a run. */ locked: boolean; onchange: () => void } = $props();

  const UNIT = 72;
  const LIGHTS = 20;
  const TONES: Record<Division, string> = { general: 'var(--led)', paladin: 'var(--skill-blue)', berserker: 'var(--skill-red)', duelist: 'var(--skill-teal)' };
  const NAMES: Record<Division, string> = { general: '', paladin: 'Paladin', berserker: 'Berserker', duelist: 'Duelist' };
  const points = ringPoints(LIGHTS, 25, false);

  let hovered = $state<NodeId | null>(null);
  const shown = $derived(hovered ? NODES[hovered] : null);
  const isOpen = (id: NodeId): boolean => hero.nodes.includes(id);
  /** What a click would take away. */
  const falling = $derived(hovered && !locked ? closing(hero, hovered) : []);

  const at = (id: NodeId): [number, number] => [NODES[id].at[0] * UNIT, NODES[id].at[1] * UNIT];
  function line([a, b]: [NodeId, NodeId]): string {
    const [[x1, y1], [x2, y2]] = [at(a), at(b)];
    // The two far ends meet above everything else.
    if (a === 'judged' && b === 'untouched') return `M${x1} ${y1}V-214Q${x1} -250 ${x1 + 36} -250H${x2 - 36}Q${x2} -250 ${x2} -214V${y2}`;
    return `M${x1} ${y1}L${x2} ${y2}`;
  }

  function press(id: NodeId): void {
    if (locked) return;
    if (isOpen(id)) close(hero, id);
    else if (!open(hero, id)) return;
    onchange();
  }
</script>

<div class="tree">
  <svg viewBox="-552 -262 1104 598" role="group" aria-label="Skill tree">
    {#each LINES as pair (pair.join())}
      <g class={['link', { on: isOpen(pair[0]) && isOpen(pair[1]), near: isOpen(pair[0]) !== isOpen(pair[1]) }]} style:--tone={TONES[NODES[pair[1]].division === 'general' ? NODES[pair[0]].division : NODES[pair[1]].division]}>
        <path class="lip" d={line(pair)} transform="translate(0 1.5)" />
        <path class="channel" d={line(pair)} />
        <path class="lights" d={line(pair)} />
      </g>
    {/each}
    {#each NODE_IDS as id (id)}
      {const [x, y] = $derived(at(id))}
      {const on = $derived(isOpen(id))}
      <g
        class={['node', { on, can: !locked && canOpen(hero, id), falls: falling.includes(id) && falling.length > 1, hovered: hovered === id }]}
        transform="translate({x} {y})"
        style:--tone={TONES[NODES[id].division]}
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
      <h3 style:--tone={TONES[shown.division]}>{shown.name}{#if NAMES[shown.division]}<small>{NAMES[shown.division]}</small>{/if}</h3>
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
