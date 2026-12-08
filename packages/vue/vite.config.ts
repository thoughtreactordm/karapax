import { resolve } from 'node:path';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    plugins: [vue()],
    resolve: {
        // Tests and dev resolve the core from source; the library build keeps
        // it external and consumers get the published package.
        alias: {
            '@karapax/core': resolve(import.meta.dirname, '../core/src/index.ts'),
        },
    },
    build: {
        minify: false,
        sourcemap: true,
        lib: {
            entry: resolve(import.meta.dirname, 'src/index.ts'),
            formats: ['es'],
            fileName: 'index',
        },
        rollupOptions: {
            external: ['vue', '@karapax/core'],
        },
    },
    test: {
        globals: true,
        environment: 'jsdom',
        include: ['src/**/*.spec.ts'],
        setupFiles: ['src/__tests__/__mocks__/resizeObserver.vitest.ts'],
    },
});
