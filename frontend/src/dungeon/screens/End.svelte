<script lang="ts">
  import { inkBitmap, inkImage } from '../../bosses/image.js';
  import { CROWN } from '../../bosses/art.js';
  import { ENEMY, type EnemyKind } from '../data/enemies.ts';
  import { STYLES } from '../data/styles.ts';

  /** How a run ends. */
  let { over, oncontinue }: { /** The boss that is dead, if it was him. */ over: EnemyKind | null; oncontinue: () => void } = $props();
  const won = $derived(!!over);

  let box = $state<HTMLElement>();
  const ink = $derived(won ? { ...STYLES.fire.ink, layers: [{ tone: 'high' as const, transform: 'translate(82 66) scale(.68)', d: CROWN }] } : STYLES.berserker.ink);
</script>

<div class={['end', { won }]} bind:this={box}>
  <div class="mark">
    {#if box}
      {#await inkBitmap(inkImage(won ? 'end won' : 'end died', ink, won ? '--skill-orange' : '--skill-red', true, box), 420) then src}<img {src} alt="" />{/await}
    {/if}
    {#if !won}<h2>You died</h2>{/if}
  </div>
  {#if over}<h2>{over === 'king' ? 'The Ogre King' : ENEMY[over].name} is dead</h2>{/if}
  <button type="button" onclick={oncontinue}>Continue</button>
</div>

<style>
  .end {
    position: absolute;
    inset: 0;
    z-index: 2;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: clamp(8px, 2.5vh, 22px);
    background: #060607a6;
    animation: appear 500ms ease;
  }

  @keyframes appear {
    from { opacity: 0; }
  }

  .mark {
    display: grid;
    place-items: center;
    width: min(46vh, 380px);
    aspect-ratio: 1;
  }

  .mark > * {
    grid-area: 1 / 1;
  }

  img {
    width: 100%;
    animation: thrown 340ms cubic-bezier(0.2, 1.5, 0.4, 1);
  }

  .won img {
    animation-duration: 620ms;
  }

  @keyframes thrown {
    from { opacity: 0; transform: scale(0.5) rotate(-8deg); }
  }

  h2 {
    position: relative;
    margin: 0;
    font-size: clamp(26px, 5vh, 42px);
    font-weight: 700;
    letter-spacing: -0.02em;
    text-shadow: 0 2px 14px #0009;
  }

  .won h2 {
    color: #ffe2b0;
  }

  button {
    height: 40px;
    padding: 0 26px;
    border: 1px solid var(--edge);
    border-radius: var(--radius-m);
    background: var(--plate);
    box-shadow: var(--shadow-plate), inset 0 1px 0 var(--bevel);
    font-weight: 600;
    font-size: 15px;
    transition: background var(--quick);
  }

  button:hover {
    background: color-mix(in srgb, var(--text) 9%, var(--plate));
  }
</style>
