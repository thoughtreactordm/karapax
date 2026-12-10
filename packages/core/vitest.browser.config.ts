import { playwright } from '@vitest/browser-playwright';
import type { BrowserCommand } from 'vitest/node';
import { defineConfig } from 'vitest/config';

export type RealMouseStep =
    | { type: 'move'; x: number; y: number; steps?: number }
    | { type: 'down' }
    | { type: 'up' };

/**
 * Drives Playwright's real mouse, so events go through the browser's own hit
 * testing (iframes included) instead of being dispatched by the test.
 * Coordinates are client coordinates inside the test frame.
 */
const realMouse: BrowserCommand<[steps: RealMouseStep[]]> = async (
    context,
    steps
) => {
    if (context.provider.name !== 'playwright') {
        throw new Error('realMouse needs the playwright provider');
    }
    const frame = await context.frame();
    const box = await (await frame.frameElement()).boundingBox();
    const innerWidth = await frame.evaluate(() => window.innerWidth);
    if (!box) {
        throw new Error('realMouse: the test frame is not visible');
    }
    // The orchestrator may scale the frame down to fit.
    const scale = box.width / innerWidth;
    const mouse = context.page.mouse;
    for (const step of steps) {
        if (step.type === 'move') {
            await mouse.move(box.x + step.x * scale, box.y + step.y * scale, {
                steps: step.steps ?? 1,
            });
        } else if (step.type === 'down') {
            await mouse.down();
        } else {
            await mouse.up();
        }
    }
};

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
            commands: { realMouse },
        },
    },
});
