<script setup lang="ts">
// Static illustration of a docked workspace. Pure markup, no engine yet:
// swap this for a live @karapax/vue demo once the headless CSS lands.
const tree = [72, 58, 64, 44, 80, 52, 66, 40];
const code = [
    [18, 46],
    [10, 30, 22],
    [10, 54],
    [18, 20, 34],
    [26, 40],
    [26, 18, 28],
    [18, 12],
    [10, 38, 16],
    [18, 50],
    [10, 24],
];
const chat = [88, 70, 92, 54];
const term = [62, 44, 70];
</script>

<template>
    <div
        class="kp-card rounded-2xl p-1.5 ring-1 ring-white/5"
        role="img"
        aria-label="Illustration of an app shell with an explorer, tabbed editor, agent panel and terminal laid out by Karapax"
    >
        <!-- Title bar -->
        <div class="flex items-center gap-1.5 px-3 py-2">
            <span class="size-2.5 rounded-full bg-ink-700" />
            <span class="size-2.5 rounded-full bg-ink-700" />
            <span class="size-2.5 rounded-full bg-ink-700" />
            <span class="ml-3 h-2 w-28 rounded-full bg-ink-800" />
        </div>

        <div
            class="grid h-80 grid-cols-[2.25rem_1fr] sm:grid-cols-[2.25rem_9rem_1fr] grid-rows-[1fr_6rem] gap-1 sm:h-96 md:grid-cols-[2.25rem_10rem_1fr_12rem]"
        >
            <!-- Activity rail -->
            <div class="row-span-2 flex flex-col items-center gap-2.5 rounded-lg bg-ink-950/70 py-3">
                <span class="size-4 rounded bg-violet-500/80" />
                <span class="size-4 rounded bg-ink-700" />
                <span class="size-4 rounded bg-ink-700" />
                <span class="size-4 rounded bg-ink-700" />
            </div>

            <!-- Explorer -->
            <div class="row-span-2 hidden overflow-hidden rounded-lg bg-ink-900/80 p-3 sm:block">
                <div class="mb-3 h-2 w-16 rounded-full bg-ink-600" />
                <div
                    v-for="(w, i) in tree"
                    :key="i"
                    class="mb-2 h-1.5 rounded-full"
                    :class="i === 3 ? 'bg-violet-400/70' : 'bg-ink-700'"
                    :style="{ width: `${w}%`, marginLeft: `${(i % 3) * 8}px` }"
                />
            </div>

            <!-- Editor group (focused) -->
            <div class="flex flex-col overflow-hidden rounded-lg bg-ink-900/80 ring-1 ring-violet-400/60">
                <div class="flex items-end gap-px bg-ink-950/60 px-1 pt-1">
                    <span class="flex items-center gap-1.5 rounded-t-md bg-ink-900 px-3 py-1.5">
                        <span class="size-1.5 rounded-full bg-violet-400" />
                        <span class="h-1.5 w-12 rounded-full bg-ink-300" />
                    </span>
                    <span class="rounded-t-md px-3 py-1.5"><span class="block h-1.5 w-10 rounded-full bg-ink-600" /></span>
                    <span class="hidden rounded-t-md px-3 py-1.5 sm:block"><span class="block h-1.5 w-14 rounded-full bg-ink-600" /></span>
                </div>
                <div class="flex-1 space-y-2.5 p-4">
                    <div
                        v-for="(line, i) in code"
                        :key="i"
                        class="flex gap-1.5"
                    >
                        <span class="w-3 shrink-0 text-right font-mono text-[9px] leading-[6px] text-ink-600">{{ i + 1 }}</span>
                        <span
                            v-for="(w, j) in line"
                            :key="j"
                            class="h-1.5 rounded-full"
                            :class="j === 0 ? 'bg-transparent' : j === 1 ? 'bg-violet-300/60' : 'bg-ink-600'"
                            :style="{ width: `${w}%` }"
                        />
                    </div>
                </div>
            </div>

            <!-- Agent panel -->
            <div class="row-span-2 hidden flex-col gap-2 overflow-hidden rounded-lg bg-ink-900/80 p-3 md:flex">
                <div class="mb-1 h-2 w-14 rounded-full bg-ink-600" />
                <div
                    v-for="(w, i) in chat"
                    :key="i"
                    class="space-y-1.5 rounded-md p-2"
                    :class="i % 2 ? 'ml-4 bg-violet-500/15' : 'mr-4 bg-ink-800'"
                >
                    <div
                        class="h-1.5 rounded-full bg-ink-500"
                        :style="{ width: `${w}%` }"
                    />
                    <div class="h-1.5 w-1/2 rounded-full bg-ink-600" />
                </div>
                <div class="mt-auto h-7 rounded-md bg-ink-950/70 ring-1 ring-white/5" />
            </div>

            <!-- Terminal -->
            <div class="overflow-hidden rounded-lg bg-ink-950/80 p-3">
                <div class="mb-2.5 flex gap-3">
                    <span class="h-1.5 w-12 rounded-full bg-ink-400" />
                    <span class="h-1.5 w-10 rounded-full bg-ink-700" />
                </div>
                <div
                    v-for="(w, i) in term"
                    :key="i"
                    class="mb-2 flex items-center gap-2"
                >
                    <span class="font-mono text-[9px] leading-none text-violet-400">$</span>
                    <span
                        class="h-1.5 rounded-full bg-ink-700"
                        :style="{ width: `${w}%` }"
                    />
                </div>
            </div>
        </div>

        <!-- Keyboard hints -->
        <div class="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3 pt-2.5 pb-1.5 text-[11px] text-ink-400">
            <span
                v-for="hint in [['Ctrl', '\\', 'split'], ['Alt', '→', 'focus right'], ['Ctrl', 'Z', 'undo layout']]"
                :key="hint[2]"
                class="inline-flex items-center gap-1"
            >
                <kbd class="rounded bg-ink-800 px-1.5 py-0.5 font-mono text-ink-200 ring-1 ring-white/10">{{ hint[0] }}</kbd>
                <kbd class="rounded bg-ink-800 px-1.5 py-0.5 font-mono text-ink-200 ring-1 ring-white/10">{{ hint[1] }}</kbd>
                {{ hint[2] }}
            </span>
        </div>
    </div>
</template>
