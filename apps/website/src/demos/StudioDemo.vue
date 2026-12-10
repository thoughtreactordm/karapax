<script setup lang="ts">
import { ref } from 'vue';
import { DockVue, type DockApi, type DropOverlayStyle, type EdgeGroupAutoHide } from '@karapax/vue';
import DemoStage from './DemoStage.vue';
import DemoTab from './DemoTab.vue';
import StudioPanel from './panels/StudioPanel.vue';
import { useDemoDock } from './useDemoDock';

const components = { studio: StudioPanel };

type RailMode = 'overlay' | 'push' | 'off';
const railMode = ref<RailMode>('overlay');
const dropOverlay = ref<DropOverlayStyle>('compass');

const autoHide = (mode: RailMode): EdgeGroupAutoHide => (mode === 'off' ? false : { reveal: mode });

function build(api: DockApi): void {
    const narrow = window.matchMedia('(max-width: 640px)').matches;

    api.addPanel({ id: 'arrange', title: 'Arrangement', component: 'studio', params: { view: 'arrange' } });
    api.addPanel({ id: 'mixer', title: 'Mixer', component: 'studio', params: { view: 'mixer' }, position: { referencePanel: 'arrange', direction: 'below' } });
    api.addPanel({ id: 'keys', title: 'Piano roll', component: 'studio', params: { view: 'keys' }, position: { referencePanel: 'mixer', direction: 'within' } });
    api.addPanel({
        id: 'inspector',
        title: 'Clip',
        component: 'studio',
        params: { view: 'inspector' },
        position: { referencePanel: 'arrange', direction: narrow ? 'within' : 'right' },
    });

    // An auto-hide rail rests as a strip and opens when the pointer reaches it.
    if (!api.getEdgeGroup('left')) {
        api.addEdgeGroup('left', { id: 'library', initialSize: 200, autoHide: autoHide(railMode.value) });
    }
    api.addPanel({ id: 'browser', title: 'Samples', component: 'studio', params: { view: 'browser' }, position: { referenceGroup: 'library', direction: 'within' } });

    // Tab strips go on any side of a group.
    api.getPanel('mixer')?.group.api.setHeaderPosition('left');
    api.getPanel('mixer')?.group.api.setSize({ height: 190 });
    if (!narrow) {
        api.getPanel('inspector')?.group.api.setSize({ width: 200 });
    }
    api.getPanel('mixer')?.api.setActive();
    api.getPanel('arrange')?.api.setActive();
}

const { api, canUndo, canRedo, lastCommand, onReady, onKeydown, reset, run } = useDemoDock(build);

function setRailMode(mode: RailMode): void {
    railMode.value = mode;
    const rail = api.value?.getEdgeGroup('left');
    rail?.setAutoHide(autoHide(mode));
    if (mode === 'off') {
        rail?.expand();
    }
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
            <span class="kp-tool-label">Sample rail</span>
            <button
                v-for="mode in (['overlay', 'push', 'off'] as const)"
                :key="mode"
                type="button"
                class="kp-tool"
                :aria-pressed="railMode === mode"
                @click="setRailMode(mode)"
            >
                {{ mode === 'off' ? 'Stays open' : mode === 'overlay' ? 'Hides, opens over' : 'Hides, opens beside' }}
            </button>
            <span class="kp-tool-label ml-2">Drop targets</span>
            <button
                v-for="style in (['compass', 'regions'] as const)"
                :key="style"
                type="button"
                class="kp-tool"
                :aria-pressed="dropOverlay === style"
                @click="dropOverlay = style"
            >
                {{ style === 'compass' ? 'Compass' : 'Regions' }}
            </button>
        </template>

        <div
            class="kx-skin skin-studio h-full"
            @keydown.capture="onKeydown"
        >
            <DockVue
                class="h-full w-full"
                :components="components"
                :default-tab-component="DemoTab"
                :drop-overlay="dropOverlay"
                @ready="onReady"
            />
        </div>

        <template #hint>
            Move the pointer to the strip on the left edge to open the sample rail. Drag a tab to see the
            drop compass.
        </template>
    </DemoStage>
</template>
