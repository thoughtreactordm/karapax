import { afterEach, describe, expect, test } from 'vitest';
import '../../../structure.css';
import { DockComponent } from '../../dock/dockComponent';
import type { DockApi } from '../../api/component.api';
import type { DockGroupPanel } from '../../dock/dockGroupPanel';
import type { EdgeGroupOptions, EdgeGroupPosition } from '../../dock/dockShell';
import type { DockComponentOptions } from '../../dock/options';
import type { IContentRenderer } from '../../dock/types';

/**
 * W1-20 keyboard commands against real layout: spatial focus on irregular
 * grids (nested splits, uneven sizes, edge rails) in every direction, and
 * auto-hide rails collapsing again once focus leaves them.
 */

const WIDTH = 1000;
const HEIGHT = 700;
const CLOSE_DELAY = 60;

class Content implements IContentRenderer {
    readonly element = document.createElement('div');

    constructor(id: string) {
        this.element.style.height = '100%';
        this.element.dataset.content = id;
    }

    init(): void {
        //
    }
}

let host: HTMLElement | undefined;
let dock: DockComponent | undefined;

afterEach(() => {
    dock?.dispose();
    host?.remove();
    dock = undefined;
    host = undefined;
});

function createDock(options: Partial<DockComponentOptions> = {}): DockApi {
    host = document.createElement('div');
    host.style.cssText = `position:absolute;left:10px;top:10px;width:${WIDTH}px;height:${HEIGHT}px;`;
    document.body.appendChild(host);
    dock = new DockComponent(host, {
        createComponent: (o) => new Content(o.id),
        disableAutoResizing: true,
        ...options,
    });
    dock.layout(WIDTH, HEIGHT);
    return dock.api;
}

function add(api: DockApi, id: string, position?: any): void {
    api.addPanel({ id, component: 'default', position });
}

function rail(
    api: DockApi,
    position: EdgeGroupPosition,
    options: Partial<EdgeGroupOptions> = {}
): DockGroupPanel {
    api.addEdgeGroup(position, { id: `${position}-rail`, initialSize: 160, ...options });
    add(api, position, { referenceGroup: `${position}-rail`, direction: 'within' });
    return api.getPanel(position)!.group;
}

async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
    }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Focus `from`, run focus(direction), return the focused panel id. */
function step(api: DockApi, from: string, direction: 'left' | 'right' | 'up' | 'down'): string | undefined {
    api.getPanel(from)!.api.setActive();
    const moved = api.commands.focus(direction);
    return moved ? api.activePanel?.id : undefined;
}

