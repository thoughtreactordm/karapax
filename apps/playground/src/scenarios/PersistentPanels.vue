<script setup lang="ts">
import { computed, ref } from 'vue';
import type { DockApi, DockReadyEvent } from '@karapax/core';
import { useBench } from '../bench/bench';
import { useResettable } from '../composables';
import { resetLiveCounters } from '../dock/LivePanel.vue';
import PlaygroundDock from '../dock/PlaygroundDock.vue';
import ScenarioToolbar from '../shell/ScenarioToolbar.vue';
import ToolButton from '../shell/ToolButton.vue';
import ToolGroup from '../shell/ToolGroup.vue';

/**
 * W1-11 (Teleport adapter) and W1-13 (inactive `renderer: 'always'` panels
 * survive a restore). Live panels count their mounts and iframe loads; a
 * number above 1 (amber) means the panel was rebuilt.
 */
const bench = useBench();
const { key, reset } = useResettable();
const note = ref<string>();
const liveBRenderer = ref<'always' | 'onlyWhenVisible'>('onlyWhenVisible');

function build(api: DockApi): void {
    api.batch(() => {
        api.addPanel({ id: 'live-a', title: 'Live A (always)', component: 'live', renderer: 'always' });
        api.addPanel({
            id: 'live-b',
            title: 'Live B',
            component: 'live',
            renderer: 'onlyWhenVisible',
            position: { referencePanel: 'live-a', direction: 'within' },
        });
        api.addPanel({
            id: 'notes',
            title: 'Notes',
            component: 'card',
            params: {
                note: 'Switch tabs, drag Live A between groups, or restore a snapshot. Live A and C keep their mounts and iframe loads at 1; Live B (onlyWhenVisible) remounts each time it is shown.',
            },
            position: { referencePanel: 'live-a', direction: 'within' },
        });
        api.addPanel({
            id: 'live-c',
            title: 'Live C (always)',
            component: 'live',
            renderer: 'always',
            position: { referencePanel: 'live-a', direction: 'right' },
        });
        api.getPanel('notes')?.api.setActive();
    });
}

function onReady({ api }: DockReadyEvent): void {
    liveBRenderer.value = 'onlyWhenVisible';
    build(api);
}

function restart(): void {
    resetLiveCounters();
    note.value = undefined;
    reset();
}

const api = computed(() => bench.api.value);

function moveLiveA(): void {
    const dock = api.value;
    const panel = dock?.getPanel('live-a');
    if (!dock || !panel) {
        return;
    }
    const other = dock.groups.find((g) => g !== panel.group && g.api.location.type === 'grid');
    if (other) {
        panel.api.moveTo({ group: other });
        note.value = `Moved Live A to ${other.id}.`;
    }
}

function toggleLiveB(): void {
    const panel = api.value?.getPanel('live-b');
    if (!panel) {
        return;
    }
    liveBRenderer.value = liveBRenderer.value === 'always' ? 'onlyWhenVisible' : 'always';
    panel.api.setRenderer(liveBRenderer.value);
}

function roundTrip(reuseExistingPanels: boolean): void {
    const dock = api.value;
    if (!dock) {
        return;
    }
    dock.fromJSON(dock.toJSON(), { reuseExistingPanels });
    note.value = reuseExistingPanels
        ? 'Restored with reuseExistingPanels: kept panels should not remount.'
        : 'Restored without reuse: every panel was rebuilt, so counters go up.';
}
</script>

<template>
    <ScenarioToolbar>
        <ToolGroup label="Move">
            <ToolButton
                data-testid="move-live-a"
                @click="moveLiveA"
            >
                Live A to the other group
            </ToolButton>
        </ToolGroup>
        <ToolGroup label="Live B renderer">
            <ToolButton
                :on="liveBRenderer === 'always'"
                @click="toggleLiveB"
            >
                {{ liveBRenderer }}
            </ToolButton>
        </ToolGroup>
        <ToolGroup label="toJSON → fromJSON">
            <ToolButton
                data-testid="round-trip-reuse"
                @click="roundTrip(true)"
            >
                Reuse panels
            </ToolButton>
            <ToolButton @click="roundTrip(false)">
                Rebuild
            </ToolButton>
        </ToolGroup>
        <ToolButton @click="restart">
            Reset
        </ToolButton>
        <span
            v-if="note"
            class="text-zinc-400"
        >{{ note }}</span>
    </ScenarioToolbar>
    <PlaygroundDock
        :key="key"
        @ready="onReady"
    />
</template>
