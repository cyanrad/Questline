<script lang="ts">
    import TaskItem from "./TaskItem.svelte";

    let { tasksData = $bindable() } = $props();
</script>

<div class="flex flex-col gap-4 items-center">
    <button
        aria-label="New Task"
        class="bg-zinc-800 h-[24px] w-[100px] rounded-2xl relative hover:scale-110 cursor-pointer"
    >
        <div
            class="bg-emerald-300 h-[18px] w-[4px] left-[48px] top-[3px] absolute rounded-full"
        ></div>
        <div
            class="bg-emerald-300 h-[4px] w-[18px] left-[41px] top-[10px] absolute rounded-full"
        ></div>
    </button>

    {#each tasksData as _, i}
        <TaskItem bind:data={tasksData[i]} />
    {/each}
</div>
