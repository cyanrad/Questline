<script lang="ts">
  import { untrack } from 'svelte';
  import { game, type Reward } from '../game.svelte.js';
  import Dialog from '../ui/Dialog.svelte';
  import PicturePicker from './PicturePicker.svelte';

  // All there is to change about a locked reward. One click does it.
  let { reward, onclose }: { reward: Reward; onclose: () => void } = $props();

  let icon = $state(untrack(() => reward.icon));

  async function pick(name: string): Promise<void> {
    // Closing takes the reward away from here.
    const { id, title, minutes, currency, price } = reward;
    onclose();
    await game.attempt(() => game.saveReward(id, { title, icon: name, minutes, currency, price }, true));
  }
</script>

<Dialog label="Picture of {reward.title}" width="660px" {onclose}>
  <div><PicturePicker bind:icon tone="var(--{reward.currency})" onpick={pick} /></div>
</Dialog>

<style>
  div {
    padding: 14px;
  }
</style>
