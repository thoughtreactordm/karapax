<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef } from 'vue';
import type { DockApi, DockReadyEvent, SerializedDock } from '@karapax/core';
import { useResettable } from '../../composables';
import { resetLiveCounters } from '../../dock/LivePanel.vue';
import PlaygroundDock from '../../dock/PlaygroundDock.vue';
import ScenarioToolbar from '../../shell/ScenarioToolbar.vue';
import ToolButton from '../../shell/ToolButton.vue';
import ToolGroup from '../../shell/ToolGroup.vue';

/**
 * Kleron's modes: whole saved layouts (focus, review, full) swapped in with
 * one fromJSON inside a batch labelled `mode:<name>`. The batch makes the
 * flip one transaction: every event carries the mode's reason and arrives
 * at commit, after the new layout is fully built. A probe listens like a
 * host store would and checks that: it counts events delivered while
 * fromJSON was still building (re-entrant), and events whose listener saw
 * a different panel set from the finished layout (stale).
 */
const MODES = ['focus', 'review', 'full'] as const;
type Mode = (typeof MODES)[number];

const RAIL = 'rail-files';

interface FlipStats {
    readonly mode: Mode;
    readonly events: number;
    readonly fromJSON: number;
    readonly reasons: readonly string[];
    readonly early: number;
    readonly stale: number;
}

const { key, reset } = useResettable();
const mode = ref<Mode>('full');
const last = shallowRef<FlipStats>();
const flips = ref(0);
let snapshots: Partial<Record<Mode, SerializedDock>> = {};
let api: DockApi | undefined;

function card(dock: DockApi, id: string, title: string, position?: Parameters<DockApi['addPanel']>[0]['position'], note?: string): void {
    dock.addPanel({ id, title, component: 'card', position, params: { note } });
}

/** Lay out one mode from scratch. Panel ids are shared between modes. */
function build(dock: DockApi, which: Mode): void {
    dock.clear();
    dock.addPanel({
        id: 'chat',
        title: 'Chat',
        component: 'live',
        renderer: 'always',
    });
    if (which === 'review') {
        card(dock, 'diff', 'Diff', { referencePanel: 'chat', direction: 'left' }, 'Review mode: diff beside chat, tests below.');
        card(dock, 'tests', 'Tests', { referencePanel: 'diff', direction: 'below' });
    } else if (which === 'full') {
        card(dock, 'editor', 'Editor', { referencePanel: 'chat', direction: 'left' }, 'Full mode: everything out. Flip modes from the toolbar and watch the event log: one tidy run per flip, every entry tagged with the mode.');
        card(dock, 'diff', 'Diff', { referencePanel: 'editor', direction: 'within' });
        card(dock, 'terminal', 'Terminal', { referencePanel: 'editor', direction: 'below' });
        card(dock, 'tests', 'Tests', { referencePanel: 'terminal', direction: 'within' });
    }
    card(dock, 'files', 'Files', { referenceGroup: RAIL, direction: 'within' });
    const rail = dock.getEdgeGroup('left');
    if (which === 'full') {
        rail?.expand();
    } else {
        rail?.collapse();
    }
    dock.getPanel(which === 'review' ? 'diff' : which === 'full' ? 'editor' : 'chat')?.api.setActive();
}

// ---- the probe -----------------------------------------------------------
let building = false;
let counting:
    | { events: number; fromJSON: number; reasons: Set<string>; early: number; seen: string[] }
    | undefined;
let probeSubs: { dispose(): void }[] = [];
onBeforeUnmount(() => probeSubs.forEach((s) => s.dispose()));

function probe<T>(listen: (fn: (e: T) => void) => { dispose(): void }, name: string): { dispose(): void } {
    return listen((event) => {
        if (!counting) {
            return;
        }
        if (building) {
            counting.early++;
        }
        counting.events++;
        if (name === 'onDidLayoutFromJSON') {
            counting.fromJSON++;
        }
        const reason = (event as { reason?: string } | undefined)?.reason;
        if (reason) {
            counting.reasons.add(reason);
        }
        // What a store reading the dock from inside the event would see.
        counting.seen.push(panelSet(api!));
    });
}

