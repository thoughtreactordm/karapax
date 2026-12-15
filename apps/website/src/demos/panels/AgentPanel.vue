<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import type { IDockPanelProps } from '@karapax/vue';

type View = 'chat' | 'run' | 'diff' | 'plan';

const props = defineProps<{
    params: IDockPanelProps<{ view: View; kind?: string; task?: string; offset?: number }>;
}>();

const view = props.params.params.view;

/* ---- run: a clock that only keeps time while the panel stays mounted ---- */
const STEPS = ['Read the failing test', 'Reproduce locally', 'Patch the race in the fixture', 'Run the suite', 'Open a pull request'];
const seconds = ref(props.params.params.offset ?? 0);
const timer = view === 'run' ? window.setInterval(() => seconds.value++, 1000) : undefined;
onBeforeUnmount(() => window.clearInterval(timer));

const stepIndex = computed(() => Math.min(Math.floor(seconds.value / 6), STEPS.length));
const clock = computed(() => {
    const m = Math.floor(seconds.value / 60);
    const s = String(seconds.value % 60).padStart(2, '0');
    return `${m}:${s}`;
});
</script>

<template>
    <!-- Chat -->
    <div
        v-if="view === 'chat'"
        class="ag-chat"
    >
        <div class="ag-messages">
            <p class="ag-msg ag-msg-me">
                The checkout test fails about one run in five. Can you find out why?
            </p>
            <p class="ag-msg">
                It's a race: the fixture seeds the cart after the page has already asked for it. I've started
                a run to patch the fixture and prove it over 50 runs.
            </p>
            <p class="ag-msg ag-msg-me">
                Good. Keep the diff small.
            </p>
        </div>
        <div class="ag-composer">
            Reply, or start a run…
        </div>
    </div>

    <!-- Run -->
    <div
        v-else-if="view === 'run'"
        class="ag-run"
    >
        <header>
            <h4>{{ params.params.task }}</h4>
            <p>
                <span
                    class="ag-dot"
                    :class="stepIndex >= STEPS.length ? 'ag-dot-done' : ''"
                />
                {{ stepIndex >= STEPS.length ? 'Finished' : 'Running' }}, {{ clock }}
            </p>
        </header>
        <ol>
            <li
                v-for="(step, index) in STEPS"
                :key="step"
                :class="index < stepIndex ? 'is-done' : index === stepIndex ? 'is-now' : ''"
            >
                {{ step }}
            </li>
        </ol>
        <p class="ag-note">
            This panel is <code>renderer: 'always'</code>. Switch to another tab and back: the clock never
            restarted, because the panel was never unmounted.
        </p>
    </div>

    <!-- Diff -->
    <div
        v-else-if="view === 'diff'"
        class="ag-diff"
    >
        <p class="ag-diff-file">
            tests/fixtures/cart.ts
        </p>
        <pre><span class="ctx">  export async function seedCart(page) {</span>
<span class="del">-     page.goto('/checkout');</span>
<span class="del">-     await api.post('/cart', items);</span>
<span class="add">+     await api.post('/cart', items);</span>
<span class="add">+     await page.goto('/checkout');</span>
<span class="ctx">      return items;</span>
<span class="ctx">  }</span></pre>
    </div>

    <!-- Plan -->
    <div
        v-else
        class="ag-plan"
    >
        <h4>Plan</h4>
        <ul>
            <li>Seed the cart before navigation</li>
            <li>Wait on the cart request, not a timeout</li>
            <li>Repeat the test 50 times in CI</li>
        </ul>
        <h4>Touched files</h4>
        <ul>
            <li>tests/fixtures/cart.ts</li>
            <li>tests/checkout.spec.ts</li>
        </ul>
    </div>
</template>
