import { resolve } from 'node:path';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    plugins: [vue()],
    resolve: {
        alias: {
            '@karapax/core': resolve(import.meta.dirname, '../../packages/core/src/index.ts'),
            '@karapax/vue': resolve(import.meta.dirname, '../../packages/vue/src/index.ts'),
        },
    },
});
