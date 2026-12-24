<script lang="ts">
  import { IdeaKind, game, type Mastery } from '../game.svelte.js';
  import IdeaTile from '../ideas/IdeaTile.svelte';
  import { formatDuration } from '../lib/duration.js';
  import RewardIcon from '../rewards/RewardIcon.svelte';
  import ConfirmButton from '../ui/ConfirmButton.svelte';
  import ShelfWand from './ShelfWand.svelte';
  import Tile from './Tile.svelte';

  // What skills give back. The nearest level comes first.
  let { rewards, claim }: { rewards: Mastery[]; claim: (m: Mastery, tile: HTMLElement) => void } = $props();

  const open = $derived(
    rewards.filter((m) => m.claimedAt === null).sort((a, b) => Number(b.unlocked) - Number(a.unlocked) || a.level - a.reached - (b.level - b.reached)),
  );
  const ideas = $derived((game.ideas.ideas ?? []).filter((i) => i.mastery));
  const titled = (m: { title: string; minutes: number | null }) => (m.minutes ? `${m.title}, ${formatDuration(m.minutes)}` : m.title);
  const levelOf = (m: { skill: string; level: number }) => `${m.skill} level ${m.level}`;
</script>

{#snippet face(m: { title: string; icon: string; skill: string; level: number })}
  <span class="face">
    <RewardIcon name={m.icon} size={38} />
    <span class="title">{m.title}</span>
    <span class="skill">{m.skill} <b>{m.level}</b></span>
  </span>
{/snippet}

{#each open as m (m.id)}
  <span class="held">
    <Tile
      name={titled(m)}
      note={levelOf(m)}
      hint="Hold to claim"
      price={m.pearls}
      was={m.was}
      gems={m.gems}
      progress={m.unlocked ? null : m.reached / m.level}
      ready={m.unlocked}
      dim={!m.unlocked}
      act={(tile) => claim(m, tile)}
    >
      {@render face(m)}
    </Tile>
    {#if m.lockedUntil < Date.now()}
      <span class="remove"><ConfirmButton icon="trash" openIcon="trashOpen" label="Remove" confirm={() => void game.attempt(() => game.removeMastery(m.id))} /></span>
    {/if}
  </span>
{/each}
{#each ideas as idea (idea.id)}
  {const m = $derived(idea.mastery!)}
  <IdeaTile {idea} name={titled(m)} note={levelOf(m)} yes="Unlock it at {levelOf(m)}, locked for 7 days" price={m.pearls} gems={m.gems}>
    {@render face(m)}
  </IdeaTile>
{/each}
{#if !open.length && !ideas.length}<p>What your skills give back at higher levels.</p>{/if}
<ShelfWand ask={{ kind: IdeaKind.Mastery }} label="Suggest mastery rewards" />

<style>
  .held {
    position: relative;
    flex: none;
    display: flex;
  }

  .face {
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 5px;
    width: 122px;
    height: 96px;
    color: var(--pearl);
  }

  .title {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    color: var(--text);
    font-size: 12.5px;
    font-weight: 500;
    line-height: 1.2;
    text-align: center;
    overflow-wrap: anywhere;
  }

  p {
    margin: auto 0 auto 20px;
    color: var(--text-soft);
  }

  .skill {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-soft);
    font-size: 12px;
  }

  b {
    color: var(--text);
    font-weight: 600;
  }

  .remove {
    position: absolute;
    top: 3px;
    right: 3px;
    opacity: 0;
    transition: opacity var(--quick);
  }

  .held:hover .remove,
  .remove:focus-within {
    opacity: 1;
  }
</style>
