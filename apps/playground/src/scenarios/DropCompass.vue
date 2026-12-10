<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type {
    DockApi,
    DockReadyEvent,
    DropOverlayStyle,
    GroupLock,
    ZonePolicy,
} from '@karapax/core';
import { useBench } from '../bench/bench';
import { useResettable } from '../composables';
import PlaygroundDock from '../dock/PlaygroundDock.vue';
import ScenarioToolbar from '../shell/ScenarioToolbar.vue';
import ToolButton from '../shell/ToolButton.vue';
import ToolGroup from '../shell/ToolGroup.vue';

/**
 * W1-22: the drop compass. Drag a tab over a group for the five-way
 * indicator; the targets on the layout's outer edges dock beside the whole
 * layout. Locks and zone rules hide the targets they refuse. Alt+Shift+M
 * (this host's binding) starts keyboard move mode: arrows pick, Enter
 * commits, Escape cancels.
 */
const bench = useBench();
const { key, reset } = useResettable();
const dropOverlay = ref<DropOverlayStyle>('compass');
const moveMode = ref<string>();

const zones: Record<string, ZonePolicy> = {
    chat: {
        protected: true,
        accepts: (panel) => panel.params?.kind === 'chat',
    },
};

function build(api: DockApi): void {
    api.batch(() => {
        api.addPanel({
            id: 'editor',
            title: 'Editor',
            component: 'card',
            params: {
                note: 'Drag a tab over a group: drop on the compass zone under the pointer, or on a target at the layout\'s outer edge. Off every zone, nothing happens. Lock the active group above to hide targets. Alt+Shift+M moves the active tab by keyboard.',
            },
        });
        api.addPanel({ id: 'readme', title: 'Readme', component: 'card', position: { referencePanel: 'editor', direction: 'within' } });
        api.addPanel({
            id: 'preview',
            title: 'Preview',
            component: 'card',
            position: { referencePanel: 'editor', direction: 'right' },
        });
        api.addPanel({
            id: 'terminal',
            title: 'Terminal',
            component: 'card',
            position: { referencePanel: 'preview', direction: 'below' },
        });
        api.addPanel({
            id: 'chat',
            title: 'Chat',
            component: 'card',
            params: { kind: 'chat', note: 'A protected "chat" zone that accepts only chat panels: dragging anything else here shows no targets, and Chat can\'t leave it.' },
            position: { referencePanel: 'preview', direction: 'right' },
        });
        api.getPanel('chat')?.group.api.setZone('chat');
    });
    api.getPanel('editor')?.api.setActive();
}

function onReady({ api }: DockReadyEvent): void {
    moveMode.value = undefined;
    build(api);
}

const group = computed(() => {
    void bench.revision.value;
    return bench.activeGroup.value;
});

const lock = computed<GroupLock | undefined>(() => {
    void bench.revision.value;
    return group.value?.api.lock;
});

function toggleLock(flag: 'split' | 'stack'): void {
    const current = lock.value;
    if (group.value && current) {
        group.value.api.setLock({ [flag]: !current[flag] });
        bench.revision.value++;
    }
}

function readMoveMode(): void {
    const mode = bench.api.value?.commands.moveMode;
    moveMode.value = mode
        ? `moving ${mode.panel.title ?? mode.panel.id} → ${
              mode.group ? (mode.group.activePanel?.title ?? mode.group.id) : 'layout edge'
          } ${mode.position ?? '(pick with arrows)'}`
        : undefined;
}

function startMoveMode(): void {
    bench.api.value?.commands.execute('dock.startMoveMode');
    readMoveMode();
}

function onKeydown(event: KeyboardEvent): void {
    if (event.altKey && event.shiftKey && event.code === 'KeyM') {
        event.preventDefault();
        startMoveMode();
    }
}

// Move mode handles its own keys; read its state once they have run.
const onKeyup = () => readMoveMode();

onMounted(() => {
    window.addEventListener('keydown', onKeydown);
    window.addEventListener('keyup', onKeyup);
});
onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKeydown);
    window.removeEventListener('keyup', onKeyup);
});
</script>

<template>
    <ScenarioToolbar>
        <ToolGroup label="dropOverlay">
            <ToolButton
                v-for="style in (['compass', 'regions'] as const)"
                :key="style"
                :data-testid="`overlay-${style}`"
                :on="dropOverlay === style"
                @click="dropOverlay = style"
            >
                {{ style }}
            </ToolButton>
        </ToolGroup>
        <ToolGroup :label="`Active group ${group?.id ?? ''} lock`">
            <ToolButton
                v-for="flag in (['split', 'stack'] as const)"
                :key="flag"
                :data-testid="`lock-${flag}`"
                :on="!!lock?.[flag]"
                :disabled="!group"
                @click="toggleLock(flag)"
            >
                {{ flag }}
            </ToolButton>
        </ToolGroup>
        <ToolButton
            data-testid="start-move"
            @click="startMoveMode"
        >
            Move tab… (Alt+Shift+M)
        </ToolButton>
        <ToolButton @click="reset">
            Reset
        </ToolButton>
        <span
            v-if="moveMode"
            data-testid="move-mode"
            class="font-mono text-zinc-400"
        >{{ moveMode }}</span>
    </ScenarioToolbar>
    <PlaygroundDock
        :key="key"
        :zones="zones"
        :drop-overlay="dropOverlay"
        @ready="onReady"
    />
</template>
