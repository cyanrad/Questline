<script lang="ts">
    import { getColorBG } from "../api/Globals.svelte";

    let { color, data, callback } = $props();

    let colorClass: string = $derived.by(() => {
        if (color == "inverted") {
            // special case for specific elements
            return "text-emerald-300 bg-zinc-900 hover:text-indigo-300";
        } else {
            return `${getColorBG(color)} text-zinc-900 hover:bg-indigo-300`;
        }
    });
</script>

<div
    class="{colorClass} p-1 rounded-md text-sm pl-1.5 pr-1.5 cursor-pointer inline-block whitespace-nowrap"
    onclick={() => callback()}
>
    {data}
</div>
