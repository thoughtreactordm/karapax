<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import { DockVue, type DockApi, type DockReadyEvent } from '@karapax/vue';
import { useBench } from '../bench/bench';
import { useSpacing } from '../shell/context';
import LivePanel from './LivePanel.vue';
import PanelCard from './PanelCard.vue';
import PlaygroundTab from './PlaygroundTab.vue';

/**
 * A DockVue with the playground's components and the current theme. Every
 * scenario renders one of these; extra DockOptions pass through. The dock
 * registers with the bench tools when it is ready.
 */
defineOptions({ inheritAttrs: false });

const emit = defineEmits<{ ready: [event: DockReadyEvent] }>();

const spacing = useSpacing();
const bench = useBench();
const host = ref<HTMLElement>();
const components = { card: PanelCard, live: LivePanel };

let api: DockApi | undefined;

function onReady(event: DockReadyEvent): void {
    api = event.api;
    if (host.value) {
        bench.attach(event.api, host.value);
    }
    emit('ready', event);
}

onBeforeUnmount(() => {
    if (api) {
        bench.detach(api);
    }
});
</script>

<template>
    <div
        ref="host"
        class="min-h-0 flex-1"
        :class="spacing === 'spaced' ? 'p-2' : ''"
    >
        <DockVue
            v-bind="$attrs"
            class="h-full w-full"
            :spacing="spacing"
            :components="components"
            :default-tab-component="PlaygroundTab"
            @ready="onReady"
        />
    </div>
</template>
