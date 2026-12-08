<script setup lang="ts">
import SiteHeader from './components/SiteHeader.vue';
import LayoutMock from './components/LayoutMock.vue';
import KarapaxMark from './components/KarapaxMark.vue';
import GithubIcon from './components/GithubIcon.vue';
import { DOCKVIEW_URL, GITHUB_URL } from './site';

// Lucide-style stroke paths (24x24).
const icons = {
    code: 'm18 16 4-4-4-4M6 8l-4 4 4 4M14.5 4l-5 16',
    keyboard: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM6 8h.01M10 8h.01M14 8h.01M18 8h.01M8 12h.01M12 12h.01M16 12h.01M7 16h10',
    box: 'M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16ZM3.3 7l8.7 5 8.7-5M12 22V12',
    vue: 'M2 3.5h4.5L12 13l5.5-9.5H22L12 20.5ZM7.5 3.5 12 11l4.5-7.5',
    panels: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM9 3v18M9 15h12',
    scale: 'M12 3v18M7 21h10M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2M2 16l3-8 3 8c-.9.6-1.9 1-3 1s-2.1-.4-3-1ZM16 16l3-8 3 8c-.9.6-1.9 1-3 1s-2.1-.4-3-1Z',
    arrowDown: 'M12 5v14M19 12l-7 7-7-7',
};

type Status = 'Available' | 'Wave 2' | 'Wave 3';

const features: { icon: keyof typeof icons; title: string; body: string; status: Status }[] = [
    {
        icon: 'code',
        title: 'Headless by design',
        body: 'A small sheet of structural geometry CSS and nothing else. No !important battles, so it styles cleanly with Tailwind, Nuxt UI or Shadcn.',
        status: 'Wave 2',
    },
    {
        icon: 'keyboard',
        title: 'Keyboard-first',
        body: 'Spatial focus, move, split and resize commands, plus layout undo and redo. Your hands never have to leave the keys.',
        status: 'Wave 3',
    },
    {
        icon: 'box',
        title: 'Zero-dependency core',
        body: '@karapax/core is a framework-agnostic TypeScript engine for docks, splitviews and gridviews.',
        status: 'Available',
    },
    {
        icon: 'vue',
        title: 'Native to Vue 3',
        body: 'Panels render through <Teleport> inside your own component tree, so provide and inject just work.',
        status: 'Wave 2',
    },
    {
        icon: 'panels',
        title: 'Real app-shell primitives',
        body: 'Edge rails that auto-hide or vanish when empty, suspended workspaces, pinned tabs, a drop compass and Electron occlusion hooks.',
        status: 'Wave 3',
    },
    {
        icon: 'scale',
        title: 'MIT forever',
        body: 'No enterprise tier, no paywalled features. Everything in the box is open source and stays that way.',
        status: 'Available',
    },
];

const primitives = [
    { name: 'Dock', detail: 'Tabbed groups you can drag, drop and float' },
    { name: 'Splitview', detail: 'Resizable panes along one axis' },
    { name: 'Gridview', detail: 'Nested splits in both directions' },
];

