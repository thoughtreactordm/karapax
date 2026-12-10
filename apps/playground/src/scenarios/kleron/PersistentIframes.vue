<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type { DockApi, DockReadyEvent } from '@karapax/core';
import { useBench } from '../../bench/bench';
import { useResettable } from '../../composables';
import { resetLiveCounters } from '../../dock/LivePanel.vue';
import PlaygroundDock from '../../dock/PlaygroundDock.vue';
import { resetWidgetCounters } from '../../dock/WidgetPanel.vue';
import ScenarioToolbar from '../../shell/ScenarioToolbar.vue';
import ToolButton from '../../shell/ToolButton.vue';
import ToolGroup from '../../shell/ToolGroup.vue';

/**
 * Kleron's web and widget panels: `renderer: 'always'`, so an iframe or a
 * widget keeps its state through tab switches, moves, a toJSON/fromJSON
 * round trip and undo. Each counts its mounts (and iframe loads); anything
 * above 1 turns amber.
 */
const bench = useBench();
const { key, reset } = useResettable();
const note = ref<string>();
const canUndo = ref(false);
const canRedo = ref(false);

function onReady({ api }: DockReadyEvent): void {
    note.value = undefined;
    api.batch(() => {
        api.addPanel({ id: 'web', title: 'Web', component: 'live', renderer: 'always' });
        api.addPanel({
            id: 'notes',
            title: 'Notes',
            component: 'card',
            position: { referencePanel: 'web', direction: 'within' },
            params: {
                note: 'Web, Docs and Widget use renderer: \'always\'. Type in the widget, then switch tabs, move, round-trip and undo: mounts and iframe loads stay at 1 and the draft survives.',
            },
        });
        api.addPanel({
            id: 'widget',
            title: 'Widget',
            component: 'widget',
            renderer: 'always',
            position: { referencePanel: 'web', direction: 'right' },
        });
        api.addPanel({
            id: 'docs',
            title: 'Docs',
            component: 'live',
            renderer: 'always',
            position: { referencePanel: 'widget', direction: 'within' },
        });
        api.getPanel('notes')?.api.setActive();
    });
    api.history.clear();
}

function restart(): void {
    resetLiveCounters();
    resetWidgetCounters();
    reset();
}

let historySub: { dispose(): void } | undefined;
watch(
    () => bench.api.value,
    (api) => {
        historySub?.dispose();
        const sync = () => {
            canUndo.value = api?.history.canUndo ?? false;
            canRedo.value = api?.history.canRedo ?? false;
        };
        historySub = api?.history.onDidChange(sync);
        sync();
    },
    { immediate: true }
);
onBeforeUnmount(() => historySub?.dispose());

const api = computed(() => bench.api.value);

function act(label: string, fn: (api: DockApi) => void): void {
    const dock = api.value;
    if (dock) {
        fn(dock);
        note.value = label;
    }
}

/** Show every tab of every grid group in turn, ending where it started. */
function switchTabs(): void {
    act('Switched through every tab', (dock) => {
        for (const group of dock.groups) {
            const start = group.activePanel;
            for (const panel of group.panels) {
                panel.api.setActive();
            }
            start?.api.setActive();
        }
    });
}

/** Move Web to the other group: a host-labelled batch, so one undo step. */
function moveWeb(): void {
    act('Moved Web', (dock) => {
        const web = dock.getPanel('web');
        const other = dock.groups.find((g) => g !== web?.group && g.api.location.type === 'grid');
        if (web && other) {
            dock.batch(() => web.api.moveTo({ group: other }), { reason: 'host:move-web' });
        }
    });
}

function roundTrip(reuseExistingPanels: boolean): void {
    act(`fromJSON(toJSON(), { reuseExistingPanels: ${reuseExistingPanels} })`, (dock) =>
        dock.fromJSON(dock.toJSON(), { reuseExistingPanels })
    );
}

const undo = () => act('Undo', (dock) => dock.history.undo());
const redo = () => act('Redo', (dock) => dock.history.redo());
</script>

<template>
    <ScenarioToolbar>
        <ToolGroup label="Do">
            <ToolButton
                data-testid="switch-tabs"
                @click="switchTabs"
            >
                Switch tabs
            </ToolButton>
            <ToolButton
                data-testid="move-web"
                @click="moveWeb"
            >
                Move Web
            </ToolButton>
            <ToolButton
                data-testid="round-trip"
                @click="roundTrip(true)"
            >
                toJSON → fromJSON (reuse)
            </ToolButton>
            <ToolButton
                data-testid="round-trip-rebuild"
                @click="roundTrip(false)"
            >
                … without reuse
            </ToolButton>
        </ToolGroup>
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
        </ToolGroup>
        <ToolButton @click="restart">
            Reset
        </ToolButton>
        <span
            v-if="note"
            class="font-mono text-zinc-400"
            data-testid="result"
        >{{ note }}</span>
    </ScenarioToolbar>
    <PlaygroundDock
        :key="key"
        @ready="onReady"
    />
</template>
