<script lang="ts">
  import { bossImage } from '../bosses/image.js';
  import type { BossName } from '../bosses/art.js';
  import { Status, type Task } from '../game.svelte.js';
  import Currency from '../ui/Currency.svelte';
  import Leds from '../ui/Leds.svelte';

  let { task }: { task: Task } = $props();

  const boss = $derived((task.boss || null) as BossName | null);
</script>

{#if boss}
  <span class={['arena', boss, { defeated: task.status === Status.Done }]} style:--boss="var(--boss-{boss})">
    <img src={bossImage(boss)} alt="" draggable="false" />
    {#if boss === 'king'}<i class="foil"></i><i class="glare"></i>{/if}
    <i class="rim"></i>
  </span>
{/if}
<span class="title">{task.title}</span>
<span class="foot">
  <span class="ratings">
    <span title="Importance {task.importance}"><Leds rating="importance" value={task.importance} /></span>
    <span title="Impedance {task.impedance}"><Leds rating="impedance" value={task.impedance} /></span>
  </span>
  <span class="coins shine-{task.shine}">
    <span class="coin"><Currency kind="coin" size={11} /></span><b>{task.coins}</b>
  </span>
</span>

<style>
  .arena {
    --glitter: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.75' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 11 0 0 0 -7.2'/%3E%3C/filter%3E%3Crect width='180' height='180'/%3E%3Crect width='180' height='180' filter='url(%23n)'/%3E%3C/svg%3E");
  }

  .title {
    position: relative;
    display: block;
    font-weight: 500;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }

  .arena ~ .title,
  .arena ~ .foot {
    text-shadow: 0 1px 3px var(--edge), 0 0 8px var(--edge);
  }

  .foot {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: auto;
    padding-top: 12px;
  }

  .ratings {
    display: flex;
    gap: 5px 12px;
  }

  .ratings > span {
    display: flex;
  }

  @container (max-width: 210px) {
    .ratings {
      flex-direction: column;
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

  b {
    font-weight: 600;
  }

  .coin {
    position: relative;
    display: flex;
    border-radius: 50%;
  }

  .shine-1,
  .shine-2,
  .shine-3 {
    --bright: color-mix(in srgb, var(--coin) 22%, #fff);
    --deep: color-mix(in srgb, var(--coin) 68%, #3a2300);
    --metal: linear-gradient(
      105deg,
      var(--deep) 0%, var(--coin) 22%, var(--coin) 38%, var(--bright) 50%, var(--coin) 62%, var(--deep) 80%, var(--coin) 100%
    );
    text-shadow: none;
  }

  /* 50 and up: polished metal. The reflection follows the pointer. */
  :is(.shine-1, .shine-2, .shine-3) b {
    background: var(--metal) calc(var(--light, 0.5) * 100%) 0 / 320% 100%;
    background-clip: text;
    color: transparent;
    font-weight: 700;
  }

  :is(.shine-1, .shine-2, .shine-3) .coin::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: 50%;
    background: linear-gradient(115deg, transparent 35%, #ffffffd9 50%, transparent 65%) calc(100% - var(--light, 0.5) * 100%) 0 /
      300% 100%;
  }

  /* 150 and up: larger, with a glint that crosses the number and a star that catches on the coin. */
  .shine-2 {
    font-size: 15.5px;
  }

  .shine-2 b {
    filter: drop-shadow(0 0 5px color-mix(in srgb, var(--coin) 45%, transparent));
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
    margin: -5px -6px -5px 0;
    padding: 5px 9px 5px 8px;
    font-size: 17px;
    border-radius: 8px;
    background: linear-gradient(180deg, #3b2a0c, #1d1406);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--coin) 70%, transparent), inset 0 1px 0 1px #fff3,
      0 0 14px color-mix(in srgb, var(--coin) 38%, transparent);
    animation: aura 2.4s ease-in-out infinite;
  }

  .shine-3 b {
    background-size: 240% 100%;
    animation: molten 2.6s linear infinite;
  }

  .shine-3::after {
    animation-duration: 1.9s;
  }

  @keyframes twinkle {
    0%, 62%, 100% { transform: scale(0) rotate(0); }
    78% { transform: scale(1) rotate(50deg); }
  }

  @keyframes molten {
    from { background-position: 170% 0; }
    to { background-position: 0% 0; }
  }

  @keyframes aura {
    50% {
      box-shadow: inset 0 0 0 1px var(--coin), inset 0 1px 0 1px #fff3,
        0 0 24px color-mix(in srgb, var(--coin) 62%, transparent);
    }
  }

  /* Boss battles. */

  @property --turn {
    syntax: '<angle>';
    inherits: false;
    initial-value: 0deg;
  }

  .arena {
    position: absolute;
    inset: -1px;
    overflow: hidden;
    isolation: isolate;
    border-radius: inherit;
    background: radial-gradient(130% 150% at 100% 100%, color-mix(in srgb, var(--boss) 24%, var(--plate)), var(--plate) 62%);
  }

  img {
    position: absolute;
    right: -30px;
    bottom: -44px;
    width: 188px;
    height: 188px;
    opacity: 0.85;
  }

  .brute img {
    bottom: -66px;
  }

  .elder img {
    bottom: -58px;
  }

  .king img {
    bottom: -54px;
  }

  .rim {
    position: absolute;
    inset: 0;
    padding: 1.5px;
    border-radius: inherit;
    background: color-mix(in srgb, var(--boss) 60%, transparent);
    /* Keep only the padding ring. */
    mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
  }

  /* A burning fuse that ticks around the card once a minute. */
  .bomb .rim {
    padding: 2px;
    background: conic-gradient(
      from var(--turn),
      #fff 0deg, #ffd27a 5deg, var(--boss) 16deg, color-mix(in srgb, var(--boss) 32%, transparent) 40deg 356deg, #fff
    );
    animation: turn 60s steps(60) infinite;
  }

  .bomb img {
    animation: tick 1s steps(1) infinite;
  }

  /* Heavy stone, straining. */
  .brute .rim {
    padding: 3px;
    background: linear-gradient(160deg, var(--boss), color-mix(in srgb, var(--boss) 35%, #000) 45%, var(--boss));
  }

  .brute img {
    transform-origin: 60% 100%;
    animation: heave 4.2s ease-in-out infinite;
  }

  .demon .rim {
    padding: 2px;
    background: linear-gradient(0deg, #ff5b3c, var(--boss) 45%, color-mix(in srgb, var(--boss) 45%, #000));
    animation: flicker 2.7s linear infinite;
  }

  /* Slow, patient mist. */
  .elder .rim {
    background: conic-gradient(
      from var(--turn),
      transparent, var(--boss) 25%, transparent 50%, color-mix(in srgb, var(--boss) 60%, transparent) 75%, transparent
    );
    animation: turn 16s linear infinite;
  }

  .king {
    background: radial-gradient(130% 170% at 100% 100%, color-mix(in srgb, var(--boss) 40%, var(--plate)), var(--plate) 72%);
  }

  .king .rim {
    padding: 2px;
    background: conic-gradient(
      from var(--turn),
      #ffe9a8, #ff9ab0 12%, var(--boss) 22%, #9dffb0 36%, #8fe9ff 48%, #fff6d6 56%, #a9a4ff 68%, #f5a4ff 80%, #ffe9a8
    );
    animation: turn 7s linear infinite;
  }

  /* The king is printed on holographic foil. Its rainbow slides with the pointer, wherever that is,
     and drifts a little by itself. */
  .foil,
  .foil::before,
  .glare {
    position: absolute;
    inset: 0;
  }

  .foil {
    --x: calc(var(--light, 0.5) * 100%);
    --y: calc(var(--light-y, 0.5) * 100%);
    background:
      repeating-linear-gradient(
        112deg,
        #e0506f 0%, #d9b04a 9%, #62cf74 18%, #4cc3dc 27%, #6a6ee0 36%, #cf66dc 45%, #e0506f 54%
      ) var(--x) var(--y) / 260% 260%,
      repeating-linear-gradient(-68deg, #6b6b6b 0, #929292 2.5px, #6b6b6b 5px);
    background-blend-mode: overlay;
    mix-blend-mode: color-dodge;
    opacity: 0.7;
    /* Calmer behind the title and ratings, brightest over the king. */
    mask: linear-gradient(100deg, #0006 15%, #000 70%);
    animation: drift 9s ease-in-out infinite alternate;
  }

  /* Glitter pressed into the foil. Different grains catch the light as it moves. */
  .foil::before {
    content: '';
    background:
      var(--glitter) calc(var(--light, 0.5) * -60px) calc(var(--light-y, 0.5) * 40px) / 120px,
      linear-gradient(112deg, transparent 20%, #fff 48%, transparent 76%) var(--x) var(--y) / 240% 240%;
    background-blend-mode: multiply;
    mix-blend-mode: screen;
  }

  /* A soft highlight under the pointer while it is on the card. */
  .glare {
    background: radial-gradient(circle at calc(var(--on-x, 0.5) * 100%) calc(var(--on-y, 0.5) * 100%), #ffffff73, #fff0 46%);
    mix-blend-mode: overlay;
    opacity: 0;
    transition: opacity 220ms ease;
  }

  :global(.card:hover) .glare {
    opacity: 1;
  }

  .defeated .foil {
    display: none;
  }

  .defeated {
    filter: grayscale(0.75) brightness(0.7);
  }

  .defeated :is(.rim, img) {
    animation: none;
  }

  @keyframes turn {
    to { --turn: 360deg; }
  }

  @keyframes tick {
    0% { transform: scale(1.025); }
    12% { transform: none; }
  }

  @keyframes heave {
    50% { transform: scale(1.05, 1.03); }
  }

  @keyframes drift {
    from { filter: hue-rotate(-28deg); }
    to { filter: hue-rotate(38deg); }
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
    .coins, .coins *, .coins::after, .arena * {
      animation: none !important;
    }
  }
</style>
