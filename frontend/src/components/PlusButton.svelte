<script lang="ts">
    let { callback } = $props();
</script>

<div
    class="bg-emerald-300 w-[18px] h-[18px] rounded-full relative hover:bg-indigo-300 cursor-pointer z-0"
    onclick={() => callback()}
>
    <div class="bg-zinc-900 h-[12px] w-[4px] left-[7px] top-[3px] absolute rounded-full"></div>
    <div class="bg-zinc-900 h-[4px] w-[12px] left-[3px] top-[7px] absolute rounded-full"></div>
</div>
