<script setup lang="ts">
import { DockVue, type DockApi, type PlacementResolver, type ZonePolicy } from '@karapax/vue';
import DemoStage from './DemoStage.vue';
import DemoTab from './DemoTab.vue';
import AgentPanel from './panels/AgentPanel.vue';
import { useDemoDock } from './useDemoDock';

const components = { agent: AgentPanel };

// Zones are rules for regions of the layout. The chat column only takes
// chats, can't be split, and survives clear().
const zones: Record<string, ZonePolicy> = {
    chat: {
        protected: true,
        accepts: (panel) => panel.params?.kind === 'chat',
        lock: { split: true },
    },
    runs: {
        accepts: (panel) => panel.params?.kind !== 'chat',
    },
};

// Panels added without a position are routed by kind.
const placementResolver: PlacementResolver = (panel) => {
    if (panel.params?.kind === 'chat') {
        return { zone: 'chat' };
    }
    if (panel.params?.kind === 'run') {
        return { zone: 'runs' };
    }
    return undefined;
};

const TASKS = ['Upgrade the Vite config', 'Trim the bundle', 'Write the changelog', 'Audit the a11y labels'];
let chats = 1;
let runs = 1;

function build(api: DockApi): void {
    chats = 1;
    runs = 1;
    // Columns on a wide screen; chat above the runs on a phone.
    const narrow = window.matchMedia('(max-width: 640px)').matches;

    // On a reset the protected chat group is still there, emptied by clear().
    const kept = api.groups.find((group) => group.api.zone === 'chat');
    api.addPanel({
        id: 'chat-1',
        title: 'Checkout flake',
        component: 'agent',
        params: { view: 'chat', kind: 'chat' },
        position: kept ? { referenceGroup: kept.id, direction: 'within' } : { direction: narrow ? 'above' : 'left' },
    });
    api.addPanel({
        id: 'run-1',
        title: 'Fix flaky test',
        component: 'agent',
        renderer: 'always',
        params: { view: 'run', kind: 'run', task: 'Fix the flaky checkout test', offset: 9 },
        position: { referencePanel: 'chat-1', direction: narrow ? 'below' : 'right' },
    });
    api.addPanel({ id: 'diff', title: 'Diff', component: 'agent', params: { view: 'diff' }, position: { referencePanel: 'run-1', direction: 'within' } });
    api.addPanel({
        id: 'plan',
        title: 'Plan',
        component: 'agent',
        params: { view: 'plan' },
        position: { referencePanel: 'run-1', direction: narrow ? 'within' : 'right' },
    });

    // A group split off a zoned group starts in that zone, so say where each
    // one belongs once they all exist.
    api.getPanel('chat-1')?.group.api.setZone('chat');
    api.getPanel('run-1')?.group.api.setZone('runs');
    if (!narrow) {
        api.getPanel('plan')?.group.api.setZone(undefined);
        api.getPanel('chat-1')?.group.api.setSize({ width: 300 });
        api.getPanel('plan')?.group.api.setSize({ width: 240 });
    }
    api.getPanel('run-1')?.api.setActive();
}

const { api, canUndo, canRedo, lastCommand, onReady, onKeydown, reset, run } = useDemoDock(build);

function addChat(): void {
    const id = `chat-${++chats}`;
    api.value?.batch(
        () => api.value?.addPanel({ id, title: `Chat ${chats}`, component: 'agent', params: { view: 'chat', kind: 'chat' } }),
        { reason: 'user' }
    );
}

function addRun(): void {
    const task = TASKS[(runs - 1) % TASKS.length]!;
    const id = `run-${++runs}`;
    api.value?.batch(
        () =>
            api.value?.addPanel({
                id,
                title: task,
                component: 'agent',
                renderer: 'always',
                params: { view: 'run', kind: 'run', task },
            }),
        { reason: 'user' }
    );
}
</script>

<template>
    <DemoStage
        :can-undo="canUndo"
        :can-redo="canRedo"
        :last-command="lastCommand"
        @undo="run('dock.undo')"
        @redo="run('dock.redo')"
        @reset="reset"
    >
        <template #actions>
            <button
                type="button"
                class="kp-tool"
                @click="addRun"
            >
                Start a run
            </button>
            <button
                type="button"
                class="kp-tool"
                @click="addChat"
            >
                New chat
            </button>
        </template>

        <div
            class="kx-skin skin-agents h-full"
            @keydown.capture="onKeydown"
        >
            <DockVue
                class="h-full w-full"
                spacing="spaced"
                :components="components"
                :default-tab-component="DemoTab"
                :zones="zones"
                :placement-resolver="placementResolver"
                @ready="onReady"
            />
        </div>

        <template #hint>
            New panels are added without a position: the resolver sends chats to the chat group and runs
            to the runs group. Try dragging a run onto the chat group. It won't take it.
        </template>
    </DemoStage>
</template>
