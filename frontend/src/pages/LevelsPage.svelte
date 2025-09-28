<script lang="ts">
    import { onMount, onDestroy } from "svelte";

    // resources
    import { getSubjectXps } from "../api/Transforms";
    import { XP_PER_LEVEL } from "../api/Globals.svelte";

    const subjectXps = getSubjectXps();
</script>

<div class="flex flex-col gap-4 items-center">
    <div class="rounded-xl bg-zinc-800 border-emerald-300 border-2 flex flex-col text-zinc-300 w-[40vw] p-2 pl-4">
        {#each subjectXps as sxp}
            {console.log(sxp)}
            <p class="text-emerald-300">{sxp[0].name} ({Math.floor(sxp[1] / XP_PER_LEVEL)}): {sxp[1]}</p>
        {/each}
    </div>
</div>
