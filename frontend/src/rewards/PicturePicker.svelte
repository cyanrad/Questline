<script lang="ts">
  import { REWARD_ICONS } from './icons.js';
  import RewardIcon from './RewardIcon.svelte';

  let { icon = $bindable(), tone, onpick }: { icon: string; tone: string; onpick?: (icon: string) => void } = $props();
</script>

<div class="icons well" role="radiogroup" aria-label="Picture" style:--tone={tone}>
  {#each Object.keys(REWARD_ICONS) as name (name)}
    <button
      type="button"
      role="radio"
      aria-checked={icon === name}
      aria-label={name.replaceAll('-', ' ')}
      title={name.replaceAll('-', ' ')}
      onclick={() => {
        icon = name;
        onpick?.(name);
      }}
    >
      <RewardIcon {name} size={30} />
    </button>
  {/each}
</div>

<style>
  .icons {
    flex: 0 1 auto;
    min-height: 96px;
    max-height: 262px;
    overflow-y: auto;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(50px, 1fr));
    gap: 4px;
    padding: 8px;
    border-radius: var(--radius-m);
  }

  button {
    display: grid;
    place-items: center;
    height: 50px;
    border-radius: var(--radius-s);
    color: var(--groove);
    transition: color var(--quick), background var(--quick);
  }

  button:hover {
    color: var(--text);
  }

  button[aria-checked='true'] {
    color: var(--tone);
    background: color-mix(in srgb, var(--tone) 16%, transparent);
  }
</style>
