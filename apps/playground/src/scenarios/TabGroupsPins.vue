<script setup lang="ts">
import { computed } from 'vue';
import type { DockApi, DockReadyEvent, ITabGroup } from '@karapax/core';
import { useBench } from '../bench/bench';
import { useResettable } from '../composables';
import PlaygroundDock from '../dock/PlaygroundDock.vue';
import ScenarioToolbar from '../shell/ScenarioToolbar.vue';
import ToolButton from '../shell/ToolButton.vue';
import ToolGroup from '../shell/ToolGroup.vue';

/**
 * Tab groups and W1-18 pinned tabs. The toolbar acts on the active tab.
 * Try dragging: pinned tabs only reorder among themselves, and dropping a
 * pinned tab into a tab group unpins it.
 */
const bench = useBench();
const { key, reset } = useResettable();
let added = 0;
const COLORS = ['blue', 'green', 'purple', 'orange', 'pink'];

function build(api: DockApi): void {
    api.batch(() => {
        const titles = ['Home', 'Inbox', 'Spec', 'Notes', 'Draft', 'Review', 'Log'];
        titles.forEach((title, i) => {
            api.addPanel({
                id: title.toLowerCase(),
                title,
                component: 'card',
                params: i === 0 ? { note: 'Home is pinned; Spec and Notes form a tab group; Review and Log another, collapsed. Pick a tab and use the toolbar, or drag tabs around.' } : {},
                ...(i > 0 ? { position: { referencePanel: 'home', direction: 'within' as const } } : {}),
            });
        });
        const groupId = api.getPanel('home')!.group.id;
        const docs = api.createTabGroup({ groupId, label: 'Docs', color: 'blue' });
        for (const panelId of ['spec', 'notes']) {
            api.addPanelToTabGroup({ groupId, tabGroupId: docs.id, panelId });
        }
        const later = api.createTabGroup({ groupId, label: 'Later', color: 'orange' });
        for (const panelId of ['review', 'log']) {
            api.addPanelToTabGroup({ groupId, tabGroupId: later.id, panelId });
        }
        later.collapse();
        api.getPanel('home')?.api.setPinned(true);
        api.addPanel({ id: 'other', title: 'Other group', component: 'card', position: { referencePanel: 'home', direction: 'right' } });
        api.getPanel('inbox')?.api.setActive();
    });
    // Room for the whole strip, including the collapsed group's chip.
    api.getPanel('other')?.group.api.setSize({ width: 280 });
}

function onReady({ api }: DockReadyEvent): void {
    added = 0;
    build(api);
}

const state = computed(() => {
    void bench.revision.value;
    const api = bench.api.value;
    const panel = bench.activePanel.value;
    const tabGroup: ITabGroup | undefined =
        api && panel ? api.getTabGroupForPanel({ groupId: panel.group.id, panelId: panel.id }) : undefined;
    return { api, panel, tabGroup, pinned: !!panel?.api.isPinned };
});

function togglePin(): void {
    const { panel, pinned } = state.value;
    panel?.api.setPinned(!pinned);
}

function groupWithNext(): void {
    const { api, panel } = state.value;
    if (!api || !panel) {
        return;
    }
    const panels = panel.group.panels;
    const next = panels[panels.indexOf(panel) + 1];
    api.batch(() => {
        const groupId = panel.group.id;
        const tabGroup = api.createTabGroup({ groupId, label: `Group ${++added}`, color: COLORS[added % COLORS.length] });
        for (const p of next ? [panel, next] : [panel]) {
            api.addPanelToTabGroup({ groupId, tabGroupId: tabGroup.id, panelId: p.id });
        }
    });
}

function ungroup(): void {
    const { api, panel } = state.value;
    if (api && panel) {
        api.removePanelFromTabGroup({ groupId: panel.group.id, panelId: panel.id });
    }
}

function toggleCollapse(): void {
    const api = state.value.api;
    const group = bench.activeGroup.value;
    if (!api || !group) {
        return;
    }
    // The active tab's own group can't be collapsed while it shows; act on
    // the active group's first tab group instead.
    const tabGroup = state.value.tabGroup ?? api.getTabGroups({ groupId: group.id })[0];
    tabGroup?.toggle();
}

function addPanel(): void {
    const { api, panel } = state.value;
    if (!api) {
        return;
    }
    const id = `extra-${++added}`;
    api.addPanel({
        id,
        title: `Extra ${added}`,
        component: 'card',
        ...(panel ? { position: { referencePanel: panel.id, direction: 'within' as const } } : {}),
    });
}
</script>

<template>
    <ScenarioToolbar>
        <ToolGroup :label="`Active tab ${state.panel?.id ?? ''}`">
            <ToolButton
                :on="state.pinned"
                :disabled="!state.panel"
                data-testid="pin-active"
                @click="togglePin"
            >
                {{ state.pinned ? 'Unpin' : 'Pin' }}
            </ToolButton>
            <ToolButton
                :disabled="!state.panel"
                data-testid="close-others"
                @click="state.panel?.api.closeOthers()"
            >
                Close others
            </ToolButton>
            <ToolButton
                :disabled="!state.panel || state.pinned"
                @click="groupWithNext"
            >
                New tab group with next
            </ToolButton>
            <ToolButton
                :disabled="!state.tabGroup"
                @click="ungroup"
            >
                Ungroup
            </ToolButton>
            <ToolButton @click="toggleCollapse">
                Collapse / expand group
            </ToolButton>
            <ToolButton @click="addPanel">
                Add tab
            </ToolButton>
        </ToolGroup>
        <ToolGroup label="Layout">
            <ToolButton
                data-testid="clear-keep-pinned"
                @click="state.api?.clear({ keepPinned: true })"
            >
                clear({ keepPinned })
            </ToolButton>
            <ToolButton @click="state.api?.clear()">
                clear()
            </ToolButton>
        </ToolGroup>
        <ToolButton @click="reset">
            Reset
        </ToolButton>
    </ScenarioToolbar>
    <PlaygroundDock
        :key="key"
        @ready="onReady"
    />
</template>
