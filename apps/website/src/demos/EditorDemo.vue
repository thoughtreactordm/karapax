<script setup lang="ts">
import { DockVue, type DockApi, type SplitRequestResult } from '@karapax/vue';
import DemoStage from './DemoStage.vue';
import DemoTab from './DemoTab.vue';
import EditorPanel from './panels/EditorPanel.vue';
import { useDemoDock } from './useDemoDock';

const components = { editor: EditorPanel };

function build(api: DockApi): void {
    const narrow = window.matchMedia('(max-width: 640px)').matches;

    api.addPanel({ id: 'file:App.vue', title: 'App.vue', component: 'editor', params: { view: 'code', file: 'App.vue' } });
    for (const file of ['layout.ts', 'shell.css']) {
        api.addPanel({
            id: `file:${file}`,
            title: file,
            component: 'editor',
            params: { view: 'code', file },
            position: { referencePanel: 'file:App.vue', direction: 'within' },
        });
    }
    if (!narrow) {
        api.addPanel({
            id: 'events',
            title: 'Layout events',
            component: 'editor',
            params: { view: 'events' },
            position: { referencePanel: 'file:App.vue', direction: 'right' },
        });
        api.getPanel('events')?.group.api.setSize({ width: 280 });
    }

    // Rails: groups on the shell's edges, outside the grid.
    if (!api.getEdgeGroup('left')) {
        api.addEdgeGroup('left', { id: 'sidebar', initialSize: 190, collapsed: narrow });
    }
    if (!api.getEdgeGroup('bottom')) {
        api.addEdgeGroup('bottom', { id: 'drawer', initialSize: 132, collapsed: narrow });
    }
    const inRail = (rail: string) => ({ referenceGroup: rail, direction: 'within' as const });

    api.addPanel({ id: 'explorer', title: 'Explorer', component: 'editor', params: { view: 'explorer' }, position: inRail('sidebar') });
    api.addPanel({ id: 'changes', title: 'Changes', component: 'editor', params: { view: 'changes' }, position: inRail('sidebar') });
    api.addPanel({ id: 'terminal', title: 'Terminal', component: 'editor', params: { view: 'terminal' }, position: inRail('drawer') });
    api.addPanel({ id: 'problems', title: 'Problems', component: 'editor', params: { view: 'problems' }, position: inRail('drawer') });

    api.getPanel('explorer')?.api.setActive();
    api.getPanel('terminal')?.api.setActive();
    api.getPanel('file:App.vue')?.api.setPinned(true);
    api.getPanel('file:App.vue')?.api.setActive();
}

const { api, canUndo, canRedo, lastCommand, onReady, onKeydown, reset, run } = useDemoDock(build);

let scratch = 0;

// A bare split asks the host what to put in the new group.
function onSplitRequest(): SplitRequestResult {
    const id = `scratch-${++scratch}`;
    return { id, title: `untitled-${scratch}`, component: 'editor', params: { view: 'code' } };
}

function togglePin(): void {
    const panel = api.value?.activePanel;
    if (panel) {
        api.value?.batch(() => panel.api.setPinned(!panel.api.isPinned), { reason: 'user' });
    }
}
</script>

<template>
    <DemoStage
        tall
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
                @click="run('dock.toggleEdgeLeft')"
            >
                Toggle sidebar
            </button>
            <button
                type="button"
                class="kp-tool"
                @click="run('dock.toggleEdgeBottom')"
            >
                Toggle drawer
            </button>
            <button
                type="button"
                class="kp-tool"
                @click="run('dock.splitRight')"
            >
                Split right
            </button>
            <button
                type="button"
                class="kp-tool"
                @click="togglePin"
            >
                Pin or unpin tab
            </button>
        </template>

        <div
            class="kx-skin skin-editor h-full"
            @keydown.capture="onKeydown"
        >
            <DockVue
                class="h-full w-full"
                :components="components"
                :default-tab-component="DemoTab"
                :on-split-request="onSplitRequest"
                @ready="onReady"
            />
        </div>

        <template #hint>
            Click a panel, then try the keys. <kbd>Alt</kbd> + arrows moves focus, <kbd>Alt</kbd>
            <kbd>Shift</kbd> + arrows moves the tab, <kbd>Ctrl</kbd> <kbd>Shift</kbd> + arrows resizes and
            <kbd>Ctrl</kbd> <kbd>Z</kbd> undoes.
        </template>
    </DemoStage>
</template>