const roadmap = [
    {
        wave: 'Wave 1',
        title: 'Fork, strip, modernize',
        body: 'Import the MIT base, remove React, Angular and paneview, and port the Vue adapter onto @karapax/core.',
        state: 'done',
    },
    {
        wave: 'Wave 2',
        title: 'Headless CSS and Teleport adapter',
        body: 'Replace themes with minimal structural CSS and render Vue panels in the host tree.',
        state: 'next',
    },
    {
        wave: 'Wave 3',
        title: 'App-shell primitives',
        body: 'Edge rails, suspended workspaces, keyboard commands, layout history, pinned tabs and the drop compass.',
        state: 'planned',
    },
    {
        wave: 'Wave 4',
        title: 'Playground and Kleron harness',
        body: 'A live playground of real scenarios and a compatibility harness against Kleron, the first app built on Karapax.',
        state: 'planned',
    },
] as const;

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
            <section class="pt-16 pb-20 sm:pt-24 sm:pb-28">
                <div class="mx-auto max-w-6xl px-6 sm:px-8">
                    <div class="max-w-3xl">
                        <p
                            class="inline-flex items-center gap-2 rounded-full bg-violet-500/10 px-3.5 py-1.5 text-sm font-bold text-violet-200 ring-1 ring-violet-400/25"
                        >
                            <span class="size-1.5 rounded-full bg-violet-400" />
                            Early development · Wave 1 complete
                        </p>

                        <h1
                            class="mt-6 text-balance font-display text-5xl leading-[1.05] tracking-tight text-ink-50 sm:text-6xl lg:text-7xl"
                        >
                            The layout engine for apps with
                            <span class="kp-gradient-text">a lot going on.</span>
                        </h1>

                        <p class="mt-6 max-w-2xl text-lg leading-relaxed text-ink-300 sm:text-xl">
                            Karapax is a headless, keyboard-first application layout engine for IDEs, agent
                            workspaces, DAWs, creative tools and other dense desktop and web apps.
                        </p>

                        <div class="mt-10 flex flex-wrap items-center gap-4">
                            <a
                                href="#features"
                                class="kp-btn kp-btn-primary px-7 py-3.5 text-base"
                            >
                                See what's inside
                                <svg
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    stroke-width="2"
                                    stroke-linecap="round"
                                    stroke-linejoin="round"
                                    aria-hidden="true"
                                ><path :d="icons.arrowDown" /></svg>
                            </a>
                            <a
                                :href="GITHUB_URL"
                                target="_blank"
                                rel="noopener noreferrer"
                                class="kp-btn kp-btn-secondary px-7 py-3.5 text-base"
                            >
                                <GithubIcon />
                                Follow on GitHub
                            </a>
                        </div>
                    </div>

                    <div class="mt-16 sm:mt-20">
                        <LayoutMock />
                    </div>
                </div>
            </section>

            <!-- Features -->
            <section
                id="features"
                class="kp-groove kp-section-surface scroll-mt-20 py-20 sm:py-28"
            >
                <div class="mx-auto max-w-6xl px-6 sm:px-8">
                    <div class="max-w-2xl">
                        <h2 class="text-4xl text-ink-50 sm:text-5xl">
                            Built for the shell, not the widget.
                        </h2>
                        <p class="mt-4 text-lg leading-relaxed text-ink-300">
                            Most docking libraries stop at panels and tabs. Karapax is aimed at the whole app
                            frame: rails, workspaces, focus and the keyboard.
                        </p>
                    </div>

                    <div class="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                        <article
                            v-for="f in features"
                            :key="f.title"
                            class="kp-card rounded-2xl p-6"
                        >
                            <div class="flex items-start justify-between gap-4">
                                <span class="kp-icon-surface inline-flex size-11 items-center justify-center rounded-xl text-violet-300">
                                    <svg
                                        viewBox="0 0 24 24"
                                        class="size-5"
                                        fill="none"
                                        stroke="currentColor"
                                        stroke-width="2"
                                        stroke-linecap="round"
                                        stroke-linejoin="round"
                                        aria-hidden="true"
                                    ><path :d="icons[f.icon]" /></svg>
                                </span>
                                <span
                                    class="rounded-full px-2.5 py-1 text-xs font-bold"
                                    :class="f.status === 'Available' ? 'bg-violet-500/15 text-violet-200' : 'bg-ink-800 text-ink-400'"
                                >
                                    {{ f.status }}
                                </span>
                            </div>
                            <h3 class="mt-5 text-xl text-ink-50">
                                {{ f.title }}
                            </h3>
                            <p class="mt-2 leading-relaxed text-ink-300">
                                {{ f.body }}
                            </p>
                        </article>
                    </div>

                    <!-- Primitives + packages -->
                    <div class="kp-callout mt-12 grid gap-8 rounded-2xl p-8 lg:grid-cols-[1fr_auto] lg:items-center">
                        <div>
                            <h3 class="text-2xl text-ink-50">
                                Three primitives, two packages.
                            </h3>
                            <ul class="mt-5 grid gap-4 sm:grid-cols-3">
                                <li
                                    v-for="p in primitives"
                                    :key="p.name"
                                >
                                    <span class="font-bold text-violet-200">{{ p.name }}</span>
                                    <span class="block text-sm text-ink-400">{{ p.detail }}</span>
                                </li>
                            </ul>
                        </div>
                        <div class="space-y-2 font-mono text-sm">
                            <div class="rounded-lg bg-ink-950/70 px-4 py-2.5 ring-1 ring-white/5">
                                <span class="text-violet-300">@karapax/core</span>
                                <span class="ml-3 text-ink-500">engine</span>
                            </div>
                            <div class="rounded-lg bg-ink-950/70 px-4 py-2.5 ring-1 ring-white/5">
                                <span class="text-violet-300">@karapax/vue</span>
                                <span class="ml-3 text-ink-500">Vue 3 adapter</span>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            <!-- Roadmap -->
            <section
                id="roadmap"
                class="kp-groove scroll-mt-20 py-20 sm:py-28"
            >
                <div class="mx-auto max-w-6xl px-6 sm:px-8">
                    <div class="max-w-2xl">
                        <h2 class="text-4xl text-ink-50 sm:text-5xl">
                            Roadmap
                        </h2>
                        <p class="mt-4 text-lg leading-relaxed text-ink-300">
                            Karapax ships in waves. It is not on npm yet. Follow along on GitHub to catch the
                            first release.
                        </p>
                    </div>

                    <ol class="mt-12 grid gap-8 md:grid-cols-2 lg:grid-cols-4">
                        <li
                            v-for="step in roadmap"
                            :key="step.wave"
                            class="flex gap-4"
                        >
                            <div
                                class="kp-pillar-bar shrink-0"
                                :class="step.state === 'planned' ? 'opacity-30' : step.state === 'next' ? 'opacity-70' : ''"
                                aria-hidden="true"
                            />
                            <div>
                                <p class="text-sm font-bold uppercase tracking-wider text-ink-400">
                                    {{ step.wave }}
                                    <span
                                        v-if="step.state === 'done'"
                                        class="ml-1.5 text-violet-300"
                                    >· Done</span>
                                    <span
                                        v-else-if="step.state === 'next'"
                                        class="ml-1.5 text-violet-300/80"
                                    >· Next</span>
                                </p>
                                <h3 class="mt-1.5 text-xl text-ink-50">
                                    {{ step.title }}
                                </h3>
                                <p class="mt-2 text-sm leading-relaxed text-ink-300">
                                    {{ step.body }}
                                </p>
                            </div>
                        </li>
                    </ol>
                </div>
            </section>
        </main>

        <footer class="kp-groove kp-footer-surface">
            <div class="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-12 sm:flex-row sm:items-center sm:justify-between sm:px-8">
                <div class="flex items-center gap-3">
                    <KarapaxMark class="size-8" />
                    <div>
                        <p class="font-display text-lg uppercase tracking-wide text-ink-50">
                            Karapax
                        </p>
                        <p class="text-sm text-ink-400">
                            © {{ year }} Karapax contributors · MIT License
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
