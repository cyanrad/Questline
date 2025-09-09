<script lang="ts">
    // This is mostly a duplicate of TextInput which is probably a terrible idea
    import { onMount } from "svelte";

    import ColorInput from "./ColorInput.svelte";

    let { minw = "48", tempInput = $bindable(), colorInput = $bindable() } = $props();

    // yes this is needed :/
    let initialInput: string = $state(tempInput);

    // this is to get the user input whenver they type down anything
    function handleInput(e: Event) {
        tempInput = (e.currentTarget as HTMLElement).textContent || "";
    }

    // this is to put the curor at the end of the text input
    function focusOnCreate(node) {
        node.focus();
    }
</script>

<!-- The outer div is needed to make this dynamic -->
<div class="flex items-center">
    <!-- The actual text input -->
    <div
        class="bg-zinc-900 rounded-md p-1 focus:outline-none inline-block cursor-text text-indigo-300 inline-flex items-center"
        use:focusOnCreate
    >
        <span
            contenteditable="true"
            oninput={handleInput}
            use:focusOnCreate
            class="flex-1 outline-none break-words"
            style="min-width: {minw}px;"
        >
            {initialInput}
        </span>
        <div class="pl-1"></div>
        <ColorInput bind:tempInput={colorInput} />
    </div>
</div>
