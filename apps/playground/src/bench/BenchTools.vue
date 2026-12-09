<script setup lang="ts">
import { ref } from 'vue';
import AttributeReadout from './AttributeReadout.vue';
import EventLog from './EventLog.vue';
import LayoutInspector from './LayoutInspector.vue';

/**
 * The tools column shown beside every scenario. The event log and the
 * layout inspector stay mounted while hidden, so the log keeps recording
 * and snapshots survive switching tabs.
 */
const tabs = [
    { id: 'events', label: 'Events' },
    { id: 'layout', label: 'Layout' },
    { id: 'attributes', label: 'Attributes' },
] as const;

const current = ref<(typeof tabs)[number]['id']>('events');
</script>

<template>
    <aside
        class="flex min-h-0 flex-col border-l border-zinc-800"
        aria-label="Bench tools"
    >
        <div
            class="flex gap-1 border-b border-zinc-800 px-2 py-1.5"
            role="tablist"
        >
            <button
                v-for="tab in tabs"
                :key="tab.id"
                type="button"
                role="tab"
                :aria-selected="current === tab.id"
                :data-testid="`tool-${tab.id}`"
                class="rounded px-2.5 py-1 text-xs"
                :class="current === tab.id ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'"
                @click="current = tab.id"
            >
                {{ tab.label }}
            </button>
        </div>
        <EventLog v-show="current === 'events'" />
        <LayoutInspector v-show="current === 'layout'" />
        <AttributeReadout v-if="current === 'attributes'" />
    </aside>
</template>
