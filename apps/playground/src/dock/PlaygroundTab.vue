<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import type { IDockPanelHeaderProps } from '@karapax/core';

/*
 * The tab renderer for every scenario. Padding is here, not on .kx-tab, so a
 * collapsed tab reaches zero width. Pin state comes from `data-pinned` on
 * the enclosing .kx-tab through Tailwind's `in-*` variant.
 */
const props = defineProps<{ params: IDockPanelHeaderProps }>();

const title = ref(props.params.api.title ?? props.params.api.id);
const sub = props.params.api.onDidTitleChange((event) => {
    title.value = event.title;
});
onBeforeUnmount(() => sub.dispose());

// A click is a user gesture: tag the close 'user' so it is an undo step
// (a bare `api.close()` is programmatic and reports 'api').
function close(): void {
    props.params.containerApi.batch(() => props.params.api.close(), {
        reason: 'user',
    });
}
</script>

<template>
    <div
        class="flex items-center gap-1.5 px-3 py-1.5 whitespace-nowrap"
        @auxclick.middle="close"
    >
        <span
            class="hidden text-[0.7rem] text-kx-accent in-data-pinned:inline"
            aria-hidden="true"
        >●</span>
        <span>{{ title }}</span>
        <button
            type="button"
            class="grid size-4 place-items-center rounded text-zinc-500 hover:bg-zinc-700 hover:text-zinc-100 in-data-pinned:hidden"
            :aria-label="`Close ${title}`"
            @pointerdown.stop
            @click.stop="close"
        >
            ×
        </button>
    </div>
</template>
