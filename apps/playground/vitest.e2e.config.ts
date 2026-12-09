import { defineConfig } from 'vitest/config';

/** Browser smoke tests: each file starts its own Vite server and Chromium. */
export default defineConfig({
    test: {
        include: ['e2e/**/*.e2e.ts'],
        environment: 'node',
        testTimeout: 30_000,
        hookTimeout: 60_000,
    },
});
