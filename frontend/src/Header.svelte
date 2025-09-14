<script lang="ts">
    let { activeTab = $bindable() } = $props();

    const activeTextStyle = "text-emerald-300";
</script>

<div
    class="max-w-full h-[50px] rounded-b-2xl bg-zinc-800 border-b-emerald-300 border-l-emerald-200 border-r-emerald-200 border-l-2 border-r-2 border-b-3 flex justify-center gap-x-12 text-zinc-300 text-sm z-40"
>
    <button
        class="{activeTab == 1 ? activeTextStyle : ''} cursor-pointer hover:text-indigo-300"
        onclick={() => (activeTab = 1)}>Tasks</button
    >
    <button
        class="{activeTab == 2 ? activeTextStyle : ''} cursor-pointer hover:text-indigo-300"
        onclick={() => (activeTab = 2)}>Projects</button
    >
    <button
        class="{activeTab == 3 ? activeTextStyle : ''} cursor-pointer hover:text-indigo-300"
        onclick={() => (activeTab = 3)}>Levels</button
    >
    <button
        class="{activeTab == 4 ? activeTextStyle : ''} cursor-pointer hover:text-indigo-300"
        onclick={() => (activeTab = 4)}>Rewards</button
    >
    <button
        class="{activeTab == 5 ? activeTextStyle : ''} cursor-pointer hover:text-indigo-300"
        onclick={() => (activeTab = 5)}>Config</button
    >
</div>
