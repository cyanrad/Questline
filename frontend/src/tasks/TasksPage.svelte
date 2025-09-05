<script lang="ts">
    import Task from "./Task.svelte";

    let { tasksData } = $props();
</script>

<div class="flex flex-col gap-4">
    {#each tasksData as data}
        <Task {data} />
    {/each}
</div>
