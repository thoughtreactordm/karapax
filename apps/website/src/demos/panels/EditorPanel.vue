<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import type { IDockPanelProps } from '@karapax/vue';
import { FILES, highlight } from './code';

type View = 'explorer' | 'changes' | 'code' | 'events' | 'terminal' | 'problems';

const props = defineProps<{ params: IDockPanelProps<{ view: View; file?: string }> }>();

const view = props.params.params.view;
const dock = props.params.containerApi;

/* ---- code ---- */
const lines = computed(() => highlight(FILES[props.params.params.file ?? ''] ?? '// An empty file.\n'));

/* ---- explorer ---- */
const tree = [
    { name: 'src', depth: 0, folder: true },
    { name: 'App.vue', depth: 1 },
    { name: 'layout.ts', depth: 1 },
    { name: 'shell.css', depth: 1 },
    { name: 'Editor.vue', depth: 1, plain: true },
    { name: 'Terminal.vue', depth: 1, plain: true },
    { name: 'package.json', depth: 0, plain: true },
];

function open(file: string): void {
    const id = `file:${file}`;
    const existing = dock.getPanel(id);
    if (existing) {
        existing.api.setActive();
        return;
    }
    // Next to another open file, or in the first grid group. Never in the
    // rail this click came from.
    const sibling = dock.panels.find((p) => p.id.startsWith('file:'));
    const group = sibling?.group ?? dock.groups.find((g) => g.api.location.type === 'grid');
    dock.batch(
        () =>
            dock.addPanel({
                id,
                title: file,
                component: 'editor',
                params: { view: 'code', file },
                position: group ? { referenceGroup: group.id, direction: 'within' } : undefined,
            }),
        { reason: 'user' }
    );
}

/* ---- layout events ---- */
interface Row {
    readonly seq: number;
    readonly kind: string;
    readonly reason: string;
}
const rows = ref<Row[]>([]);
let seq = 0;
const sub =
    view === 'events'
        ? dock.onDidMutateLayout((event) => {
              rows.value = [{ seq: ++seq, kind: event.kind, reason: event.reason }, ...rows.value].slice(0, 40);
          })
        : undefined;
onBeforeUnmount(() => sub?.dispose());
</script>

<template>
    <!-- Code -->
    <div
        v-if="view === 'code'"
        class="ed-code"
    >
        <div
            v-for="(line, index) in lines"
            :key="index"
            class="ed-line"
        >
            <span class="ed-gutter">{{ index + 1 }}</span>
            <span class="ed-text"><span
                v-for="(token, t) in line"
                :key="t"
                :class="`tk-${token.kind}`"
            >{{ token.text }}</span></span>
        </div>
    </div>

    <!-- Explorer -->
    <div
        v-else-if="view === 'explorer'"
        class="ed-list"
    >
        <template
            v-for="item in tree"
            :key="item.name"
        >
            <button
                v-if="!item.folder && !item.plain"
                type="button"
                class="ed-file"
                :style="{ paddingLeft: `${0.75 + item.depth * 0.9}rem` }"
                @click="open(item.name)"
            >
                {{ item.name }}
            </button>
            <p
                v-else
                class="ed-file ed-file-quiet"
                :style="{ paddingLeft: `${0.75 + item.depth * 0.9}rem` }"
            >
                {{ item.folder ? `▾ ${item.name}` : item.name }}
            </p>
        </template>
    </div>

    <!-- Changes -->
    <div
        v-else-if="view === 'changes'"
        class="ed-list"
    >
        <p class="ed-file">
            <span class="tk-string">M</span> src/layout.ts
        </p>
        <p class="ed-file">
            <span class="tk-string">M</span> src/shell.css
        </p>
        <p class="ed-file">
            <span class="tk-call">A</span> src/Terminal.vue
        </p>
    </div>

    <!-- Layout events -->
    <div
        v-else-if="view === 'events'"
        class="ed-events"
    >
        <p
            v-if="rows.length === 0"
            class="ed-empty"
        >
            Nothing has changed yet. Drag a tab into another group, or close one, and each layout change
            lands here with the reason it happened.
        </p>
        <table v-else>
            <thead>
                <tr>
                    <th>#</th>
                    <th>Change</th>
                    <th>Reason</th>
                </tr>
            </thead>
            <tbody>
                <tr
                    v-for="row in rows"
                    :key="row.seq"
                >
                    <td>{{ row.seq }}</td>
                    <td>{{ row.kind }}</td>
                    <td><span class="tk-string">{{ row.reason }}</span></td>
                </tr>
            </tbody>
        </table>
    </div>

    <!-- Terminal -->
    <div
        v-else-if="view === 'terminal'"
        class="ed-term"
    >
        <p><span class="tk-call">~/shell</span> <span class="tk-keyword">$</span> pnpm dev</p>
        <p class="ed-dim">
            VITE ready in 212 ms
        </p>
        <p>  Local: <span class="tk-string">http://localhost:5173/</span></p>
        <p class="ed-dim">
            hmr update /src/shell.css
        </p>
        <p><span class="tk-call">~/shell</span> <span class="tk-keyword">$</span> <span class="ed-caret" /></p>
    </div>

    <!-- Problems -->
    <div
        v-else
        class="ed-term"
    >
        <p class="ed-dim">
            No problems in the workspace.
        </p>
    </div>
</template>
