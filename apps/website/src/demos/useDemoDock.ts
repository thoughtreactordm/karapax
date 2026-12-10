import { onBeforeUnmount, ref, shallowRef } from 'vue';
import type { DockApi, DockReadyEvent } from '@karapax/vue';

type Disposable = { dispose(): void };

export interface KeyBinding {
    /** Normalised chord, e.g. `Alt+ArrowLeft` or `Mod+Z`. */
    readonly chord: string;
    /** A command id from `api.commands.list()`. */
    readonly command: string;
}

const ARROWS = ['Left', 'Right', 'Up', 'Down'] as const;

/** The site's keymap. Karapax ships commands, not bindings: these are ours. */
export const KEYMAP: readonly KeyBinding[] = [
    ...ARROWS.map((d) => ({ chord: `Alt+Arrow${d}`, command: `dock.focus${d}` })),
    ...ARROWS.map((d) => ({ chord: `Alt+Shift+Arrow${d}`, command: `dock.move${d}` })),
    ...ARROWS.map((d) => ({ chord: `Mod+Shift+Arrow${d}`, command: `dock.resize${d}` })),
    { chord: 'Mod+\\', command: 'dock.splitRight' },
    { chord: 'Alt+PageUp', command: 'dock.previousTab' },
    { chord: 'Alt+PageDown', command: 'dock.nextTab' },
    { chord: 'Mod+Z', command: 'dock.undo' },
    { chord: 'Mod+Shift+Z', command: 'dock.redo' },
];

function chordOf(event: KeyboardEvent): string {
    const parts: string[] = [];
    if (event.ctrlKey || event.metaKey) {
        parts.push('Mod');
    }
    if (event.altKey) {
        parts.push('Alt');
    }
    if (event.shiftKey) {
        parts.push('Shift');
    }
    parts.push(event.key.length === 1 ? event.key.toUpperCase() : event.key);
    return parts.join('+');
}

/**
 * One live dock on the page: builds it on ready, mirrors the undo history
 * into refs, runs the site keymap while focus is inside the dock, and can
 * rebuild the starting layout.
 */
export function useDemoDock(build: (api: DockApi) => void) {
    const api = shallowRef<DockApi>();
    const canUndo = ref(false);
    const canRedo = ref(false);
    /** Title of the last command run from the keyboard, for the hint line. */
    const lastCommand = ref<string>();
    const subs: Disposable[] = [];
    let titles = new Map<string, string>();

    function onReady(event: DockReadyEvent): void {
        const dock = event.api;
        api.value = dock;
        titles = new Map(dock.commands.list().map((c) => [c.id, c.title]));
        dock.batch(() => build(dock), { reason: 'site:setup' });
        dock.history.clear();
        subs.push(
            dock.history.onDidChange((e) => {
                canUndo.value = e.canUndo;
                canRedo.value = e.canRedo;
            })
        );
    }

    /** Back to the starting layout, as one labelled (and undoable) step. */
    function reset(): void {
        const dock = api.value;
        if (!dock) {
            return;
        }
        dock.batch(
            () => {
                dock.clear();
                build(dock);
            },
            { reason: 'site:reset' }
        );
    }

    /** Run a command by id. Returns whether it did anything. */
    function run(command: string): boolean {
        const done = api.value?.commands.execute(command) ?? false;
        if (done) {
            lastCommand.value = titles.get(command) ?? command;
        }
        return done;
    }

    /** Bind with `@keydown.capture` on an element that wraps the dock. */
    function onKeydown(event: KeyboardEvent): void {
        const target = event.target;
        if (target instanceof HTMLElement && target.closest('input, textarea, select')) {
            return;
        }
        const binding = KEYMAP.find((b) => b.chord === chordOf(event));
        if (binding && run(binding.command)) {
            event.preventDefault();
            event.stopPropagation();
        }
    }

    onBeforeUnmount(() => subs.forEach((s) => s.dispose()));

    return { api, canUndo, canRedo, lastCommand, onReady, onKeydown, reset, run };
}
