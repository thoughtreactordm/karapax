<script setup lang="ts">
/*
 * The frame around a live dock: a row of actions above it and a status line
 * below. The frame is the site's; everything inside `default` is the demo's
 * own skin.
 */
defineProps<{
    canUndo: boolean;
    canRedo: boolean;
    /** Title of the last keyboard command, shown in the status line. */
    lastCommand?: string;
    /** Taller stage for the hero. */
    tall?: boolean;
}>();

defineEmits<{ undo: []; redo: []; reset: [] }>();
</script>

<template>
    <div class="kp-stage">
        <div class="kp-stage-bar">
            <div class="flex flex-wrap items-center gap-1.5">
                <slot name="actions" />
            </div>
            <div class="flex items-center gap-1.5">
                <button
                    type="button"
                    class="kp-tool"
                    :disabled="!canUndo"
                    @click="$emit('undo')"
                >
                    Undo
                </button>
                <button
                    type="button"
                    class="kp-tool"
                    :disabled="!canRedo"
                    @click="$emit('redo')"
                >
                    Redo
                </button>
                <button
                    type="button"
                    class="kp-tool"
                    @click="$emit('reset')"
                >
                    Reset layout
                </button>
            </div>
        </div>

        <div
            class="kp-stage-dock"
            :class="tall ? 'kp-stage-dock-tall' : ''"
        >
            <slot />
        </div>

        <div class="kp-stage-status">
            <p class="min-w-0">
                <slot name="hint" />
            </p>
            <p
                v-if="lastCommand"
                class="shrink-0 text-violet-200"
                aria-live="polite"
            >
                Ran “{{ lastCommand }}”
            </p>
        </div>
    </div>
</template>
