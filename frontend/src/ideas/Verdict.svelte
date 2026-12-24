<script lang="ts">
  import { game, type Idea } from '../game.svelte.js';
  import IconButton from '../ui/IconButton.svelte';

  // Yes or no to an idea.
  let { idea, yes }: { idea: Idea; yes: string } = $props();

  let deciding = $state(false);

  async function decide(action: (id: number) => Promise<void>): Promise<void> {
    if (deciding) return;
    deciding = true;
    await game.attempt(() => action.call(game, idea.id));
    deciding = false;
  }
</script>

<span class="verdict">
  <IconButton icon="check" label={yes} tone="var(--status-done)" disabled={deciding} onclick={() => decide(game.approve)} />
  <IconButton icon="close" label="No, thanks" tone="var(--danger)" disabled={deciding} onclick={() => decide(game.dismiss)} />
</span>

<style>
  .verdict {
    display: flex;
    justify-content: center;
    gap: 6px;
  }
</style>
