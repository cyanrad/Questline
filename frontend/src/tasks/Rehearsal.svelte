<script lang="ts" module>
  /** Once per launch is enough. */
  let done = false;
</script>

<script lang="ts">
  import { onMount } from 'svelte';
  import { ART, type BossName } from '../bosses/art.js';
  import { Status, type Task } from '../game.svelte.js';
  import { rehearse } from '../reward/rehearse.js';
  import { bossBitmap } from '../bosses/image.js';
  import { addFire } from '../ui/burn.js';
  import Card, { ART_SIZE } from './Card.svelte';

  let playing = $state(false);

  const base = {
    id: 0, projectId: 0, title: '.', description: '', importance: 1, impedance: 1, status: Status.Todo,
    expectedMinutes: 1, actualMinutes: null, tagIds: [], coins: 1, bonus: 0, xp: 1, spentMinutes: null, countedUntil: null, createdAt: 0, updatedAt: 0,
  };
  const cast = [
    { ...base, boss: '', shine: 0 },
    ...(Object.keys(ART) as BossName[]).map((boss, i) => ({ ...base, boss, shine: (i % 3) + 1 })),
  ] as Task[];

  const smoulder = (node: HTMLElement) => {
    const fire = addFire();
    node.style.filter = fire.url;
    fire.cuts.forEach((cut, i) => cut.setAttribute('intercept', String(-26 * (1 - i * 0.05))));
    return fire.remove;
  };

  onMount(() => {
    if (done) return;
    // After the board itself has settled.
    let timer = setTimeout(async () => {
      done = true;
      await Promise.all((Object.keys(ART) as BossName[]).map((boss) => bossBitmap(boss, ART_SIZE)));
      playing = true;
      timer = setTimeout(() => (playing = false), 700);
    }, 500);
    return () => clearTimeout(timer);
  });
</script>

<!-- Every kind of card, picked up and put down where nobody will notice: once too faint to see, and once
     too small. Both count as drawn. Drivers prepare an effect the first time it is drawn, and that would otherwise freeze the
     first card anyone picks up. -->
{#if playing}
  {#each ['faint', 'tiny'] as how (how)}
    <div class={['corner', how]} aria-hidden="true" inert>
      {#each [1, 0.25] as opacity (opacity)}
        <div style:opacity>
          {#each cast as task, i (i)}
            <div class={['card', { tilted: i % 2 }]}><Card {task} /></div>
            <div class={['card', { tilted: !(i % 2) }]}><Card {task} /></div>
          {/each}
        </div>
      {/each}
      {#each cast as task, i (i)}
        <div class="card" {@attach smoulder}><Card {task} /></div>
      {/each}
      <canvas {@attach rehearse}></canvas>
    </div>
  {/each}
{/if}

<style>
  .corner {
    position: fixed;
    z-index: 15;
    left: 0;
    bottom: 0;
    width: 300px;
    height: 200px;
    pointer-events: none;
  }

  .faint {
    opacity: 0.01;
  }

  .tiny {
    transform: scale(0.02);
    transform-origin: 0 100%;
  }

  .corner > * {
    position: absolute;
    left: 30px;
    bottom: 30px;
    width: 240px;
  }

  canvas {
    height: 64px;
  }

  .card {
    position: absolute;
    left: 0;
    bottom: 0;
    width: 240px;
    min-height: 120px;
    border-radius: var(--radius-m);
    background: var(--plate);
    box-shadow: var(--shadow-lifted);
    transform: rotate(4deg) scale(1.03);
    will-change: transform;
  }

  .tilted {
    transform: perspective(700px) rotateX(5deg) rotateY(5deg) scale(1.015);
  }
</style>
