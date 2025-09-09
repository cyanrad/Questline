<script lang="ts">
    import { onMount } from "svelte";
    import { focusOnCreate } from "./Util";

    let { minw = "72", tempInput = $bindable() } = $props();

    let initialInput: string = $state(tempInput);

    // this is to get the user input whenver they type down anything
    function handleInput(e: Event) {
        tempInput = (e.currentTarget as HTMLElement).textContent || "";
    }
</script>

<!-- The outer div is needed to make this dynamic -->
<div class="flex items-center">
    <!-- The actual text input -->
    <div
        contenteditable="true"
        oninput={handleInput}
        class="bg-zinc-900 rounded-md p-1 focus:outline-none inline-block cursor-text text-indigo-300"
        style="min-width: {minw}px;"
        use:focusOnCreate
        onfocus={focusOnCreate}
    >
        {initialInput}
    </div>
</div>
