<script lang="ts">
    import { onMount } from "svelte";
    import { focusOnCreate } from "./Util";

    let { minw = "72", tempInput = $bindable(), placeholder = "" } = $props();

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
        {placeholder}
        oninput={handleInput}
        class="editable bg-zinc-900 rounded-md p-1 focus:outline-none inline-block cursor-text text-indigo-300"
        style="min-width: {minw}px;"
        use:focusOnCreate
        onfocus={focusOnCreate}
    >
        {initialInput}
    </div>
</div>

<style>
    .editable:empty::before,
    .editable:has(br:only-child)::before {
        content: attr(placeholder);
        color: rgb(63, 63, 70); /* zinc-400 */
        pointer-events: none;
    }

    .editable:empty::before {
        display: inline-block;
    }

    .editable:focus:before {
        content: "";
    }
</style>
