<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import type { DockHeaderPosition, IDockPanelProps } from '@karapax/core';

type Subscription = { dispose(): void };

/** Generic panel body: who it is, plus quick controls for its own group. */
const props = defineProps<{ params: IDockPanelProps<{ note?: string }> }>();

const api = props.params.api;
const sides: DockHeaderPosition[] = ['top', 'right', 'bottom', 'left'];

const title = ref(api.title ?? api.id);
const side = ref(api.group.api.getHeaderPosition());
const pinned = ref(api.isPinned);

const subs: Subscription[] = [
    api.onDidTitleChange((e) => (title.value = e.title)),
    api.onDidPinnedChange((e) => (pinned.value = e.isPinned)),
    api.onDidGroupChange(() => (side.value = api.group.api.getHeaderPosition())),
];
onBeforeUnmount(() => subs.forEach((s) => s.dispose()));

function setSide(value: DockHeaderPosition): void {
    api.group.api.setHeaderPosition(value);
    side.value = value;
}
</script>

<template>
    <div
        class="flex h-full flex-col gap-4 overflow-auto p-4"
        :data-testid="`panel-${api.id}`"
    >
        <header>
            <h2 class="text-base font-semibold text-zinc-100">
                {{ title }}
            </h2>
            <p class="font-mono text-xs text-zinc-500">
                {{ api.id }}
            </p>
        </header>

        <p
            v-if="params.params.note"
            class="max-w-prose text-zinc-400"
        >
            {{ params.params.note }}
        </p>

        <div class="flex flex-wrap items-center gap-2">
            <span class="w-20 text-xs tracking-wide text-zinc-500 uppercase">Strip</span>
            <div class="inline-flex rounded-md bg-zinc-950/60 p-0.5 ring-1 ring-zinc-800">
                <button
                    v-for="value in sides"
                    :key="value"
                    type="button"
                    class="rounded px-2 py-0.5 text-xs capitalize"
                    :class="value === side ? 'bg-zinc-700 text-white' : 'text-zinc-400 hover:text-zinc-200'"
                    @click="setSide(value)"
                >
                    {{ value }}
                </button>
            </div>
        </div>

        <div class="flex items-center gap-2">
            <span class="w-20 text-xs tracking-wide text-zinc-500 uppercase">Tab</span>
            <button
                type="button"
                class="rounded-md px-2 py-0.5 text-xs ring-1"
                :class="pinned ? 'bg-kx-accent/20 text-sky-200 ring-kx-accent/50' : 'text-zinc-300 ring-zinc-700 hover:bg-zinc-800'"
                @click="api.setPinned(!pinned)"
            >
                {{ pinned ? 'Unpin' : 'Pin' }}
            </button>
        </div>
    </div>
</template>
