<script lang="ts">
    import { getColorBG } from "../api/Globals.svelte";

    let { color, data, callback } = $props();
</script>

<div
    class="{getColorBG(color)}
        text-zinc-900 p-1 rounded-md text-sm pl-1.5 pr-1.5 cursor-pointer hover:bg-indigo-300"
    onclick={() => callback()}
>
    {data}
</div>
