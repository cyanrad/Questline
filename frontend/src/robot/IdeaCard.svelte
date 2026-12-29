<script lang="ts">
  import type { Idea } from '../../bindings/questline/core/ideas/models.js';
  import { game } from '../game.svelte.js';
  import { depict } from '../home/art.js';
  import { now } from '../home/daylight.js';
  import Swatch from '../home/Swatch.svelte';
  import { formatDuration } from '../lib/duration.js';
  import RewardIcon from '../rewards/RewardIcon.svelte';
  import Currency from '../ui/Currency.svelte';
  import Icon from '../ui/Icon.svelte';
  import IconButton from '../ui/IconButton.svelte';

  // Something the robot made. Until the user says yes, its edge is only sketched.
  let { idea, onlook }: { idea: Idea; onlook: (idea: Idea) => void } = $props();

  const thing = $derived(idea.furniture ?? idea.medal ?? idea.room ?? idea.theme);
  const needs = $derived((idea.furniture ?? idea.medal)?.needs);
  const price = $derived(idea.reward?.price ?? idea.mastery?.pearls ?? thing?.price ?? 0);
  const currency = $derived((idea.reward?.currency || 'pearl') as 'coin' | 'gem' | 'pearl');
  const viewable = $derived(idea.furniture || idea.room || idea.theme);

  const YES = {
    restrictor: 'Approve this restrictor',
    furniture: 'Put it in the shop', room: 'Add it to the house', medal: 'Put it in the book', theme: 'Put it in the shop',
    reward: 'Put it on the market, locked for 7 days', mastery: 'Keep it, locked for 7 days',
  } as Record<string, string>;
  let deciding = $state(false);

  async function decide(action: (id: number) => Promise<void>): Promise<void> {
    deciding = true;
    await game.attempt(() => action.call(game, idea.id));
    deciding = false;
  }
</script>

