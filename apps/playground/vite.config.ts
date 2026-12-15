import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

const pkg = (path: string) => resolve(import.meta.dirname, '../../packages', path);

export default defineConfig({
    plugins: [vue(), tailwindcss()],
    resolve: {
        // Exact-match aliases so `@karapax/core/structure.css` is not rewritten
        // into a path under `src/index.ts`.
        alias: [
            { find: /^@karapax\/core\/structure\.css$/, replacement: pkg('core/structure.css') },
            { find: /^@karapax\/core$/, replacement: pkg('core/src/index.ts') },
            { find: /^@karapax\/vue$/, replacement: pkg('vue/src/index.ts') },
        ],
    },
});
