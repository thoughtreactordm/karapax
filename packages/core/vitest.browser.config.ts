import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

/**
 * Real-browser tests for geometry that jsdom cannot compute (flex layout,
 * overflow, element rects). Run with `pnpm test:browser`; they are also part
 * of `pnpm test`. Needs the Playwright Chromium build for the pinned
 * `playwright` version (`pnpm exec playwright install chromium`).
 */
export default defineConfig({
    test: {
        include: ['src/**/*.browser.ts'],
        browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: 'chromium' }],
            viewport: { width: 1200, height: 800 },
            screenshotFailures: false,
        },
    },
});
