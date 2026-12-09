<script setup lang="ts">
/** A toolbar button. `on` marks a toggle that is currently on. */
defineProps<{ on?: boolean; disabled?: boolean }>();
defineEmits<{ click: [] }>();
</script>

<template>
    <button
        type="button"
        class="rounded-md px-2 py-0.5 ring-1 disabled:cursor-not-allowed disabled:opacity-40"
        :class="on ? 'bg-kx-accent/20 text-sky-200 ring-kx-accent/50' : 'text-zinc-300 ring-zinc-700 hover:bg-zinc-800'"
        :aria-pressed="on === undefined ? undefined : on"
        :disabled="disabled"
        @click="$emit('click')"
    >
        <slot />
    </button>
</template>
