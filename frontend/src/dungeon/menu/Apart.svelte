<script lang="ts">
  import PixelNumber from '../../ui/PixelNumber.svelte';
  import { readHero, type Hero } from '../rules/hero.ts';
  import type { Version } from '../save/keeper.ts';

  /** Two devices were played apart from each other. Both saves are kept, and it takes the user to decide what to do. */
  let { mine, theirs }: { mine: Hero; theirs: Version } = $props();

  const other = $derived.by(() => {
    try {
      return readHero(theirs.data);
    } catch {
      return null;
    }
  });
  const time = (seconds: number): string => `${Math.floor(seconds / 3600)} h ${Math.floor((seconds % 3600) / 60)} min played`;
  const when = (ms: number): string => (ms ? new Date(ms).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : 'Never');
</script>

{#snippet save(name: string, hero: Hero | null)}
  <section class="well">
    <h3>{name}</h3>
    {#if hero}
      <PixelNumber value={hero.level} tone="var(--text)" size={7} still />
      <p>{time(hero.played)}<br />{when(hero.lastPlayed)}</p>
    {:else}
      <p>Made by a newer version</p>
    {/if}
  </section>
{/snippet}

<div class="apart" role="alert">
  <h2>This device and {theirs.device} were played apart</h2>
  <p>The game is frozen. Both saves are kept as they are.</p>
  <div class="both">
    {@render save('This device', mine)}
    {@render save(theirs.device, other)}
  </div>
</div>

<style>
  .apart {
    position: absolute;
    inset: 0;
    z-index: 3;
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 6px;
    background: var(--bg);
    border-radius: inherit;
    text-align: center;
  }

  h2 {
    margin: 0;
    font-size: 21px;
    font-weight: 600;
    color: var(--ember);
  }

  h3 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }

  p {
    margin: 0;
    color: var(--text-soft);
  }

  .both {
    display: flex;
    gap: 18px;
    margin-top: 24px;
  }

  section {
    display: grid;
    justify-items: center;
    gap: 16px;
    min-width: 220px;
    padding: 22px 26px;
  }
</style>
