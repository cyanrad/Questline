<script lang="ts">
  import { untrack } from 'svelte';
  import { slide } from 'svelte/transition';
  import { prefersReducedMotion } from 'svelte/motion';
  import { Tasks } from '../../bindings/questline/api/index.js';
  import { game, Status, type Gain, type Task } from '../game.svelte.js';
  import DurationInput from '../ui/DurationInput.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import { preview } from '../ui/preview.svelte.js';
  import Card from './Card.svelte';

  // A card in Done that only needs to know how long it took. Clicking anywhere else sends it back.
  let { task }: { task: Task } = $props();

  let minutes = $state<number | null>(untrack(() => task.expectedMinutes));
  let busy = $state(false);
  let form: HTMLElement;

  const estimate = preview(
    untrack(() => ({ coins: task.coins, bonus: 0, words: 0, xp: task.xp, gains: [] as Gain[] | null })),
    () => Tasks.Preview(task.id, { ...$state.snapshot(task), status: Status.Done, actualMinutes: minutes }),
  );
  /** The card as it is, but worth what the duration makes it worth. */
  const shown = $derived({ ...task, status: Status.Todo, coins: estimate.value.coins, xp: estimate.value.xp });

  async function finish(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    if (busy || !minutes) return;
    busy = true;
    await game.attempt(() => game.finish(task, minutes!));
    busy = false;
  }

  const cancel = () => {
    if (!busy) game.finishing = null;
  };
</script>

<svelte:window
  onpointerdowncapture={(e) => !form.closest('.card')!.contains(e.target as Node) && cancel()}
  onkeydown={(e) => {
    if (e.key !== 'Escape' || game.popupOpen) return;
    e.preventDefault();
    cancel();
  }}
/>

<Card task={shown} />
<form bind:this={form} onsubmit={finish} in:slide={{ duration: prefersReducedMotion.current ? 0 : 160 }}>
  <span>Took</span>
  <DurationInput bind:minutes label="How long did it take?" tone="var(--status-done)" autofocus />
  <IconButton icon="check" label="Done (Enter)" type="submit" tone="var(--status-done)" lit={!!minutes} disabled={busy || !minutes} />
</form>

<style>
  form {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
    margin-top: 10px;
    cursor: default;
  }

  span {
    margin-right: 3px;
    color: var(--text-soft);
    font-size: 13px;
  }

  /* A narrow column has room for the time and nothing else. */
  @container (max-width: 210px) {
    span {
      display: none;
    }

    form {
      gap: 2px;
      margin: 10px -8px 0 -4px;
    }

    form > :global(label) {
      flex: 1;
      min-width: 0;
      padding: 0 6px;
    }

    form :global(label svg) {
      display: none;
    }

    form :global(input) {
      width: 100%;
      min-width: 0;
    }
  }
</style>
