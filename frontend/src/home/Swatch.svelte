<script lang="ts">
  let { theme, tall = false }: { theme: string; tall?: boolean } = $props();
</script>

<!-- A small piece of the app, wearing the theme. -->
<span class={['swatch', { tall }]} data-theme={theme}>
  <span class="page">
    <b>Aa</b>
    <span class="column">
      {#each [[4, 2], [2, 5]] as [importance, impedance] (importance)}
        <span class="card">
          <i style:width="{importance * 9 + 12}px"></i>
          <span class="dots">
            {#each { length: importance }, n}<em style:background="var(--importance-{n + 1})"></em>{/each}
            {#each { length: impedance }, n}<em style:background="var(--impedance-{n + 1})"></em>{/each}
          </span>
        </span>
      {/each}
    </span>
  </span>
</span>

<style>
  .swatch {
    display: block;
    width: 138px;
    height: 88px;
    overflow: hidden;
    border-radius: var(--radius-s);
    background: var(--bg);
    color: var(--text);
    font-family: var(--font);
  }

  .swatch.tall {
    height: 111px;
  }

  .page {
    display: flex;
    gap: 8px;
    height: 100%;
    padding: 8px;
    background: var(--page);
    background-size: 32px;
  }

  .swatch:not([data-theme='overworld']) .page {
    background-size: auto;
  }

  b {
    font-size: 19px;
    font-weight: 500;
    line-height: 1.2;
  }

  .column {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 5px;
    border: 1px solid var(--edge);
    border-radius: calc(var(--radius-s) * 0.7);
    background: var(--well);
  }

  .card {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 5px;
    padding: 0 6px;
    border: 1px solid var(--line);
    border-radius: calc(var(--radius-s) * 0.5);
    background: var(--plate);
  }

  i {
    height: 3px;
    background: var(--text);
    opacity: 0.8;
  }

  .dots {
    display: flex;
    gap: 2px;
  }

  em {
    width: 4px;
    height: 4px;
    border-radius: 50%;
  }
</style>
