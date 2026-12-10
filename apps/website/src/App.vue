<script setup lang="ts">
import { ref } from 'vue';
import SiteHeader from './components/SiteHeader.vue';
import KarapaxMark from './components/KarapaxMark.vue';
import GithubIcon from './components/GithubIcon.vue';
import EditorDemo from './demos/EditorDemo.vue';
import AgentsDemo from './demos/AgentsDemo.vue';
import StudioDemo from './demos/StudioDemo.vue';
import { DOCKVIEW_URL, GITHUB_URL } from './site';

const examples = [
    {
        id: 'agents',
        label: 'Agent workspace',
        component: AgentsDemo,
        lead: 'Spaced cards on a light ground, with rules about what goes where.',
        points: [
            { api: 'spacing: \'spaced\'', text: 'Groups become separate cards with a gap you can grab to resize.' },
            { api: 'zones', text: 'The chat group only accepts chats, can\'t be split, and survives clear().' },
            { api: 'placementResolver', text: 'Panels added without a position are routed to the right zone.' },
            { api: 'renderer: \'always\'', text: 'Runs stay mounted behind other tabs, so their clocks keep time.' },
        ],
    },
    {
        id: 'studio',
        label: 'Studio',
        component: StudioDemo,
        lead: 'A flush, warm skin with an auto-hide rail and tab strips on the side.',
        points: [
            { api: 'addEdgeGroup', text: 'The sample rail sits on the shell\'s edge, outside the grid.' },
            { api: 'autoHide', text: 'It rests as a strip and opens over the layout, or pushes it aside.' },
            { api: 'setHeaderPosition', text: 'The mixer\'s tabs run down its left side.' },
            { api: 'dropOverlay: \'compass\'', text: 'Dragging a tab shows a five-way target instead of regions.' },
        ],
    },
] as const;

const exampleId = ref<(typeof examples)[number]['id']>('agents');

const features = [
    {
        title: 'Plain TypeScript core',
        body: '@karapax/core has no dependencies and no framework code. It builds the layout\'s DOM itself, and a panel\'s content is any element you hand it.',
    },
    {
        title: 'Unstyled by design',
        body: 'One sheet of structural CSS, about 230 lines, in a cascade layer with zero specificity. State arrives as data-* attributes. No theme to undo and no !important, so it styles cleanly with Tailwind or your own design system.',
    },
    {
        title: 'Keyboard-first',
        body: 'Spatial focus, move, split and resize are commands with ids. Bind them to your own keymap or run them from a palette. Tabs have a keyboard move mode too.',
    },
    {
        title: 'Edge rails',
        body: 'Groups on the four edges of the shell, outside the grid. They collapse, auto-hide with an overlay or push reveal, and are removed when their last panel closes.',
    },
    {
        title: 'Zones and locks',
        body: 'Name regions of the layout, say what each accepts, and lock groups against splitting, stacking, resizing or moving. A placement resolver decides where new panels land.',
    },
    {
        title: 'Undo and redo',
        body: 'Layout history records user gestures and the batches you label. Plain API calls stay out of it unless you ask.',
    },
    {
        title: 'Transactions',
        body: 'batch() turns many changes into one step with a reason, fires net-only events when it ends, and rolls back if it throws.',
    },
    {
        title: 'Pinned tabs and tab groups',
        body: 'Pinned tabs lead the strip and survive clear({ keepPinned }). Tab groups get a coloured chip and collapse out of the way.',
    },
    {
        title: 'Made for native views',
        body: 'Interaction events, a panel geometry event and an iframe shield keep webviews, iframes and Electron views in step during drags and resizes.',
    },
    {
        title: 'Drop compass',
        body: 'An opt-in five-way drop target over the hovered group, plus targets on the layout\'s outer edges. Locks and zone rules hide the targets they refuse.',
    },
    {
        title: 'Vue 3 adapter',
        body: '@karapax/vue renders your components into panels through <Teleport>, inside your own component tree, so provide and inject, Pinia and the router work. Suspend a background workspace and its panels freeze with it.',
    },
    {
        title: 'MIT forever',
        body: 'No enterprise tier and no paywalled features. Everything in the box is open source and stays that way.',
    },
];

