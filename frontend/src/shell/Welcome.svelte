<script lang="ts">
  import Face from '../robot/Face.svelte';
  import ServerForm from './ServerForm.svelte';

  // What there is to see until the server has answered for the first time.
</script>

<main>
  <Face size={72} />
  <div class="form"><ServerForm /></div>
</main>

<style>
  main {
    --shell: var(--groove);
    flex: 1;
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 34px;
    padding-bottom: 60px;
  }

  .form {
    width: min(400px, calc(100% - 48px));
    min-height: 122px;
  }
</style>
