<script lang="ts">
  import type { ComponentProps } from 'svelte';
  import Wand from '../ideas/Wand.svelte';

  // The wand at the end of a shelf. It makes room for itself when it is used.
  let { ask, label }: Pick<ComponentProps<typeof Wand>, 'ask' | 'label'> = $props();

  let open = $state(false);
</script>

<div class={['wand', { open }]}><Wand {ask} {label} bind:open /></div>

<style>
  .wand {
    flex: none;
    display: grid;
    place-items: center;
    min-width: 64px;
    padding: 0 6px;
  }

  .open {
    width: 262px;
  }
</style>
