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

    test('undo and redo: gestures are steps, API additions survive, the iframe never reloads', async () => {
        const { page, errors } = await open('undo-redo');
        const tab = (title: string) => page.locator('.kx-tab', { hasText: title });
        const undo = page.getByTestId('undo');
        const redo = page.getByTestId('redo');
        // The live panel's group (its content sits in the overlay, which
        // follows the layout a frame later).
        const liveWidth = async () =>
            (await page.locator('.kx-groupview', { has: tab('Live (always)') }).boundingBox())!.width;
        expect(await undo.isDisabled()).toBe(true);

        // A real gesture: close a tab with its close button.
        await page.getByRole('button', { name: 'Close Search' }).click();
        await expect.poll(() => tab('Search').count()).toBe(0);
        // A plain API call in between is not a step.
        await page.getByTestId('api-step').click();
        await tab('api-1').waitFor();

        // A real sash drag is one step, however far it moves.
        const start = await liveWidth();
        const live = (await page.locator('.kx-groupview', { has: tab('Live (always)') }).boundingBox())!;
        const edge = live.x + live.width;
        const box = await page.locator('.kx-sash').evaluateAll((els, x) => {
            const rects = els
                .map((el) => el.getBoundingClientRect())
                .filter((r) => r.height > 100 && r.width > 0 && r.width < 20);
            rects.sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x));
            const r = rects[0];
            return { x: r.x, y: r.y, width: r.width, height: r.height };
        }, edge);
        // Grab the sash's right-hand part: the group to its left overlaps
        // its left edge.
        const grabX = box.x + box.width - 1;
        // A quarter of the way down: the right column's own sash crosses
        // this one half way.
        const y = box.y + box.height / 4;
        await page.mouse.move(grabX, y);
        await page.mouse.down();
        await page.locator('.kx-sash[data-dragging]').waitFor();
        for (const dx of [40, 80, 120, 160]) {
            await page.mouse.move(grabX + dx, y);
        }
        await page.mouse.up();
        await expect.poll(liveWidth).toBeGreaterThan(start + 100);
        const dragged = await liveWidth();

        await undo.click();
        await expect.poll(liveWidth).toBeCloseTo(start, 0);
        await undo.click();
        await tab('Search').waitFor();
        expect(await undo.isDisabled()).toBe(true);
        // Undo left the API-added panel alone.
        expect(await tab('api-1').count()).toBe(1);

        await redo.click();
        await redo.click();
        await expect.poll(() => tab('Search').count()).toBe(0);
        await expect.poll(liveWidth).toBeCloseTo(dragged, 0);
        expect(await redo.isDisabled()).toBe(true);

        const panel = page.getByTestId('panel-live');
        expect(await panel.getByTestId('mounts').textContent()).toContain('1');
        expect(await panel.getByTestId('loads').textContent()).toContain('1');
        expect(errors).toEqual([]);
        await page.close();
    });

    test('keyboard commands: host keys drive focus, move, split, rails and undo', async () => {
        const { page, errors } = await open('keyboard-commands');
        const tab = (title: string) => page.locator('.kx-tab', { hasText: title });
        const groupOf = (title: string) => page.locator('.kx-groupview', { has: tab(title) });
        const activeTab = () =>
            page.locator('.kx-groupview[data-active] .kx-tab[data-active]').first().textContent();
        const focusedGroupHas = (title: string) =>
            page.evaluate(
                (t) =>
                    [...document.querySelectorAll('.kx-groupview')]
                        .find((g) => g.contains(document.activeElement))
                        ?.textContent?.includes(t) ?? false,
                title
            );

        // Click into Editor's content, then navigate by keyboard.
        await page.getByTestId('panel-editor').click();
        await page.keyboard.press('Alt+ArrowRight');
        await expect.poll(activeTab).toContain('Preview');
        expect(await focusedGroupHas('Preview')).toBe(true);
        await page.keyboard.press('Alt+ArrowDown');
        await expect.poll(activeTab).toContain('Output');

        // Move the Output tab up into Preview's group.
        await page.keyboard.press('Alt+Shift+ArrowUp');
        await expect.poll(() => groupOf('Preview').locator('.kx-tab', { hasText: 'Output' }).count()).toBe(1);

        // Focusing left past Editor reveals the auto-hide Files rail.
        await page.keyboard.press('Alt+ArrowLeft');
        await page.keyboard.press('Alt+ArrowLeft');
        await expect.poll(activeTab).toContain('Files');
        const rail = page.locator('[data-testid="kx-edge-group-left-rail"]');
        await expect.poll(async () => (await rail.boundingBox())!.width).toBeGreaterThan(150);

        // A bare split asks the host hook, which spawns a scratch card.
        await page.keyboard.press('Alt+ArrowRight');
        await page.keyboard.press('Alt+s');
        await tab('scratch-1').waitFor();
        await expect.poll(activeTab).toContain('scratch-1');

        // The palette runs a command by id.
        await page.getByTestId('palette').selectOption('dock.toggleEdgeRight');
        await page.getByTestId('palette-run').click();
        await expect.poll(activeTab).toContain('Outline');

        // Each command is one undo step: the rail expansion, then the split.
        const rightRail = page.locator('[data-testid="kx-edge-group-right-rail"]');
        const railWidth = async () => (await rightRail.boundingBox())!.width;
        expect(await railWidth()).toBeGreaterThan(150);
        await page.getByTestId('panel-editor').click();
        await page.keyboard.press('Control+z');
        await expect.poll(railWidth).toBeLessThan(100);
        expect(await tab('scratch-1').count()).toBe(1);
        await page.keyboard.press('Control+z');
        await expect.poll(() => tab('scratch-1').count()).toBe(0);

        expect(errors).toEqual([]);
        await page.close();
    });

    test('occlusion: the native stand-in follows its panel, hides during a sash drag and under an overlay rail; a custom MIME drop lands', async () => {
        const { page, errors } = await open('occlusion');
        const status = page.getByTestId('native-status');
        const nativeView = page.getByTestId('native-view');
        await expect.poll(() => status.textContent()).toContain('shown');
        const before = (await nativeView.boundingBox())!;

        // Drag the vertical sash between the native panel and the iframe
        // panel 150px left. Synthetic pointer events, as in the core
        // geometry tests: Playwright's mouse doesn't move playground sashes
        // (seen on main before W1-21 too).
        await page.evaluate(() => {
            const sash = [...document.querySelectorAll<HTMLElement>('.kx-dock .kx-sash')].find((el) => {
                const r = el.getBoundingClientRect();
                return r.height > r.width;
            })!;
            const r = sash.getBoundingClientRect();
            const init = { bubbles: true, pointerId: 1, isPrimary: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
            sash.dispatchEvent(new PointerEvent('pointerdown', init));
            document.dispatchEvent(new PointerEvent('pointermove', { ...init, clientX: init.clientX - 150 }));
        });

        await expect.poll(() => status.textContent()).toContain('interaction: sash');
        expect(await page.locator('.kx-shell[data-resizing]').count()).toBe(1);
        expect(await page.locator('.kx-iframe-shield').count()).toBeGreaterThan(0);

        await page.evaluate(() => document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 })));
        await expect.poll(() => status.textContent()).toContain('shown');
        expect(await page.locator('.kx-iframe-shield').count()).toBe(0);
        await expect.poll(async () => (await nativeView.boundingBox())!.width).toBeLessThan(before.width - 100);
        expect(await page.getByTestId('interaction-status').textContent()).toContain('starts 1 / ends 1');

        // Revealing the overlay rail over the native panel reports coveredBy.
        await page.locator('.kx-tab', { hasText: 'Explorer' }).click();
        await expect.poll(() => status.textContent()).toContain('covered by edge-rail:left');
        await page.getByTestId('panel-notes').click();
        await expect.poll(() => status.textContent()).toContain('shown');

        // Drag the custom MIME chip onto the Notes panel. (Playwright's
        // dragTo moves in one step, which fires no dragover.)
        const chip = (await page.getByTestId('mime-chip').boundingBox())!;
        const notes = (await page.getByTestId('panel-notes').boundingBox())!;
        await page.mouse.move(chip.x + chip.width / 2, chip.y + chip.height / 2);
        await page.mouse.down();
        await page.mouse.move(notes.x + notes.width / 2, notes.y + notes.height / 2, { steps: 12 });
        await page.mouse.move(notes.x + notes.width / 2 + 5, notes.y + notes.height / 2, { steps: 2 });
        expect(await page.locator('.kx-iframe-shield').count()).toBeGreaterThan(0);
        expect(await page.getByTestId('panel-notes').locator('xpath=ancestor::*[contains(@class,"kx-content-container")]').locator('.kx-drop-target-selection').count()).toBe(1);
        await page.mouse.up();
        await page.locator('.kx-tab', { hasText: 'Dropped #1' }).waitFor();
        await expect.poll(() => page.getByTestId('interaction-status').textContent()).toContain('starts 2 / ends 2');

        expect(errors).toEqual([]);
        await page.close();
    });

    test('drop compass: a drag lands on the zone under the pointer; refused targets are hidden; move mode by keyboard', async () => {
        const { page, errors } = await open('drop-compass');
        const tab = (title: string) => page.locator('.kx-tab', { hasText: title });
        const groupOf = (title: string) => page.locator('.kx-groupview', { has: tab(title) });
        const contentOf = (id: string) =>
            page.getByTestId(`panel-${id}`).locator('xpath=ancestor::*[contains(@class,"kx-content-container")]');
        const centre = async (locator: ReturnType<Page['locator']>) => {
            const box = (await locator.boundingBox())!;
            return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        };

        // Drag Readme over Preview: the group compass and the outer-edge targets show.
        const from = await centre(tab('Readme'));
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        const over = await centre(contentOf('preview'));
        await page.mouse.move(over.x, over.y, { steps: 12 });
        const preview = contentOf('preview');
        await expect.poll(() => preview.locator('[data-compass-zone]').count()).toBe(5);
        expect(await page.locator(".kx-compass[data-compass='root'] [data-compass-zone]").count()).toBe(4);

        // The chat zone refuses Readme: no targets over it.
        const chat = await centre(contentOf('chat'));
        await page.mouse.move(chat.x, chat.y, { steps: 8 });
        await page.mouse.move(chat.x + 3, chat.y, { steps: 2 });
        expect(await contentOf('chat').locator('.kx-compass').count()).toBe(0);

        // Back over Preview and onto its left zone.
        await page.mouse.move(over.x, over.y, { steps: 8 });
        const left = await centre(preview.locator("[data-compass-zone='left']"));
        await page.mouse.move(left.x, left.y, { steps: 4 });
        await expect.poll(() => preview.locator("[data-compass-zone='left'][data-hover]").count()).toBe(1);
        await page.mouse.up();

        await expect.poll(() => page.locator('.kx-compass').count()).toBe(0);
        const readme = (await groupOf('Readme').boundingBox())!;
        const previewBox = (await groupOf('Preview').boundingBox())!;
        expect(readme.x + readme.width).toBeLessThanOrEqual(previewBox.x + 1);
        expect(await groupOf('Editor').locator('.kx-tab').count()).toBe(1);

        // Keyboard: move Terminal to the layout's top edge.
        await page.getByTestId('panel-terminal').click();
        await page.keyboard.press('Alt+Shift+M');
        expect(await page.locator('[data-move-mode]').count()).toBe(1);
        // Up past the groups above (Chat's zone refuses Terminal) to the edge.
        for (let i = 0; i < 4; i++) {
            await page.keyboard.press('ArrowUp');
        }
        await expect.poll(() => page.getByTestId('move-mode').textContent()).toContain('layout edge top');
        expect(await page.locator(".kx-compass[data-compass='root'] [data-compass-zone='top'][data-hover]").count()).toBe(1);
        await page.keyboard.press('Enter');
        await expect.poll(() => page.locator('[data-move-mode]').count()).toBe(0);
        const terminal = (await groupOf('Terminal').boundingBox())!;
        const dock = (await page.locator('.kx-dock').first().boundingBox())!;
        expect(terminal.width).toBeGreaterThan(dock.width - 20);

        expect(errors).toEqual([]);
        await page.close();
    });
});
