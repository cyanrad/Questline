<script lang="ts">
  import type { Snippet } from 'svelte';
  import { PartKind, type Message } from '../../bindings/questline/core/chat/models.js';
  import type { Idea } from '../../bindings/questline/core/ideas/models.js';
  import { game, messageOf } from '../game.svelte.js';
  import { clock } from '../ui/clock.js';
  import IdeaCard from './IdeaCard.svelte';
  import { blocksOf } from './said.js';

  let { message, onlook, plan }: { message: Message; onlook?: (idea: Idea) => void; plan?: Snippet<[number]> } = $props();

  /** What it is up to, by the tool that it uses. */
  const DOING: Record<string, string> = {
    look_around: 'Looking around', make_furniture: 'Building furniture', make_room: 'Building a room', make_medal: 'Striking a medal',
    make_theme: 'Mixing colors', suggest_rewards: 'Thinking of rewards', suggest_mastery: 'Thinking of rewards',
    read_skill: 'Reading up on it',
    read_calendar: 'Reading your calendar', change_calendar: 'Changing your calendar', propose_plan: 'Making a plan', answer_plan: 'Changing your calendar',
    read_activity: 'Looking at what you did', search_data: 'Searching your data', describe_data: 'Searching your data', query_data: 'Reading your data',
  };

  const parts = $derived(message.parts ?? []);
  const going = $derived(message.endedAt === null);
  const last = $derived(parts.at(-1));
  const doing = $derived.by(() => {
    if (!going || (last?.kind === PartKind.Text && !last.done)) return '';
    const tool = parts.findLast((p) => p.kind === PartKind.Tool && !p.done);
    return tool ? (DOING[tool.text] ?? 'Working') : 'Thinking';
  });
  const since = $derived.by(() => {
    if (!going) return '';
    const seconds = Math.max(Math.floor((clock.now - message.createdAt) / 1000), 0);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  });
</script>

<div class="answer">
  {#each parts as part (part.kind + part.id)}
    {#if part.kind === PartKind.Text}
      <div class="said">
        {#each blocksOf(part.text) as block, i (i)}
          <svelte:element this={block.kind === 'li' ? 'div' : block.kind} class={{ item: block.kind === 'li' }}>
            {#each block.spans as span, j (j)}{#if span.kind === 'text'}{span.text}{:else}<svelte:element this={span.kind}>{span.text}</svelte:element>{/if}{/each}
          </svelte:element>
        {/each}
      </div>
    {:else if part.kind === PartKind.Idea}
      {const idea = $derived(game.ideas.find((i) => i.id === part.idea))}
      {#if idea && onlook}<IdeaCard {idea} {onlook} />{/if}
    {:else if part.kind === PartKind.Plan}
      {@render plan?.(part.idea)}
    {/if}
  {/each}
  {#if doing}<p class="doing">{doing}<time>{since}</time></p>{/if}
  {#if message.trouble}<p class={['trouble', { quiet: message.trouble === 'stopped' || message.trouble === 'interrupted' }]}>{messageOf(message.trouble)}</p>{/if}
</div>

<style>
  .answer {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 11px;
    min-width: 0;
  }

  .said {
    display: grid;
    gap: 8px;
    line-height: 1.55;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  p,
  pre {
    margin: 0;
  }

  pre,
  code {
    padding: 1px 5px;
    border-radius: calc(var(--radius-s) / 2);
    background: var(--well);
    font-size: 0.92em;
  }

  .item {
    padding-left: 15px;
    text-indent: -12px;
  }

  .item::before {
    content: '·';
    display: inline-block;
    width: 12px;
    text-indent: 0;
    font-weight: 700;
  }

  .doing {
    display: flex;
    align-items: baseline;
    gap: 9px;
    color: var(--text-soft);
    animation: breathe 1.6s ease-in-out infinite;
  }

  time {
    color: var(--text-faint);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  .trouble {
    color: var(--danger);
    font-size: 13px;
    overflow-wrap: anywhere;
  }

  .quiet {
    color: var(--text-faint);
  }

  @keyframes breathe {
    50% { opacity: 0.45; }
  }
</style>
