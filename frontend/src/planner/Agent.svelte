<script lang="ts">
  import { onMount } from 'svelte';
  import { game, type Project, type Task } from '../game.svelte.js';
  import Composer from '../robot/Composer.svelte';
  import Conversations from '../robot/Conversations.svelte';
  import Face from '../robot/Face.svelte';
  import Feed from '../robot/Feed.svelte';
  import { planAgent } from './agent.svelte.js';
  import DataLink from './DataLink.svelte';
  import PlanCard from './PlanCard.svelte';

  // Plans the calendar with the user. What it is sure about is done at once, and what it made up waits in a plan.
  let { today, tasks, projects, look }: {
    today: string; tasks: Map<number, Task>; projects: Map<number, Project>;
    look: (day: string, start: number) => void;
  } = $props();

  const STARTS = ['Plan my to-dos for today', 'Reschedule what I missed'];

  let composer: ReturnType<typeof Composer>;

  onMount(() => void game.attempt(() => planAgent.load()));
</script>

{#snippet card(id: number)}
  {const plan = $derived(planAgent.plan(id))}
  {#if plan}<PlanCard {plan} {today} {tasks} {projects} {look} />{/if}
{/snippet}

<header>
  <strong>Agent</strong>
  <span>
    <DataLink connected={() => composer.focus()} />
    <Conversations talk={planAgent} opened={() => composer.focus()} />
  </span>
</header>
{#if planAgent.messages.length}
  <Feed talk={planAgent} slim plan={card} />
{:else}
  <div class="hello">
    <Face size={44} busy={planAgent.busy !== 0} />
    {#each STARTS as text (text)}
      <button type="button" disabled={planAgent.sending || planAgent.busy !== 0} onclick={() => void game.attempt(() => planAgent.say(text))}>{text}</button>
    {/each}
  </div>
{/if}
<div class="write"><Composer bind:this={composer} slim talk={planAgent} placeholder={planAgent.waiting ? 'Change something?' : 'Gym at 18:00 tomorrow'} label="Tell the agent what to plan" /></div>

<style>
  header {
    position: relative;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 50px;
    padding: 0 8px 0 15px;
    border-bottom: 1px solid var(--edge);
    background: radial-gradient(circle 0.75px, var(--dots) 100%, transparent) 0 0 / 7px 7px;
    --list: 236px;
  }

  header span {
    display: flex;
  }

  strong {
    font: var(--title-weight) 15px var(--font-title);
    font-stretch: var(--title-stretch);
  }

  .hello {
    --shell: var(--text-soft);
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 16px;
  }

  .hello button {
    padding: 7px 12px;
    border: 1px solid var(--edge);
    border-radius: var(--radius-m);
    background: var(--plate);
    color: var(--text-soft);
    font-size: 13px;
    transition: border-color var(--quick), color var(--quick);
  }

  .hello button:first-of-type {
    margin-top: 14px;
  }

  .hello button:hover:enabled {
    border-color: var(--line-strong);
    color: var(--text);
  }

  .hello button:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .write {
    flex: none;
    padding: 0 8px 8px;
    font-size: 13px;
  }
</style>
