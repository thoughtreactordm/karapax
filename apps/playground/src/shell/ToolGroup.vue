<script setup lang="ts">
defineProps<{ label: string }>();
</script>

<template>
    <div class="flex flex-wrap items-center gap-1.5">
        <span class="mr-1 tracking-wide text-zinc-500 uppercase">{{ label }}</span>
        <slot />
    </div>
</template>
