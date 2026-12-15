<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import type { IDockPanelHeaderProps } from '@karapax/vue';

/*
 * The tab renderer every demo shares. Padding lives here, not on .kx-tab,
 * so a collapsed tab still reaches zero width. Each skin styles the
 * `demo-tab*` classes; pin state comes from `data-pinned` on the .kx-tab.
 */
const props = defineProps<{ params: IDockPanelHeaderProps }>();

const title = ref(props.params.api.title ?? props.params.api.id);
const sub = props.params.api.onDidTitleChange((event) => {
    title.value = event.title;
});
onBeforeUnmount(() => sub.dispose());

// A click is a user gesture: label the close 'user' so it is an undo step.
function close(): void {
    props.params.containerApi.batch(() => props.params.api.close(), { reason: 'user' });
}
</script>

<template>
    <div
        class="demo-tab"
        @auxclick.middle="close"
    >
        <span
            class="demo-tab-pin"
            aria-hidden="true"
        />
        <span class="demo-tab-title">{{ title }}</span>
        <button
            type="button"
            class="demo-tab-close"
            :aria-label="`Close ${title}`"
            @pointerdown.stop
            @click.stop="close"
        >
            <svg
                viewBox="0 0 12 12"
                aria-hidden="true"
            ><path
                d="M3 3l6 6M9 3l-6 6"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
            /></svg>
        </button>
    </div>
</template>
