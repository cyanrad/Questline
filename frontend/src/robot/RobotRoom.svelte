<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { Role } from '../../bindings/questline/core/chat/models.js';
  import type { Idea } from '../../bindings/questline/core/ideas/models.js';
  import { game } from '../game.svelte.js';
  import { urlOf } from '../home/art.js';
  import ConfirmButton from '../ui/ConfirmButton.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import type { IconName } from '../ui/icons.js';
  import Answer from './Answer.svelte';
  import Composer from './Composer.svelte';
  import Face from './Face.svelte';
  import { robot } from './robot.svelte.js';

  let {
    pointer,
    onlook,
  }: {
    /** Where the visitor points, from -1 to 1 both ways. */
    pointer: { x: number; y: number };
    onlook: (idea: Idea) => void;
  } = $props();

  const STARTS: { icon: IconName; label: string; text: string }[] = [
    { icon: 'furniture', label: 'Furniture', text: 'Make a piece of furniture: ' },
    { icon: 'home', label: 'A room', text: 'Make a new room: ' },
    { icon: 'medal', label: 'A medal', text: 'Make a medal for ' },
    { icon: 'theme', label: 'A theme', text: 'Make a theme that feels like ' },
    { icon: 'rewards', label: 'Rewards', text: 'Suggest some rewards: ' },
  ];
  const FOR_DUNGEON: typeof STARTS = [
    { icon: 'hero', label: 'A class', text: 'Make a new class for the dungeon: ' },
    { icon: 'dungeon', label: 'A weapon, armor or accessory', text: 'Make an item for the dungeon: ' },
    { icon: 'skills', label: 'A node of a skill tree', text: 'Make a new node for the skill tree of ' },
    { icon: 'skull', label: 'An enemy or a boss', text: 'Make an enemy for the dungeon: ' },
    { icon: 'gate', label: 'A room of the dungeon', text: 'Make a new room for the dungeon: ' },
    { icon: 'explore', label: 'A world', text: 'Make a whole new world: ' },
  ];

  let feed = $state<HTMLElement>();
  let composer: ReturnType<typeof Composer>;
  let listing = $state(false);
  /** Follows what is being said until the user scrolls up to read. */
  let following = true;

  const attempt = (action: () => Promise<void>) => void game.attempt(action);

  onMount(() => {
    robot.visited = true;
    attempt(() => robot.load());
    return () => (robot.visited = false);
  });

  $effect(() => {
    void robot.messages;
    void game.ideas;
    if (following) void tick().then(() => feed?.scrollTo({ top: feed.scrollHeight }));
  });
  $effect(() => {
    void robot.id;
    following = true;
  });

  // Pictures arrive after the words around them, and make everything longer.
  const follow = (node: HTMLElement): (() => void) => {
    const watcher = new ResizeObserver(() => following && feed?.scrollTo({ top: feed.scrollHeight }));
    watcher.observe(node);
    return () => watcher.disconnect();
  };

  function open(id: number): void {
    listing = false;
    attempt(async () => {
      await robot.open(id);
      composer.focus();
    });
  }
</script>

