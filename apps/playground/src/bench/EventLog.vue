<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import type { DockApi, IDockPanel } from '@karapax/core';
import { useBench } from './bench';

/**
 * Every DockApi event as it is delivered, with its reason. Transactional
 * events arrive at commit, so a batch shows up as one tidy run of entries.
 */
interface Entry {
    readonly seq: number;
    readonly time: string;
    readonly name: string;
    readonly detail: string;
    readonly reason: string | undefined;
}

type Subscription = { dispose(): void };
type Listen<T> = (listener: (event: T) => void) => Subscription;

const MAX = 500;

const bench = useBench();
const entries = shallowRef<Entry[]>([]);
const paused = ref(false);
const hideLayout = ref(false);
let seq = 0;
let subs: Subscription[] = [];
const pinSubs = new Map<string, Subscription>();

function push(name: string, detail: string, reason?: string): void {
    if (paused.value || (hideLayout.value && name === 'onDidLayoutChange')) {
        return;
    }
    const now = new Date();
    const time = `${now.toLocaleTimeString([], { hour12: false })}.${String(now.getMilliseconds()).padStart(3, '0')}`;
    entries.value = [{ seq: ++seq, time, name, detail, reason }, ...entries.value].slice(0, MAX);
}

function on<T>(listen: Listen<T>, name: string, format: (event: T) => string, reason?: (event: T) => string | undefined): Subscription {
    return listen((event) => push(name, format(event), reason?.(event)));
}

const why = (e: { reason?: string }) => e.reason;

function watchPins(panel: IDockPanel): void {
    if (pinSubs.has(panel.id)) {
        return;
    }
    pinSubs.set(
        panel.id,
        panel.api.onDidPinnedChange((e) => push('panel.onDidPinnedChange', `${panel.id} ${e.isPinned ? 'pinned' : 'unpinned'}`))
    );
}

function subscribe(api: DockApi): Subscription[] {
    api.panels.forEach(watchPins);
    return [
        on(api.onWillMutateLayout, 'onWillMutateLayout', (e) => `${e.kind} (${e.origin})`, why),
        on(api.onDidMutateLayout, 'onDidMutateLayout', (e) => `${e.kind} (${e.origin})`, why),
        on(api.onDidAddPanel, 'onDidAddPanel', (e) => {
            watchPins(e.panel);
            return e.panel.id;
        }, why),
        on(api.onDidRemovePanel, 'onDidRemovePanel', (e) => {
            pinSubs.get(e.panel.id)?.dispose();
            pinSubs.delete(e.panel.id);
            return e.panel.id;
        }, why),
        on(api.onDidAddGroup, 'onDidAddGroup', (e) => e.group.id, why),
        on(api.onDidRemoveGroup, 'onDidRemoveGroup', (e) => e.group.id, why),
        on(api.onDidMovePanel, 'onDidMovePanel', (e) => `${e.panel.id}: ${e.from.id} → ${e.panel.group.id}`, why),
        on(api.onDidActiveGroupChange, 'onDidActiveGroupChange', (e) => e.group?.id ?? '(none)', why),
        on(api.onDidActivePanelChange, 'onDidActivePanelChange', (e) => `${e.panel?.id ?? '(none)'} (${e.origin})`, why),
        on(api.onDidMaximizedGroupChange, 'onDidMaximizedGroupChange', (e) => `${e.group.id} ${e.isMaximized ? 'maximized' : 'restored'}`, why),
        on(api.onDidLayoutFromJSON, 'onDidLayoutFromJSON', () => '', why),
        on(api.onDidLayoutChange, 'onDidLayoutChange', () => '', why),
        on(api.onDidCreateTabGroup, 'onDidCreateTabGroup', (e) => e.tabGroup.id, why),
        on(api.onDidDestroyTabGroup, 'onDidDestroyTabGroup', (e) => e.tabGroup.id, why),
        on(api.onDidAddPanelToTabGroup, 'onDidAddPanelToTabGroup', (e) => `${e.panelId} → ${e.tabGroup.id}`, why),
        on(api.onDidRemovePanelFromTabGroup, 'onDidRemovePanelFromTabGroup', (e) => `${e.panelId} ← ${e.tabGroup.id}`, why),
        on(api.onDidTabGroupChange, 'onDidTabGroupChange', (e) => e.tabGroup.id, why),
        on(api.onDidTabGroupCollapsedChange, 'onDidTabGroupCollapsedChange', (e) => `${e.tabGroup.id} ${e.tabGroup.collapsed ? 'collapsed' : 'expanded'}`, why),
        on(api.onWillDragPanel, 'onWillDragPanel', (e) => e.panel.id),
        on(api.onWillDragGroup, 'onWillDragGroup', (e) => e.group.id),
        on(api.onWillDrop, 'onWillDrop', (e) => `${e.kind} ${e.position} on ${e.group?.id ?? 'root'}`),
        on(api.onDidDrop, 'onDidDrop', (e) => `${e.position} on ${e.group?.id ?? 'root'}`),
        on(api.onDidSuspendedChange, 'onDidSuspendedChange', (e) => String(e)),
        on(api.onDidStartInteraction, 'onDidStartInteraction', (e) => `${e.kind}, ${e.affected.length} affected`),
        on(api.onDidEndInteraction, 'onDidEndInteraction', (e) => `${e.kind}, ${e.affected.length} affected`),
    ];
}

