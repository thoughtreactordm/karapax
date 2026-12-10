import { defineAsyncComponent, type Component } from 'vue';

/**
 * The scenario switcher's registry. A scenario is one page that exercises a
 * feature; add an entry here and it appears in the sidebar and at
 * `#/<id>`. Every scenario gets the bench tools (events, layout,
 * attributes) beside it.
 */
export interface Scenario {
    readonly id: string;
    readonly title: string;
    /** The cards whose features the scenario exercises. */
    readonly cards: string;
    /** One line shown above the scenario. */
    readonly summary: string;
    readonly component: Component;
}

export const scenarios: readonly Scenario[] = [
    {
        id: 'strip-sides',
        title: 'Strip sides',
        cards: 'W1-9, W1-10',
        summary:
            'Tab strips on all four sides, a pinned tab and a tab group. Flip the theme in the top bar; change a group\'s strip from its panel; watch data-* in Attributes.',
        component: defineAsyncComponent(() => import('./StripSides.vue')),
    },
    {
        id: 'persistent-panels',
        title: 'Persistent panels',
        cards: 'W1-11, W1-13',
        summary:
            'renderer: \'always\' panels with mount and iframe-load counters. Switch tabs, move panels and restore: kept panels stay at 1.',
        component: defineAsyncComponent(() => import('./PersistentPanels.vue')),
    },
    {
        id: 'transactions',
        title: 'Transactions',
        cards: 'W1-14',
        summary:
            'batch() with a host reason, nested and failing batches, clear() and fromJSON(). Compare the event log with and without a batch.',
        component: defineAsyncComponent(() => import('./BatchTransactions.vue')),
    },
    {
        id: 'edge-rails',
        title: 'Edge rails',
        cards: 'W1-15, W1-16',
        summary:
            'Rails on all four sides: auto-hide with overlay or push reveal, collapse, and removeWhenEmpty when a rail\'s last panel closes.',
        component: defineAsyncComponent(() => import('./EdgeRails.vue')),
    },
    {
        id: 'zones-locks',
        title: 'Zones and locks',
        cards: 'W1-17',
        summary:
            'A protected chat zone, per-group locks and a placement resolver. Drag panels to test the rules; added panels go through the resolver.',
        component: defineAsyncComponent(() => import('./ZonesLocks.vue')),
    },
    {
        id: 'tab-groups-pins',
        title: 'Tab groups and pins',
        cards: 'W1-18',
        summary:
            'Pin, close others, tab groups and clear({ keepPinned }). Pinned tabs lead the strip and only reorder among themselves.',
        component: defineAsyncComponent(() => import('./TabGroupsPins.vue')),
    },
    {
        id: 'undo-redo',
        title: 'Undo and redo',
        cards: 'W1-19',
        summary:
            'Gestures and host-labelled batches are undo steps; plain API calls are not, and undo leaves them in place. The live iframe keeps its load count at 1.',
        component: defineAsyncComponent(() => import('./UndoRedo.vue')),
    },
    {
        id: 'keyboard-commands',
        title: 'Keyboard commands',
        cards: 'W1-20',
        summary:
            'Spatial focus, move, split and resize from the keyboard, rails included. The key bindings are this host\'s; the palette runs any command by id.',
        component: defineAsyncComponent(() => import('./KeyboardCommands.vue')),
    },
    {
        id: 'occlusion',
        title: 'Occlusion',
        cards: 'W1-21',
        summary:
            'Interaction events, panel geometry and the iframe shield. A fake native view follows its panel by geometry events alone and hides during drags, sash resizes and under an overlay rail.',
        component: defineAsyncComponent(() => import('./OcclusionEvents.vue')),
    },
    {
        id: 'drop-compass',
        title: 'Drop compass',
        cards: 'W1-22',
        summary:
            'dropOverlay: \'compass\': a five-way target over the hovered group and targets on the layout\'s outer edges. Locks and zone rules hide refused targets; Alt+Shift+M moves a tab by keyboard.',
        component: defineAsyncComponent(() => import('./DropCompass.vue')),
    },
];

export function findScenario(id: string | undefined): Scenario {
    return scenarios.find((s) => s.id === id) ?? scenarios[0];
}