const quickStarts = [
    { id: 'ts', label: 'TypeScript' },
    { id: 'vue', label: 'Vue 3' },
] as const;

const quickStartId = ref<(typeof quickStarts)[number]['id']>('ts');

const year = new Date().getFullYear();
</script>

<template>
    <div
        id="top"
        class="relative isolate min-h-dvh bg-ink-950 text-ink-200 selection:bg-violet-500/30 selection:text-violet-100"
    >
        <div
            class="kp-top-pattern pointer-events-none absolute inset-x-0 top-0 -z-10 h-[46rem]"
            aria-hidden="true"
        />
        <div
            class="kp-hero-wash pointer-events-none absolute inset-x-0 top-0 -z-10 h-[46rem]"
            aria-hidden="true"
        />

        <SiteHeader />

        <main>
            <!-- Hero -->
            <section class="pt-12 pb-20 sm:pt-16 sm:pb-24">
                <div class="mx-auto max-w-6xl px-6 sm:px-8">
                    <div class="grid gap-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-end">
                        <h1 class="text-balance text-4xl leading-[1.04] text-ink-50 sm:text-5xl lg:text-6xl">
                            The layout engine for apps with a lot going on.
                        </h1>
                        <div>
                            <p class="text-lg leading-relaxed text-ink-300">
                                Karapax is a keyboard-first layout engine for IDEs, agent workspaces,
                                DAWs, creative tools and other dense desktop and web apps. Plain
                                TypeScript at the core, with a Vue 3 adapter.
                            </p>
                            <div class="mt-6 flex flex-wrap items-center gap-3">
                                <a
                                    href="#quick-start"
                                    class="kp-btn kp-btn-primary px-6 py-3 text-base"
                                >
                                    Read the quick start
                                </a>
                                <a
                                    :href="GITHUB_URL"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    class="kp-btn kp-btn-secondary px-6 py-3 text-base"
                                >
                                    <GithubIcon />
                                    View on GitHub
                                </a>
                            </div>
                        </div>
                    </div>

                    <div class="mt-12 sm:mt-14">
                        <EditorDemo />
                        <p class="mt-4 max-w-3xl text-ink-400">
                            That's Karapax running, not a screenshot. Drag a tab to split a group, pull a
                            divider, or open a file from the explorer. The files are the quick start.
                        </p>
                    </div>
                </div>
            </section>

            <!-- Examples -->
            <section
                id="examples"
                class="kp-groove kp-section-surface scroll-mt-20 py-20 sm:py-28"
            >
                <div class="mx-auto max-w-6xl px-6 sm:px-8">
                    <div class="max-w-2xl">
                        <h2 class="text-3xl text-ink-50 sm:text-5xl">
                            One engine, any look.
                        </h2>
                        <p class="mt-4 text-lg leading-relaxed text-ink-300">
                            Karapax ships geometry and nothing you can see. The editor above and the two apps
                            below are the same components in different CSS.
                        </p>
                    </div>

                    <div
                        class="mt-10 inline-flex gap-1 rounded-xl bg-ink-950/70 p-1 ring-1 ring-white/5"
                        role="tablist"
                        aria-label="Examples"
                    >
                        <button
                            v-for="example in examples"
                            :id="`tab-${example.id}`"
                            :key="example.id"
                            type="button"
                            role="tab"
                            class="kp-switch"
                            :aria-selected="exampleId === example.id"
                            :aria-controls="`panel-${example.id}`"
                            @click="exampleId = example.id"
                        >
                            {{ example.label }}
                        </button>
                    </div>

                    <template
                        v-for="example in examples"
                        :key="example.id"
                    >
                        <div
                            v-if="exampleId === example.id"
                            :id="`panel-${example.id}`"
                            role="tabpanel"
                            :aria-labelledby="`tab-${example.id}`"
                            class="mt-6"
                        >
                            <component :is="example.component" />

                            <p class="mt-8 max-w-2xl text-lg text-ink-200">
                                {{ example.lead }}
                            </p>
                            <dl class="mt-5 grid gap-x-10 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
                                <div
                                    v-for="point in example.points"
                                    :key="point.api"
                                >
                                    <dt>
                                        <code class="text-sm text-violet-200">{{ point.api }}</code>
                                    </dt>
                                    <dd class="mt-1.5 text-sm leading-relaxed text-ink-300">
                                        {{ point.text }}
                                    </dd>
                                </div>
                            </dl>
                        </div>
                    </template>
                </div>
            </section>

            <!-- Features -->
            <section
                id="features"
                class="kp-groove scroll-mt-20 py-20 sm:py-28"
            >
                <div class="mx-auto max-w-6xl px-6 sm:px-8">
                    <div class="max-w-2xl">
                        <h2 class="text-3xl text-ink-50 sm:text-5xl">
                            Built for the shell, not the widget.
                        </h2>
                        <p class="mt-4 text-lg leading-relaxed text-ink-300">
                            Most docking libraries stop at panels and tabs. Karapax is aimed at the whole app
                            frame: rails, workspaces, focus and the keyboard.
                        </p>
                    </div>

                    <ul class="mt-12 grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
                        <li
                            v-for="feature in features"
                            :key="feature.title"
                            class="kp-feature"
                        >
                            <h3 class="text-lg text-ink-50">
                                {{ feature.title }}
                            </h3>
                            <p class="mt-2 leading-relaxed text-ink-300">
                                {{ feature.body }}
                            </p>
                        </li>
                    </ul>
                </div>
            </section>

            <!-- Quick start -->
            <section
                id="quick-start"
                class="kp-groove kp-section-surface scroll-mt-20 py-20 sm:py-28"
            >
                <div class="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-10 px-6 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
                    <div class="min-w-0">
                        <h2 class="text-3xl text-ink-50 sm:text-5xl">
                            Quick start
                        </h2>
                        <p class="mt-4 text-lg leading-relaxed text-ink-300">
                            Karapax isn't on npm yet. Until the first release, clone the repository and run
                            the playground, which has a live scenario for every feature.
                        </p>
                        <pre class="kp-code mt-6"><code><span class="c"># Node 22.13+ and pnpm 12</span>
