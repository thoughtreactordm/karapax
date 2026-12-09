<script setup lang="ts">
import { computed, ref } from 'vue';
import type {
    DockApi,
    DockReadyEvent,
    GroupLock,
    PlacementResolver,
    ZonePolicy,
} from '@karapax/core';
import { useBench } from '../bench/bench';
import { useResettable } from '../composables';
import PlaygroundDock from '../dock/PlaygroundDock.vue';
import ScenarioToolbar from '../shell/ScenarioToolbar.vue';
import ToolButton from '../shell/ToolButton.vue';
import ToolGroup from '../shell/ToolGroup.vue';

/**
 * W1-17: a protected "chat" zone, per-group locks and a placement
 * resolver. Locks and zone rules govern user gestures, so try them by
 * dragging; the toolbar's add buttons go through the resolver.
 */
const bench = useBench();
const { key, reset } = useResettable();
const lastPlacement = ref<string>();
const LOCK_FLAGS: (keyof GroupLock)[] = ['split', 'stack', 'resize', 'move'];
let added = 0;

const isChat = (params: Record<string, unknown> | undefined) => params?.kind === 'chat';

const zones: Record<string, ZonePolicy> = {
    chat: {
        protected: true,
        accepts: (panel) => isChat(panel.params),
        lock: { split: true },
    },
};

const placementResolver: PlacementResolver = (panel, context) => {
    let result: ReturnType<PlacementResolver>;
    if (isChat(panel.params)) {
        // Stack into the zone's group. A `direction` would ask for a split
        // beside it, which the zone's own lock (split) refuses.
        result = { zone: 'chat' };
    } else if (panel.params?.kind === 'rejected' && context.source === 'drop') {
        result = 'reject';
    }
    lastPlacement.value = `${context.source} ${panel.id} → ${
        result === undefined ? 'default' : result === 'reject' ? 'reject' : JSON.stringify(result)
    }`;
    return result;
};

function build(api: DockApi): void {
    api.batch(() => {
        api.addPanel({
            id: 'doc-1',
            title: 'Doc 1',
            component: 'card',
            params: {
                note: 'The right group is the protected "chat" zone: it accepts only chat panels, can\'t be split (zone lock), and survives clear() emptied. "Rejected" panels can\'t be dropped anywhere. Toggle the active group\'s locks above and try dragging.',
            },
        });
        api.addPanel({ id: 'doc-2', title: 'Doc 2', component: 'card', position: { referencePanel: 'doc-1', direction: 'within' } });
        api.addPanel({
            id: 'chat-1',
            title: 'Chat 1',
            component: 'card',
            params: { kind: 'chat' },
            position: { referencePanel: 'doc-1', direction: 'right' },
        });
        api.getPanel('chat-1')?.group.api.setZone('chat');
        api.addPanel({ id: 'doc-3', title: 'Doc 3', component: 'card', position: { referencePanel: 'doc-1', direction: 'below' } });
    });
}

function onReady({ api }: DockReadyEvent): void {
    added = 0;
    lastPlacement.value = undefined;
    build(api);
}

function add(kind: 'chat' | 'doc' | 'rejected'): void {
    const api = bench.api.value;
    if (!api) {
        return;
    }
    const n = ++added;
    const title = kind === 'chat' ? `Chat ${n + 1}` : kind === 'doc' ? `Doc ${n + 3}` : 'Rejected';
    // No position: the placement resolver decides.
    api.addPanel({ id: `${kind}-x${n}`, title, component: 'card', params: { kind } });
}

const group = computed(() => {
    void bench.revision.value;
    return bench.activeGroup.value;
});

const lock = computed<GroupLock | undefined>(() => {
    void bench.revision.value;
    return group.value?.api.lock;
});

const zone = computed(() => {
    void bench.revision.value;
    return group.value?.api.zone;
});

function toggleLock(flag: keyof GroupLock): void {
    const current = lock.value;
    if (group.value && current) {
        group.value.api.setLock({ [flag]: !current[flag] });
        bench.revision.value++;
    }
}

function setZone(value: string | undefined): void {
    group.value?.api.setZone(value);
    bench.revision.value++;
}
</script>

<template>
    <ScenarioToolbar>
        <ToolGroup label="Add (resolver)">
            <ToolButton
                data-testid="add-chat"
                @click="add('chat')"
            >
                Chat panel
            </ToolButton>
            <ToolButton @click="add('doc')">
                Doc panel
            </ToolButton>
            <ToolButton @click="add('rejected')">
                "Rejected" panel
            </ToolButton>
        </ToolGroup>
        <ToolGroup :label="`Active group ${group?.id ?? ''} lock`">
            <ToolButton
                v-for="flag in LOCK_FLAGS"
                :key="flag"
                :on="!!lock?.[flag]"
                :disabled="!group"
                @click="toggleLock(flag)"
            >
                {{ flag }}
            </ToolButton>
        </ToolGroup>
        <ToolGroup label="Zone">
            <ToolButton
                :on="zone === undefined"
                :disabled="!group"
                @click="setZone(undefined)"
            >
                none
            </ToolButton>
            <ToolButton
                :on="zone === 'chat'"
                :disabled="!group"
                @click="setZone('chat')"
            >
                chat
            </ToolButton>
        </ToolGroup>
        <ToolGroup label="Layout">
            <ToolButton @click="bench.api.value?.clear()">
                clear()
            </ToolButton>
        </ToolGroup>
        <ToolButton @click="reset">
            Reset
        </ToolButton>
        <span
            v-if="lastPlacement"
            class="font-mono text-zinc-400"
            data-testid="last-placement"
        >{{ lastPlacement }}</span>
    </ScenarioToolbar>
    <PlaygroundDock
        :key="key"
        :zones="zones"
        :placement-resolver="placementResolver"
        @ready="onReady"
    />
</template>
