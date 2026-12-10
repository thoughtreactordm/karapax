<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
import type {
    DockApi,
    DockInteractionKind,
    DockReadyEvent,
    DockRect,
} from '@karapax/core';
import { useResettable } from '../composables';
import { resetLiveCounters } from '../dock/LivePanel.vue';
import PlaygroundDock from '../dock/PlaygroundDock.vue';
import ScenarioToolbar from '../shell/ScenarioToolbar.vue';
import ToolButton from '../shell/ToolButton.vue';

/**
 * W1-21: interaction events, the panel geometry event and the iframe shield.
 *
 * The "native view" is a stand-in for an Electron WebContentsView: a fixed
 * element outside the dock's DOM, drawn above everything. It follows the
 * `native` panel only through onDidPanelGeometryChange, and hides (showing a
 * "screenshot" placeholder) while an interaction is open or an overlay rail
 * covers it, which is what Kleron does with real native views.
 */
const MIME = 'application/x-karapax-demo';

const { key, reset } = useResettable();
const shield = ref(true);

const interaction = ref<DockInteractionKind>();
const starts = ref(0);
const ends = ref(0);
const geometryEvents = ref(0);
const nativeRect = shallowRef<DockRect>();
const nativeVisible = ref(false);
const coveredBy = ref<string[]>([]);
const dropped = ref(0);

let subs: { dispose(): void }[] = [];
onBeforeUnmount(() => subs.forEach((s) => s.dispose()));

function onReady({ api }: DockReadyEvent): void {
    subs.forEach((s) => s.dispose());
    resetLiveCounters();
    starts.value = 0;
    ends.value = 0;
    geometryEvents.value = 0;
    dropped.value = 0;
    interaction.value = undefined;

    api.batch(() => {
        api.addPanel({
            id: 'native',
            title: 'Native view',
            component: 'card',
            params: {
                note: 'The teal box stands in for a WebContentsView: drawn outside the dock, placed only from onDidPanelGeometryChange. Drag a sash or tab and it swaps to a "screenshot"; reveal the Explorer rail over it to see coveredBy.',
            },
        });
        api.addPanel({
            id: 'web',
            title: 'Web (iframe)',
            component: 'live',
            position: { direction: 'right' },
        });
        api.addPanel({
            id: 'notes',
            title: 'Notes',
            component: 'card',
            position: { referencePanel: 'web', direction: 'below' },
            params: {
                note: 'Drag the "Custom MIME" chip from the toolbar onto any panel: the host accepts its MIME type in onUnhandledDragOver and adds a panel in onDidDrop.',
            },
        });
        const rail = api.addEdgeGroup('left', {
            id: 'rail-left',
            initialSize: 320,
            autoHide: { reveal: 'overlay' },
        });
        api.addPanel({
            id: 'explorer',
            title: 'Explorer',
            component: 'card',
            position: { referenceGroup: rail.id, direction: 'within' },
            params: { note: 'An overlay rail: it floats over the grid.' },
        });
    });

    subs = [
        api.onDidStartInteraction((event) => {
            starts.value++;
            interaction.value = event.kind;
        }),
        api.onDidEndInteraction(() => {
            ends.value++;
            interaction.value = undefined;
        }),
        api.onDidPanelGeometryChange((event) => {
            geometryEvents.value++;
            if (event.panel.id !== 'native') {
                return;
            }
            nativeRect.value = event.rect;
            nativeVisible.value = event.visible;
            coveredBy.value = event.coveredBy.map((c) => `${c.kind}:${c.position}`);
        }),
        api.onUnhandledDragOver((event) => {
            const native = event.nativeEvent;
            if (native instanceof DragEvent && native.dataTransfer?.types.includes(MIME)) {
                event.accept();
            }
        }),
        api.onDidDrop((event) => {
            const native = event.nativeEvent;
            const payload = native instanceof DragEvent ? native.dataTransfer?.getData(MIME) : undefined;
            if (!payload) {
                return;
            }
            addDropped(api, payload, event.group?.id);
        }),
    ];
}

function addDropped(api: DockApi, payload: string, groupId: string | undefined): void {
    dropped.value++;
    api.addPanel({
        id: `dropped-${dropped.value}`,
        title: payload,
        component: 'card',
        position: groupId ? { referenceGroup: groupId, direction: 'within' } : undefined,
        params: { note: `Dropped with ${MIME}.` },
    });
}

function onChipDragStart(event: DragEvent): void {
    event.dataTransfer?.setData(MIME, `Dropped #${dropped.value + 1}`);
    if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'copy';
    }
}

/** Why the stand-in is hidden, or undefined when it is shown. */
const hiddenBecause = computed(() => {
    if (!nativeRect.value || !nativeVisible.value) {
        return 'panel not visible';
    }
    if (interaction.value) {
        return `interaction: ${interaction.value}`;
    }
    if (coveredBy.value.length > 0) {
        return `covered by ${coveredBy.value.join(', ')}`;
    }
    return undefined;
});

const nativeStyle = computed(() => {
    const r = nativeRect.value;
    return r
        ? {
              // The lower part of the panel, clear of its note and controls.
              left: `${r.x + 24}px`,
              top: `${r.y + 260}px`,
              width: `${Math.max(0, r.width - 48)}px`,
              height: `${Math.max(0, r.height - 284)}px`,
          }
        : {};
});
</script>

<template>
    <ScenarioToolbar>
        <ToolButton
            :on="shield"
            data-testid="toggle-shield"
            @click="shield = !shield"
        >
            iframeShield: {{ shield ? 'on' : 'off' }}
        </ToolButton>
        <span
            class="cursor-grab rounded border border-dashed border-teal-500/60 px-2 py-0.5 text-xs text-teal-300 select-none"
            draggable="true"
            data-testid="mime-chip"
            @dragstart="onChipDragStart"
        >
            Custom MIME ⠿
        </span>
        <!-- Fixed widths: the toolbar must not re-wrap (and resize the dock)
             when an interaction starts. -->
        <span
            class="inline-block w-[27rem] truncate font-mono text-xs whitespace-nowrap text-zinc-400"
            data-testid="interaction-status"
        >
            interaction: <b class="text-zinc-200">{{ interaction ?? 'none' }}</b>
            · starts {{ starts }} / ends {{ ends }}
            · geometry events {{ geometryEvents }}
        </span>
        <span
            class="inline-block w-[26rem] truncate font-mono text-xs whitespace-nowrap"
            :class="hiddenBecause ? 'text-amber-400' : 'text-teal-400'"
            :title="hiddenBecause"
            data-testid="native-status"
        >
            native view: {{ hiddenBecause ? `hidden (${hiddenBecause})` : 'shown' }}
        </span>
        <ToolButton @click="reset">
            Reset
        </ToolButton>
    </ScenarioToolbar>
    <PlaygroundDock
        :key="key"
        :iframe-shield="shield"
        @ready="onReady"
    />
    <Teleport to="body">
        <div
            v-if="nativeRect && nativeVisible"
            class="pointer-events-none fixed z-[10000] grid place-items-center rounded font-mono text-xs"
            :class="hiddenBecause
                ? 'border-2 border-dashed border-zinc-500 text-zinc-500'
                : 'bg-teal-700/90 text-teal-50 shadow-lg'"
            :style="nativeStyle"
            data-testid="native-view"
        >
            {{ hiddenBecause ? 'screenshot (native view hidden)' : 'native view' }}
        </div>
    </Teleport>
</template>
