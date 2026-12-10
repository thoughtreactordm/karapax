<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type { DockApi, DockReadyEvent, EdgeGroupPosition } from '@karapax/core';
import { useBench } from '../../bench/bench';
import { useResettable } from '../../composables';
import PlaygroundDock from '../../dock/PlaygroundDock.vue';
import ScenarioToolbar from '../../shell/ScenarioToolbar.vue';
import ToolButton from '../../shell/ToolButton.vue';

/**
 * Kleron's window: auto-hide rails on all four sides, each removed when its
 * last panel goes (removeWhenEmpty, the default), around a three-group grid
 * whose sashes sit right next to the rails' strips.
 */
interface Rail {
    readonly position: EdgeGroupPosition;
    readonly reveal: 'overlay' | 'push';
    readonly size: number;
    readonly panels: readonly string[];
}

const RAILS: readonly Rail[] = [
    { position: 'left', reveal: 'overlay', size: 260, panels: ['Files', 'Search'] },
    { position: 'right', reveal: 'overlay', size: 300, panels: ['Chat'] },
    { position: 'top', reveal: 'push', size: 140, panels: ['Tasks'] },
    { position: 'bottom', reveal: 'overlay', size: 200, panels: ['Terminal', 'Problems'] },
];

const bench = useBench();
const { key, reset } = useResettable();
const tick = ref(0);
let added = 0;

function railId(position: EdgeGroupPosition): string {
    return `rail-${position}`;
}

/** Add a panel to the rail on `position`, bringing the rail back if it went. */
function addToRail(api: DockApi, rail: Rail, title: string): void {
    if (!api.getEdgeGroup(rail.position)) {
        api.addEdgeGroup(rail.position, {
            id: railId(rail.position),
            initialSize: rail.size,
            autoHide: { reveal: rail.reveal },
        });
    }
    api.addPanel({
        id: `${rail.position}-${++added}`,
        title,
        component: 'card',
        position: { referenceGroup: railId(rail.position), direction: 'within' },
        params: { note: `An auto-hide ${rail.position} rail (${rail.reveal}). Close its last tab and the rail goes.` },
    });
}

function onReady({ api }: DockReadyEvent): void {
    added = 0;
    api.batch(
        () => {
            api.addPanel({
                id: 'editor',
                title: 'Editor',
                component: 'card',
                params: {
                    note: 'Every side has an auto-hide rail. Hover or click a rail tab to reveal it; sashes between the grid groups run right up to the rail strips, so drag them close to the edges.',
                },
            });
            api.addPanel({
                id: 'preview',
                title: 'Preview',
                component: 'card',
                position: { referencePanel: 'editor', direction: 'right' },
            });
            api.addPanel({
                id: 'output',
                title: 'Output',
                component: 'card',
                position: { referencePanel: 'preview', direction: 'below' },
            });
            for (const rail of RAILS) {
                for (const title of rail.panels) {
                    addToRail(api, rail, title);
                }
            }
        },
        { reason: 'host:setup' }
    );
}

// Collapse state is not a layout mutation; listen to each rail directly.
let subs: { dispose(): void }[] = [];
watch(
    () => [bench.api.value, bench.revision.value] as const,
    ([api]) => {
        subs.forEach((s) => s.dispose());
        subs = [];
        for (const rail of RAILS) {
            const group = api?.getEdgeGroup(rail.position);
            if (group) {
                subs.push(group.onDidCollapsedChange(() => tick.value++));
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
    return RAILS.map((rail) => {
        const group = api?.getEdgeGroup(rail.position);
        return {
            rail,
            exists: !!group,
            collapsed: group?.isCollapsed() ?? true,
            count: group ? (api?.getGroup(group.id)?.panels.length ?? 0) : 0,
        };
    });
});

function closeAll(position: EdgeGroupPosition): void {
    const api = bench.api.value;
    const rail = api?.getEdgeGroup(position);
    const group = rail ? api?.getGroup(rail.id) : undefined;
    if (api && group) {
        api.batch(() => [...group.panels].forEach((p) => p.api.close()), { reason: 'host:close-rail' });
    }
}

function add(rail: Rail): void {
    const api = bench.api.value;
    if (api) {
        api.batch(() => addToRail(api, rail, 'Extra'), { reason: 'host:add-to-rail' });
    }
}
</script>

<template>
    <ScenarioToolbar>
        <div
            v-for="row in rows"
            :key="row.rail.position"
            class="flex items-center gap-1.5"
            :data-testid="`rail-${row.rail.position}`"
        >
            <span class="w-12 tracking-wide text-zinc-500 uppercase">{{ row.rail.position }}</span>
            <span
                class="w-28 font-mono"
                :class="row.exists ? 'text-zinc-300' : 'text-amber-300'"
                data-testid="rail-state"
            >
                {{ row.exists ? `${row.count} · ${row.collapsed ? 'hidden' : 'shown'}` : 'removed' }}
            </span>
            <ToolButton
                data-testid="rail-add"
                @click="add(row.rail)"
            >
                {{ row.exists ? 'Add' : 'Add (brings it back)' }}
            </ToolButton>
            <ToolButton
                :disabled="row.count === 0"
                data-testid="rail-close-all"
                @click="closeAll(row.rail.position)"
            >
                Close all
            </ToolButton>
        </div>
        <ToolButton @click="reset">
            Reset
        </ToolButton>
    </ScenarioToolbar>
    <PlaygroundDock
        :key="key"
        @ready="onReady"
    />
</template>
