<script lang="ts">
  import { ABILITIES, type ClassData } from '../data/abilities.ts';
  import { keyName, type Command } from '../data/keys.ts';
  import { settings } from '../settings.svelte.js';

  /** The keys that a new player needs. Each goes away once it was used, and never comes back. */
  const HINTS: [what: string, ...commands: Command[]][] = [
    ['Move', 'up', 'left', 'down', 'right'], ['Slash', 'slash'], ['Dash', 'dash'], ['Run', 'run'], ['Sneak', 'sneak'], ['Drink', 'heal'],
  ];
  let { of }: { /** Who is playing. */ of: ClassData } = $props();
  const left = $derived(HINTS.filter(([, ...commands]) => !commands.some((c) => settings.learned.includes(c))));
</script>

<div class="hints">
  {#each left as [what, ...commands] (what)}
    <p><span>{#each commands as c (c)}<kbd>{keyName(settings.keys[c])}</kbd>{/each}</span>{what === 'Slash' && of.abilities.slash === 'ray' ? `Hold: ${ABILITIES[of.abilities.slash].name}` : what === 'Slash' ? ABILITIES[of.abilities.slash].name : what}</p>
  {/each}
</div>

<style>
  .hints {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 30px;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px 26px;
    padding: 0 20px;
    pointer-events: none;
    animation: appear 500ms 700ms ease backwards;
  }

  @keyframes appear {
    from { opacity: 0; }
  }

  p {
    display: flex;
    align-items: center;
    gap: 9px;
    margin: 0;
    color: #a1a1aa;
    text-shadow: 0 0 4px #060607, 0 0 8px #060607;
  }

  span {
    display: flex;
    gap: 3px;
  }
</style>
