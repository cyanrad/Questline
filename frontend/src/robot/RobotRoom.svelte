<script lang="ts">
  import { onMount } from 'svelte';
  import type { Idea } from '../../bindings/questline/core/ideas/models.js';
  import { game } from '../game.svelte.js';
  import { urlOf } from '../home/art.js';
  import IconButton from '../ui/IconButton.svelte';
  import type { IconName } from '../ui/icons.js';
  import Composer from './Composer.svelte';
  import Conversations from './Conversations.svelte';
  import Face from './Face.svelte';
  import Feed from './Feed.svelte';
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

  let composer: ReturnType<typeof Composer>;

  onMount(() => void game.attempt(() => robot.load()));
</script>

<div class="room limelight" style:--wall="url({urlOf('workshop-wall')})">
  {#if robot.messages.length}
    <Feed talk={robot} {onlook} />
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

  <div class="write"><Composer bind:this={composer} talk={robot} placeholder="What should I make?" label="Tell the robot what to make" /></div>

  <div class="corner"><Conversations talk={robot} opened={() => composer.focus()} /></div>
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
  }

  @media (max-width: 640px) {
    .room {
      padding-bottom: 12px;
    }

    .write {
      width: calc(100% - 16px);
    }

    .corner {
      top: 4px;
      right: 6px;
    }
  }
</style>
