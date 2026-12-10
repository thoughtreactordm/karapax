<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import type { DockApi, DockReadyEvent } from '@karapax/core';
import { useBench } from '../../bench/bench';
import { useResettable } from '../../composables';
import PlaygroundDock from '../../dock/PlaygroundDock.vue';
import ScenarioToolbar from '../../shell/ScenarioToolbar.vue';
import ToolButton from '../../shell/ToolButton.vue';

/**
 * A keymap as Kleron stores one: plain data mapping a chord to a command
 * id, run through api.commands.execute. Karapax ships the commands; the
 * chords are entirely the host's. The table lights up the binding that ran
 * last and whether the command did anything.
 */
interface Binding {
    readonly chord: string;
    readonly command: string;
}

const DIRS = [
    ['ArrowLeft', 'Left'],
    ['ArrowRight', 'Right'],
    ['ArrowUp', 'Up'],
    ['ArrowDown', 'Down'],
] as const;

const KEYMAP: readonly Binding[] = [
    // Not Ctrl+Alt+Arrow: Linux desktops take that for workspaces.
    ...DIRS.map(([key, dir]) => ({ chord: `Alt+${key}`, command: `dock.focus${dir}` })),
    ...DIRS.map(([key, dir]) => ({ chord: `Alt+Shift+${key}`, command: `dock.move${dir}` })),
    ...DIRS.map(([key, dir]) => ({ chord: `Ctrl+Shift+${key}`, command: `dock.resize${dir}` })),
    { chord: 'Ctrl+\\', command: 'dock.splitRight' },
    { chord: 'Ctrl+Shift+\\', command: 'dock.splitDown' },
    { chord: 'Alt+PageUp', command: 'dock.previousTab' },
    { chord: 'Alt+PageDown', command: 'dock.nextTab' },
    { chord: 'Ctrl+Alt+M', command: 'dock.toggleMaximize' },
    { chord: 'Ctrl+B', command: 'dock.toggleEdgeLeft' },
    { chord: 'Ctrl+J', command: 'dock.toggleEdgeBottom' },
    { chord: 'Ctrl+Z', command: 'dock.undo' },
    { chord: 'Ctrl+Shift+Z', command: 'dock.redo' },
];

const bench = useBench();
const { key, reset } = useResettable();
const titles = shallowRef(new Map<string, string>());
const last = ref<{ chord: string; done: boolean; seq: number }>();
let seq = 0;

/** `Ctrl+Alt+Shift+<key>`, with letters upper-cased and keys by layout-free code. */
function chordOf(event: KeyboardEvent): string {
    const parts: string[] = [];
    if (event.ctrlKey || event.metaKey) {
        parts.push('Ctrl');
    }
    if (event.altKey) {
        parts.push('Alt');
    }
    if (event.shiftKey) {
        parts.push('Shift');
    }
    let name = event.key;
    if (/^Key[A-Z]$/.test(event.code)) {
        name = event.code.slice(3);
    } else if (event.code === 'Backslash') {
        name = '\\';
    }
    parts.push(name);
    return parts.join('+');
}

const byChord = new Map(KEYMAP.map((b) => [b.chord, b]));

function onKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select')) {
        return;
    }
    const binding = byChord.get(chordOf(event));
    const api = bench.api.value;
    if (!binding || !api) {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    last.value = { chord: binding.chord, done: api.commands.execute(binding.command), seq: ++seq };
}

onMounted(() => window.addEventListener('keydown', onKeydown, true));
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown, true));

function onReady({ api }: DockReadyEvent): void {
    last.value = undefined;
    titles.value = new Map(api.commands.list().map((c) => [c.id, c.title]));
    build(api);
}

function build(api: DockApi): void {
    api.batch(
        () => {
            api.addPanel({
                id: 'editor',
                title: 'Editor',
                component: 'card',
                params: { note: 'Click a panel, then use the keymap in the toolbar table. Every chord runs a command by id; undo and redo are commands too.' },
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
            api.addEdgeGroup('left', { id: 'rail-left', initialSize: 220, autoHide: true });
            api.addPanel({
                id: 'files',
                title: 'Files',
                component: 'card',
                position: { referenceGroup: 'rail-left', direction: 'within' },
            });
            api.addEdgeGroup('bottom', { id: 'rail-bottom', initialSize: 160, collapsed: true });
            api.addPanel({
                id: 'output',
                title: 'Output',
                component: 'card',
                position: { referenceGroup: 'rail-bottom', direction: 'within' },
            });
            api.getPanel('editor')?.api.setActive();
        },
        { reason: 'host:setup' }
    );
    api.history.clear();
}

const rows = computed(() =>
    KEYMAP.map((b) => ({
        ...b,
        title: titles.value.get(b.command) ?? '(unknown command)',
        lit: last.value?.chord === b.chord,
    }))
);
</script>

<template>
    <ScenarioToolbar>
        <table
            class="font-mono text-[0.7rem]"
            data-testid="keymap"
        >
            <tbody class="grid grid-flow-col grid-rows-6 gap-x-6">
                <tr
                    v-for="row in rows"
                    :key="row.chord"
                    class="rounded"
                    :class="row.lit ? (last?.done ? 'bg-teal-500/20' : 'bg-amber-500/20') : ''"
                    :data-testid="`binding-${row.command}`"
                    :data-lit="row.lit ? '' : undefined"
                >
                    <td class="pr-2 text-zinc-200">
                        {{ row.chord }}
                    </td>
                    <td
                        class="text-zinc-500"
                        :title="row.title"
                    >
                        {{ row.command }}
                    </td>
                </tr>
            </tbody>
        </table>
        <span
            class="font-mono text-zinc-400"
            data-testid="result"
        >
            <template v-if="last">{{ last.chord }} → {{ last.done ? 'done' : 'nothing to do' }} (#{{ last.seq }})</template>
            <template v-else>no key yet</template>
        </span>
        <ToolButton @click="reset">
            Reset
        </ToolButton>
    </ScenarioToolbar>
    <PlaygroundDock
        :key="key"
        @ready="onReady"
    />
</template>
