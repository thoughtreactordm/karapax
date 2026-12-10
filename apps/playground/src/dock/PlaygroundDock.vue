<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { DockVue, type DockApi, type DockReadyEvent } from '@karapax/vue';
import { useBench } from '../bench/bench';
import { useSpacing } from '../shell/context';
import LivePanel from './LivePanel.vue';
import PanelCard from './PanelCard.vue';
import PlaygroundTab from './PlaygroundTab.vue';
import TickPanel from './TickPanel.vue';
import WidgetPanel from './WidgetPanel.vue';

/**
 * A DockVue with the playground's components and the current theme. Every
 * scenario renders one of these; extra DockOptions pass through. The dock
 * registers with the bench tools when it is ready, unless `benchAttached`
 * is false (a scenario with several docks attaches the one in front).
 */
defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<{ benchAttached?: boolean }>(), { benchAttached: true });
const emit = defineEmits<{ ready: [event: DockReadyEvent] }>();

const spacing = useSpacing();
const bench = useBench();
const host = ref<HTMLElement>();
const components = { card: PanelCard, live: LivePanel, widget: WidgetPanel, tick: TickPanel };

const api = shallowRef<DockApi>();

function onReady(event: DockReadyEvent): void {
    api.value = event.api;
    emit('ready', event);
}

// Sync, so a dock attaching on ready has its setup batch logged.
watch(
    () => [api.value, props.benchAttached] as const,
    ([current, attached]) => {
        if (!current || !host.value) {
            return;
        }
        if (attached) {
            bench.attach(current, host.value);
        } else {
            bench.detach(current);
        }
    },
    { flush: 'sync' }
);

onBeforeUnmount(() => {
    if (api.value) {
        bench.detach(api.value);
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
