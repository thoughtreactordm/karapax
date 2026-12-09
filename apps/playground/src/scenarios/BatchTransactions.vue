<script setup lang="ts">
import { ref, shallowRef } from 'vue';
import type { DockApi, DockReadyEvent, SerializedDock } from '@karapax/core';
import { useBench } from '../bench/bench';
import { useResettable } from '../composables';
import PlaygroundDock from '../dock/PlaygroundDock.vue';
import ScenarioToolbar from '../shell/ScenarioToolbar.vue';
import ToolButton from '../shell/ToolButton.vue';
import ToolGroup from '../shell/ToolGroup.vue';

/**
 * W1-14: transactional batch(), clear() and fromJSON() with reasons. Watch
 * the event log: a batch delivers one net run of events at commit, all
 * tagged with its reason; a failing batch delivers nothing.
 */
const bench = useBench();
const { key, reset } = useResettable();
const reason = ref('host:demo');
const result = ref<{ ok: boolean; text: string }>();
const saved = shallowRef<SerializedDock>();
let counter = 0;

function build(api: DockApi): void {
    api.batch(() => {
        api.addPanel({ id: 'left', title: 'Left', component: 'card', params: { note: 'Use the toolbar and watch Events.' } });
        api.addPanel({ id: 'right', title: 'Right', component: 'card', position: { referencePanel: 'left', direction: 'right' } });
    });
}

function onReady({ api }: DockReadyEvent): void {
    counter = 0;
    saved.value = undefined;
    result.value = undefined;
    build(api);
}

function run(label: string, fn: (api: DockApi) => void): void {
    const api = bench.api.value;
    if (!api) {
        return;
    }
    try {
        fn(api);
        result.value = { ok: true, text: `${label}: done.` };
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        result.value = { ok: false, text: `${label}: threw "${message}"; layout rolled back.` };
    }
}

function addTwoAndMove(api: DockApi): void {
    const a = `p${++counter}`;
    const b = `p${++counter}`;
    // After clear() the anchor panels are gone; add wherever the dock puts it.
    const near = (id: string) =>
        api.getPanel(id) ? { position: { referencePanel: id, direction: 'within' as const } } : {};
    api.addPanel({ id: a, title: a.toUpperCase(), component: 'card', ...near('left') });
    api.addPanel({ id: b, title: b.toUpperCase(), component: 'card', ...near('right') });
    const right = api.getPanel('right');
    if (right) {
        api.getPanel(a)?.api.moveTo({ group: right.group });
    }
}

const batchAddMove = () =>
    run('batch()', (api) => api.batch(() => addTwoAndMove(api), { reason: reason.value || undefined }));

const looseAddMove = () => run('Same steps, no batch', addTwoAndMove);

const nested = () =>
    run('Nested batch', (api) =>
        api.batch(
            () => {
                addTwoAndMove(api);
                // Joins the outer batch and takes its reason.
                api.batch(() => addTwoAndMove(api), { reason: 'inner-ignored' });
            },
            { reason: reason.value || undefined }
        )
    );

const failing = () =>
    run('Failing batch', (api) =>
        api.batch(
            () => {
                addTwoAndMove(api);
                api.getPanel('left')?.api.close();
                throw new Error('boom');
            },
            { reason: reason.value || undefined }
        )
    );

const save = () =>
    run('Save', (api) => {
        saved.value = api.toJSON();
    });

const restore = () =>
    run('fromJSON', (api) => {
        if (saved.value) {
            api.fromJSON(structuredClone(saved.value));
        }
    });

const clear = () => run('clear()', (api) => api.clear());
</script>

<template>
    <ScenarioToolbar>
        <ToolGroup label="Reason">
            <input
                v-model="reason"
                class="w-28 rounded-md bg-zinc-900 px-2 py-0.5 font-mono text-zinc-200 ring-1 ring-zinc-700 outline-none focus:ring-kx-accent"
                aria-label="Batch reason"
            >
        </ToolGroup>
        <ToolGroup label="Add 2, move 1">
            <ToolButton
                data-testid="batch"
                @click="batchAddMove"
            >
                In a batch
            </ToolButton>
            <ToolButton @click="looseAddMove">
                Without
            </ToolButton>
            <ToolButton @click="nested">
                Nested batch
            </ToolButton>
            <ToolButton
                data-testid="batch-fail"
                @click="failing"
            >
                Batch that throws
            </ToolButton>
        </ToolGroup>
        <ToolGroup label="Layout">
            <ToolButton @click="save">
                Save
            </ToolButton>
            <ToolButton
                :disabled="!saved"
                @click="restore"
            >
                fromJSON(saved)
            </ToolButton>
            <ToolButton @click="clear">
                clear()
            </ToolButton>
        </ToolGroup>
        <ToolButton @click="reset">
            Reset
        </ToolButton>
        <span
            v-if="result"
            data-testid="result"
            :class="result.ok ? 'text-zinc-400' : 'text-amber-300'"
        >{{ result.text }}</span>
    </ScenarioToolbar>
    <PlaygroundDock
        :key="key"
        @ready="onReady"
    />
</template>
