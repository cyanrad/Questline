<script lang="ts">
  import { CROWN } from '../../bosses/art.js';
  import IconButton from '../../ui/IconButton.svelte';
  import { WORLDS } from '../data/worlds.ts';
  import Island from '../world/Island.svelte';
  import DotWord from './DotWord.svelte';

  let { done, entering, onenter }: { /** The worlds that were finished. */ done: string[]; entering: boolean; onenter: (world: string) => void } = $props();

  let index = $state(0);
  let near = $state(false);
  const world = $derived(WORLDS[index]);
  const turn = (by: number): void => void (index = Math.min(WORLDS.length - 1, Math.max(0, index + by)));

  function onkeydown(e: KeyboardEvent): void {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || document.querySelector('dialog[open]')) return;
    if (e.key === 'ArrowLeft') turn(-1);
    else if (e.key === 'ArrowRight') turn(1);
    // A button that has the focus is pressed by the browser.
    else if (e.key === 'Enter' && !(document.activeElement instanceof HTMLButtonElement)) onenter(world.id);
    else return;
    e.preventDefault();
  }
</script>

<svelte:window {onkeydown} />

<div class={['selector', { entering }]}>
  <div class="sky">
    {#each WORLDS as { id }, i (id)}
      <div class={['world', { off: i !== index }]} style:--from={i - index} aria-hidden={i !== index}><Island /></div>
    {/each}
    {#if index > 0}<span class="left"><IconButton icon="back" label="Previous world" onclick={() => turn(-1)} /></span>{/if}
    {#if index < WORLDS.length - 1}<span class="right"><IconButton icon="next" label="Next world" onclick={() => turn(1)} /></span>{/if}
  </div>

  <div class="about">
    <h2>{world.name}</h2>
    <p>
      {#if done.includes(world.id)}<svg viewBox="0 0 512 512" role="img" aria-label="Finished"><title>Finished</title><path d={CROWN} /></svg>{/if}
      LVL {world.level}
    </p>
    <button type="button" aria-label="Enter {world.name}" disabled={entering} onclick={() => onenter(world.id)} onpointerenter={() => (near = true)} onpointerleave={() => (near = false)} onfocus={(e) => (near = e.currentTarget.matches(':focus-visible'))} onblur={() => (near = false)}>
      <DotWord word="ENTER" lit={near || entering} />
    </button>
  </div>
</div>

<style>
  .selector {
    position: absolute;
    inset: 0;
    z-index: 2;
    display: grid;
    grid-template-rows: minmax(0, 1fr) auto;
    justify-items: center;
    padding: 26px 0 clamp(22px, 6.5vh, 64px);
    border-radius: inherit;
    background: var(--bg);
    animation: show 260ms ease;
  }

  @keyframes show {
    from { opacity: 0; }
  }

  .entering .sky {
    scale: 1.12;
    opacity: 0.35;
    transition: scale 700ms cubic-bezier(0.5, 0, 0.8, 0.4), opacity 700ms;
  }

  .sky {
    container-type: size;
    position: relative;
    display: grid;
    place-items: center;
    width: 100%;
  }

  .world {
    grid-area: 1 / 1;
    width: min(94cqw, 137cqh, 1040px);
    transform: translateX(calc(var(--from) * 78%)) scale(1);
    transition: transform 420ms cubic-bezier(0.2, 0.9, 0.3, 1), opacity 300ms;
  }

  .off {
    transform: translateX(calc(var(--from) * 78%)) scale(0.55);
    opacity: 0.35;
  }

  .left,
  .right {
    position: absolute;
    top: 50%;
    left: 20px;
  }

  .right {
    left: auto;
    right: 20px;
  }

  .about {
    display: grid;
    justify-items: center;
    margin-top: 10px;
  }

  h2 {
    margin: 0;
    font-size: clamp(26px, 4.4vh, 40px);
    font-weight: 700;
    line-height: 1.1;
    letter-spacing: -0.02em;
  }

  p {
    display: flex;
    align-items: center;
    gap: 9px;
    margin: 7px 0 clamp(16px, 3.6vh, 34px);
    font-size: 16px;
    font-weight: 500;
    color: var(--text-soft);
  }

  p svg {
    width: 22px;
    height: 22px;
    fill: #ffb04a;
    filter: drop-shadow(0 0 5px #ffb04a66);
  }

  button:has(:global(svg)) {
    border-radius: var(--radius-m);
  }

  .about > button {
    width: clamp(180px, 30vh, 264px);
    padding: 10px;
    margin: -10px;
    outline: 0;
  }

  /* Low and wide, like half of a screen: the text goes beside the island. */
  @media (max-height: 520px) {
    .selector {
      grid-template: minmax(0, 1fr) / auto auto;
      justify-content: center;
      align-items: center;
      gap: 40px;
      padding: 10px 60px;
    }

    .sky {
      width: min(56vw, 120vh);
      height: 100%;
    }

    .about {
      justify-items: start;
    }
  }
</style>
