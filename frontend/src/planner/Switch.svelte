<script lang="ts" generics="T">
  // One of two or more, side by side.
  let { options, value, onpick }: { options: { value: T; label: string }[]; value: T; onpick: (value: T) => void } = $props();
</script>

<div class="well">
  {#each options as o (o.value)}
    <button type="button" aria-pressed={o.value === value} onclick={() => onpick(o.value)}>{o.label}</button>
  {/each}
</div>

<style>
  div {
    flex: none;
    display: flex;
    padding: 2px;
  }

  button {
    flex: 1;
    padding: 4px 0;
    border-radius: max(var(--radius-s) - 3px, 0px);
    color: var(--text-soft);
    font-size: 12px;
    font-weight: 500;
  }

  button:hover {
    color: var(--text);
  }

  button[aria-pressed='true'] {
    background: var(--plate);
    box-shadow: inset 0 1px var(--bevel), var(--shadow-plate);
    color: var(--text);
  }

  @media (hover: none) {
    button {
      padding: 9px 0;
    }
  }
</style>
