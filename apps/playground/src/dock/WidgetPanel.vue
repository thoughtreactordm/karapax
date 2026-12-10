<script lang="ts">
/* Module scope, keyed by panel id, so a remount shows up as mounts > 1. */
const mounts = new Map<string, number>();

export function resetWidgetCounters(): void {
    mounts.clear();
}
</script>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import type { IDockPanelProps } from '@karapax/core';

/**
 * A widget panel whose only state is in the component: a draft and a click
 * count. A remount loses both and bumps the mount count, so a kept widget
 * is easy to tell from a rebuilt one.
 */
const props = defineProps<{ params: IDockPanelProps }>();

const api = props.params.api;
const id = api.id;
const mountCount = ref(0);
const draft = ref('');
const clicks = ref(0);

onMounted(() => {
    mounts.set(id, (mounts.get(id) ?? 0) + 1);
    mountCount.value = mounts.get(id)!;
});
</script>

<template>
    <div
        class="flex h-full flex-col gap-3 overflow-auto p-4"
        :data-testid="`panel-${id}`"
    >
        <header class="flex items-baseline gap-3">
            <h2 class="text-base font-semibold text-zinc-100">
                {{ api.title }}
            </h2>
            <span class="font-mono text-xs text-zinc-500">widget · renderer: {{ api.renderer }}</span>
        </header>
        <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
            <dt class="text-zinc-500">
                Mounts
            </dt>
            <dd
                data-testid="mounts"
                :class="mountCount > 1 ? 'text-amber-300' : 'text-zinc-200'"
            >
                {{ mountCount }}
            </dd>
        </dl>
        <label class="flex flex-col gap-1 text-xs text-zinc-500">
            Draft (lost on remount)
            <input
                v-model="draft"
                data-testid="widget-draft"
                class="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-sm text-zinc-200"
            >
        </label>
        <button
            type="button"
            class="self-start rounded-md px-2 py-0.5 text-xs text-zinc-300 ring-1 ring-zinc-700 hover:bg-zinc-800"
            data-testid="widget-clicks"
            @click="clicks++"
        >
            Clicked {{ clicks }}×
        </button>
    </div>
</template>
