<script lang="ts">
  import { ABILITIES, CLASSES, type ClassId } from '../data/abilities.ts';
  import { canBind, keyName, type Command } from '../data/keys.ts';
  import { settings } from '../settings.svelte.js';

  let { id, extras }: { id: ClassId; extras?: import('svelte').Snippet } = $props();

  const { abilities } = $derived(CLASSES[id]);
  const groups: [Command, string][][] = $derived([
    [['up', 'Up'], ['left', 'Left'], ['down', 'Down'], ['right', 'Right'], ['run', 'Run'], ['dash', 'Dash'], ['sneak', 'Sneak']],
    [['slash', ABILITIES[abilities.slash].name], ['defend', ABILITIES[abilities.defend].name], ['move', ABILITIES[abilities.move].name], ['ranged', ABILITIES[abilities.ranged].name], ['special', ABILITIES[abilities.special].name], ['heal', 'Drink'], ['use', 'Belt'], ['interact', 'Open and enter']],
  ]);
  const STEPS = 10;

  function take(e: Event, code: string): void {
    e.preventDefault();
    e.stopPropagation();
    if (code !== 'Escape') {
      if (!canBind(code)) return;
      settings.bind(settings.asking!, code);
    }
    settings.asking = null;
    if (e.type === 'mousedown') ignoreClick();
  }

  /** The rest of the same click would press whatever is under the pointer, or open a menu. */
  function ignoreClick(): void {
    const end = new AbortController();
    const stop = (e: Event): void => (e.preventDefault(), e.stopPropagation());
    for (const type of ['click', 'auxclick', 'contextmenu']) window.addEventListener(type, stop, { capture: true, signal: end.signal });
    window.addEventListener('mouseup', () => setTimeout(() => end.abort(), 50), { capture: true, signal: end.signal });
  }

  // While a key is awaited, it does nothing else.
  $effect(() => {
    if (!settings.asking) return;
    const end = new AbortController();
    const how = { capture: true, signal: end.signal };
    window.addEventListener('keydown', (e) => take(e, e.code), how);
    window.addEventListener('mousedown', (e) => take(e, `Mouse${e.button}`), how);
    window.addEventListener('blur', () => (settings.asking = null), how);
    return () => {
      end.abort();
      settings.asking = null;
    };
  });
</script>

<div class="options">
  <section class="keys">
    {#each groups as group, i (i)}
      <ul>
        {#each group as [command, name] (command)}
          <li data-lesson={command in abilities ? abilities[command as keyof typeof abilities] : command}>
            {name}
            <button type="button" class={{ waiting: settings.asking === command }} aria-label="{name}: {keyName(settings.keys[command])}" onclick={() => (settings.asking = command)}>
              {settings.asking === command ? 'Press a key' : keyName(settings.keys[command])}
            </button>
          </li>
        {/each}
      </ul>
    {/each}
  </section>

  <section class="rest">
    <label>
      Screen shake
      <span class="track" style:--steps={STEPS}>
        {#each { length: STEPS }, i}<i class={{ on: i < Math.round(settings.shake * STEPS) }}></i>{/each}
        <input type="range" min="0" max={STEPS} value={Math.round(settings.shake * STEPS)} oninput={(e) => settings.setShake(e.currentTarget.valueAsNumber / STEPS)} />
      </span>
    </label>
    {@render extras?.()}
    <button type="button" class="reset" disabled={!settings.changed} onclick={() => settings.reset()}>Reset keys</button>
  </section>
</div>

<style>
  .options {
    flex: 1;
    align-self: center;
    display: grid;
    gap: 34px;
    max-width: 760px;
    max-height: 100%;
    margin-inline: auto;
    padding: 4px;
    overflow: auto;
    scrollbar-width: none;
  }

  .keys {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0 56px;
  }

  ul {
    display: grid;
    align-content: start;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li,
  label {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    font-weight: 500;
    font-size: 15px;
  }

  /* A key, which stands out of the metal until it is pressed. */
  li button {
    width: 126px;
    height: 36px;
    padding: 0;
    border: 1px solid var(--edge);
    border-radius: var(--radius-s);
    background: var(--plate);
    box-shadow: var(--shadow-plate), inset 0 1px 0 var(--bevel);
    color: var(--text-soft);
    font-weight: 500;
    transition: color var(--quick), background var(--quick);
  }

  li button:hover {
    color: var(--text);
    background: color-mix(in srgb, var(--text) 7%, var(--plate));
  }

  li .waiting {
    background: var(--well);
    box-shadow: var(--shadow-well), 0 0 0 1px var(--ember);
    color: var(--ember);
  }

  .rest {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 16px 40px;
  }

  .track {
    position: relative;
    display: grid;
    grid-template-columns: repeat(var(--steps), 17px);
    place-items: center;
    height: 28px;
    border-radius: var(--radius-s);
  }

  .track:has(:focus-visible) {
    outline: 1.5px solid var(--line-strong);
  }

  .track i {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--well);
    box-shadow: inset 0 1.5px 2px var(--recess), 0 1px 0 var(--bevel);
    transition: background var(--quick), box-shadow var(--quick);
  }

  .track .on {
    background: var(--led);
    box-shadow: 0 0 6px color-mix(in srgb, var(--led) 45%, transparent);
  }

  /* One light more on the left is where nothing shakes. */
  .track input {
    position: absolute;
    inset: 0 0 0 -17px;
    width: calc(100% + 17px);
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }

  .reset {
    margin-left: auto;
    padding: 6px 4px;
    font-weight: 500;
    color: var(--text-soft);
  }

  .reset:hover:enabled {
    color: var(--text);
  }

  .reset:disabled {
    visibility: hidden;
  }

  @media (max-width: 1000px) {
    .keys {
      column-gap: 24px;
    }

    li button {
      width: 116px;
    }
  }

  @media (max-height: 640px) {
    .options {
      gap: 18px;
    }

    ul {
      gap: 3px;
    }

    li button {
      height: 28px;
    }
  }
</style>
