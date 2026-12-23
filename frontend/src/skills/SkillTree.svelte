<script lang="ts">
  import { SvelteFlowProvider } from '@xyflow/svelte';
  import '@xyflow/svelte/dist/base.css';
  import Canvas from './Canvas.svelte';
</script>

<main>
  <SvelteFlowProvider><Canvas /></SvelteFlowProvider>
</main>

<style>
  main {
    flex: 1;
    min-height: 0;
    margin: 10px 20px 20px;
    overflow: hidden;
    position: relative;
    background: var(--well);
    border: 1px solid var(--edge);
    border-radius: var(--radius-l);
    box-shadow: var(--shadow-well);
  }
</style>
