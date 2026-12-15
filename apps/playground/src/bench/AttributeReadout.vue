<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useBench } from './bench';

/**
 * The engine's `data-*` state attributes, live, on the elements a theme
 * styles: the dock root, the active group, its active tab, and every edge
 * rail.
 */
interface Target {
    readonly label: string;
    readonly element: Element | null | undefined;
    readonly extra?: Record<string, string>;
}

const bench = useBench();
const tick = ref(0);

let observer: MutationObserver | undefined;
let frame = 0;

watch(
    () => bench.element.value,
    (element) => {
        observer?.disconnect();
        observer = undefined;
        if (!element) {
            return;
        }
        // Batched per frame: a drag can change many attributes at once.
        observer = new MutationObserver(() => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => tick.value++);
        });
        observer.observe(element, { attributes: true, subtree: true, childList: true });
    },
    { immediate: true }
);
onBeforeUnmount(() => {
    observer?.disconnect();
    cancelAnimationFrame(frame);
});

const targets = computed<Target[]>(() => {
    void tick.value;
    void bench.revision.value;
    const host = bench.element.value;
    if (!host) {
        return [];
    }
    const root = host.querySelector('.kx-shell');
    const group = bench.activeGroup.value?.element;
    const tab = group?.querySelector('.kx-tab[data-active]');
    const gap = root instanceof HTMLElement ? root.style.getPropertyValue('--kx-gap') : '';
    return [
        { label: 'Dock root (.kx-shell)', element: root, extra: gap ? { '--kx-gap': gap } : undefined },
        { label: `Active group${group ? ` (${bench.activeGroup.value?.id})` : ''}`, element: group },
        { label: `Active tab${tab ? ` (${bench.activePanel.value?.id})` : ''}`, element: tab },
        ...Array.from(host.querySelectorAll('.kx-edge-group'), (rail) => ({
            label: `Edge rail (${rail.getAttribute('data-edge') ?? '?'})`,
            element: rail,
        })),
    ];
});

function attributes(target: Target): [string, string][] {
    const element = target.element;
    const pairs: [string, string][] = element
        ? Array.from(element.attributes)
              .filter((a) => a.name.startsWith('data-') && a.name !== 'data-testid')
              .map((a) => [a.name, a.value])
        : [];
    return [...pairs, ...Object.entries(target.extra ?? {})];
}
</script>

<template>
    <section
        class="min-h-0 flex-1 overflow-y-auto p-3 text-xs"
        data-testid="attribute-readout"
    >
        <div
            v-for="target in targets"
            :key="target.label"
            class="mb-3"
        >
            <h3 class="mb-1 text-zinc-500">
                {{ target.label }}
            </h3>
            <p
                v-if="!target.element"
                class="text-zinc-600"
            >
                (none)
            </p>
            <ul
                v-else
                class="flex flex-wrap gap-1"
            >
                <li
                    v-for="[name, value] in attributes(target)"
                    :key="name"
                    class="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[0.7rem]"
                >
                    <span class="text-sky-300">{{ name }}</span><span
                        v-if="value"
                        class="text-zinc-400"
                    >="{{ value }}"</span>
                </li>
                <li
                    v-if="attributes(target).length === 0"
                    class="text-zinc-600"
                >
                    no data-* attributes
                </li>
            </ul>
        </div>
    </section>
</template>
