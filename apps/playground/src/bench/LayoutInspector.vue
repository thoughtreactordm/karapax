<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import type { SerializedDock } from '@karapax/core';
import { useBench } from './bench';

/** Live `toJSON()`, plus snapshots to restore with `fromJSON()`. */
interface Snapshot {
    readonly id: number;
    readonly label: string;
    readonly layout: SerializedDock;
}

const bench = useBench();
const snapshots = shallowRef<Snapshot[]>([]);
const reuse = ref(true);
const error = ref<string>();
let nextId = 1;

const json = computed(() => {
    void bench.revision.value;
    const api = bench.api.value;
    return api ? JSON.stringify(api.toJSON(), null, 2) : '';
});

function save(): void {
    const api = bench.api.value;
    if (!api) {
        return;
    }
    const id = nextId++;
    const time = new Date().toLocaleTimeString([], { hour12: false });
    snapshots.value = [
        { id, label: `#${id} · ${api.totalPanels} panels · ${time}`, layout: api.toJSON() },
        ...snapshots.value,
    ];
}

function restore(snapshot: Snapshot): void {
    error.value = undefined;
    try {
        // A copy: fromJSON must not be able to mutate the saved snapshot.
        bench.api.value?.fromJSON(structuredClone(snapshot.layout), {
            reuseExistingPanels: reuse.value,
        });
    } catch (err) {
        error.value = err instanceof Error ? err.message : String(err);
    }
}

function remove(snapshot: Snapshot): void {
    snapshots.value = snapshots.value.filter((s) => s !== snapshot);
}

async function copy(): Promise<void> {
    await navigator.clipboard?.writeText(json.value);
}
</script>

<template>
    <section
        class="flex min-h-0 flex-1 flex-col"
        data-testid="layout-inspector"
    >
        <div class="flex flex-wrap items-center gap-2 border-b border-zinc-800 px-3 py-2 text-xs">
            <button
                type="button"
                class="rounded px-2 py-0.5 ring-1 ring-zinc-700 hover:bg-zinc-800"
                data-testid="snapshot-save"
                @click="save"
            >
                Save snapshot
            </button>
            <button
                type="button"
                class="rounded px-2 py-0.5 ring-1 ring-zinc-700 hover:bg-zinc-800"
                @click="copy"
            >
                Copy JSON
            </button>
            <label class="ml-auto flex items-center gap-1.5 text-zinc-400">
                <input
                    v-model="reuse"
                    type="checkbox"
                    class="accent-sky-500"
                >
                reuseExistingPanels
            </label>
        </div>

        <p
            v-if="error"
            class="border-b border-rose-900 bg-rose-950/40 px-3 py-2 text-xs text-rose-300"
        >
            fromJSON failed: {{ error }}
        </p>

        <ul
            v-if="snapshots.length"
            class="max-h-40 overflow-y-auto border-b border-zinc-800 text-xs"
        >
            <li
                v-for="snapshot in snapshots"
                :key="snapshot.id"
                class="flex items-center gap-2 px-3 py-1"
            >
                <span class="flex-1 text-zinc-300">{{ snapshot.label }}</span>
                <button
                    type="button"
                    class="rounded px-2 py-0.5 text-sky-300 ring-1 ring-sky-800 hover:bg-sky-950"
                    data-testid="snapshot-restore"
                    @click="restore(snapshot)"
                >
                    Restore
                </button>
                <button
                    type="button"
                    class="rounded px-1.5 py-0.5 text-zinc-500 hover:text-zinc-200"
                    :aria-label="`Delete snapshot ${snapshot.id}`"
                    @click="remove(snapshot)"
                >
                    ×
                </button>
            </li>
        </ul>

        <pre
            class="min-h-0 flex-1 overflow-auto px-3 py-2 font-mono text-[0.7rem] leading-4 text-zinc-400"
            data-testid="layout-json"
        >{{ json }}</pre>
    </section>
</template>
