<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import { positionToDirection, type AddPanelOptions, type DockApi, type DockReadyEvent } from '@karapax/core';
import { useResettable } from '../../composables';
import PlaygroundDock from '../../dock/PlaygroundDock.vue';
import ScenarioToolbar from '../../shell/ScenarioToolbar.vue';
import ToolButton from '../../shell/ToolButton.vue';

/**
 * Kleron's drags across the layout's border, both ways, on the host's own
 * MIME types:
 * - In: items from the list on the left carry ITEM_MIME. The dock accepts
 *   them in onUnhandledDragOver and onDidDrop adds a panel where they land
 *   (into a group, beside it, or on the layout's outer edge).
 * - Out: onWillDragPanel writes PANEL_MIME onto a tab drag. The shelf on
 *   the right accepts that type; a panel dropped there leaves the layout
 *   and waits on the shelf, from where it can be dragged back in.
 */
const ITEM_MIME = 'application/x-karapax-item';
const PANEL_MIME = 'application/x-karapax-panel';

interface Item {
    readonly id: string;
    readonly title: string;
}

const LIBRARY: readonly Item[] = [
    { id: 'readme', title: 'README.md' },
    { id: 'issue-42', title: 'Issue #42' },
    { id: 'ci-run', title: 'CI run 1187' },
    { id: 'design', title: 'Design doc' },
];

const { key, reset } = useResettable();
const shelf = ref<Item[]>([]);
const note = ref<string>();
const shelfHot = ref(false);
let api: DockApi | undefined;
let added = 0;
let subs: { dispose(): void }[] = [];
onBeforeUnmount(() => subs.forEach((s) => s.dispose()));

function hasType(event: DragEvent, type: string): boolean {
    return event.dataTransfer?.types.includes(type) ?? false;
}

function onReady({ api: dock }: DockReadyEvent): void {
    api = dock;
    added = 0;
    shelf.value = [];
    note.value = undefined;
    subs.forEach((s) => s.dispose());

    dock.batch(
        () => {
            dock.addPanel({
                id: 'editor',
                title: 'Editor',
                component: 'card',
                params: {
                    note: `Drag an item from the list into the layout: onto a tab strip or a panel's centre to stack it, a panel's side to split, or the layout's outer edge. Drag a tab onto the shelf to take it out; drag it back from the shelf. In: ${ITEM_MIME}. Out: ${PANEL_MIME}.`,
                },
            });
            dock.addPanel({
                id: 'preview',
                title: 'Preview',
                component: 'card',
                position: { referencePanel: 'editor', direction: 'right' },
            });
            dock.addPanel({
                id: 'log',
                title: 'Log',
                component: 'card',
                position: { referencePanel: 'preview', direction: 'within' },
            });
        },
        { reason: 'host:setup' }
    );

    subs = [
        dock.onUnhandledDragOver((event) => {
            const native = event.nativeEvent;
            if (native instanceof DragEvent && hasType(native, ITEM_MIME)) {
                event.accept();
            }
        }),
        dock.onDidDrop((event) => {
            const native = event.nativeEvent;
            const raw = native instanceof DragEvent ? native.dataTransfer?.getData(ITEM_MIME) : undefined;
            if (!raw) {
                return;
            }
            const item = JSON.parse(raw) as Item;
            const group = event.group;
            let position: AddPanelOptions['position'];
            if (group) {
                position = { referenceGroup: group.id, direction: positionToDirection(event.position) };
            } else if (event.position !== 'center') {
                position = { direction: positionToDirection(event.position) as 'left' | 'right' | 'above' | 'below' };
            }
            addItem(dock, item, position, `host:drop-${event.position}`);
            note.value = `Dropped ${item.title}: ${event.position} of ${group?.id ?? 'the layout'}`;
        }),
        // A tab drag starts: tell the outside world which panel it is.
        dock.onWillDragPanel((event) => {
            const native = event.nativeEvent;
            if (native instanceof DragEvent) {
                const item: Item = { id: event.panel.id, title: event.panel.title ?? event.panel.id };
                native.dataTransfer?.setData(PANEL_MIME, JSON.stringify(item));
            }
        }),
    ];
}

