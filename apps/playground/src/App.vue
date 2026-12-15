<script setup lang="ts">
import { computed, provide } from 'vue';
import type { DockSpacing } from '@karapax/core';
import { BENCH, createBench } from './bench/bench';
import BenchTools from './bench/BenchTools.vue';
import { SPACING } from './shell/context';
import { useRoute } from './shell/route';
import { findScenario, scenarios, sections } from './scenarios';

const route = useRoute();

const scenario = computed(() => findScenario(route.value.scenario));
const spacing = computed(() => route.value.spacing);
provide(SPACING, spacing);
provide(BENCH, createBench());

const themes: { value: DockSpacing; label: string }[] = [
    { value: 'flush', label: 'Flush' },
    { value: 'spaced', label: 'Spaced' },
];

function setSpacing(value: DockSpacing): void {
    route.value = { ...route.value, spacing: value };
}

function open(id: string): void {
    route.value = { ...route.value, scenario: id };
}
</script>

<template>
    <div class="grid h-full grid-cols-[14rem_1fr] grid-rows-[auto_1fr]">
        <header class="col-span-2 flex items-center gap-4 border-b border-zinc-800 px-4 py-2">
            <h1 class="font-semibold tracking-tight text-zinc-100">
                Karapax <span class="font-normal text-zinc-500">playground</span>
            </h1>

            <div class="ml-auto flex items-center gap-2">
                <span class="text-xs tracking-wide text-zinc-500 uppercase">Theme</span>
                <div
                    class="inline-flex rounded-md bg-zinc-900 p-0.5 ring-1 ring-zinc-800"
                    role="radiogroup"
                    aria-label="Theme"
                >
                    <button
                        v-for="theme in themes"
                        :key="theme.value"
                        type="button"
                        role="radio"
                        :aria-checked="spacing === theme.value"
                        :data-testid="`theme-${theme.value}`"
                        class="rounded px-3 py-1 text-xs"
                        :class="spacing === theme.value ? 'bg-zinc-700 text-white' : 'text-zinc-400 hover:text-zinc-200'"
                        @click="setSpacing(theme.value)"
                    >
                        {{ theme.label }}
                    </button>
                </div>
            </div>
        </header>

        <nav
            class="overflow-y-auto border-r border-zinc-800 p-2"
            aria-label="Scenarios"
        >
            <template
                v-for="section in sections"
                :key="section"
            >
                <p class="px-2 pt-3 pb-2 text-xs tracking-wide text-zinc-500 uppercase first:pt-1">
                    {{ section }}
                </p>
                <ul class="flex flex-col gap-0.5">
                    <li
                        v-for="item in scenarios.filter((s) => s.section === section)"
                        :key="item.id"
                    >
                        <button
                            type="button"
                            class="w-full rounded-md px-2 py-1.5 text-left"
                            :class="item.id === scenario.id ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'"
                            :aria-current="item.id === scenario.id ? 'page' : undefined"
                            @click="open(item.id)"
                        >
                            {{ item.title }}
                            <span class="block text-[0.7rem] text-zinc-600">{{ item.cards }}</span>
                        </button>
                    </li>
                </ul>
            </template>
        </nav>

        <main class="grid min-h-0 min-w-0 grid-cols-[1fr_24rem]">
            <div class="flex min-h-0 min-w-0 flex-col">
                <p class="border-b border-zinc-800 px-4 py-2 text-zinc-400">
                    {{ scenario.summary }}
                </p>
                <div
                    class="flex min-h-0 flex-1 flex-col"
                    :data-testid="`scenario-${scenario.id}`"
                >
                    <component
                        :is="scenario.component"
                        :key="scenario.id"
                    />
                </div>
            </div>
            <BenchTools />
        </main>
    </div>
</template>
