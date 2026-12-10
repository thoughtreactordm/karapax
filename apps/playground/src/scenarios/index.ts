import { defineAsyncComponent, type Component } from 'vue';

/**
 * The scenario switcher's registry. A scenario is one page that exercises a
 * feature; add an entry here and it appears in the sidebar and at
 * `#/<id>`. Every scenario gets the bench tools (events, layout,
 * attributes) beside it.
 */
export interface Scenario {
    readonly id: string;
    /** Sidebar heading: one feature per scenario, or Kleron's own setups. */
    readonly section: 'Features' | 'Kleron';
    readonly title: string;
    /** The cards whose features the scenario exercises. */
    readonly cards: string;
    /** One line shown above the scenario. */
    readonly summary: string;
    readonly component: Component;
}

export const scenarios: readonly Scenario[] = [
    {
        section: 'Features',
        id: 'strip-sides',
        title: 'Strip sides',
        cards: 'W1-9, W1-10',
        summary:
            'Tab strips on all four sides, a pinned tab and a tab group. Flip the theme in the top bar; change a group\'s strip from its panel; watch data-* in Attributes.',
        component: defineAsyncComponent(() => import('./StripSides.vue')),
    },
    {
        section: 'Features',
        id: 'persistent-panels',
        title: 'Persistent panels',
        cards: 'W1-11, W1-13',
        summary:
            'renderer: \'always\' panels with mount and iframe-load counters. Switch tabs, move panels and restore: kept panels stay at 1.',
        component: defineAsyncComponent(() => import('./PersistentPanels.vue')),
    },
    {
        section: 'Features',
        id: 'transactions',
        title: 'Transactions',
        cards: 'W1-14',
        summary:
            'batch() with a host reason, nested and failing batches, clear() and fromJSON(). Compare the event log with and without a batch.',
        component: defineAsyncComponent(() => import('./BatchTransactions.vue')),
    },
    {
        section: 'Features',
        id: 'edge-rails',
        title: 'Edge rails',
        cards: 'W1-15, W1-16',
        summary:
            'Rails on all four sides: auto-hide with overlay or push reveal, collapse, and removeWhenEmpty when a rail\'s last panel closes.',
        component: defineAsyncComponent(() => import('./EdgeRails.vue')),
    },
    {
        section: 'Features',
        id: 'zones-locks',
        title: 'Zones and locks',
        cards: 'W1-17',
        summary:
            'A protected chat zone, per-group locks and a placement resolver. Drag panels to test the rules; added panels go through the resolver.',
        component: defineAsyncComponent(() => import('./ZonesLocks.vue')),
    },
    {
        section: 'Features',
        id: 'tab-groups-pins',
        title: 'Tab groups and pins',
        cards: 'W1-18',
        summary:
            'Pin, close others, tab groups and clear({ keepPinned }). Pinned tabs lead the strip and only reorder among themselves.',
        component: defineAsyncComponent(() => import('./TabGroupsPins.vue')),
    },
    {
        section: 'Features',
        id: 'undo-redo',
        title: 'Undo and redo',
        cards: 'W1-19',
        summary:
            'Gestures and host-labelled batches are undo steps; plain API calls are not, and undo leaves them in place. The live iframe keeps its load count at 1.',
        component: defineAsyncComponent(() => import('./UndoRedo.vue')),
    },
    {
        section: 'Features',
        id: 'keyboard-commands',
        title: 'Keyboard commands',
        cards: 'W1-20',
        summary:
            'Spatial focus, move, split and resize from the keyboard, rails included. The key bindings are this host\'s; the palette runs any command by id.',
        component: defineAsyncComponent(() => import('./KeyboardCommands.vue')),
    },
    {
        section: 'Features',
        id: 'occlusion',
        title: 'Occlusion',
        cards: 'W1-21',
        summary:
            'Interaction events, panel geometry and the iframe shield. A fake native view follows its panel by geometry events alone and hides during drags, sash resizes and under an overlay rail.',
        component: defineAsyncComponent(() => import('./OcclusionEvents.vue')),
    },
    {
        section: 'Features',
        id: 'drop-compass',
        title: 'Drop compass',
        cards: 'W1-22',
        summary:
            'dropOverlay: \'compass\': a five-way target over the hovered group and targets on the layout\'s outer edges. Locks and zone rules hide refused targets; Alt+Shift+M moves a tab by keyboard.',
        component: defineAsyncComponent(() => import('./DropCompass.vue')),
    },
    {
        section: 'Kleron',
        id: 'four-rails',
        title: 'Four rails',
        cards: 'W1-24',
        summary:
            'Auto-hide rails on every side, each removed when its last panel closes (removeWhenEmpty). Grid sashes run right up to the rail strips.',
        component: defineAsyncComponent(() => import('./kleron/FourRails.vue')),
    },
    {
        section: 'Kleron',
        id: 'persistent-iframes',
        title: 'Persistent iframes',
        cards: 'W1-24',
        summary:
            'renderer: \'always\' iframe and widget panels through tab switches, moves, a toJSON/fromJSON round trip and undo. Load and mount counters stay at 1.',
        component: defineAsyncComponent(() => import('./kleron/PersistentIframes.vue')),
    },
    {
        section: 'Kleron',
        id: 'multi-space',
        title: 'Spaces (freeze/thaw)',
        cards: 'W1-24',
        summary:
            'Three warm DockVue instances, one in front. The others are suspended: a shared reactive tick moves on, but their render counts freeze until they return.',
        component: defineAsyncComponent(() => import('./kleron/MultiSpace.vue')),
    },
    {
        section: 'Kleron',
        id: 'mode-flips',
        title: 'Mode flips',
        cards: 'W1-24',
        summary:
            'Saved focus, review and full layouts swapped by one fromJSON in a batch labelled with the mode. The probe confirms no event arrives mid-build or sees a half-built layout.',
        component: defineAsyncComponent(() => import('./kleron/ModeFlips.vue')),
    },
    {
        section: 'Kleron',
        id: 'mime-dnd',
        title: 'Custom MIME drag',
        cards: 'W1-24',
        summary:
            'Drag library items into the layout on a host MIME type, and tabs out onto the shelf on another; shelved panels drag back in.',
        component: defineAsyncComponent(() => import('./kleron/MimeDnd.vue')),
    },
    {
        section: 'Kleron',
        id: 'keymap',
        title: 'Sample keymap',
        cards: 'W1-24',
        summary:
            'A keymap as data: chords mapped to command ids, run through api.commands.execute, covering spatial focus, move, resize, split, rails and undo/redo.',
        component: defineAsyncComponent(() => import('./kleron/SampleKeymap.vue')),
    },
];

export const sections = ['Features', 'Kleron'] as const;

export function findScenario(id: string | undefined): Scenario {
    return scenarios.find((s) => s.id === id) ?? scenarios[0];
}
