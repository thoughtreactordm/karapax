import { onBeforeUnmount, ref, watch } from 'vue';
import type { DockSpacing } from '@karapax/core';

/**
 * The playground's state lives in the URL hash (`#/<scenario>?spacing=…`),
 * so a scenario and theme can be bookmarked or opened by a smoke test.
 */
export interface Route {
    scenario: string | undefined;
    spacing: DockSpacing;
}

function parse(hash: string): Route {
    const [path = '', query = ''] = hash.replace(/^#\/?/, '').split('?');
    const spacing = new URLSearchParams(query).get('spacing');
    return {
        scenario: path || undefined,
        spacing: spacing === 'spaced' ? 'spaced' : 'flush',
    };
}

function format(route: Route): string {
    return `#/${route.scenario ?? ''}?spacing=${route.spacing}`;
}

export function useRoute() {
    const route = ref<Route>(parse(window.location.hash));

    const onHashChange = () => {
        route.value = parse(window.location.hash);
    };
    window.addEventListener('hashchange', onHashChange);
    onBeforeUnmount(() => window.removeEventListener('hashchange', onHashChange));

    watch(
        route,
        (value) => {
            const hash = format(value);
            if (window.location.hash !== hash) {
                history.replaceState(null, '', hash);
            }
        },
        { deep: true, immediate: true }
    );

    return route;
}
