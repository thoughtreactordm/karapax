import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

const pkg = (path: string) => resolve(import.meta.dirname, '../../packages', path);

export default defineConfig({
    plugins: [vue(), tailwindcss()],
    resolve: {
        // The live demos run on the workspace sources, so the site builds
        // without a package build step. Exact-match aliases keep
        // `@karapax/core/structure.css` from being rewritten into `src/`.
        alias: [
            { find: /^@karapax\/core\/structure\.css$/, replacement: pkg('core/structure.css') },
            { find: /^@karapax\/core$/, replacement: pkg('core/src/index.ts') },
            { find: /^@karapax\/vue$/, replacement: pkg('vue/src/index.ts') },
        ],
    },
});