git clone {{ GITHUB_URL }}
cd karapax
pnpm install
pnpm --filter @karapax/playground dev</code></pre>
                        <p class="mt-6 leading-relaxed text-ink-300">
                            Two packages. <code class="text-violet-200">@karapax/core</code> is the whole
                            engine and runs on its own: hand it a DOM element for each panel. Add
                            <code class="text-violet-200">@karapax/vue</code> if your app is Vue 3, and panels
                            take Vue components instead.
                        </p>
                    </div>

                    <div class="min-w-0 self-start">
                        <div
                            class="inline-flex gap-1 rounded-xl bg-ink-950/70 p-1 ring-1 ring-white/5"
                            role="tablist"
                            aria-label="Quick start language"
                        >
                            <button
                                v-for="option in quickStarts"
                                :id="`qs-tab-${option.id}`"
                                :key="option.id"
                                type="button"
                                role="tab"
                                class="kp-switch"
                                :aria-selected="quickStartId === option.id"
                                :aria-controls="`qs-panel-${option.id}`"
                                @click="quickStartId = option.id"
                            >
                                {{ option.label }}
                            </button>
                        </div>

                        <pre
                            v-if="quickStartId === 'ts'"
                            id="qs-panel-ts"
                            role="tabpanel"
                            aria-labelledby="qs-tab-ts"
                            class="kp-code mt-4"
                        ><code><span class="c">// main.ts</span>
<span class="k">import</span> {
    createDock,
    <span class="k">type</span> GroupPanelPartInitParameters,
    <span class="k">type</span> IContentRenderer,
} <span class="k">from</span> <span class="s">'@karapax/core'</span>;
<span class="k">import</span> <span class="s">'@karapax/core/structure.css'</span>;

