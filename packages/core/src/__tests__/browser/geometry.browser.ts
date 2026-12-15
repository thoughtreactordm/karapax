import { afterEach, describe, expect, test } from 'vitest';
import '../../../structure.css';
import { DockComponent } from '../../dock/dockComponent';
import type {
    DockComponentOptions,
    DockHeaderPosition,
} from '../../dock/options';
import type { IContentRenderer } from '../../dock/types';

const SIDES: DockHeaderPosition[] = ['top', 'bottom', 'left', 'right'];
const WIDTH = 900;
const HEIGHT = 600;

class Content implements IContentRenderer {
    readonly element = document.createElement('div');

    constructor(wide: boolean) {
        if (wide) {
            // Unbreakable content far wider and taller than any group.
            const inner = document.createElement('div');
            inner.style.width = '5000px';
            inner.style.height = '5000px';
            this.element.appendChild(inner);
        } else {
            this.element.style.height = '100%';
        }
    }

    init(): void {
        //
    }
}

let host: HTMLElement | undefined;
let dock: DockComponent | undefined;

function createDock(options: Partial<DockComponentOptions> = {}): DockComponent {
    host = document.createElement('div');
    host.style.cssText = `position:absolute;left:20px;top:30px;width:${WIDTH}px;height:${HEIGHT}px;`;
    document.body.appendChild(host);

    dock = new DockComponent(host, {
        createComponent: (o) => new Content(o.name === 'wide'),
        disableAutoResizing: true,
        ...options,
    });
    dock.layout(WIDTH, HEIGHT);
    return dock;
}

/** Two frames: the overlay positions itself in a rAF after a microtask. */
async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
    }
}

function rectOf(element: Element): {
    left: number;
    top: number;
    width: number;
    height: number;
} {
    const { left, top, width, height } = element.getBoundingClientRect();
    return { left, top, width, height };
}

function expectRectsEqual(a: Element, b: Element): void {
    const ra = rectOf(a);
    const rb = rectOf(b);
    for (const key of ['left', 'top', 'width', 'height'] as const) {
        expect(Math.abs(ra[key] - rb[key]), key).toBeLessThan(0.5);
    }
}

function drag(sash: HTMLElement, dx: number, dy: number): void {
    const { left, top, width, height } = sash.getBoundingClientRect();
    const x = left + width / 2;
    const y = top + height / 2;
    const init = { bubbles: true, pointerId: 1, isPrimary: true };
    sash.dispatchEvent(
        new PointerEvent('pointerdown', { ...init, clientX: x, clientY: y })
    );
    document.dispatchEvent(
        new PointerEvent('pointermove', {
            ...init,
            clientX: x + dx,
            clientY: y + dy,
        })
    );
    document.dispatchEvent(
        new PointerEvent('pointerup', {
            ...init,
            clientX: x + dx,
            clientY: y + dy,
        })
    );
}

afterEach(() => {
    dock?.dispose();
    host?.remove();
    dock = undefined;
    host = undefined;
});

describe('strip-side geometry', () => {
    test.each(SIDES)(
        'render overlay rect equals the content rect with the strip on the %s',
        async (side) => {
            const d = createDock({ defaultHeaderPosition: side });
            const panel = d.addPanel({
                id: 'always',
                component: 'default',
                renderer: 'always',
            });
            await settle();

            const content = panel.group.element.querySelector(
                '.kx-content-container'
            )!;
            const strip = panel.group.element.querySelector(
                '.kx-tabs-and-actions-container'
            )!;
            const overlay = panel.view.content.element.parentElement!;

            expect(overlay.classList.contains('kx-render-overlay')).toBe(true);
            expect(overlay.dataset.stripSide).toBe(side);
            expectRectsEqual(overlay, content);

            // The strip really is on that side of the content, so the
            // overlay never covers it.
            const s = rectOf(strip);
            const c = rectOf(content);
            expect(s.width * s.height).toBeGreaterThan(0);
            if (side === 'top') expect(s.top + s.height).toBeLessThanOrEqual(c.top + 0.5);
            if (side === 'bottom') expect(s.top).toBeGreaterThanOrEqual(c.top + c.height - 0.5);
            if (side === 'left') expect(s.left + s.width).toBeLessThanOrEqual(c.left + 0.5);
            if (side === 'right') expect(s.left).toBeGreaterThanOrEqual(c.left + c.width - 0.5);
        }
    );

    test('the overlay follows the content when the strip changes side', async () => {
        const d = createDock();
        const panel = d.addPanel({
            id: 'always',
            component: 'default',
            renderer: 'always',
        });
        const content = panel.group.element.querySelector(
            '.kx-content-container'
        )!;
        const overlay = panel.view.content.element.parentElement!;
        await settle();

        // top -> bottom keeps the content size and only moves it.
        for (const side of ['bottom', 'left', 'right', 'top'] as const) {
            panel.group.api.setHeaderPosition(side);
            await settle();
            expect(overlay.dataset.stripSide).toBe(side);
            expectRectsEqual(overlay, content);
        }
    });

    test.each(SIDES)(
        'wide content does not overflow a group with the strip on the %s',
        async (side) => {
            const d = createDock({ defaultHeaderPosition: side });
            const wide = d.addPanel({ id: 'wide', component: 'wide' });
            const other = d.addPanel({
                id: 'other',
                component: 'default',
                position: { direction: 'right' },
            });
            await settle();

            const group = rectOf(wide.group.element);
            const content = rectOf(
                wide.group.element.querySelector('.kx-content-container')!
            );
            const strip = rectOf(
                wide.group.element.querySelector(
                    '.kx-tabs-and-actions-container'
                )!
            );

            // The group keeps its half of the grid...
            expect(group.width).toBeCloseTo(WIDTH / 2, 0);
            expect(group.height).toBeCloseTo(HEIGHT, 0);
            // ...the content container stays inside it...
            expect(content.left).toBeGreaterThanOrEqual(group.left - 0.5);
            expect(content.top).toBeGreaterThanOrEqual(group.top - 0.5);
            expect(content.left + content.width).toBeLessThanOrEqual(
                group.left + group.width + 0.5
            );
            expect(content.top + content.height).toBeLessThanOrEqual(
                group.top + group.height + 0.5
            );
            // ...the strip is not squeezed out...
            expect(strip.width).toBeGreaterThan(0);
            expect(strip.height).toBeGreaterThan(0);
            // ...and the neighbour is untouched.
            expect(rectOf(other.group.element).left).toBeCloseTo(
                group.left + group.width,
                0
            );
        }
    );
});

