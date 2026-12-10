<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import type { DockReadyEvent } from '@karapax/core';
import { useResettable } from '../../composables';
import PlaygroundDock from '../../dock/PlaygroundDock.vue';
import { holdTicker, renders, tick } from '../../dock/ticker';
import ScenarioToolbar from '../../shell/ScenarioToolbar.vue';
import ToolButton from '../../shell/ToolButton.vue';
import ToolGroup from '../../shell/ToolGroup.vue';

/**
 * Kleron's spaces: one warm DockVue per space, stacked, with only the one in
 * front live. The others are `suspended`, which pauses their panels' Vue
 * effects: the shared tick keeps moving, but their render counts stand
 * still until they come back. The bench tools follow the space in front.
 *
 * "Add background space" mounts a fourth dock that is suspended from the
 * start and filled while suspended, as when Kleron restores a space it
 * isn't showing. It must still split at its real size.
 */
type SpaceId = 'code' | 'research' | 'notes' | 'background';

interface Space {
    readonly id: SpaceId;
    readonly title: string;
}

const SPACES: readonly Space[] = [
    { id: 'code', title: 'Code' },
    { id: 'research', title: 'Research' },
    { id: 'notes', title: 'Notes' },
];
const BACKGROUND: Space = { id: 'background', title: 'Background' };

const { key, reset } = useResettable();
const active = ref<SpaceId>('code');
const freezeInactive = ref(true);
/**
 * Spaces that have been built and rendered once. A space mounts live and
 * is only suspended after that, so it is warm (panels mounted, laid out)
 * while it waits behind.
 */
const warm = reactive(new Set<SpaceId>());
const hasBackground = ref(false);
const spaces = computed(() => (hasBackground.value ? [...SPACES, BACKGROUND] : SPACES));

let release: (() => void) | undefined;
onMounted(() => (release = holdTicker()));
onBeforeUnmount(() => release?.());

function build(space: SpaceId, { api }: DockReadyEvent): void {
    api.batch(
        () => {
            api.addPanel({
                id: `${space}-tick`,
                title: 'Ticker',
                component: 'tick',
                params: { space },
            });
            api.addPanel({
                id: `${space}-card`,
                title: 'About',
                component: 'card',
                position: { referencePanel: `${space}-tick`, direction: 'right' },
                params: {
                    note: 'Every space is mounted and warm. Spaces behind this one are suspended: their tickers stop rendering (see the render counts above) and catch up in one render when brought to the front.',
                },
            });
            api.addPanel({
                id: `${space}-web`,
                title: 'Web',
                component: 'live',
                renderer: 'always',
                position: { referencePanel: `${space}-card`, direction: 'below' },
            });
        },
        { reason: 'host:setup' }
    );
    // Let the panels mount and render once before the space can freeze. (The
    // background space is built while suspended: it renders when shown.)
    void nextTick(() => requestAnimationFrame(() => warm.add(space)));
}

function restart(): void {
    renders.clear();
    warm.clear();
    hasBackground.value = false;
    active.value = 'code';
    reset();
}

const suspended = (space: SpaceId) =>
    freezeInactive.value && active.value !== space && (warm.has(space) || space === 'background');
</script>

<template>
    <ScenarioToolbar>
        <ToolGroup label="Space">
            <ToolButton
                v-for="space in spaces"
                :key="space.id"
                :on="active === space.id"
                :data-testid="`space-${space.id}`"
                @click="active = space.id"
            >
                {{ space.title }}
            </ToolButton>
            <ToolButton
                v-if="!hasBackground"
                data-testid="add-background"
                @click="hasBackground = true"
            >
                Add background space
            </ToolButton>
        </ToolGroup>
        <ToolButton
            :on="freezeInactive"
            data-testid="freeze-inactive"
            @click="freezeInactive = !freezeInactive"
        >
            Suspend inactive: {{ freezeInactive ? 'on' : 'off' }}
        </ToolButton>
        <span class="font-mono text-zinc-400">
            tick <b
                class="inline-block w-10 text-zinc-200"
                data-testid="tick-value"
            >{{ tick }}</b>
            renders
            <span
                v-for="space in spaces"
                :key="space.id"
                class="ml-2 inline-block w-28"
                :class="suspended(space.id) ? 'text-sky-300' : 'text-zinc-200'"
                :data-testid="`renders-${space.id}`"
                :data-renders="renders.get(space.id) ?? 0"
            >
                {{ space.id }} {{ renders.get(space.id) ?? 0 }}{{ suspended(space.id) ? ' ❄' : '' }}
            </span>
        </span>
        <ToolButton @click="restart">
            Reset
        </ToolButton>
    </ScenarioToolbar>
    <!-- Spaces are stacked and all keep their size. The one in front is
         opaque and on top: visibility: hidden alone is not enough, as the
         dock sets visibility: visible on its own views. -->
    <div
        :key="key"
        class="relative min-h-0 flex-1"
    >
        <div
            v-for="space in spaces"
            :key="space.id"
            class="absolute inset-0 flex flex-col"
            :class="active === space.id ? 'z-10 bg-zinc-950' : 'invisible'"
            :data-testid="`space-layer-${space.id}`"
            :data-active="active === space.id ? '' : undefined"
        >
            <PlaygroundDock
                :suspended="suspended(space.id)"
                :bench-attached="active === space.id"
                @ready="build(space.id, $event)"
            />
        </div>
    </div>
</template>