<span class="k">class</span> Editor <span class="k">implements</span> IContentRenderer {
    <span class="k">readonly</span> element = document.createElement(<span class="s">'div'</span>);

    init({ title }: GroupPanelPartInitParameters) {
        <span class="k">this</span>.element.textContent = title;
    }
}

<span class="k">const</span> api = createDock(document.getElementById(<span class="s">'app'</span>)!, {
    createComponent: () =&gt; <span class="k">new</span> Editor(),
});

api.addEdgeGroup(<span class="s">'left'</span>, { id: <span class="s">'sidebar'</span>, autoHide: <span class="k">true</span> });
api.addPanel({ id: <span class="s">'main'</span>, title: <span class="s">'main.ts'</span>, component: <span class="s">'editor'</span> });
api.addPanel({
    id: <span class="s">'notes'</span>,
    title: <span class="s">'Notes'</span>,
    component: <span class="s">'editor'</span>,
    position: { referencePanel: <span class="s">'main'</span>, direction: <span class="s">'right'</span> },
});

<span class="c">/* Then style it. State is on data-* attributes. */</span>
.kx-tab[data-active] { color: white; }
.kx-sash:hover { background: violet; }</code></pre>

                        <pre
                            v-else
                            id="qs-panel-vue"
                            role="tabpanel"
                            aria-labelledby="qs-tab-vue"
                            class="kp-code mt-4"
                        ><code><span class="c">&lt;!-- App.vue --&gt;</span>
&lt;script setup lang="ts"&gt;
<span class="k">import</span> { DockVue, <span class="k">type</span> DockReadyEvent } <span class="k">from</span> <span class="s">'@karapax/vue'</span>;
<span class="k">import</span> <span class="s">'@karapax/core/structure.css'</span>;
<span class="k">import</span> Editor <span class="k">from</span> <span class="s">'./Editor.vue'</span>;

<span class="k">const</span> components = { editor: Editor };

<span class="k">function</span> onReady({ api }: DockReadyEvent) {
    api.addEdgeGroup(<span class="s">'left'</span>, { id: <span class="s">'sidebar'</span>, autoHide: <span class="k">true</span> });
    api.addPanel({ id: <span class="s">'app'</span>, title: <span class="s">'App.vue'</span>, component: <span class="s">'editor'</span> });
    api.addPanel({
        id: <span class="s">'notes'</span>,
        title: <span class="s">'Notes'</span>,
        component: <span class="s">'editor'</span>,
        position: { referencePanel: <span class="s">'app'</span>, direction: <span class="s">'right'</span> },
    });
}
&lt;/script&gt;

&lt;template&gt;
    &lt;DockVue :components="components" @ready="onReady" /&gt;
&lt;/template&gt;

<span class="c">/* Then style it. State is on data-* attributes. */</span>
.kx-tab[data-active] { color: white; }
.kx-sash:hover { background: violet; }</code></pre>
                    </div>
                </div>
            </section>
        </main>

        <footer class="kp-groove kp-footer-surface">
            <div class="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-12 sm:flex-row sm:items-center sm:justify-between sm:px-8">
                <div class="flex items-center gap-3">
                    <KarapaxMark class="size-8" />
                    <div>
                        <p class="kp-wordmark text-base text-ink-50">
                            Karapax
                        </p>
                        <p class="mt-1 text-sm text-ink-400">
                            © {{ year }} Karapax contributors. MIT License.
                        </p>
                    </div>
                </div>
                <p class="max-w-sm text-sm leading-relaxed text-ink-400 sm:text-right">
                    A Thought Reactor project. Karapax is a fork of
                    <a
                        :href="DOCKVIEW_URL"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="text-ink-200 underline decoration-violet-400/50 underline-offset-2 hover:text-violet-200"
                    >dockview</a>
                    v7.0.4 by mathuo, used under the MIT License.
                </p>
            </div>
        </footer>
    </div>
</template>
