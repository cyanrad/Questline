<script lang="ts">
  import { untrack } from 'svelte';
  import { game, messageOf, type Task } from '../game.svelte.js';
  import Currency from '../ui/Currency.svelte';
  import Dialog from '../ui/Dialog.svelte';
  import PixelNumber from '../ui/PixelNumber.svelte';
  import DurationInput from '../ui/DurationInput.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import { Tasks } from '../../bindings/questline/services/index.js';
  import { preview } from '../ui/preview.svelte.js';

  let { task, onclose }: { task: Task; onclose: () => void } = $props();

  let minutes = $state<number | null>(untrack(() => task.expectedMinutes));
  let busy = $state(false);
  let error = $state('');

  const coins = preview(
    untrack(() => task.coins),
    () => (minutes ? Tasks.Coins(task.importance, task.impedance, minutes) : null),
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
    <span class="coins">
      <Currency kind="coin" size={16} />
      <PixelNumber value={coins.value} tone="var(--coin)" size={4} />
    </span>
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

  .coins {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 96px;
  }

  p {
    margin: 0;
    padding: 0 20px 16px;
    color: var(--danger);
  }
</style>
