<script lang="ts">
/*
 * Counters live at module scope, keyed by panel id, so they outlive any one
 * mount of this component: a remount shows up as mounts > 1, and an iframe
 * reload as loads > 1.
 */
const mounts = new Map<string, number>();
const loads = new Map<string, number>();

export function resetLiveCounters(): void {
    mounts.clear();
    loads.clear();
}
</script>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import type { IDockPanelProps } from '@karapax/core';

/**
 * A panel whose state shows whether it was kept or rebuilt: a mount count,
 * an uptime that resets on remount, and an iframe that counts its loads.
 */
const props = defineProps<{ params: IDockPanelProps }>();

const api = props.params.api;
const id = api.id;

const mountCount = ref(0);
const loadCount = ref(loads.get(id) ?? 0);
const seconds = ref(0);
const renderer = ref(api.renderer);

let timer: ReturnType<typeof setInterval> | undefined;
const sub = api.onDidRendererChange((e) => (renderer.value = e.renderer));

onMounted(() => {
    mounts.set(id, (mounts.get(id) ?? 0) + 1);
    mountCount.value = mounts.get(id)!;
    timer = setInterval(() => seconds.value++, 1000);
});

onBeforeUnmount(() => {
    clearInterval(timer);
    sub.dispose();
});

function onLoad(): void {
    loads.set(id, (loads.get(id) ?? 0) + 1);
    loadCount.value = loads.get(id)!;
}

const srcdoc = `<!doctype html><body style="margin:0;font:12px system-ui;color:#a1a1aa;background:#18181b;display:grid;place-items:center;height:100vh">
<span>iframe up <b id="t" style="color:#e4e4e7">0</b>s</span>
<script>let s=0;setInterval(()=>{document.getElementById('t').textContent=++s},1000)</scr` +
    // Split so the SFC parser doesn't read it as the end of this block.
    `ipt></body>`;
</script>

<template>
    <div
        class="flex h-full flex-col gap-3 p-4"
        :data-testid="`panel-${id}`"
    >
        <header class="flex items-baseline gap-3">
            <h2 class="text-base font-semibold text-zinc-100">
                {{ api.title }}
            </h2>
            <span class="font-mono text-xs text-zinc-500">renderer: {{ renderer }}</span>
        </header>

        <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
            <dt class="text-zinc-500">
                Mounts
            </dt>
            <dd
                data-testid="mounts"
                :class="mountCount > 1 ? 'text-amber-300' : 'text-zinc-200'"
            >
                {{ mountCount }}
            </dd>
            <dt class="text-zinc-500">
                Up for
            </dt>
            <dd class="text-zinc-200">
                {{ seconds }}s
            </dd>
            <dt class="text-zinc-500">
                iframe loads
            </dt>
            <dd
                data-testid="loads"
                :class="loadCount > 1 ? 'text-amber-300' : 'text-zinc-200'"
            >
                {{ loadCount }}
            </dd>
        </dl>

        <iframe
            class="min-h-24 flex-1 rounded-md border border-zinc-800"
            :srcdoc="srcdoc"
            :title="`${api.title} iframe`"
            @load="onLoad"
        />
    </div>
</template>
