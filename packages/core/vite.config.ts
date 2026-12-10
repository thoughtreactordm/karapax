import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    build: {
        minify: false,
        sourcemap: true,
        lib: {
            entry: resolve(import.meta.dirname, 'src/index.ts'),
            formats: ['es'],
            fileName: 'index',
        },
    },
    test: {
        environment: 'jsdom',
        globals: true,
        setupFiles: [
            'src/__tests__/__mocks__/resizeObserver.ts',
            'src/__tests__/__mocks__/pointerEvent.ts',
            'src/__tests__/__mocks__/setup.ts',
        ],
        include: ['src/**/*.{spec,test}.ts', 'test/**/*.spec.ts'],
        environmentOptions: {
            // Jest's jsdom default; several inherited tests assume this origin.
            jsdom: { url: 'http://localhost/' },
        },
        fakeTimers: {
            // Match Jest's modern fake timers, which the inherited tests were
            // written against (Vitest leaves the microtask queue real by default).
            toFake: [
                'setTimeout',
                'clearTimeout',
                'setInterval',
                'clearInterval',
                'setImmediate',
                'clearImmediate',
                'Date',
                'performance',
                'requestAnimationFrame',
                'cancelAnimationFrame',
                'requestIdleCallback',
                'cancelIdleCallback',
                'queueMicrotask',
            ],
        },
        coverage: {
            provider: 'v8',
            include: ['src/**/*.ts'],
            exclude: ['src/**/*.spec.ts', 'src/**/__tests__/**', 'test/**'],
        },
    },
});
