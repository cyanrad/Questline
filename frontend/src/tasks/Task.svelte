<script lang="ts">
    let { data } = $props();
</script>

<div
    class="rounded-xl bg-zinc-800 border-emerald-300 border-2 flex flex-col text-zinc-300 text-sm w-full p-2 pl-4"
>
    <!-- Text -->
    <h1 class="text-md font-bold text-emerald-200">
        {data.title} • {data.project}
    </h1>
    <p class="text-sm">{data.description}</p>

    <!-- Properties -->
    <div class="flex text-sm"></div>

    <!-- Tags -->
</div>
