<script lang="ts">
  import { CROWN } from '../../bosses/art.js';
  import type { Chamber } from '../data/rooms.ts';
  import { PLANS } from '../data/village.ts';
  import type { Stop } from '../data/rooms.ts';

  let { here, visited }: { here: Chamber; visited: ReadonlySet<number> } = $props();

  const [WIDE, HIGH] = [16, 13];
  /** Rooms that were seen, and the doors that lead on from them. The rest is still dark. */
  const known = $derived(here.route.filter((r) => visited.has(r.id) || r.next.some((n) => visited.has(n)) || PLANS[r.plan].hall));
  const ways = $derived(known.flatMap((r) => r.next.filter((to) => to > r.id && (visited.has(r.id) || visited.has(to))).map((to) => [r, here.route[to]])));
  /** A room is as long and as high on the map as it is for real. */
  const sizeOf = ({ plan }: Stop): [number, number] => {
    const { rows } = PLANS[plan];
    return [rows[0].length > 26 ? 13 : rows[0].length < 20 ? 8 : 10.5, rows.length > 16 ? 9.5 : rows.length < 14 ? 6 : 7.5];
  };
</script>

<svg viewBox="-9 -7 {Math.max(...here.route.map((r) => r.x)) * WIDE + 18} {2 * HIGH + 14}" role="img" aria-label="Map">
  {#each ways as [a, b] (a.id + ' ' + b.id)}
    <line x1={a.x * WIDE} y1={a.y * HIGH} x2={b.x * WIDE} y2={b.y * HIGH} />
  {/each}
  {#each known as room (room.id)}
    {const [w, h] = $derived(sizeOf(room))}
    <g transform="translate({room.x * WIDE} {room.y * HIGH})" class={{ seen: visited.has(room.id), here: room.id === here.id }}>
      {#if PLANS[room.plan].hall}
        <path d={CROWN} transform="translate(-7 -7) scale({14 / 512})" />
      {:else}
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx="2" />
      {/if}
    </g>
  {/each}
</svg>

<style>
  svg {
    position: absolute;
    left: 14px;
    top: 14px;
    width: clamp(160px, 20%, 270px);
    pointer-events: none;
    filter: drop-shadow(0 1px 2px #000);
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
    fill: #ffb04a;
  }

  .here path {
    fill: #ff7a45;
  }

  /* There the bars reach further to the side. */
  @media (max-width: 900px) {
    svg {
      top: 62px;
    }
  }
</style>