<div class="room limelight" style:--wall="url({urlOf('workshop-wall')})">
  {#if robot.messages.length}
    <div
      class="feed"
      bind:this={feed}
      onscroll={() => {
        if (feed) following = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 60;
      }}
    >
      <div class="talk" {@attach follow}>
        {#each robot.messages as message (message.id)}
          {#if message.role === Role.User}
            <div class="user">
              {#each message.images ?? [] as name (name)}<img src="/attached/{name}" alt="" />{/each}
              {#if message.parts?.[0]?.text}<p>{message.parts[0].text}</p>{/if}
            </div>
          {:else}
            <div class="robot">
              <span class="face"><Face size={24} busy={message.endedAt === null} /></span>
              <Answer {message} {onlook} />
            </div>
          {/if}
        {/each}
      </div>
    </div>
  {:else}
    <div class="hello">
      <Face size={104} busy={robot.busy !== 0} look={pointer} />
      <div class="starts">
        {#each [STARTS, FOR_DUNGEON] as row (row)}
          <span>
            {#each row as s (s.icon)}
              <IconButton
                icon={s.icon}
                label={s.label}
                onclick={() => {
                  robot.draft = s.text;
                  composer.focus();
                }}
              />
            {/each}
          </span>
        {/each}
      </div>
    </div>
  {/if}

  <div class="write"><Composer bind:this={composer} /></div>

  <div class="corner">
    <IconButton icon="add" label="New conversation" disabled={robot.id === 0} onclick={() => open(0)} />
    {#if robot.chats.length}
      <IconButton icon="history" label="Conversations" lit={listing} aria-expanded={listing} onclick={() => (listing = !listing)} />
    {/if}
    {#if listing}
      <ul>
        {#each robot.chats as chat (chat.id)}
          <li>
            <button type="button" class={{ here: chat.id === robot.id }} onclick={() => open(chat.id)}>{chat.title}</button>
            <ConfirmButton icon="trash" openIcon="trashOpen" label="Delete" confirm={() => attempt(() => robot.remove(chat.id))} />
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</div>

<style>
  .room {
    --shell: #8e97a3;
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding-bottom: 24px;
    background: radial-gradient(ellipse at 50% 34%, #1d1622c4, #0f0b13f5 82%), var(--wall) center / cover;
    user-select: text;
  }

  .feed {
    flex: 1;
    min-height: 0;
    width: 100%;
    overflow-y: auto;
    mask: linear-gradient(transparent, #000 26px, #000 calc(100% - 22px), transparent);
  }

  .talk {
    display: flex;
    flex-direction: column;
    gap: 24px;
    max-width: 748px;
    margin: 0 auto;
    padding: 34px 24px 24px;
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

  .robot {
    display: grid;
    grid-template-columns: 27px minmax(0, 1fr);
    gap: 14px;
  }

  .face {
    margin-top: -3px;
  }

  .hello {
    flex: 1;
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 30px;
    user-select: none;
  }

  .starts {
    display: grid;
    justify-items: center;
    gap: 8px;
  }

  .starts span {
    display: flex;
    gap: 8px;
  }

  .write {
    flex: none;
    width: min(700px, calc(100% - 48px));
  }

  .corner {
    position: absolute;
    top: 10px;
    right: 14px;
    display: flex;
    user-select: none;
  }

  ul {
    position: absolute;
    z-index: 4;
    top: calc(100% + 5px);
    right: 0;
    width: 300px;
    max-height: min(420px, 55vh);
    margin: 0;
    padding: 5px;
    overflow-y: auto;
    border: 1px solid var(--edge);
    border-radius: var(--radius-m);
    background: var(--plate);
    box-shadow: var(--shadow-lifted);
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    border-radius: var(--radius-s);
  }

  li:hover {
    background: var(--tint);
  }

  li > button {
    flex: 1;
    min-width: 0;
    padding: 7px 9px;
    overflow: hidden;
    color: var(--text-soft);
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  li > button:is(:hover, .here) {
    color: var(--text);
  }

  li > :global(.confirm:not(.open)) {
    opacity: 0;
  }

  li:hover > :global(.confirm),
  li > :global(.confirm:focus-within) {
    opacity: 1;
  }

  @media (hover: none) {
    li > button {
      padding: 11px 9px;
    }

    li > :global(.confirm:not(.open)) {
      opacity: 0.7;
    }
  }

  @media (max-width: 640px) {
    .room {
      padding-bottom: 12px;
    }

    .talk {
      padding: 44px 14px 20px;
    }

    .robot {
      grid-template-columns: minmax(0, 1fr);
      gap: 8px;
    }

    .user {
      max-width: 88%;
    }

    .write {
      width: calc(100% - 16px);
    }

    .corner {
      top: 4px;
      right: 6px;
    }

    ul {
      width: min(320px, calc(100vw - 24px));
    }
  }
</style>