{#if idea.decided && !idea.approved}
  <p class="gone"><Icon name="close" size={11} />{idea.name}</p>
{:else}
  <article class={[idea.kind, { approved: idea.approved }]}>
    {#if idea.furniture}
      <button type="button" class="view" aria-label="See it in the room" onclick={() => onlook(idea)}><img alt="" draggable="false" {@attach depict(idea.furniture.art)} /></button>
    {:else if idea.medal}
      <span class="view"><img alt="" draggable="false" {@attach depict(`medal-${idea.medal.key}`)} /></span>
    {:else if idea.room}
      <button type="button" class="view" aria-label="Step inside" onclick={() => onlook(idea)}>
        <img class="wall" alt="" draggable="false" {@attach depict(`${idea.room.key}-wall`)} />
        {#if idea.window}
          <span class="window" style:left="{idea.window.place.x * 100}%" style:top="{idea.window.place.y * 100}%">
            <i class={idea.window.sky} style:background={now().sky}></i>
            <img alt="" draggable="false" {@attach depict(idea.window.art)} />
          </span>
        {/if}
      </button>
    {:else if idea.theme}
      <button type="button" class="view" aria-label="Try it on" onclick={() => onlook(idea)}><Swatch theme={idea.theme.key} tall /></button>
    {:else if idea.restrictor}
      <span class="view"><Icon name="shield" size={38} /></span>
    {:else if idea.reward}
      <span class="view" style:color="var(--{currency})"><RewardIcon name={idea.reward.icon} size={54} /></span>
    {/if}
    <div class="about">
      <b>{idea.name}</b>
      {#if idea.restrictor}
        {const rule = $derived(idea.restrictor)}
        <span class="story targets">{[rule.sites, rule.windows, rule.android].flat().filter(Boolean).join(' · ')}</span>
        {#if !idea.decided}
          <small>{rule.rewardId ? `Block now · ${game.rewards.find((r) => r.id === rule.rewardId)?.title ?? 'Missing reward'} · Locked for 7 days` : 'Attach later in Rewards'}</small>
        {/if}
      {/if}
      {#if idea.medal}<span class="story">{idea.medal.story}</span>{/if}
      {#if needs}<small>{needs.text}</small>{/if}
      {#if idea.reward?.minutes}<small>{formatDuration(idea.reward.minutes)}</small>{/if}
      {#if idea.mastery}<small>{idea.mastery.skill} level {idea.mastery.level}</small>{/if}
      <span class="foot">
        <span class="price" style:color="var(--{currency})">{#if price}<Currency kind={currency} size={12} />{price}{/if}</span>
        {#if idea.approved}
          <span class="kept" title="Approved"><Icon name="check" size={14} /></span>
        {:else}
          {#if viewable}
            <IconButton icon="eye" label={idea.theme ? 'Try it on' : idea.room ? 'Step inside' : 'See it in the room'} lit={!!idea.theme && game.trying === idea.theme.key} onclick={() => onlook(idea)} />
          {/if}
          <IconButton icon="check" label={YES[idea.kind]} tone="var(--status-done)" disabled={deciding} onclick={() => decide(game.approve)} />
          <IconButton icon="close" label="No, thanks" tone="var(--danger)" disabled={deciding} onclick={() => decide(game.dismiss)} />
        {/if}
      </span>
    </div>
  </article>
{/if}

<style>
  .targets { overflow-wrap: anywhere; }
  article {
    display: flex;
    align-items: stretch;
    gap: 16px;
    width: fit-content;
    max-width: 100%;
    padding: 12px 14px 12px 12px;
    border: 1.5px dashed color-mix(in srgb, var(--pearl) 48%, transparent);
    border-radius: var(--radius-l);
    background: color-mix(in srgb, var(--plate) 82%, transparent);
    animation: conjure 520ms cubic-bezier(0.2, 0.9, 0.3, 1.25);
  }

  .approved {
    border: 1.5px solid var(--line);
  }

  .view {
    flex: none;
    position: relative;
    display: grid;
    place-items: center;
    overflow: hidden;
    border-radius: var(--radius-m);
  }

  .furniture .view,
  .medal .view {
    width: 176px;
    height: 164px;
    background: radial-gradient(circle at 50% 42%, #5d7a72, #35474a);
  }

  .medal .view {
    background: radial-gradient(circle at 50% 42%, #4a3a52, #2a1e31);
  }

  .furniture img,
  .medal img {
    position: absolute;
    inset: 9px;
    width: calc(100% - 18px);
    height: calc(100% - 18px);
    object-fit: contain;
  }

  .room .view {
    width: min(330px, 44vw);
    aspect-ratio: 570 / 270;
    background: #1a1220;
  }

  .wall {
    width: 100%;
    height: 100%;
  }

  .window {
    position: absolute;
    transform: translate(-50%, -50%);
    /* As large on the wall as it was drawn: the picture has 4 pixels per centimeter, and the wall 570 of them. */
    zoom: calc(min(330px, 44vw) / 2280px);
  }

  .window i {
    position: absolute;
    inset: 6%;
  }

  .window .round {
    border-radius: 50%;
  }

  .window img {
    position: relative;
    display: block;
  }

  .reward .view {
    width: 84px;
    min-height: 84px;
  }

  .about {
    display: flex;
    flex-direction: column;
    min-width: 128px;
    max-width: 230px;
    padding-top: 3px;
  }

  b {
    font-family: var(--font-title);
    font-stretch: var(--title-stretch);
    font-weight: var(--title-weight);
    font-size: 16px;
    line-height: 1.25;
  }

  .story {
    margin-top: 5px;
    color: var(--text-soft);
    font-size: 13px;
    line-height: 1.35;
  }

  small {
    margin-top: 5px;
    color: var(--text-faint);
    font-size: 12.5px;
  }

  .foot {
    display: flex;
    align-items: center;
    margin-top: auto;
    padding-top: 9px;
  }

  .price {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-right: auto;
    padding-right: 14px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .kept {
    display: grid;
    place-items: center;
    height: 28px;
    color: var(--status-done);
  }

  .gone {
    display: flex;
    align-items: center;
    gap: 7px;
    margin: 0;
    color: var(--text-faint);
    font-size: 13px;
  }
</style>
