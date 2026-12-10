<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type {
    CommandDirection,
    DockApi,
    DockReadyEvent,
    MaximizedNavigation,
    SplitRequestEvent,
    SplitRequestResult,
} from '@karapax/core';
import { useBench } from '../bench/bench';
import { useResettable } from '../composables';
import PlaygroundDock from '../dock/PlaygroundDock.vue';
import ScenarioToolbar from '../shell/ScenarioToolbar.vue';
import ToolButton from '../shell/ToolButton.vue';
import ToolGroup from '../shell/ToolGroup.vue';

/**
 * W1-20: keyboard-first commands. Karapax ships commands, not key bindings,
 * so the bindings below are this host's. The palette runs any registered
 * command by id from api.commands.list().
 */
const KEYMAP = [
    ['Alt+Arrow', 'focus the group that way (rails included)'],
    ['Alt+Shift+Arrow', 'move the active tab that way'],
    ['Ctrl+Alt+Arrow', 'move the active group\'s edge that way'],
    ['Alt+S / Alt+Shift+S', 'split right / down'],
    ['Alt+[ / Alt+]', 'previous / next tab'],
    ['F6 / Shift+F6', 'next / previous group'],
    ['Alt+M', 'maximize or restore'],
    ['Alt+1 / Alt+2', 'toggle the left / right rail'],
    ['Ctrl+Z / Ctrl+Y', 'undo / redo'],
] as const;

const bench = useBench();
const { key, reset } = useResettable();
const maximizedNavigation = ref<MaximizedNavigation>('switch');
const splitFill = ref<'hook' | 'fallback'>('hook');
const selected = ref('dock.focusRight');
const note = ref<string>();
const commands = ref<{ id: string; title: string }[]>([]);
let counter = 0;

const keymapNote = KEYMAP.map(([keys, what]) => `${keys}: ${what}`).join('. ');

function build(api: DockApi): void {
    api.batch(() => {
        api.addPanel({
            id: 'editor',
            title: 'Editor',
            component: 'card',
            params: { note: keymapNote },
        });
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
            id: 'output',
            title: 'Output',
            component: 'card',
            position: { referencePanel: 'terminal', direction: 'within' },
        });
        api.addEdgeGroup('left', {
            id: 'left-rail',
            initialSize: 220,
            autoHide: true,
        });
        api.addPanel({
            id: 'files',
            title: 'Files',
            component: 'card',
            position: { referenceGroup: 'left-rail', direction: 'within' },
        });
        api.addEdgeGroup('right', {
            id: 'right-rail',
            initialSize: 220,
            collapsed: true,
        });
        api.addPanel({
            id: 'outline',
            title: 'Outline',
            component: 'card',
            position: { referenceGroup: 'right-rail', direction: 'within' },
        });
    });
    api.getPanel('editor')?.api.setActive();
}

function onReady({ api }: DockReadyEvent): void {
    counter = 0;
    note.value = undefined;
    build(api);
    commands.value = api.commands.list();
}

/** The host decides what a bare split puts in the new group. */
function onSplitRequest({ activePanel }: SplitRequestEvent): SplitRequestResult {
    if (splitFill.value === 'fallback') {
        return undefined;
    }
    const id = `scratch-${++counter}`;
    return {
        id,
        title: id,
        component: 'card',
        params: { note: `Spawned by onSplitRequest beside ${activePanel?.title ?? 'an empty group'}.` },
    };
}

const api = computed(() => bench.api.value);

function run(label: string, fn: (api: DockApi) => boolean): boolean {
    const current = api.value;
    if (!current) {
        return false;
    }
    const done = fn(current);
    note.value = `${label}: ${done ? 'done' : 'nothing to do'}`;
    return done;
}

const runSelected = () => run(selected.value, (a) => a.commands.execute(selected.value));

const ARROWS: Record<string, CommandDirection> = {
    ArrowLeft: 'left',
    ArrowRight: 'right',
    ArrowUp: 'up',
    ArrowDown: 'down',
};

function onKeydown(event: KeyboardEvent): void {
    const direction = ARROWS[event.key];
    let handled = true;
    if (direction && event.altKey && event.ctrlKey) {
        run(`resize ${direction}`, (a) => a.commands.resize(direction));
    } else if (direction && event.altKey && event.shiftKey) {
        run(`move ${direction}`, (a) => a.commands.move(direction));
    } else if (direction && event.altKey) {
        run(`focus ${direction}`, (a) => a.commands.focus(direction));
    } else if (event.altKey && event.code === 'KeyS') {
        const dir = event.shiftKey ? 'down' : 'right';
        run(`split ${dir}`, (a) => a.commands.split(dir));
    } else if (event.altKey && event.code === 'BracketLeft') {
        run('previous tab', (a) => a.commands.cycleTab(-1));
    } else if (event.altKey && event.code === 'BracketRight') {
        run('next tab', (a) => a.commands.cycleTab(1));
    } else if (event.key === 'F6') {
        run(event.shiftKey ? 'previous group' : 'next group', (a) =>
            a.commands.cycleGroup(event.shiftKey ? -1 : 1)
        );
    } else if (event.altKey && event.code === 'KeyM') {
        run('toggle maximize', (a) => a.commands.toggleMaximize());
    } else if (event.altKey && (event.code === 'Digit1' || event.code === 'Digit2')) {
        const side = event.code === 'Digit1' ? 'left' : 'right';
        run(`toggle ${side} rail`, (a) => a.commands.toggleEdge(side));
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !event.shiftKey) {
        run('undo', (a) => a.commands.undo());
    } else if (
        (event.ctrlKey || event.metaKey) &&
        (event.key.toLowerCase() === 'y' || (event.key.toLowerCase() === 'z' && event.shiftKey))
    ) {
        run('redo', (a) => a.commands.redo());
    } else {
        handled = false;
    }
    if (handled) {
        event.preventDefault();
    }
}

onMounted(() => window.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));
</script>

<template>
    <ScenarioToolbar>
        <ToolGroup label="When maximized">
            <ToolButton
                v-for="mode in (['switch', 'none', 'exit'] as const)"
                :key="mode"
                :data-testid="`maximized-${mode}`"
                :on="maximizedNavigation === mode"
                @click="maximizedNavigation = mode"
            >
                {{ mode }}
            </ToolButton>
        </ToolGroup>
        <ToolGroup label="Bare split">
            <ToolButton
                :on="splitFill === 'hook'"
                @click="splitFill = 'hook'"
            >
                Hook spawns
            </ToolButton>
            <ToolButton
                data-testid="split-fallback"
                :on="splitFill === 'fallback'"
                @click="splitFill = 'fallback'"
            >
                Fallback
            </ToolButton>
        </ToolGroup>
        <ToolGroup label="Palette">
            <select
                v-model="selected"
                data-testid="palette"
                class="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5"
            >
                <option
                    v-for="command in commands"
                    :key="command.id"
                    :value="command.id"
                >
                    {{ command.title }} ({{ command.id }})
                </option>
            </select>
            <ToolButton
                data-testid="palette-run"
                @click="runSelected"
            >
                Run
            </ToolButton>
        </ToolGroup>
        <ToolButton @click="reset">
            Reset
        </ToolButton>
        <span
            v-if="note"
            data-testid="result"
            class="text-zinc-400"
        >{{ note }}</span>
    </ScenarioToolbar>
    <PlaygroundDock
        :key="key"
        :maximized-navigation="maximizedNavigation"
        :on-split-request="onSplitRequest"
        @ready="onReady"
    />
</template>
