/*
 * The files the editor demo shows. They are the quick start: every call,
 * option and selector here is the real API.
 */
export const FILES: Record<string, string> = {
    'App.vue': `<script setup lang="ts">
import { DockVue, type DockReadyEvent } from '@karapax/vue';
import '@karapax/core/structure.css';
import './shell.css';
import Editor from './Editor.vue';
import Terminal from './Terminal.vue';
import { buildLayout } from './layout';

// Panels are your components, rendered inside your own
// component tree: provide/inject, Pinia and the router work.
const components = { editor: Editor, terminal: Terminal };

function onReady({ api }: DockReadyEvent) {
    api.batch(() => buildLayout(api), { reason: 'app:setup' });
}
</script>

<template>
    <DockVue
        class="shell"
        :components="components"
        @ready="onReady"
    />
</template>
`,
    'layout.ts': `import type { DockApi } from '@karapax/vue';

export function buildLayout(api: DockApi) {
    // Rails sit on the edges of the shell, outside the grid.
    api.addEdgeGroup('left', { id: 'sidebar', initialSize: 220 });
    api.addEdgeGroup('bottom', {
        id: 'drawer',
        autoHide: { reveal: 'overlay' },
    });

    api.addPanel({ id: 'app', title: 'App.vue', component: 'editor' });
    api.addPanel({
        id: 'term',
        title: 'Terminal',
        component: 'terminal',
        position: { referenceGroup: 'drawer', direction: 'within' },
    });

    api.getPanel('app')?.api.setPinned(true);
}

// Commands have ids, so a keymap is plain data.
export const keymap = {
    'Alt+ArrowLeft': 'dock.focusLeft',
    'Alt+Shift+ArrowRight': 'dock.moveRight',
    'Mod+Shift+ArrowDown': 'dock.resizeDown',
    'Mod+Z': 'dock.undo',
};

export function onKey(api: DockApi, chord: keyof typeof keymap) {
    return api.commands.execute(keymap[chord]);
}
`,
    'shell.css': `/* Karapax ships geometry only. Everything visible is yours:
   state arrives as data-* attributes, with zero specificity
   to fight and no !important. */

.kx-groupview {
    background: var(--panel);
}

.kx-tab[data-active] {
    color: white;
}

.kx-groupview[data-active] .kx-tab[data-active] {
    box-shadow: inset 0 2px var(--accent);
}

.kx-tab[data-pinned] .close {
    display: none;
}

.kx-sash:hover,
.kx-sash[data-dragging] {
    background: var(--accent);
}

.kx-drop-target-selection {
    background: color-mix(in oklab, var(--accent) 18%, transparent);
}
`,
};

export interface Token {
    readonly text: string;
    readonly kind: 'plain' | 'comment' | 'string' | 'keyword' | 'tag' | 'call' | 'number' | 'prop';
}

const KEYWORDS =
    'import|from|export|function|const|return|type|keyof|typeof|setup|lang';

const RULES: readonly [Token['kind'], string][] = [
    ['comment', String.raw`\/\/[^\n]*|\/\*[\s\S]*?\*\/`],
    ['string', String.raw`'[^'\n]*'|"[^"\n]*"`],
    ['tag', String.raw`<\/?[A-Za-z][\w-]*|\/?>`],
    ['keyword', String.raw`\b(?:${KEYWORDS})\b|@[\w-]+`],
    ['prop', String.raw`\.kx-[\w-]+|--[\w-]+|\[data-[\w-]+\]|data-\*`],
    ['call', String.raw`\b[A-Za-z_]\w*(?=\()`],
    ['number', String.raw`\b\d+\b`],
];

const PATTERN = new RegExp(RULES.map(([, source]) => `(${source})`).join('|'), 'g');

/** A small tokenizer: enough to colour the three sample files, no more. */
export function highlight(source: string): Token[][] {
    const tokens: Token[] = [];
    let last = 0;
    for (const match of source.matchAll(PATTERN)) {
        if (match.index > last) {
            tokens.push({ text: source.slice(last, match.index), kind: 'plain' });
        }
        const group = match.slice(1).findIndex((value) => value !== undefined);
        tokens.push({ text: match[0], kind: RULES[group]?.[0] ?? 'plain' });
        last = match.index + match[0].length;
    }
    tokens.push({ text: source.slice(last), kind: 'plain' });

    const lines: Token[][] = [[]];
    for (const token of tokens) {
        token.text.split('\n').forEach((text, index) => {
            if (index > 0) {
                lines.push([]);
            }
            if (text) {
                lines[lines.length - 1]!.push({ text, kind: token.kind });
            }
        });
    }
    if (lines[lines.length - 1]!.length === 0) {
        lines.pop();
    }
    return lines;
}
