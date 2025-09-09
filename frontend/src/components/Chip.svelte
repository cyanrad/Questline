<script lang="ts">
    import { getColorBG } from "../api/Globals.svelte";

    let { color, data } = $props();
</script>

<div class="{getColorBG(color)} text-zinc-900 p-1 rounded-md text-sm pl-1.5 pr-1.5 cursor-default">
    {data}
</div>
