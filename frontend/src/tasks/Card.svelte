<script lang="ts">
  import type { Task } from '../game.svelte.js';
  import Currency from '../ui/Currency.svelte';
  import Leds from '../ui/Leds.svelte';

  let { task }: { task: Task } = $props();
</script>

<span class="title">{task.title}</span>
<span class="foot">
  <span class="ratings">
    <span title="Importance {task.importance}"><Leds rating="importance" value={task.importance} /></span>
    <span title="Impedance {task.impedance}"><Leds rating="impedance" value={task.impedance} /></span>
  </span>
  <span class="coins"><Currency kind="coin" size={11} />{task.coins}</span>
</span>

<style>
  .title {
    display: block;
    font-weight: 500;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }

  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 12px;
  }

  .ratings {
    display: flex;
    gap: 5px 12px;
  }

  .ratings > span {
    display: flex;
  }

  @container (max-width: 210px) {
    .ratings {
      flex-direction: column;
    }
  }

  .coins {
    display: flex;
    align-items: center;
    gap: 5px;
    color: var(--coin);
    font-weight: 600;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }
</style>
