<script setup lang="ts">
import type { VueMountEntry } from './utils';

/**
 * Renders every registered component into its target element via `<Teleport>`.
 *
 * Hosts (`DockVue.vue`, `SplitviewVue.vue`, ...) render this component as a child
 * so each teleported panel stays a true descendant in the Vue component tree.
 * That ancestry is what makes `<keep-alive>` (`onActivated`/`onDeactivated`),
 * `provide`/`inject`, `<Suspense>` and error boundaries work for panels, while
 * the layout engine keeps full control of where the DOM physically lives.
 */
defineProps<{ entries: VueMountEntry[] }>();
</script>

<template>
    <template
        v-for="entry in entries"
        :key="entry.key"
    >
        <Teleport :to="entry.target">
            <component
                :is="entry.component"
                v-bind="entry.props.value"
            />
        </Teleport>
    </template>
</template>
