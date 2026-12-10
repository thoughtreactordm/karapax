<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import KarapaxMark from './KarapaxMark.vue';
import GithubIcon from './GithubIcon.vue';
import { GITHUB_URL } from '../site';

const navLinks = [
    { label: 'Examples', href: '#examples' },
    { label: 'Features', href: '#features' },
    { label: 'Quick start', href: '#quick-start' },
    { label: 'Status', href: '#status' },
];

const isScrolled = ref(false);

function updateScrolled() {
    isScrolled.value = window.scrollY > 40;
}

onMounted(() => {
    updateScrolled();
    window.addEventListener('scroll', updateScrolled, { passive: true });
});

onUnmounted(() => {
    window.removeEventListener('scroll', updateScrolled);
});
</script>

<template>
    <header class="sticky top-0 z-40">
        <div
            class="kp-header-feather"
            aria-hidden="true"
        />
        <div
            class="kp-top-bar h-1 w-full"
            aria-hidden="true"
        />
        <div
            class="mx-auto flex max-w-6xl items-center justify-between px-6 transition-[padding] duration-200 sm:px-8"
            :class="isScrolled ? 'py-3' : 'py-5'"
        >
            <a
                href="#top"
                class="group inline-flex items-center gap-3 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
                aria-label="Karapax home"
            >
                <KarapaxMark
                    class="shrink-0 transition-all duration-200 group-hover:scale-[1.04]"
                    :class="isScrolled ? 'size-8 sm:size-9' : 'size-10 sm:size-11'"
                />
                <span
                    class="kp-wordmark text-ink-50"
                    :class="isScrolled ? 'text-lg sm:text-xl' : 'text-xl sm:text-2xl'"
                    :data-compact="isScrolled ? '' : undefined"
                >
                    Karapax
                </span>
            </a>

            <nav
                class="flex items-center gap-2 sm:gap-3"
                aria-label="Primary"
            >
                <a
                    v-for="item in navLinks"
                    :key="item.href"
                    :href="item.href"
                    class="hidden rounded-md px-3 py-2 text-base font-bold text-ink-200 transition-colors whitespace-nowrap hover:text-violet-300 lg:inline-flex"
                >
                    {{ item.label }}
                </a>
                <a
                    :href="GITHUB_URL"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="kp-btn kp-btn-secondary ml-1 px-5 py-2.5 text-sm"
                >
                    <GithubIcon />
                    GitHub
                </a>
            </nav>
        </div>
    </header>
</template>
