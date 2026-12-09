<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import type { DockApi, DockReadyEvent } from '@karapax/core';
import { useBench } from '../bench/bench';
import { useResettable } from '../composables';
import { resetLiveCounters } from '../dock/LivePanel.vue';
import PlaygroundDock from '../dock/PlaygroundDock.vue';
import ScenarioToolbar from '../shell/ScenarioToolbar.vue';
import ToolButton from '../shell/ToolButton.vue';
import ToolGroup from '../shell/ToolGroup.vue';

/**
 * W1-19: layout undo/redo. Drags, sash drags and tab closes are undo steps
 * (reason `user`), and so is a host-labelled batch. Plain API calls are
 * not recorded, and undo leaves them in place. The live panel's iframe-load
 * counter stays at 1 through undo and redo.
 */
const bench = useBench();
const { key, reset } = useResettable();
const canUndo = ref(false);
const canRedo = ref(false);
const note = ref<string>();
let counter = 0;
let subscription: { dispose(): void } | undefined;

function build(api: DockApi): void {
    api.batch(() => {
        api.addPanel({ id: 'live', title: 'Live (always)', component: 'live', renderer: 'always' });
        api.addPanel({
            id: 'notes',
            title: 'Notes',
            component: 'card',
            params: {
                note: 'Drag tabs and sashes, close tabs, then undo (Ctrl+Z) and redo (Ctrl+Shift+Z or Ctrl+Y). Each gesture is one step; the live panel keeps its iframe-load count at 1.',
            },
            position: { referencePanel: 'live', direction: 'right' },
        });
        api.addPanel({
            id: 'files',
            title: 'Files',
            component: 'card',
            position: { referencePanel: 'notes', direction: 'below' },
        });
        api.addPanel({
            id: 'search',
            title: 'Search',
            component: 'card',
            position: { referencePanel: 'files', direction: 'within' },
        });
    });
}

function onReady({ api }: DockReadyEvent): void {
    counter = 0;
    note.value = undefined;
    resetLiveCounters();
    subscription?.dispose();
    build(api);
    canUndo.value = api.history.canUndo;
    canRedo.value = api.history.canRedo;
    subscription = api.history.onDidChange((e) => {
        canUndo.value = e.canUndo;
        canRedo.value = e.canRedo;
    });
}

function withApi(fn: (api: DockApi) => void): void {
    const api = bench.api.value;
    if (api) {
        fn(api);
    }
}

const undo = () =>
    withApi((api) => {
        note.value = api.history.undo() ? 'Undid one step.' : 'Nothing to undo.';
    });

const redo = () =>
    withApi((api) => {
        note.value = api.history.redo() ? 'Redid one step.' : 'Nothing to redo.';
    });

function addCard(api: DockApi, label: string): string {
    const id = `${label}-${++counter}`;
    const anchor = api.getPanel('notes') ?? api.panels[0];
    api.addPanel({
        id,
        title: id,
        component: 'card',
        position: anchor ? { referencePanel: anchor.id, direction: 'within' } : undefined,
    });
    return id;
}

const userStep = () =>
    withApi((api) => {
        api.batch(() => addCard(api, 'user'), { reason: 'user' });
        note.value = 'Added a panel as a user step: one undo step.';
    });

const hostStep = () =>
    withApi((api) => {
        api.batch(
            () => {
                const id = addCard(api, 'host');
                const files = api.getPanel('files');
                if (files) {
                    api.getPanel(id)?.api.moveTo({ group: files.group, position: 'right' });
                }
            },
            { reason: 'kleron:demo' }
        );
        note.value = "A batch labelled 'kleron:demo' (add, then split): one undo step.";
    });

const apiStep = () =>
    withApi((api) => {
        const id = addCard(api, 'api');
        note.value = `Added ${id} through the API: not recorded, and undo leaves it in place.`;
    });

const clearHistory = () =>
    withApi((api) => {
        api.history.clear();
        note.value = 'History cleared.';
    });

function onKeydown(event: KeyboardEvent): void {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) {
        return;
    }
    const key = event.key.toLowerCase();
    if (key === 'z' && !event.shiftKey) {
        event.preventDefault();
        undo();
    } else if ((key === 'z' && event.shiftKey) || key === 'y') {
        event.preventDefault();
        redo();
    }
}

onMounted(() => window.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKeydown);
    subscription?.dispose();
});
</script>

<template>
    <ScenarioToolbar>
        <ToolGroup label="History">
            <ToolButton
                data-testid="undo"
                :disabled="!canUndo"
                @click="undo"
            >
                Undo
            </ToolButton>
            <ToolButton
                data-testid="redo"
                :disabled="!canRedo"
                @click="redo"
            >
                Redo
            </ToolButton>
            <ToolButton @click="clearHistory">
                Clear
            </ToolButton>
        </ToolGroup>
        <ToolGroup label="Add a panel">
            <ToolButton
                data-testid="user-step"
                @click="userStep"
            >
                As user
            </ToolButton>
            <ToolButton @click="hostStep">
                Host batch
            </ToolButton>
            <ToolButton
                data-testid="api-step"
                @click="apiStep"
            >
                Plain API
            </ToolButton>
        </ToolGroup>
        <ToolButton @click="reset">
            Reset
        </ToolButton>
        <span
            v-if="note"
            data-testid="result"
            class="text-zinc-400"
        >{{ note }}</span>
    </ScenarioToolbar>
    <PlaygroundDock
        :key="key"
        @ready="onReady"
    />
</template>
