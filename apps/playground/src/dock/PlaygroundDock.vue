<script setup lang="ts">
import { DockVue, type DockReadyEvent } from '@karapax/vue';
import { useSpacing } from '../shell/context';
import PanelCard from './PanelCard.vue';
import PlaygroundTab from './PlaygroundTab.vue';

/**
 * A DockVue with the playground's components and the current theme. Every
 * scenario renders one (or more) of these; extra DockOptions pass through.
 */
defineOptions({ inheritAttrs: false });

const emit = defineEmits<{ ready: [event: DockReadyEvent] }>();

const spacing = useSpacing();
const components = { card: PanelCard };
</script>

<template>
    <div
        class="h-full min-h-0"
        :class="spacing === 'spaced' ? 'p-2' : ''"
    >
        <DockVue
            v-bind="$attrs"
            class="h-full w-full"
            :spacing="spacing"
            :components="components"
            :default-tab-component="PlaygroundTab"
            @ready="emit('ready', $event)"
        />
    </div>
</template>