function unsubscribe(): void {
    subs.forEach((s) => s.dispose());
    subs = [];
    pinSubs.forEach((s) => s.dispose());
    pinSubs.clear();
}

watch(
    () => bench.api.value,
    (api) => {
        unsubscribe();
        entries.value = [];
        if (api) {
            subs = subscribe(api);
        }
    },
    // Sync: subscribe the moment a dock attaches, so its setup batch (run
    // in the same tick) is logged.
    { immediate: true, flush: 'sync' }
);
onBeforeUnmount(unsubscribe);

function clear(): void {
    entries.value = [];
}

const reasonClass = (reason: string | undefined) => {
    switch (reason) {
        case 'user':
            return 'bg-sky-500/15 text-sky-300';
        case 'api':
            return 'bg-zinc-700/60 text-zinc-300';
        case 'restore':
        case 'clear':
            return 'bg-amber-500/15 text-amber-300';
        case undefined:
            return '';
        default:
            return 'bg-violet-500/15 text-violet-300';
    }
};
</script>

<template>
    <section
        class="flex min-h-0 flex-1 flex-col"
        data-testid="event-log"
    >
        <div class="flex items-center gap-2 border-b border-zinc-800 px-3 py-2 text-xs">
            <button
                type="button"
                class="rounded px-2 py-0.5 ring-1 ring-zinc-700 hover:bg-zinc-800"
                @click="paused = !paused"
            >
                {{ paused ? 'Resume' : 'Pause' }}
            </button>
            <button
                type="button"
                class="rounded px-2 py-0.5 ring-1 ring-zinc-700 hover:bg-zinc-800"
                @click="clear"
            >
                Clear
            </button>
            <label class="ml-auto flex items-center gap-1.5 text-zinc-400">
                <input
                    v-model="hideLayout"
                    type="checkbox"
                    class="accent-sky-500"
                >
                Hide layout change
            </label>
        </div>
        <ol class="min-h-0 flex-1 overflow-y-auto font-mono text-[0.7rem] leading-5">
            <li
                v-for="entry in entries"
                :key="entry.seq"
                class="grid grid-cols-[auto_1fr_auto] gap-x-2 border-b border-zinc-900 px-3 py-0.5"
                data-testid="event"
            >
                <span class="text-zinc-600">{{ entry.time }}</span>
                <span class="truncate">
                    <span class="text-zinc-200">{{ entry.name }}</span>
                    <span
                        v-if="entry.detail"
                        class="ml-1.5 text-zinc-500"
                    > {{ entry.detail }}</span>
                </span>
                <span
                    v-if="entry.reason"
                    class="rounded px-1.5"
                    :class="reasonClass(entry.reason)"
                >{{ entry.reason }}</span>
            </li>
            <li
                v-if="entries.length === 0"
                class="px-3 py-4 text-zinc-600"
            >
                No events yet.
            </li>
        </ol>
    </section>
</template>
