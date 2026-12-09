import { defineAsyncComponent, type Component } from 'vue';

/**
 * The scenario switcher's registry. A scenario is one page that exercises a
 * feature; add an entry here and it appears in the sidebar and at
 * `#/<id>`.
 */
export interface Scenario {
    readonly id: string;
    readonly title: string;
    /** One line shown above the scenario. */
    readonly summary: string;
    readonly component: Component;
}

export const scenarios: readonly Scenario[] = [
    {
        id: 'strip-sides',
        title: 'Strip sides',
        summary:
            'Four groups with their tab strips on all four sides, a pinned tab and a tab group. Flip the theme in the top bar; change a group\'s strip from its panel.',
        component: defineAsyncComponent(() => import('./StripSides.vue')),
    },
];

export function findScenario(id: string | undefined): Scenario {
    return scenarios.find((s) => s.id === id) ?? scenarios[0];
}