describe('flush and spaced', () => {
    test.each([
        ['flush', 0],
        ['spaced', 8],
    ] as const)('%s lays groups out %ipx apart', async (spacing, gap) => {
        const d = createDock({ spacing });
        const a = d.addPanel({ id: 'a', component: 'default' });
        const b = d.addPanel({
            id: 'b',
            component: 'default',
            position: { direction: 'right' },
        });
        const c = d.addPanel({
            id: 'c',
            component: 'default',
            position: { referencePanel: 'b', direction: 'below' },
        });
        await settle();

        expect(d.rootElement.dataset.spacing).toBe(spacing);
        expect(d.rootElement.style.getPropertyValue('--kx-gap')).toBe(`${gap}px`);

        const ra = rectOf(a.group.element);
        const rb = rectOf(b.group.element);
        const rc = rectOf(c.group.element);
        expect(rb.left - (ra.left + ra.width)).toBeCloseTo(gap, 0);
        expect(rc.top - (rb.top + rb.height)).toBeCloseTo(gap, 0);
        expect(ra.width + gap + rb.width).toBeCloseTo(WIDTH, 0);
        expect(rb.height + gap + rc.height).toBeCloseTo(HEIGHT, 0);
    });

    test.each(['flush', 'spaced'] as const)(
        '%s: dragging a sash resizes both neighbours and keeps the gap',
        async (spacing) => {
            const gap = spacing === 'spaced' ? 8 : 0;
            const d = createDock({ spacing });
            const a = d.addPanel({ id: 'a', component: 'default' });
            const b = d.addPanel({
                id: 'b',
                component: 'default',
                position: { direction: 'right' },
            });
            await settle();

            const sash = d.element.querySelector<HTMLElement>('.kx-sash')!;
            const before = {
                a: rectOf(a.group.element),
                b: rectOf(b.group.element),
            };

            // The sash sits centred on the boundary between the two groups.
            const s = rectOf(sash);
            const boundary = before.a.left + before.a.width + gap / 2;
            expect(s.left + s.width / 2).toBeCloseTo(boundary, 0);

            // Its hit area covers the whole gap when spaced.
            const hit = getComputedStyle(sash, '::before');
            if (spacing === 'spaced') {
                expect(hit.content).not.toBe('none');
                expect(Number.parseFloat(hit.width)).toBeCloseTo(gap, 0);
            }
            const probe = document.elementFromPoint(
                before.a.left + before.a.width + gap / 2,
                s.top + s.height / 2
            );
            expect(probe).toBe(sash);
            if (gap > 0) {
                for (const x of [1, gap - 1]) {
                    expect(
                        document.elementFromPoint(
                            before.a.left + before.a.width + x,
                            s.top + s.height / 2
                        )
                    ).toBe(sash);
                }
            }

            drag(sash, 100, 0);
            await settle();

            const after = {
                a: rectOf(a.group.element),
                b: rectOf(b.group.element),
            };
            expect(after.a.width).toBeCloseTo(before.a.width + 100, 0);
            expect(after.b.width).toBeCloseTo(before.b.width - 100, 0);
            expect(after.b.left - (after.a.left + after.a.width)).toBeCloseTo(
                gap,
                0
            );
            expect(sash.hasAttribute('data-dragging')).toBe(false);
        }
    );

    test('switching spacing at runtime relays the grid', async () => {
        const d = createDock();
        const a = d.addPanel({ id: 'a', component: 'default' });
        const b = d.addPanel({
            id: 'b',
            component: 'default',
            position: { direction: 'right' },
        });
        await settle();
        const gapBetween = () => {
            const ra = rectOf(a.group.element);
            return rectOf(b.group.element).left - (ra.left + ra.width);
        };
        expect(gapBetween()).toBeCloseTo(0, 0);

        d.updateOptions({ spacing: 'spaced' });
        await settle();
        expect(gapBetween()).toBeCloseTo(8, 0);

        d.updateOptions({
            theme: { name: 'host', className: '', gap: 12 },
        });
        await settle();
        expect(gapBetween()).toBeCloseTo(12, 0);
        expect(d.rootElement.style.getPropertyValue('--kx-gap')).toBe('12px');

        d.updateOptions({ spacing: 'flush' });
        await settle();
        expect(gapBetween()).toBeCloseTo(0, 0);
        expect(d.rootElement.dataset.spacing).toBe('flush');
    });
});
