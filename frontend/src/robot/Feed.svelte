<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { Role } from '../../bindings/questline/core/chat/models.js';
  import type { Idea } from '../../bindings/questline/core/ideas/models.js';
  import Answer from './Answer.svelte';
  import Face from './Face.svelte';
  import type { Talk } from './talk.svelte.js';

  // What was said in a conversation, with the end of it in view.
  let { talk, slim = false, onlook, plan }: {
    talk: Talk;
    /** Beside something else, where there is little room. */
    slim?: boolean;
    onlook?: (idea: Idea) => void;
    /** Shows a plan by its number. */
    plan?: Snippet<[number]>;
  } = $props();

  let feed: HTMLElement;
  /** Follows what is being said until the user scrolls up to read. */
  let following = true;

  const end = (): void => {
    if (following) feed?.scrollTo({ top: feed.scrollHeight });
  };

  $effect(() => {
    void talk.messages;
    void tick().then(end);
  });
  $effect(() => {
    void talk.id;
    following = true;
  });

  // Pictures and plans arrive after the words around them, and make everything longer.
  const follow = (node: HTMLElement): (() => void) => {
    const watcher = new ResizeObserver(end);
    watcher.observe(node);
    return () => watcher.disconnect();
  };
</script>

<div
  class={['feed', { slim }]}
  role="log"
  bind:this={feed}
  onscroll={({ currentTarget: f }) => (following = f.scrollHeight - f.scrollTop - f.clientHeight < 60)}
>
  <div class="talk" {@attach follow}>
    {#each talk.messages as message (message.id)}
      {#if message.role === Role.User}
        <div class="user">
          {#each message.images ?? [] as name (name)}<img src="/attached/{name}" alt="" />{/each}
          {#if message.parts?.[0]?.text}<p>{message.parts[0].text}</p>{/if}
        </div>
      {:else}
        <div class="robot">
          {#if !slim}<span class="face"><Face size={24} busy={message.endedAt === null} /></span>{/if}
          <Answer {message} {onlook} {plan} />
        </div>
      {/if}
    {/each}
  </div>
</div>

<style>
  .feed {
    flex: 1;
    min-height: 0;
    width: 100%;
    overflow-y: auto;
    mask: linear-gradient(transparent, #000 26px, #000 calc(100% - 22px), transparent);
    user-select: text;
  }

  .slim {
    mask: linear-gradient(transparent, #000 12px, #000 calc(100% - 12px), transparent);
    font-size: 13px;
  }

  .talk {
    display: flex;
    flex-direction: column;
    gap: 24px;
    max-width: 748px;
    margin: 0 auto;
    padding: 34px 24px 24px;
  }

  .slim .talk {
    gap: 16px;
    padding: 14px 12px;
  }

  .user {
    align-self: flex-end;
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
    max-width: 78%;
  }

  .user p {
    margin: 0;
    padding: 9px 14px;
    border: 1px solid var(--edge);
    border-radius: var(--radius-m);
    background: var(--well);
    box-shadow: var(--shadow-well);
    line-height: 1.5;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .user img {
    display: block;
    max-width: 210px;
    max-height: 160px;
    border-radius: var(--radius-m);
  }

  .slim .user {
    max-width: 90%;
  }

  .slim .user p {
    padding: 6px 10px;
    /* The panel is a well itself, so this lies on top. */
    background: var(--plate);
    box-shadow: none;
  }

  .slim .user img {
    max-width: 120px;
    max-height: 90px;
  }

  .robot {
    display: grid;
    grid-template-columns: 27px minmax(0, 1fr);
    gap: 14px;
  }

  .slim .robot {
    grid-template-columns: minmax(0, 1fr);
  }

  .face {
    margin-top: -3px;
  }

  @media (max-width: 640px) {
    .feed:not(.slim) .talk {
      padding: 44px 14px 20px;
    }

    .robot {
      grid-template-columns: minmax(0, 1fr);
      gap: 8px;
    }

    .user {
      max-width: 88%;
    }
  }
</style>
