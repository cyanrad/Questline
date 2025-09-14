<script lang="ts">
    import { onMount, onDestroy } from "svelte";
    import { focusOnCreate, type ElementDimensions } from "./Util";

    let { minw = "72", formOutput = $bindable(), formPlaceholder = "", optionsKV, placeholder = "" } = $props();

    let formText: string = $state(formPlaceholder);
    let textInputElement: HTMLElement | null = $derived(null);
    let dropdownWidth: number = $state(0);
    let isFocused: boolean = $state(false);

    let options = $derived.by(() => {
        const q = formText.trim();
        const out = [];
        for (let i = 0; i < optionsKV.length && out.length < 5; i++) {
            if (q.length === 0 || optionsKV[i].value.includes(q)) {
                out.push(optionsKV[i]);
            }
        }
        return out;
    });

    onMount(() => {
        updateDropdownWidth();

        // close dropdown when clicking outside
        const onDocClick = (e: MouseEvent) => {
            if (!container?.contains(e.target as Node)) {
                isFocused = false;
            }
        };
        document.addEventListener("mousedown", onDocClick);
        cleanup = () => document.removeEventListener("mousedown", onDocClick);
    });

    let cleanup: (() => void) | null = null;
    onDestroy(() => cleanup?.());

    function updateDropdownWidth() {
        if (textInputElement !== null) {
            const rect = textInputElement.getBoundingClientRect();
            dropdownWidth = Math.max(Math.round(rect.width), Number(minw)) + 8;
        }
    }

    function handleInput(e: Event) {
        formText = (e.currentTarget as HTMLElement).textContent || "";
        formOutput = null;
        for (const option of options) {
            if (formText.toLocaleLowerCase() === option.value.toLocaleLowerCase()) {
                formOutput = option.key;
            }
        }
        updateDropdownWidth();
    }

    let container: HTMLDivElement | null = null;
</script>

<div class="flex flex-col relative inline-block" bind:this={container}>
    <div
        class="bg-zinc-900 rounded-md p-1 focus:outline-none cursor-text text-indigo-300 inline-flex items-center"
        use:focusOnCreate
        onfocusin={() => (isFocused = true)}
        onfocusout={(e) => {
            // keep open if focus moves to an item inside dropdown; otherwise close
            const next = (e.relatedTarget as Node) || document.activeElement;
            if (!container?.contains(next)) isFocused = false;
        }}
    >
        <span
            contenteditable="true"
            {placeholder}
            oninput={handleInput}
            use:focusOnCreate
            class="editable flex-1 outline-none break-words"
            style="min-width: {minw}px;"
            onfocus={() => (isFocused = true)}
            bind:this={textInputElement}
            bind:textContent={formText}
        />
    </div>

    {#if isFocused && options.length > 0}
        <div
            class="absolute bg-zinc-900 rounded-md overflow-clip whitespace-nowrapp p-1 flex flex-col z-1 top-8 border-2 border-indigo-300"
            style="width: {dropdownWidth}px;"
        >
            {#each options as option}
                <button
                    type="button"
                    class="text-left font-normal text-sm hover:underline cursor-pointer text-indigo-300 focus:outline-none"
                    onclick={() => {
                        formOutput = option.key;
                        formText = option.value;
                        isFocused = false;
                    }}
                >
                    {option.value}
                </button>
            {/each}
        </div>
    {/if}
</div>

<style>
    .editable:empty::before,
    .editable:has(br:only-child)::before {
        content: attr(placeholder);
        color: rgb(63, 63, 70);
        pointer-events: none;
    }
    .editable:empty::before {
        display: inline-block;
    }
    .editable:focus:before {
        content: "";
    }
</style>
