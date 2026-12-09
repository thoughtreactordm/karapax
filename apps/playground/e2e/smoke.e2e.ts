import { resolve } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

/**
 * One smoke test per playground scenario: it loads, logs no console errors,
 * the event log records the dock's events, and one key interaction does
 * what the feature promises.
 */
let server: ViteDevServer;
let browser: Browser;
let base: string;

beforeAll(async () => {
    server = await createServer({
        configFile: resolve(import.meta.dirname, '../vite.config.ts'),
        root: resolve(import.meta.dirname, '..'),
        server: { port: 0, strictPort: false },
        logLevel: 'error',
    });
    await server.listen();
    base = server.resolvedUrls!.local[0].replace(/\/$/, '');
    browser = await chromium.launch();
}, 60_000);

afterAll(async () => {
    await browser?.close();
    await server?.close();
});

async function open(scenario: string, spacing = 'flush'): Promise<{ page: Page; errors: string[] }> {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    const errors: string[] = [];
    // Warnings count too: the engine warns on misuse (e.g. a placement
    // result that breaks zone or lock rules).
    page.on('console', (m) => {
        if (m.type() === 'error' || m.type() === 'warning') {
            errors.push(`${m.type()}: ${m.text()}`);
        }
    });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/#/${scenario}?spacing=${spacing}`);
    await page.getByTestId(`scenario-${scenario}`).locator('.kx-tab').first().waitFor();
    // The setup batch is logged as soon as the dock attaches.
    await page.getByTestId('event').first().waitFor();
    return { page, errors };
}

const stripSideOf = (page: Page, tabTitle: string) =>
    page
        .locator('.kx-tab', { hasText: tabTitle })
        .evaluate((el) => el.closest('.kx-groupview')?.getAttribute('data-strip-side'));

describe('playground scenarios', () => {
    test('strip sides: a group\'s strip moves from its panel, in both themes', async () => {
        for (const spacing of ['flush', 'spaced']) {
            const { page, errors } = await open('strip-sides', spacing);
            expect(await page.locator('[data-spacing]').first().getAttribute('data-spacing')).toBe(spacing);
            expect(await stripSideOf(page, 'Output')).toBe('bottom');

            await page.getByTestId('panel-bottom-3').getByRole('button', { name: 'top', exact: true }).click();

            expect(await stripSideOf(page, 'Output')).toBe('top');
            expect(errors).toEqual([]);
            await page.close();
        }
    });

    test('persistent panels: kept panels never remount or reload', async () => {
        const { page, errors } = await open('persistent-panels');
        await page.locator('.kx-tab', { hasText: 'Live A' }).click();
        await page.locator('.kx-tab', { hasText: 'Notes' }).click();
        await page.getByTestId('move-live-a').click();
        await page.getByTestId('round-trip-reuse').click();
        await page.waitForTimeout(300);

        for (const id of ['live-a', 'live-c']) {
            const panel = page.getByTestId(`panel-${id}`);
            expect(await panel.getByTestId('mounts').textContent(), `${id} mounts`).toContain('1');
            expect(await panel.getByTestId('loads').textContent(), `${id} iframe loads`).toContain('1');
        }
        expect(errors).toEqual([]);
        await page.close();
    });

    test('transactions: a failing batch rolls back; a batch is tagged with its reason', async () => {
        const { page, errors } = await open('transactions');
        const tabs = page.locator('.kx-tab');
        const before = await tabs.count();

        await page.getByTestId('batch-fail').click();
        await expect.poll(() => page.getByTestId('result').textContent()).toContain('rolled back');
        expect(await tabs.count()).toBe(before);

        await page.getByTestId('batch').click();
        await expect.poll(() => tabs.count()).toBe(before + 2);
        await expect
            .poll(() => page.getByTestId('event').filter({ hasText: 'onDidAddPanel' }).filter({ hasText: 'host:demo' }).count())
            .toBe(2);
        expect(errors).toEqual([]);
        await page.close();
    });

    test('edge rails: collapsing and expanding a rail flips data-collapsed', async () => {
        const { page, errors } = await open('edge-rails');
        const rail = page.locator('.kx-edge-group[data-edge="bottom"]');
        expect(await rail.getAttribute('data-collapsed')).toBeNull();

        await page.getByTestId('rail-bottom').getByTestId('rail-collapse').click();
        await expect.poll(() => rail.getAttribute('data-collapsed')).not.toBeNull();

        await page.getByTestId('rail-bottom').getByTestId('rail-collapse').click();
        await expect.poll(() => rail.getAttribute('data-collapsed')).toBeNull();
        expect(errors).toEqual([]);
        await page.close();
    });

    test('zones and locks: the resolver sends a new chat panel to the chat zone', async () => {
        const { page, errors } = await open('zones-locks');
        // Start from a non-chat group, so the default target would be wrong.
        await page.locator('.kx-tab', { hasText: 'Doc 3' }).click();
        await page.getByTestId('add-chat').click();

        const tab = page.locator('.kx-tab', { hasText: 'Chat 2' });
        await tab.waitFor();
        expect(await tab.evaluate((el) => el.closest('.kx-groupview')?.getAttribute('data-zone'))).toBe('chat');
        expect(await page.getByTestId('last-placement').textContent()).toContain('"zone":"chat"');
        expect(errors).toEqual([]);
        await page.close();
    });

    test('tab groups and pins: pinning leads the strip; close others keeps pinned tabs', async () => {
        const { page, errors } = await open('tab-groups-pins');
        const strip = page.locator('.kx-groupview', { has: page.locator('.kx-tab', { hasText: 'Inbox' }) }).locator('.kx-tab');

        await page.getByTestId('pin-active').click();
        await expect.poll(() => page.locator('.kx-tab[data-pinned]').allInnerTexts()).toEqual([
            expect.stringContaining('Home'),
            expect.stringContaining('Inbox'),
        ]);

        await page.getByTestId('close-others').click();
        await expect.poll(() => strip.count()).toBe(2);
        expect(errors).toEqual([]);
        await page.close();
    });
});
