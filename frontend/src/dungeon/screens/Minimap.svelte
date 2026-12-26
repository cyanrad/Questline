<script lang="ts">
  import { CROWN } from '../../bosses/art.js';
  import type { Chamber, Stop } from '../data/rooms.ts';
  import { PLANS } from '../data/village.ts';

  let { here, visited }: { here: Chamber; visited: ReadonlySet<number> } = $props();

  /** How far apart rooms are, and how much of the map there is room for. */
  const [WIDE, HIGH, LONG, TALL] = [16, 13, 108, 92];
  /** Rooms that were seen, and those behind their doors. Nothing says which of them it is, or how far the rest goes. */
  const known = $derived(here.route.filter((r) => visited.has(r.id) || r.next.some((n) => visited.has(n))));
  const ways = $derived(known.flatMap((r) => r.next.filter((to) => to > r.id && (visited.has(r.id) || visited.has(to))).map((to) => [r, here.route[to]])));
  /** It fits into its corner however large it gets. */
  const frame = $derived.by(() => {
    const [xs, ys] = [known.map((r) => r.x * WIDE), known.map((r) => r.y * HIGH)];
    const [left, top] = [Math.min(...xs) - 9, Math.min(...ys) - 8];
    const scale = Math.min(1, LONG / (Math.max(...xs) + 9 - left), TALL / (Math.max(...ys) + 8 - top));
    return { left, top, scale };
  });
  /** A room that was seen is as long and as high on the map as it is for real. */
  const sizeOf = ({ id, plan, turn }: Stop): [number, number] => {
    if (!visited.has(id)) return [7, 7];
    const { rows } = PLANS[plan];
    const [long, high] = turn?.across ? [rows.length, rows[0].length] : [rows[0].length, rows.length];
    return [long > 26 ? 13 : long < 20 ? 8 : 10.5, high > 16 ? 9.5 : high < 14 ? 6 : 7.5];
  };
</script>

<svg viewBox="0 0 {LONG} {TALL}" role="img" aria-label="Map">
  <g class="all" style:transform="scale({frame.scale}) translate({-frame.left}px, {-frame.top}px)">
    {#each ways as [a, b] (a.id + ' ' + b.id)}
      <line x1={a.x * WIDE} y1={a.y * HIGH} x2={b.x * WIDE} y2={b.y * HIGH} />
    {/each}
    {#each known as room (room.id)}
      {const [w, h] = $derived(sizeOf(room))}
      <g transform="translate({room.x * WIDE} {room.y * HIGH})" class={{ seen: visited.has(room.id), here: room.id === here.id }}>
        {#if PLANS[room.plan].hall && visited.has(room.id)}
          <path d={CROWN} transform="translate(-7 -7) scale({14 / 512})" />
        {:else}
          <rect x={-w / 2} y={-h / 2} width={w} height={h} rx="2" />
        {/if}
      </g>
    {/each}
  </g>
</svg>

<style>
  svg {
    position: absolute;
    left: 14px;
    top: 14px;
    width: clamp(160px, 19%, 250px);
    overflow: visible;
    pointer-events: none;
    filter: drop-shadow(0 1px 2px #000);
  }

  /* It makes room for what was just found. */
  .all {
    transition: transform 450ms ease-out;
  }

  line {
    stroke: #6b6b76;
    stroke-width: 1.6;
  }

  rect {
    fill: #17171a;
    stroke: #6b6b76;
    stroke-width: 1;
  }

  .seen rect {
    fill: #a1a1aa;
    stroke: none;
  }

  .here rect {
    fill: #ff7a45;
  }

  path {
    fill: #ff7a45;
  }

  /* There the bars reach further to the side. */
  @media (max-width: 900px) {
    svg {
      top: 62px;
    }
  }
</style>
