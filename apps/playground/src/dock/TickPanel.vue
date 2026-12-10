<script setup lang="ts">
import { onMounted, onUpdated } from 'vue';
import type { IDockPanelProps } from '@karapax/core';
import { countRender, tick } from './ticker';

/**
 * Shows the shared tick, so it re-renders on every tick while its dock is
 * live. Each render is counted against its space; it never reads the
 * counts itself, so counting cannot cause a render.
 */
const props = defineProps<{ params: IDockPanelProps<{ space: string }> }>();

const api = props.params.api;
const space = props.params.params.space;

onMounted(() => countRender(space));
onUpdated(() => countRender(space));
</script>

<template>
    <div
        class="flex h-full flex-col gap-2 p-4"
        :data-testid="`panel-${api.id}`"
    >
        <h2 class="text-base font-semibold text-zinc-100">
            {{ api.title }}
        </h2>
        <p class="text-xs text-zinc-500">
            Space <span class="font-mono text-zinc-300">{{ space }}</span> · reactive tick
        </p>
        <p
            class="font-mono text-4xl text-zinc-100 tabular-nums"
            data-testid="tick"
        >
            {{ tick }}
        </p>
    </div>
</template>
