<script lang="ts">
    import { onMount } from "svelte";
    import { focusOnCreate, type ElementDimensions } from "./Util";

    let { minw = "72", formOutput = $bindable(), formPlaceholder, optionsKV } = $props();

    let options = $derived.by(() => {
        let tmp = [];
        for (let i = 0; i < optionsKV.length && tmp.length < 5; i++) {
            if (optionsKV[i].value.includes(formText.trim()) || formText.trim().length == 0) {
                tmp.push(optionsKV[i]);
            }
        }
        return tmp;
    });

    let formText: string = $state(formPlaceholder);

    let textInputElement: HTMLElement | null = $derived(null);
    let dropdownWidth: number = $state(0);

    onMount(() => {
        updateDropdownWidth();
    });
    function updateDropdownWidth() {
        if (textInputElement !== null) {
            const rect = textInputElement.getBoundingClientRect();
            dropdownWidth = Math.max(Math.round(rect.width), Number(minw)) + 8;
        }
    }

    // this is to get the user input whenver they type down anything
    function handleInput(e: Event) {
        formText = (e.currentTarget as HTMLElement).textContent || "";

        formOutput = null;
        for (const option of options) {
            if (formText.toLocaleLowerCase() == option.value.toLocaleLowerCase()) {
                formOutput = option.key;
            }
        }
        updateDropdownWidth();
    }
</script>

<!-- The outer div is needed to make this dynamic -->
<div class="flex flex-col relative">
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
            onfocus={focusOnCreate}
            bind:this={textInputElement}
            bind:textContent={formText}
        >
        </span>
    </div>

    <!-- TODO: Make sure to handle focused logic here -->
    {#if options.length > 0}
        <div
            class="absolute bg-zinc-900 rounded-md overflow-clip whitespace-nowrapp p-1 flex flex-col z-1 top-8 border-2 border-indigo-300"
            style="width: {dropdownWidth}px;"
        >
            {#each options as option}
                <div
                    class="font-normal text-sm hover:underline cursor-pointer text-indigo-300"
                    onclick={() => {
                        formOutput = option.key;
                        formText = option.value;
                    }}
                >
                    {option.value}
                </div>
            {/each}
        </div>
    {/if}
</div>