function addItem(dock: DockApi, item: Item, position: AddPanelOptions['position'], reason: string): void {
    // A panel that came off the shelf keeps its id; library items get a new one.
    const id = dock.getPanel(item.id) ? `${item.id}-${++added}` : item.id;
    dock.batch(
        () =>
            dock.addPanel({
                id,
                title: item.title,
                component: 'card',
                position,
                params: { note: `Dropped from outside with ${ITEM_MIME}.` },
            }),
        { reason }
    );
    shelf.value = shelf.value.filter((s) => s.id !== item.id);
}

function onItemDragStart(event: DragEvent, item: Item): void {
    event.dataTransfer?.setData(ITEM_MIME, JSON.stringify(item));
    if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'copyMove';
    }
}

function onShelfDragOver(event: DragEvent): void {
    if (hasType(event, PANEL_MIME)) {
        event.preventDefault();
        shelfHot.value = true;
        if (event.dataTransfer) {
            event.dataTransfer.dropEffect = 'move';
        }
    }
}

function onShelfDrop(event: DragEvent): void {
    shelfHot.value = false;
    const raw = event.dataTransfer?.getData(PANEL_MIME);
    if (!raw) {
        return;
    }
    event.preventDefault();
    const item = JSON.parse(raw) as Item;
    shelf.value = [...shelf.value.filter((s) => s.id !== item.id), item];
    note.value = `${item.title} moved to the shelf`;
    // Close it once the tab's own drag has ended, not under its feet.
    const close = () => {
        window.removeEventListener('dragend', close, true);
        setTimeout(() => {
            const dock = api;
            const panel = dock?.getPanel(item.id);
            if (dock && panel) {
                dock.batch(() => panel.api.close(), { reason: 'host:drag-out' });
            }
        });
    };
    window.addEventListener('dragend', close, true);
    // Some drags end without a dragend reaching the window.
    setTimeout(close, 500);
}
</script>

<template>
    <ScenarioToolbar>
        <span class="text-zinc-500">
            In: <code class="text-teal-300">{{ ITEM_MIME }}</code> · Out: <code class="text-amber-300">{{ PANEL_MIME }}</code>
        </span>
        <span
            v-if="note"
            class="font-mono text-zinc-400"
            data-testid="result"
        >{{ note }}</span>
        <ToolButton @click="reset">
            Reset
        </ToolButton>
    </ScenarioToolbar>
    <div class="flex min-h-0 flex-1">
        <aside
            class="flex w-44 flex-col gap-1.5 border-r border-zinc-800 p-2 text-xs"
            data-testid="item-list"
        >
            <p class="tracking-wide text-zinc-500 uppercase">
                Library
            </p>
            <div
                v-for="item in LIBRARY"
                :key="item.id"
                class="cursor-grab rounded border border-dashed border-teal-500/50 px-2 py-1 text-teal-200 select-none"
                draggable="true"
                :data-testid="`item-${item.id}`"
                @dragstart="onItemDragStart($event, item)"
            >
                {{ item.title }}
            </div>
        </aside>
        <PlaygroundDock
            :key="key"
            @ready="onReady"
        />
        <aside
            class="flex w-44 flex-col gap-1.5 border-l p-2 text-xs transition-colors"
            :class="shelfHot ? 'border-amber-400 bg-amber-400/10' : 'border-zinc-800'"
            data-testid="shelf"
            @dragover="onShelfDragOver"
            @dragleave="shelfHot = false"
            @drop="onShelfDrop"
        >
            <p class="tracking-wide text-zinc-500 uppercase">
                Shelf
            </p>
            <p
                v-if="shelf.length === 0"
                class="text-zinc-600"
            >
                Drop a tab here.
            </p>
            <div
                v-for="item in shelf"
                :key="item.id"
                class="cursor-grab rounded border border-amber-500/50 px-2 py-1 text-amber-200 select-none"
                draggable="true"
                :data-testid="`shelf-${item.id}`"
                @dragstart="onItemDragStart($event, item)"
            >
                {{ item.title }}
            </div>
        </aside>
    </div>
</template>