describe('spatial focus in a real browser', () => {
    /**
     *  ┌──────── top rail ────────┐
     *  │ a (wide)  │ b            │  right
     *  │           ├──────┬───────┤  rail
     *  │───────────┤ c    │ d     │
     *  │ e (short) │      ├───────┤
     *  │           │      │ f     │
     *  └───────── bottom rail ────┘
     *  left rail full height
     */
    function irregular(): DockApi {
        const api = createDock();
        add(api, 'a');
        add(api, 'b', { referencePanel: 'a', direction: 'right' });
        add(api, 'e', { referencePanel: 'a', direction: 'below' });
        add(api, 'c', { referencePanel: 'b', direction: 'below' });
        add(api, 'd', { referencePanel: 'c', direction: 'right' });
        add(api, 'f', { referencePanel: 'd', direction: 'below' });
        rail(api, 'left');
        rail(api, 'right');
        rail(api, 'top', { initialSize: 60 });
        rail(api, 'bottom', { initialSize: 60 });
        api.getPanel('a')!.group.api.setSize({ width: 380, height: 380 });
        api.getPanel('b')!.group.api.setSize({ height: 200 });
        api.getPanel('d')!.group.api.setSize({ height: 120 });
        return api;
    }

    test('the layout is irregular', async () => {
        const api = irregular();
        await settle();
        const r = (id: string) => api.getPanel(id)!.group.element.getBoundingClientRect();
        expect(r('a').bottom).not.toBeCloseTo(r('b').bottom, 0);
        expect(r('c').top).toBeCloseTo(r('b').bottom, 0);
        expect(r('a').width).toBeGreaterThan(r('d').width);
    });

    test('every direction from every group', async () => {
        const api = irregular();
        await settle();
        const expected: Record<string, Partial<Record<'left' | 'right' | 'up' | 'down', string>>> = {
            a: { left: 'left', right: 'b', up: 'top', down: 'e' },
            b: { left: 'a', right: 'right', up: 'top', down: 'c' },
            // c overlaps a (180px) more than e (150px).
            c: { left: 'a', right: 'f', up: 'b', down: 'bottom' },
            d: { left: 'c', right: 'right', up: 'b', down: 'f' },
            e: { left: 'left', right: 'c', up: 'a', down: 'bottom' },
            f: { left: 'c', right: 'right', up: 'd', down: 'bottom' },
            left: { right: 'a' },
            right: { left: 'f' },
            top: { left: 'left', right: 'right', down: 'a' },
            bottom: { left: 'left', right: 'right', up: 'e' },
        };
        const results: Record<string, Record<string, string | undefined>> = {};
        for (const [from, directions] of Object.entries(expected)) {
            results[from] = {};
            for (const direction of Object.keys(directions) as ('left' | 'right' | 'up' | 'down')[]) {
                results[from][direction] = step(api, from, direction);
            }
        }
        expect(results).toEqual(expected);
        // Nothing beyond the screen edges.
        expect(step(api, 'left', 'left')).toBeUndefined();
        expect(step(api, 'top', 'up')).toBeUndefined();
    });

    test('focus lands DOM focus in the target content', async () => {
        const api = irregular();
        await settle();
        step(api, 'a', 'right');
        const content = document.activeElement as HTMLElement;
        expect(api.getPanel('b')!.group.element.contains(content)).toBe(true);
        expect(content.querySelector('[data-content="b"]')).not.toBeNull();
    });

    test('resize moves exactly one edge, in pixels', async () => {
        const api = irregular();
        await settle();
        const r = (id: string) => api.getPanel(id)!.group.element.getBoundingClientRect();
        const before = { c: r('c'), d: r('d'), a: r('a') };
        api.getPanel('c')!.api.setActive();
        expect(api.commands.resize('right', 30)).toBe(true);
        await settle();
        expect(r('c').width).toBeCloseTo(before.c.width + 30, 0);
        expect(r('d').left).toBeCloseTo(before.d.left + 30, 0);
        expect(r('a').width).toBeCloseTo(before.a.width, 0);
    });
});

describe('rails and focus', () => {
    test('focusing toward a collapsed auto-hide rail reveals it; it collapses once focus leaves', async () => {
        const api = createDock();
        add(api, 'main');
        const left = rail(api, 'left', {
            autoHide: { closeDelay: CLOSE_DELAY },
        });
        await settle();
        expect(left.api.isCollapsed()).toBe(true);

        api.getPanel('main')!.api.setActive();
        expect(api.commands.focus('left')).toBe(true);
        await settle();
        expect(api.activeGroup).toBe(left);
        expect(left.api.isCollapsed()).toBe(false);
        expect(left.element.contains(document.activeElement)).toBe(true);

        // Still open while focus is inside.
        await wait(CLOSE_DELAY * 3);
        expect(left.api.isCollapsed()).toBe(false);

        expect(api.commands.focus('right')).toBe(true);
        expect(api.activePanel?.id).toBe('main');
        await wait(CLOSE_DELAY * 3);
        expect(left.api.isCollapsed()).toBe(true);
        // The reveal was transient: nothing to undo.
        expect(api.history.canUndo).toBe(false);
    });

    test('moveToNext from an active rail does not throw (P6)', async () => {
        const api = createDock();
        add(api, 'a');
        add(api, 'b', { referencePanel: 'a', direction: 'right' });
        rail(api, 'right');
        await settle();
        api.getPanel('right')!.api.setActive();
        expect(() => api.moveToNext()).not.toThrow();
        expect(api.activePanel?.id).toBe('a');
        api.getPanel('right')!.api.setActive();
        expect(() => api.moveToPrevious()).not.toThrow();
        expect(api.activePanel?.id).toBe('b');
    });
});
