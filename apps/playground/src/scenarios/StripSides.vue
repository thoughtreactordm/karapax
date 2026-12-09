<script setup lang="ts">
import type {
    AddPanelPositionOptions,
    DockApi,
    DockHeaderPosition,
    DockReadyEvent,
} from '@karapax/core';
import PlaygroundDock from '../dock/PlaygroundDock.vue';
import { useResettable } from '../composables';
import ScenarioToolbar from '../shell/ScenarioToolbar.vue';
import ToolButton from '../shell/ToolButton.vue';

const { key, reset } = useResettable();

/** A 2×2 grid, one tab strip per side, to check both themes on every side. */
function add(
    api: DockApi,
    id: string,
    title: string,
    position?: AddPanelPositionOptions,
    note?: string
): void {
    api.addPanel({ id, title, component: 'card', params: { note }, position });
}

function onReady({ api }: DockReadyEvent): void {
    api.batch(() => {
        add(api, 'top-1', 'Overview', undefined, 'Strip on top. "Pinned" leads the strip; Notes and Draft form a tab group.');
        add(api, 'top-2', 'Pinned', { referencePanel: 'top-1', direction: 'within' });
        add(api, 'top-3', 'Notes', { referencePanel: 'top-1', direction: 'within' });
        add(api, 'top-4', 'Draft', { referencePanel: 'top-1', direction: 'within' });

        add(api, 'right-1', 'Outline', { referencePanel: 'top-1', direction: 'right' }, 'Strip on the right.');
        add(api, 'right-2', 'Search', { referencePanel: 'right-1', direction: 'within' });

        add(api, 'left-1', 'Files', { referencePanel: 'top-1', direction: 'below' }, 'Strip on the left.');
        add(api, 'left-2', 'History', { referencePanel: 'left-1', direction: 'within' });

        add(api, 'bottom-1', 'Terminal', { referencePanel: 'right-1', direction: 'below' }, 'Strip on the bottom.');
        add(api, 'bottom-2', 'Problems', { referencePanel: 'bottom-1', direction: 'within' });
        add(api, 'bottom-3', 'Output', { referencePanel: 'bottom-1', direction: 'within' });

        const sides: Record<string, DockHeaderPosition> = {
            'right-1': 'right',
            'left-1': 'left',
            'bottom-1': 'bottom',
        };
        for (const [panelId, side] of Object.entries(sides)) {
            api.getPanel(panelId)?.group.api.setHeaderPosition(side);
        }

        api.getPanel('top-2')?.api.setPinned(true);
        const topGroup = api.getPanel('top-1')!.group;
        const tabGroup = api.createTabGroup({ groupId: topGroup.id, label: 'Docs', color: 'blue' });
        for (const panelId of ['top-3', 'top-4']) {
            api.addPanelToTabGroup({ groupId: topGroup.id, tabGroupId: tabGroup.id, panelId });
        }
        api.getPanel('top-1')?.api.setActive();
    });
}
</script>

<template>
    <ScenarioToolbar>
        <ToolButton @click="reset">
            Reset
        </ToolButton>
    </ScenarioToolbar>
    <PlaygroundDock
        :key="key"
        @ready="onReady"
    />
</template>
