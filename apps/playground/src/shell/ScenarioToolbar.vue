<script setup lang="ts">
/** A scenario's control strip: a row of labelled groups of buttons. */
</script>

<template>
    <div
        class="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-zinc-800 px-4 py-2 text-xs"
        data-testid="scenario-toolbar"
    >
        <slot />
    </div>
</template>
