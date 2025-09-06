<script lang="ts">
    import { projects } from "../api/Objects";

    let {
        x,
        y,
        w,
        input = $bindable(),
        dropdownSelected = $bindable(),
    } = $props();

    let options = $derived.by(() => {
        let tmp = [];
        for (let i = 0; i < projects.length || tmp.length == 5; i++) {
            if (projects[i].name.includes(input.trim())) {
                tmp.push(projects[i].name);
            }
        }
        return tmp;
    });
</script>

<div
    class="fixed absolute bg-zinc-900 rounded-b-md overflow-clip whitespace-nowrapp p-1 flex flex-col"
    style="left: {x}px; top: {y}px; width: {w}px"
>
    <div class="h-[2px] w-full bg-indigo-300"></div>
    {#each options as option}
        <div
            class="font-normal text-sm hover:underline cursor-pointer text-indigo-300"
            onclick={() => {
                input = option;
                dropdownSelected = true;
            }}
        >
            {option}
        </div>
    {/each}
</div>
