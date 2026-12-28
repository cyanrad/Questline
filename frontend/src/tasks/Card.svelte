<script lang="ts" module>
  export const ART_SIZE = 188;
</script>

<script lang="ts">
  import type { BossName } from '../bosses/art.js';
  import { bossBitmap } from '../bosses/image.js';
  import { game, Status, type Task } from '../game.svelte.js';
  import { localDay, minute, spoken, time, upcoming } from '../planner/calendar.js';
  import { clock } from '../ui/clock.js';
  import Currency from '../ui/Currency.svelte';
  import Icon from '../ui/Icon.svelte';
  import Leds from '../ui/Leds.svelte';
  import Sheen from '../ui/Sheen.svelte';
  import CardTimer from './CardTimer.svelte';

  let { task }: { task: Task } = $props();

  const SWEEP = 2.6;

  const boss = $derived((task.boss || null) as BossName | null);
  const gains = $derived(game.gains[task.id] ?? []);
  /** When the calendar has it next. */
  const plan = $derived.by(() => {
    const sessions = task.status === Status.Done || game.page === 'planner' ? undefined : game.plans.get(task.id);
    if (!sessions) return null;
    const now = new Date(clock.minute);
    const next = upcoming(sessions, localDay(now), minute(now))!;
    return { text: `${spoken(next.session.day, localDay(now))} ${time(next.session.start)}`, missed: next.missed && task.status !== Status.InProgress };
  });
</script>

<!-- Everything that moves here moves by transform or opacity alone, so the GPU slides finished
     pictures around and a board full of bosses costs next to nothing. Keep it that way. -->

