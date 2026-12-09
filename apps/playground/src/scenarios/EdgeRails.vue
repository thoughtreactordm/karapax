<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type {
    DockApi,
    DockReadyEvent,
    EdgeGroupAutoHide,
    EdgeGroupOptions,
    EdgeGroupPosition,
} from '@karapax/core';
import { useBench } from '../bench/bench';
import { useResettable } from '../composables';
import PlaygroundDock from '../dock/PlaygroundDock.vue';
import ScenarioToolbar from '../shell/ScenarioToolbar.vue';
import ToolButton from '../shell/ToolButton.vue';

/**
 * W1-15 (auto-hide rails, overlay/push reveal) and W1-16 (removeWhenEmpty).
 * Each rail starts with a different setup; the rows below drive them.
 */
type Mode = 'off' | 'overlay' | 'push';

interface RailSetup {
    readonly position: EdgeGroupPosition;
    readonly options: EdgeGroupOptions;
    readonly panels: string[];
}

const SETUPS: RailSetup[] = [
    { position: 'left', options: { id: 'rail-left', initialSize: 240, autoHide: { reveal: 'overlay' } }, panels: ['Explorer', 'Search'] },
    { position: 'right', options: { id: 'rail-right', initialSize: 260, autoHide: { reveal: 'push' } }, panels: ['Outline'] },
    { position: 'bottom', options: { id: 'rail-bottom', initialSize: 180, removeWhenEmpty: false }, panels: ['Terminal', 'Problems'] },
    { position: 'top', options: { id: 'rail-top', initialSize: 120, collapsed: true }, panels: ['Breadcrumbs'] },
];

const bench = useBench();
const { key, reset } = useResettable();
const tick = ref(0);
let added = 0;

function addRail(api: DockApi, setup: RailSetup): void {
    const rail = api.addEdgeGroup(setup.position, setup.options);
    for (const title of setup.panels) {
        addToRail(api, setup.position, title, rail.id);
    }
}

function addToRail(api: DockApi, position: EdgeGroupPosition, title: string, railId?: string): void {
    const groupId = railId ?? api.getEdgeGroup(position)?.id;
    if (!groupId) {
        return;
    }
    api.addPanel({
        id: `${position}-${++added}`,
        title,
        component: 'card',
        position: { referenceGroup: groupId, direction: 'within' },
    });
}

function onReady({ api }: DockReadyEvent): void {
    added = 0;
    api.batch(() => {
        api.addPanel({
            id: 'main',
            title: 'Editor',
            component: 'card',
            params: {
                note: 'Left rail reveals as an overlay, right rail pushes the grid, bottom rail stays when emptied (removeWhenEmpty: false), top rail starts collapsed. Hover or click a collapsed rail\'s tabs to reveal it; drag sashes near the rails.',
            },
        });
        for (const setup of SETUPS) {
            addRail(api, setup);
        }
    });
}

// Collapse state is not a layout mutation; listen to each rail directly.
let subs: { dispose(): void }[] = [];
watch(
    () => [bench.api.value, bench.revision.value] as const,
    ([api]) => {
        subs.forEach((s) => s.dispose());
        subs = [];
        for (const setup of SETUPS) {
            const rail = api?.getEdgeGroup(setup.position);
            if (rail) {
                subs.push(rail.onDidCollapsedChange(() => tick.value++));
            }
        }
        tick.value++;
    },
    { immediate: true }
);
onBeforeUnmount(() => subs.forEach((s) => s.dispose()));

const rows = computed(() => {
    void tick.value;
    const api = bench.api.value;
    return SETUPS.map((setup) => {
        const rail = api?.getEdgeGroup(setup.position);
        const autoHide = rail?.autoHide;
        const mode: Mode = !autoHide ? 'off' : autoHide.reveal;
        return {
            setup,
            exists: !!rail,
            collapsed: rail?.isCollapsed() ?? false,
            mode,
            panelCount: rail ? (api?.getGroup(rail.id)?.panels.length ?? 0) : 0,
        };
    });
});

function setMode(position: EdgeGroupPosition, mode: Mode): void {
    const value: EdgeGroupAutoHide = mode === 'off' ? false : { reveal: mode };
    bench.api.value?.getEdgeGroup(position)?.setAutoHide(value);
    tick.value++;
}

function toggleCollapsed(position: EdgeGroupPosition): void {
    const rail = bench.api.value?.getEdgeGroup(position);
    if (rail?.isCollapsed()) {
        rail.expand();
    } else {
        rail?.collapse();
    }
    tick.value++;
}

function empty(position: EdgeGroupPosition): void {
    const api = bench.api.value;
    const rail = api?.getEdgeGroup(position);
    const group = rail ? api?.getGroup(rail.id) : undefined;
    if (!api || !group) {
        return;
    }
    api.batch(() => [...group.panels].forEach((p) => p.api.close()));
}

function recreate(setup: RailSetup): void {
    const api = bench.api.value;
    if (api) {
        api.batch(() => addRail(api, setup));
    }
}

const modes: Mode[] = ['off', 'overlay', 'push'];
</script>

<template>
    <ScenarioToolbar>
        <table class="text-xs">
            <tbody>
                <tr
                    v-for="row in rows"
                    :key="row.setup.position"
                    :data-testid="`rail-${row.setup.position}`"
                >
                    <th class="pr-3 text-left font-normal tracking-wide text-zinc-500 uppercase">
                        {{ row.setup.position }}
                    </th>
                    <td
                        v-if="!row.exists"
                        colspan="4"
                        class="py-0.5"
                    >
                        <span class="mr-2 text-zinc-500">removed (it emptied)</span>
                        <ToolButton @click="recreate(row.setup)">
                            Add rail again
                        </ToolButton>
                    </td>
                    <template v-else>
                        <td class="py-0.5 pr-3">
                            <ToolButton
                                :on="row.collapsed"
                                data-testid="rail-collapse"
                                @click="toggleCollapsed(row.setup.position)"
                            >
                                {{ row.collapsed ? 'Collapsed' : 'Expanded' }}
                            </ToolButton>
                        </td>
                        <td class="py-0.5 pr-3">
                            <span class="mr-1.5 text-zinc-500">auto-hide</span>
                            <span class="inline-flex gap-1">
                                <ToolButton
                                    v-for="mode in modes"
                                    :key="mode"
                                    :on="row.mode === mode"
                                    @click="setMode(row.setup.position, mode)"
                                >
                                    {{ mode }}
                                </ToolButton>
                            </span>
                        </td>
                        <td class="py-0.5 pr-3">
                            <span class="inline-flex gap-1">
                                <ToolButton @click="addToRail(bench.api.value!, row.setup.position, 'Extra')">
                                    Add panel
                                </ToolButton>
                                <ToolButton
                                    :disabled="row.panelCount === 0"
                                    @click="empty(row.setup.position)"
                                >
                                    Close all {{ row.panelCount }}
                                </ToolButton>
                            </span>
                        </td>
                        <td class="py-0.5 text-zinc-500">
                            removeWhenEmpty: {{ row.setup.options.removeWhenEmpty ?? true }}
                        </td>
                    </template>
                </tr>
            </tbody>
        </table>
        <ToolButton @click="reset">
            Reset
        </ToolButton>
    </ScenarioToolbar>
    <PlaygroundDock
        :key="key"
        @ready="onReady"
    />
</template>
