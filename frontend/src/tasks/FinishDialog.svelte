<script lang="ts">
  import { untrack } from 'svelte';
  import { game, messageOf, Status, type Gain, type Task } from '../game.svelte.js';
  import Dialog from '../ui/Dialog.svelte';
  import DurationInput from '../ui/DurationInput.svelte';
  import Estimate from '../ui/Estimate.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import { Tasks } from '../../bindings/questline/services/index.js';
  import { preview } from '../ui/preview.svelte.js';

  let { task, onclose }: { task: Task; onclose: () => void } = $props();

  let minutes = $state<number | null>(untrack(() => task.expectedMinutes));
  let busy = $state(false);
  let error = $state('');

  const estimate = preview(
    untrack(() => ({ coins: task.coins, bonus: 0, xp: task.xp, gains: [] as Gain[] | null })),
    () => Tasks.Preview(task.id, { ...$state.snapshot(task), status: Status.Done, actualMinutes: minutes }),
  );

  async function submit(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    if (busy || !minutes) return;
    busy = true;
    error = '';
    try {
      await game.finish(task, minutes);
      onclose();
    } catch (err) {
      error = messageOf(err);
      busy = false;
    }
  }
</script>

<Dialog label="How long did it take?" width="fit-content" {onclose}>
  <form onsubmit={submit}>
    <DurationInput bind:minutes label="How long did it take?" tone="var(--status-done)" large autofocus />
    <Estimate
      kind="coin"
      amount={estimate.value.coins}
      bonus={estimate.value.bonus}
      xp={estimate.value.xp}
      gains={estimate.value.gains}
      size={4}
    />
    <IconButton icon="check" label="Done" type="submit" tone="var(--status-done)" disabled={busy || !minutes} />
  </form>
  {#if error}<p role="alert">{error}</p>{/if}
</Dialog>

<style>
  form {
    display: flex;
    align-items: center;
    gap: 22px;
    padding: 18px 18px 18px 20px;
  }

  p {
    margin: 0;
    padding: 0 20px 16px;
    color: var(--danger);
  }
</style>