{#if boss}
  <span class={['arena', boss, { defeated: task.status === Status.Done }]} style:--boss="var(--boss-{boss})">
    <i class="rim"></i>
    <span class="plate">
      {#await bossBitmap(boss, ART_SIZE) then src}
        <span class="art"><img {src} alt="" draggable="false" /></span>
      {/await}
      {#if boss === 'king'}<i class="foil" data-shine></i><i class="glare"></i>{/if}
    </span>
  </span>
{/if}
<span class="top">
  <span class="title">{task.title}</span>
  {#if task.status === Status.InProgress}<CardTimer {task} />{/if}
</span>
{#if gains.length}
  <span class="gains">
    <Sheen text="{gains.map((g) => `+${g.levels} to ${g.name}`).join(', ')} on completion" sweep={SWEEP} />
  </span>
{/if}
{#if plan}
  <span class={['plan', { missed: plan.missed }]} title={plan.missed ? 'Missed' : 'Planned'}><Icon name="planner" size={11} />{plan.text}</span>
{/if}
<span class="foot">
  <span class="ratings">
    <span title="Importance {task.importance}"><Leds rating="importance" value={task.importance} /></span>
    <span title="Impedance {task.impedance}"><Leds rating="impedance" value={task.impedance} /></span>
  </span>
  {#if task.xp}<span class="xp">{task.xp} XP</span>{/if}
  <span class="coins shine-{task.shine}" data-shine={task.shine ? '' : undefined}>
    {#if task.bonus}
      <span class="bonus" title="From the length of the description">×{(1 + task.bonus / 100).toFixed(2).replace(/0$/, '')}</span>
    {/if}
    <span class="coin"><Currency kind="coin" size={11} /></span>
    {#if task.shine}
      <b><Sheen text={task.coins} sweep={task.shine === 3 ? SWEEP : 0} /></b>
    {:else}
      <b>{task.coins}</b>
    {/if}
  </span>
</span>

<style>
  .top {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 6px 10px;
  }

  .title {
    flex: 1 1 90px;
    position: relative;
    display: block;
    font-weight: 500;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }

  .arena ~ .top .title,
  .arena ~ .plan,
  .arena ~ .foot {
    text-shadow: 0 1px 3px var(--halo), 0 0 8px var(--halo);
  }

  .gains {
    --sheen-base: linear-gradient(color-mix(in srgb, var(--pearl) 72%, #6b5a86) 0 0);
    position: relative;
    display: block;
    margin-top: 5px;
    font-size: 11.5px;
    font-weight: 500;
    line-height: 1.35;
  }

  .plan {
    position: relative;
    display: flex;
    align-items: center;
    gap: 5px;
    margin-top: 5px;
    color: var(--text-soft);
    font-size: 11.5px;
    line-height: 1.35;
    font-variant-numeric: tabular-nums;
  }

  .missed {
    color: var(--ember);
  }

  /* What doesn't fit beside the ratings goes below them, on the right. */
  .foot {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 9px 12px;
    margin-top: auto;
    padding-top: 12px;
  }

  .ratings {
    display: flex;
    gap: 5px 12px;
    margin-right: auto;
  }

  .ratings > span {
    display: flex;
  }

  .xp {
    color: var(--text-soft);
    font-size: 11.5px;
    line-height: 1;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  @container (max-width: 210px) {
    .ratings {
      flex-direction: column;
    }

    .foot {
      gap: 8px;
    }
  }

  /* Coins. The more a task is worth, the more its coin wants to be noticed. */

  .coins {
    position: relative;
    display: flex;
    align-items: center;
    gap: 5px;
    color: var(--coin);
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }

  .bonus {
    color: var(--status-done);
    font-size: 11.5px;
    font-weight: 600;
  }

  b {
    display: block;
    font-weight: 600;
  }

  .coin {
    position: relative;
    display: flex;
    border-radius: 50%;
    overflow: hidden;
  }

  .shine-1,
  .shine-2,
  .shine-3 {
    --deep: color-mix(in srgb, var(--coin) 68%, #3a2300);
    --sheen-base: linear-gradient(105deg, var(--deep), var(--coin) 28% 66%, var(--deep));
    --sheen-bright: var(--coin-shine);
    text-shadow: none;
  }

  /* 50 and up: polished metal. The reflection follows the pointer. */
  :is(.shine-1, .shine-2, .shine-3) b {
    font-weight: 700;
  }

  :is(.shine-1, .shine-2, .shine-3) .coin::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(115deg, transparent 28%, #ffffffd9 50%, transparent 72%);
    transform: translateX(calc((var(--light, 0.5) - 0.5) * 180%));
  }

  /* 150 and up: larger, with a glow and a star that catches on the coin. */
  .shine-2 {
    font-size: 15.5px;
  }

  .shine-2::before,
  .shine-3::before {
    content: '';
    position: absolute;
    border-radius: 8px;
  }

  .shine-2::before {
    inset: 0 -4px;
    background: radial-gradient(closest-side, color-mix(in srgb, var(--coin) 24%, transparent), transparent);
  }

  .shine-2::after,
  .shine-3::after {
    content: '';
    position: absolute;
    top: -6px;
    left: 3px;
    width: 13px;
    height: 13px;
    background: #fff;
    clip-path: polygon(50% 0, 57% 43%, 100% 50%, 57% 57%, 50% 100%, 43% 57%, 0 50%, 43% 43%);
    animation: twinkle 3.6s ease-in-out infinite;
  }

  /* 500 and up: a plaque of molten gold. */
  .shine-3 {
    --coin: var(--gold);
    --sheen-bright: color-mix(in srgb, var(--gold) 22%, #fff);
    margin: -5px -6px -5px 0;
    padding: 5px 9px 5px 8px;
    font-size: 17px;
    border-radius: 8px;
    background: linear-gradient(180deg, #3b2a0c, #1d1406);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--coin) 70%, transparent), inset 0 1px 0 1px #fff3,
      0 0 14px color-mix(in srgb, var(--coin) 38%, transparent);
  }

  /* The stronger glow is always there. Only how visible it is changes. */
  .shine-3::before {
    inset: 0;
    box-shadow: inset 0 0 0 1px var(--coin), 0 0 24px color-mix(in srgb, var(--coin) 62%, transparent);
    opacity: 0;
    animation: breathe 2.4s ease-in-out infinite;
  }

  .shine-3::after {
    animation-duration: 1.9s;
  }

  @keyframes twinkle {
    0%, 62%, 100% { transform: scale(0) rotate(0); }
    78% { transform: scale(1) rotate(50deg); }
  }

  @keyframes breathe {
    50% { opacity: 1; }
  }

  /* Boss battles. */

  .arena {
    --rim: 2px;
    --strength: 24%;
    --reach: 62%;
    position: absolute;
    inset: -1px;
    overflow: hidden;
    border-radius: inherit;
  }

  .arena,
  .plate {
    background: radial-gradient(
      130% 150% at 100% 100%,
      color-mix(in srgb, var(--boss) var(--strength), var(--plate)),
      var(--plate) var(--reach)
    );
  }

  /* The outline is what shows of a large turning disc around the plate that covers its middle. */
  .rim {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 160%;
    aspect-ratio: 1;
    margin: -80% 0 0 -80%;
    will-change: transform;
  }

  .plate {
    position: absolute;
    inset: var(--rim);
    overflow: hidden;
    isolation: isolate;
    border-radius: calc(var(--radius-m) - var(--rim));
  }

  /* Bosses stand a little in front of their card, so they shift as it tilts. */
  .art {
    --drop: 44px;
    position: absolute;
    right: -30px;
    bottom: calc(-1 * var(--drop));
    width: 188px;
    height: 188px;
    opacity: 0.85;
    transform: translate(calc((var(--on-x, 0.5) - 0.5) * 16px), calc((var(--on-y, 0.5) - 0.5) * 11px));
    transition: transform 160ms ease-out;
  }

  img {
    display: block;
    width: 100%;
    height: 100%;
  }

  .brute .art {
    --drop: 66px;
  }

  .elder .art {
    --drop: 58px;
  }

  .king .art {
    --drop: 54px;
  }

  /* A burning fuse that ticks around the card once a minute. */
  .bomb .rim {
    background: conic-gradient(
      #fff 0deg, #ffd27a 5deg, var(--boss) 16deg, color-mix(in srgb, var(--boss) 32%, transparent) 40deg 356deg, #fff
    );
    animation: turn 60s steps(60) infinite;
  }

  .bomb img {
    animation: tick 1s steps(1) infinite;
  }

  /* Heavy stone, straining. */
  .brute {
    --rim: 3px;
  }

  .brute .rim {
    inset: 0;
    width: auto;
    margin: 0;
    aspect-ratio: auto;
    background: linear-gradient(160deg, var(--boss), color-mix(in srgb, var(--boss) 35%, #000) 45%, var(--boss));
  }

  .brute img {
    transform-origin: 60% 100%;
    will-change: transform;
    animation: heave 4.2s ease-in-out infinite;
  }

  .demon .rim {
    inset: 0;
    width: auto;
    margin: 0;
    aspect-ratio: auto;
    background: linear-gradient(0deg, #ff5b3c, var(--boss) 45%, color-mix(in srgb, var(--boss) 45%, #000));
    will-change: opacity;
    animation: flicker 2.7s linear infinite;
  }

  /* Slow, patient mist. */
  .elder {
    --rim: 1.5px;
  }

  .elder .rim {
    background: conic-gradient(
      transparent, var(--boss) 25%, transparent 50%, color-mix(in srgb, var(--boss) 60%, transparent) 75%, transparent
    );
    animation: turn 16s linear infinite;
  }

  .king {
    --strength: 40%;
    --reach: 72%;
  }

  .king .rim {
    background: conic-gradient(
      var(--boss), #fff6d6 8%, var(--boss) 18%, #7a5510 40%, var(--boss) 58%, #fff6d6 64%, var(--boss) 72%, #7a5510 90%, var(--boss)
    );
    animation: turn 7s linear infinite;
  }

  /* The king is gold first. One soft band of pale rainbow slides across him as the pointer moves,
     the way foil only shows its colors at the right angle. */
  .foil {
    position: absolute;
    inset: -65%;
    background: linear-gradient(
      112deg,
      transparent 36%, #ffc9d3 43%, #ffeec2 47%, #cdf5d8 51%, #c5e9f7 55%, #d5d0fb 59%, transparent 66%
    );
    mix-blend-mode: soft-light;
    opacity: 0.6;
    transform: translateX(calc((var(--light, 0.5) - 0.5) * 56%));
    will-change: transform;
  }

  /* A faint highlight under the pointer while it is on the card. */
  .glare {
    position: absolute;
    inset: -100%;
    background: radial-gradient(circle closest-side, #ffffff38, #fff0 48%);
    mix-blend-mode: overlay;
    opacity: 0;
    transform: translate(calc((var(--on-x, 0.5) - 0.5) * 33.3%), calc((var(--on-y, 0.5) - 0.5) * 33.3%));
    transition: opacity 220ms ease;
  }

  :global(.tiltable.tilted) .glare {
    opacity: 1;
  }

  /* A finger doesn't move the light, and a phone has little memory for sheets this large. */
  @media (hover: none) {
    .glare {
      display: none;
    }

    .foil {
      inset: 0 -65%;
      will-change: auto;
    }
  }

  .defeated {
    filter: var(--defeated);
  }

  .defeated .foil {
    display: none;
  }

  .defeated :is(.rim, img) {
    animation: none;
  }

  @keyframes turn {
    to { transform: rotate(360deg); }
  }

  @keyframes tick {
    0% { transform: scale(1.025); }
    12% { transform: none; }
  }

  @keyframes heave {
    50% { transform: scale(1.05, 1.03); }
  }

  @keyframes flicker {
    0%, 100% { opacity: 0.9; }
    12% { opacity: 0.55; }
    18% { opacity: 1; }
    46% { opacity: 0.7; }
    52% { opacity: 1; }
    80% { opacity: 0.6; }
  }

  @media (prefers-reduced-motion: reduce) {
    .coins::before, .coins::after, .arena * {
      animation: none !important;
    }
  }
</style>