const panelSet = (dock: DockApi) =>
    dock.panels
        .map((p) => p.id)
        .sort()
        .join(',');

function attachProbe(dock: DockApi): void {
    probeSubs.forEach((s) => s.dispose());
    probeSubs = [
        probe(dock.onDidMutateLayout, 'onDidMutateLayout'),
        probe(dock.onDidAddPanel, 'onDidAddPanel'),
        probe(dock.onDidRemovePanel, 'onDidRemovePanel'),
        probe(dock.onDidAddGroup, 'onDidAddGroup'),
        probe(dock.onDidRemoveGroup, 'onDidRemoveGroup'),
        probe(dock.onDidMovePanel, 'onDidMovePanel'),
        probe(dock.onDidActivePanelChange, 'onDidActivePanelChange'),
        probe(dock.onDidActiveGroupChange, 'onDidActiveGroupChange'),
        probe(dock.onDidLayoutFromJSON, 'onDidLayoutFromJSON'),
        probe(dock.onDidLayoutChange, 'onDidLayoutChange'),
    ];
}
// --------------------------------------------------------------------------

function onReady({ api: dock }: DockReadyEvent): void {
    api = dock;
    snapshots = {};
    last.value = undefined;
    flips.value = 0;
    mode.value = 'full';
    dock.batch(
        () => {
            dock.addEdgeGroup('left', { id: RAIL, initialSize: 220, removeWhenEmpty: false });
            // Build each mode once to save it; full is built last and stays.
            for (const which of MODES) {
                build(dock, which);
                snapshots[which] = dock.toJSON();
            }
        },
        { reason: 'host:setup' }
    );
    attachProbe(dock);
}

function flip(to: Mode): void {
    const data = snapshots[to];
    if (!api || !data) {
        return;
    }
    const stats = { events: 0, fromJSON: 0, reasons: new Set<string>(), early: 0, seen: [] as string[] };
    counting = stats;
    try {
        api.batch(
            () => {
                building = true;
                try {
                    api!.fromJSON(structuredClone(data), { reuseExistingPanels: true });
                } finally {
                    building = false;
                }
            },
            { reason: `mode:${to}` }
        );
    } finally {
        counting = undefined;
    }
    const final = panelSet(api);
    mode.value = to;
    flips.value++;
    last.value = {
        mode: to,
        events: stats.events,
        fromJSON: stats.fromJSON,
        reasons: [...stats.reasons],
        early: stats.early,
        stale: stats.seen.filter((seen) => seen !== final).length,
    };
}

function restart(): void {
    resetLiveCounters();
    reset();
}
</script>

<template>
    <ScenarioToolbar>
        <ToolGroup label="Mode">
            <ToolButton
                v-for="m in MODES"
                :key="m"
                :on="mode === m"
                :data-testid="`mode-${m}`"
                @click="flip(m)"
            >
                {{ m }}
            </ToolButton>
        </ToolGroup>
        <span
            class="font-mono text-zinc-400"
            data-testid="flip-stats"
        >
            <template v-if="last">
                flip {{ flips }} → {{ last.mode }}: {{ last.events }} events,
                fromJSON {{ last.fromJSON }}, reasons [{{ last.reasons.join(', ') }}],
                <span :class="last.early ? 'text-red-400' : 'text-teal-400'">re-entrant {{ last.early }}</span>,
                <span :class="last.stale ? 'text-red-400' : 'text-teal-400'">stale {{ last.stale }}</span>
            </template>
            <template v-else>no flips yet</template>
        </span>
        <ToolButton @click="restart">
            Reset
        </ToolButton>
    </ScenarioToolbar>
    <PlaygroundDock
        :key="key"
        @ready="onReady"
    />
</template>
