import { DockComponent } from '../../dock/dockComponent';
import type { DockApi } from '../../api/component.api';
import type { DockComponentOptions } from '../../dock/options';
import type { DockGroupPanel } from '../../dock/dockGroupPanel';
import type { EdgeGroupPosition } from '../../dock/dockShell';
import type { IContentRenderer } from '../../dock/types';
import type { AnnouncementEvent } from '../../dock/options';
import { Orientation } from '../../splitview/splitview';

/**
 * W1-20: keyboard-first commands (spec section 15).
 *
 * jsdom has no layout, so element rects are derived from the model here:
 * grid groups from the gridview's node sizes, rails from their slot sizes.
 * Real-browser geometry is covered by commands.browser.ts.
 */

class TestContent implements IContentRenderer {
    readonly element = document.createElement('div');

    init(): void {
        //
    }
}

const WIDTH = 1000;
const HEIGHT = 800;

const docks: DockComponent[] = [];

interface Box {
    left: number;
    top: number;
    width: number;
    height: number;
}

function toRect({ left, top, width, height }: Box): DOMRect {
    return {
        left,
        top,
        width,
        height,
        right: left + width,
        bottom: top + height,
        x: left,
        y: top,
        toJSON: () => ({}),
    } as DOMRect;
}

/** Every group's (and rail slot's) rect, computed from the model. */
function computeRects(dock: DockComponent): Map<HTMLElement, Box> {
    const map = new Map<HTMLElement, Box>();
    const shell = (dock as any)._shellManager;
    const size = (position: EdgeGroupPosition) =>
        dock.edgeGroup(position) && dock.isEdgeGroupVisible(position)
            ? shell._getViewSize(position)
            : 0;
    const left = size('left');
    const right = size('right');
    const top = size('top');
    const bottom = size('bottom');
    const middle = WIDTH - left - right;

    const rails: Record<EdgeGroupPosition, Box> = {
        left: { left: 0, top: 0, width: left, height: HEIGHT },
        right: { left: WIDTH - right, top: 0, width: right, height: HEIGHT },
        top: { left, top: 0, width: middle, height: top },
        bottom: { left, top: HEIGHT - bottom, width: middle, height: bottom },
    };
    for (const position of ['left', 'right', 'top', 'bottom'] as const) {
        const element = dock.edgeGroupElement(position);
        if (element && dock.edgeGroup(position)) {
            map.set(element, rails[position]);
        }
    }

    const gridview = (dock as any).gridview;
    const visit = (
        node: any,
        x: number,
        y: number,
        orientation: Orientation
    ) => {
        if (!node.children) {
            map.set(node.view.element, {
                left: x,
                top: y,
                width: node.box.width,
                height: node.box.height,
            });
            return;
        }
        let offset = 0;
        const horizontal = orientation === Orientation.HORIZONTAL;
        const next =
            orientation === Orientation.HORIZONTAL
                ? Orientation.VERTICAL
                : Orientation.HORIZONTAL;
        for (const child of node.children) {
            visit(
                child,
                horizontal ? x + offset : x,
                horizontal ? y : y + offset,
                next
            );
            offset += horizontal ? child.box.width : child.box.height;
        }
    };
    visit(gridview.getView(), left, top, gridview.orientation);
    return map;
}

function createDock(options: Partial<DockComponentOptions> = {}): {
    dock: DockComponent;
    api: DockApi;
} {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const dock = new DockComponent(container, {
        createComponent: () => new TestContent(),
        disableAutoResizing: true,
        ...options,
    });
    dock.layout(WIDTH, HEIGHT);
    docks.push(dock);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
        function (this: HTMLElement) {
            for (const d of docks) {
                const box = computeRects(d).get(this);
                if (box) {
                    return toRect(box);
                }
            }
            return toRect({ left: 0, top: 0, width: 0, height: 0 });
        }
    );
    return { dock, api: dock.api };
}

afterEach(() => {
    for (const dock of docks.splice(0)) {
        dock.dispose();
    }
    document.body.innerHTML = '';
    vi.restoreAllMocks();
});

function add(api: DockApi, id: string, position?: any): void {
    api.addPanel({ id, component: 'default', position });
}

function groupOf(api: DockApi, panelId: string): DockGroupPanel {
    return api.getPanel(panelId)!.group;
}

function activate(api: DockApi, panelId: string): void {
    api.getPanel(panelId)!.api.setActive();
}

function rectOf(group: DockGroupPanel): DOMRect {
    return group.element.getBoundingClientRect();
}

function contentOf(group: DockGroupPanel): HTMLElement {
    return (group.model as any).contentContainer.element;
}

/**
 *  a (400 wide)      | b (600 wide, top 300)
 *                    | c (bottom 500): c1 | c2
 */
function irregular(options: Partial<DockComponentOptions> = {}) {
    const { dock, api } = createDock(options);
    add(api, 'a');
    add(api, 'b', { referencePanel: 'a', direction: 'right' });
    add(api, 'c1', { referencePanel: 'b', direction: 'below' });
    add(api, 'c2', { referencePanel: 'c1', direction: 'right' });
    groupOf(api, 'a').api.setSize({ width: 400 });
    groupOf(api, 'b').api.setSize({ height: 300 });
    return { dock, api };
}

function addRail(
    api: DockApi,
    position: EdgeGroupPosition,
    options: { collapsed?: boolean; autoHide?: boolean; zone?: string } = {}
): DockGroupPanel {
    api.addEdgeGroup(position, {
        id: `${position}-rail`,
        initialSize: 200,
        ...options,
    });
    add(api, `${position}-panel`, {
        referenceGroup: `${position}-rail`,
        direction: 'within',
    });
    return groupOf(api, `${position}-panel`);
}

describe('rect helper sanity', () => {
    test('irregular layout has the expected geometry', () => {
        const { api } = irregular();
        expect(rectOf(groupOf(api, 'a'))).toMatchObject({ left: 0, width: 400 });
        expect(rectOf(groupOf(api, 'b'))).toMatchObject({ left: 400, top: 0, height: 300 });
        expect(rectOf(groupOf(api, 'c1'))).toMatchObject({ left: 400, top: 300 });
        expect(rectOf(groupOf(api, 'c2')).left).toBeGreaterThan(400);
    });
});

describe('focus(dir)', () => {
    test('moves between groups on an irregular grid in each direction', () => {
        const { api } = irregular();
        activate(api, 'a');
        expect(api.commands.focus('right')).toBe(true);
        // b and c1 both touch a's right edge; c1+c2 column overlaps a more
        // (500 vs 300), and c1 is the nearer of those.
        expect(api.activeGroup).toBe(groupOf(api, 'c1'));

        expect(api.commands.focus('right')).toBe(true);
        expect(api.activeGroup).toBe(groupOf(api, 'c2'));

        expect(api.commands.focus('up')).toBe(true);
        expect(api.activeGroup).toBe(groupOf(api, 'b'));

        expect(api.commands.focus('left')).toBe(true);
        expect(api.activeGroup).toBe(groupOf(api, 'a'));

        expect(api.commands.focus('left')).toBe(false);
        expect(api.commands.focus('up')).toBe(false);
        expect(api.activeGroup).toBe(groupOf(api, 'a'));

        activate(api, 'b');
        expect(api.commands.focus('down')).toBe(true);
        expect(api.activeGroup).toBe(groupOf(api, 'c1'));
    });

    test('moves DOM focus into the target content container', () => {
        const { api } = irregular();
        activate(api, 'a');
        api.commands.focus('right');
        expect(document.activeElement).toBe(contentOf(groupOf(api, 'c1')));
        expect(api.activePanel?.id).toBe('c1');
    });

    test('is not recorded as an undo step', () => {
        const { api } = irregular();
        activate(api, 'a');
        api.history.clear();
        api.commands.focus('right');
        expect(api.history.canUndo).toBe(false);
    });

    test('reaches edge rails and expands a collapsed one', () => {
        const { dock, api } = irregular();
        const left = addRail(api, 'left', { collapsed: true });
        const top = addRail(api, 'top');
        activate(api, 'a');
        expect(dock.isEdgeGroupCollapsed(left)).toBe(true);

        expect(api.commands.focus('left')).toBe(true);
        expect(api.activeGroup).toBe(left);
        expect(dock.isEdgeGroupCollapsed(left)).toBe(false);
        expect(document.activeElement).toBe(contentOf(left));

        expect(api.commands.focus('right')).toBe(true);
        expect(api.activeGroup).toBe(groupOf(api, 'a'));

        expect(api.commands.focus('up')).toBe(true);
        expect(api.activeGroup).toBe(top);
    });

    test('skips hidden rails', () => {
        const { api } = irregular();
        addRail(api, 'left');
        api.setEdgeGroupVisible('left', false);
        activate(api, 'a');
        expect(api.commands.focus('left')).toBe(false);
    });

    test('announces the focused panel through the live-region hooks', () => {
        const events: AnnouncementEvent[] = [];
        const { api } = irregular({ announcer: (e) => events.push(e) });
        activate(api, 'a');
        events.length = 0;
        api.commands.focus('right');
        expect(events.map((e) => e.message)).toContain('c1 focused');

        const custom: string[] = [];
        api.updateOptions({
            announcer: (e) => custom.push(e.message),
            getAnnouncement: (e) =>
                e.kind === 'focus' ? `now in ${e.panel.id}` : undefined,
        });
        api.commands.focus('left');
        expect(custom).toContain('now in a');
    });
});

describe('move(dir)', () => {
    test('moves the active panel into the neighbour as a tab', () => {
        const { api } = irregular();
        add(api, 'a2', { referencePanel: 'a', direction: 'within' });
        api.commands.move('right');
        expect(groupOf(api, 'a2')).toBe(groupOf(api, 'c1'));
        expect(api.activePanel?.id).toBe('a2');
        expect(groupOf(api, 'a').panels.map((p) => p.id)).toEqual(['a']);
    });

    test('splits off on that side when there is no neighbour', () => {
        const { api } = irregular();
        add(api, 'a2', { referencePanel: 'a', direction: 'within' });
        expect(api.commands.move('left')).toBe(true);
        const moved = groupOf(api, 'a2');
        expect(moved).not.toBe(groupOf(api, 'a'));
        expect(rectOf(moved).left).toBe(0);
        expect(rectOf(groupOf(api, 'a')).left).toBeGreaterThan(0);
        expect(document.activeElement).toBe(contentOf(moved));
    });

    test('does nothing for a lone panel with no neighbour that way', () => {
        const { api } = irregular();
        activate(api, 'a');
        const before = api.toJSON();
        expect(api.commands.move('left')).toBe(false);
        expect(api.toJSON()).toEqual(before);
    });

    test('a single-panel group moving into its neighbour goes away', () => {
        const { api } = irregular();
        activate(api, 'c2');
        api.commands.move('left');
        expect(groupOf(api, 'c2')).toBe(groupOf(api, 'c1'));
        expect(api.groups).toHaveLength(3);
    });

    test('is blocked by the target stack lock, the source move lock and zone rules', () => {
        const announced: AnnouncementEvent[] = [];
        const { api } = irregular({
            announcer: (e) => announced.push(e),
            zones: {
                side: { protected: true },
                picky: { accepts: (p) => p.id.startsWith('ok') },
            },
        });
        add(api, 'a2', { referencePanel: 'a', direction: 'within' });
        const before = () => groupOf(api, 'a2');

        groupOf(api, 'c1').api.setLock({ stack: true });
        expect(api.commands.move('right')).toBe(false);
        expect(before()).toBe(groupOf(api, 'a'));
        expect(announced.at(-1)).toEqual({
            message: 'That move is not allowed.',
            politeness: 'assertive',
        });
        groupOf(api, 'c1').api.setLock({ stack: undefined });

        groupOf(api, 'a').api.setLock({ move: true });
        expect(api.commands.move('right')).toBe(false);
        groupOf(api, 'a').api.setLock({ move: undefined });

        // A protected zone keeps its panels.
        groupOf(api, 'a').api.setZone('side');
        activate(api, 'a2');
        expect(api.commands.move('right')).toBe(false);
        expect(before()).toBe(groupOf(api, 'a'));
        groupOf(api, 'a').api.setZone(undefined);

        // The target zone's accepts filters what comes in.
        groupOf(api, 'c1').api.setZone('picky');
        activate(api, 'a2');
        expect(api.commands.move('right')).toBe(false);
        add(api, 'ok-1', { referencePanel: 'a', direction: 'within' });
        expect(api.commands.move('right')).toBe(true);
        expect(groupOf(api, 'ok-1')).toBe(groupOf(api, 'c1'));
    });

    test('split-off is blocked by the source split lock', () => {
        const { api } = irregular();
        add(api, 'a2', { referencePanel: 'a', direction: 'within' });
        groupOf(api, 'a').api.setLock({ split: true });
        expect(api.commands.move('left')).toBe(false);
        expect(groupOf(api, 'a2')).toBe(groupOf(api, 'a'));
    });

    test('moves a panel into a rail and out again', () => {
        const { dock, api } = irregular();
        const rail = addRail(api, 'left', { collapsed: true });
        add(api, 'a2', { referencePanel: 'a', direction: 'within' });
        expect(api.commands.move('left')).toBe(true);
        expect(groupOf(api, 'a2')).toBe(rail);
        expect(dock.isEdgeGroupCollapsed(rail)).toBe(false);
        expect(api.commands.move('right')).toBe(true);
        expect(groupOf(api, 'a2')).toBe(groupOf(api, 'a'));
    });
});

describe('moveGroup(dir)', () => {
    test('moves the active group past its neighbour', () => {
        const { api } = createDock();
        add(api, 'a');
        add(api, 'b', { referencePanel: 'a', direction: 'right' });
        add(api, 'c', { referencePanel: 'b', direction: 'right' });
        activate(api, 'a');
        const a = groupOf(api, 'a');
        expect(api.commands.moveGroup('right')).toBe(true);
        expect(groupOf(api, 'a')).toBe(a);
        expect(rectOf(groupOf(api, 'b')).left).toBe(0);
        expect(rectOf(a).left).toBeGreaterThan(rectOf(groupOf(api, 'b')).left);
        expect(rectOf(a).left).toBeLessThan(rectOf(groupOf(api, 'c')).left);
        expect(api.activeGroup).toBe(a);
        expect(document.activeElement).toBe(contentOf(a));
    });

    test('is blocked by lock.move and by a protected zone', () => {
        const { api } = createDock({ zones: { home: { protected: true } } });
        add(api, 'a');
        add(api, 'b', { referencePanel: 'a', direction: 'right' });
        add(api, 'c', { referencePanel: 'b', direction: 'right' });
        activate(api, 'a');

        groupOf(api, 'a').api.setLock({ move: true });
        const before = api.toJSON();
        expect(api.commands.moveGroup('right')).toBe(false);
        expect(api.toJSON()).toEqual(before);
        groupOf(api, 'a').api.setLock({ move: undefined });

        groupOf(api, 'a').api.setZone('home');
        const zoned = api.toJSON();
        expect(api.commands.moveGroup('right')).toBe(false);
        expect(api.toJSON()).toEqual(zoned);
    });

    test('does not move rails or past them', () => {
        const { api } = irregular();
        const rail = addRail(api, 'left');
        activate(api, 'a');
        expect(api.commands.moveGroup('left')).toBe(false);
        activate(api, 'left-panel');
        expect(api.activeGroup).toBe(rail);
        expect(api.commands.moveGroup('right')).toBe(false);
    });
});

describe('split(dir, options)', () => {
    test('spawn creates the panel in a new group on that side and focuses it', () => {
        const { api } = irregular();
        activate(api, 'a');
        expect(
            api.commands.split('down', {
                panel: { id: 'new', component: 'default' },
            })
        ).toBe(true);
        const group = groupOf(api, 'new');
        expect(group).not.toBe(groupOf(api, 'a'));
        expect(rectOf(group).top).toBeGreaterThan(rectOf(groupOf(api, 'a')).top);
        expect(rectOf(group).left).toBe(0);
        expect(api.activeGroup).toBe(group);
        expect(document.activeElement).toBe(contentOf(group));
    });

    test('spawn beside a non-active group, by object or id', () => {
        const { api } = irregular();
        activate(api, 'a');
        api.commands.split('right', {
            group: groupOf(api, 'b'),
            panel: { id: 'n1', component: 'default' },
        });
        expect(rectOf(groupOf(api, 'n1')).left).toBeGreaterThan(rectOf(groupOf(api, 'b')).left);
        expect(rectOf(groupOf(api, 'n1')).top).toBe(0);

        api.commands.split('up', {
            group: groupOf(api, 'c2').id,
            panel: { id: 'n2', component: 'default' },
        });
        expect(rectOf(groupOf(api, 'n2')).bottom).toBe(rectOf(groupOf(api, 'c2')).top);
        expect(api.activePanel?.id).toBe('n2');
    });

    test('spawn focuses the new group even for an inactive panel', () => {
        const { api } = irregular();
        activate(api, 'a');
        api.commands.split('right', {
            panel: { id: 'quiet', component: 'default', inactive: true },
        });
        expect(api.activeGroup).toBe(groupOf(api, 'quiet'));
    });

    test('empty mode adds an empty group', () => {
        const { api } = irregular();
        activate(api, 'a');
        expect(api.commands.split('right', { mode: 'empty' })).toBe(true);
        expect(api.groups).toHaveLength(5);
        expect(api.activeGroup?.panels).toHaveLength(0);
        expect(rectOf(api.activeGroup!).left).toBeGreaterThan(0);
    });

    test('move mode moves the active tab out', () => {
        const { api } = irregular();
        add(api, 'a2', { referencePanel: 'a', direction: 'within' });
        expect(api.commands.split('down', { mode: 'move' })).toBe(true);
        expect(groupOf(api, 'a2')).not.toBe(groupOf(api, 'a'));
        expect(rectOf(groupOf(api, 'a2')).top).toBeGreaterThan(0);
        expect(api.activePanel?.id).toBe('a2');
        // A lone panel can't be moved out of its own group.
        activate(api, 'b');
        expect(api.commands.split('down', { mode: 'move' })).toBe(false);
    });

    test('a bare split asks onSplitRequest', () => {
        const onSplitRequest = vi.fn();
        const { api } = irregular({ onSplitRequest });
        activate(api, 'a');

        onSplitRequest.mockReturnValueOnce({ id: 'hooked', component: 'default' });
        api.commands.split('right');
        expect(onSplitRequest).toHaveBeenLastCalledWith({
            group: groupOf(api, 'a'),
            direction: 'right',
            activePanel: api.getPanel('a'),
        });
        expect(api.activePanel?.id).toBe('hooked');

        activate(api, 'a');
        onSplitRequest.mockReturnValueOnce('empty');
        api.commands.split('down');
        expect(api.activeGroup?.panels).toHaveLength(0);

        add(api, 'a2', { referencePanel: 'a', direction: 'within' });
        onSplitRequest.mockReturnValueOnce('move');
        api.commands.split('down');
        expect(groupOf(api, 'a2')).not.toBe(groupOf(api, 'a'));
    });

    test('the fallback: empty beside one panel, move beside several', () => {
        const onSplitRequest = vi.fn(() => undefined);
        for (const hook of [undefined, onSplitRequest]) {
            const { api } = irregular({ onSplitRequest: hook });
            activate(api, 'a');
            api.commands.split('down');
            expect(api.activeGroup?.panels).toHaveLength(0);
            expect(groupOf(api, 'a').panels).toHaveLength(1);

            add(api, 'b2', { referencePanel: 'b', direction: 'within' });
            api.commands.split('right');
            expect(groupOf(api, 'b2')).not.toBe(groupOf(api, 'b'));
            expect(api.activePanel?.id).toBe('b2');
        }
        expect(onSplitRequest).toHaveBeenCalledTimes(2);
    });

    test('mode spawn with no panel uses the hook, else does nothing', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { api } = irregular();
        activate(api, 'a');
        const before = api.toJSON();
        expect(api.commands.split('right', { mode: 'spawn' })).toBe(false);
        expect(api.toJSON()).toEqual(before);
        expect(warn).toHaveBeenCalled();
    });

    test('the new group takes the target zone', () => {
        const { api } = irregular({ zones: { tools: {} } });
        groupOf(api, 'a').api.setZone('tools');
        activate(api, 'a');
        api.commands.split('down', { panel: { id: 's', component: 'default' } });
        expect(groupOf(api, 's').api.zone).toBe('tools');
        api.commands.split('right', { mode: 'empty' });
        expect(api.activeGroup!.api.zone).toBe('tools');
        add(api, 's2', { referencePanel: 's', direction: 'within' });
        activate(api, 's2');
        api.commands.split('right', { mode: 'move' });
        expect(groupOf(api, 's2').api.zone).toBe('tools');
    });

    test('lock.split blocks it', () => {
        const { api } = irregular();
        activate(api, 'a');
        groupOf(api, 'a').api.setLock({ split: true });
        const before = api.toJSON();
        expect(api.commands.split('right', { mode: 'empty' })).toBe(false);
        expect(api.toJSON()).toEqual(before);
        // Other groups can still be split.
        expect(
            api.commands.split('right', { group: groupOf(api, 'b'), mode: 'empty' })
        ).toBe(true);
    });

    test('a spawned panel must pass accepts; nothing happens otherwise', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { api } = irregular({
            zones: { picky: { accepts: (p) => p.component === 'ok' } },
        });
        groupOf(api, 'a').api.setZone('picky');
        activate(api, 'a');
        const before = api.toJSON();
        expect(
            api.commands.split('right', { panel: { id: 'x', component: 'nope' } })
        ).toBe(false);
        expect(api.toJSON()).toEqual(before);
        expect(api.getPanel('x')).toBeUndefined();
        expect(warn.mock.calls.some(([m]) => String(m).includes('accept'))).toBe(true);
        expect(
            api.commands.split('right', { panel: { id: 'y', component: 'ok' } })
        ).toBe(true);
    });

    test('placementResolver is not consulted', () => {
        const placementResolver = vi.fn(() => undefined);
        const { api } = irregular({ placementResolver });
        activate(api, 'a');
        placementResolver.mockClear();
        api.commands.split('right', { panel: { id: 'p', component: 'default' } });
        expect(placementResolver).not.toHaveBeenCalled();
    });

    test('rails can not be split', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { api } = irregular();
        const rail = addRail(api, 'left');
        const before = api.toJSON();
        expect(api.commands.split('right', { group: rail, mode: 'empty' })).toBe(false);
        expect(api.toJSON()).toEqual(before);
        expect(warn).toHaveBeenCalled();
    });
});

describe('resize(dir, step)', () => {
    test('moves one edge by the default step, leaving other groups alone', () => {
        const { api } = createDock();
        add(api, 'a');
        add(api, 'b', { referencePanel: 'a', direction: 'right' });
        add(api, 'c', { referencePanel: 'b', direction: 'right' });
        const [a, b, c] = ['a', 'b', 'c'].map((id) => groupOf(api, id));
        const widths = () => [a.width, b.width, c.width];
        const [wa, wb, wc] = widths();

        activate(api, 'b');
        expect(api.commands.resize('right')).toBe(true);
        expect(widths()).toEqual([wa, wb + 24, wc - 24]);

        expect(api.commands.resize('left', 10)).toBe(true);
        expect(widths()).toEqual([wa - 10, wb + 34, wc - 24]);

        // A negative step moves the edge inward.
        expect(api.commands.resize('left', -10)).toBe(true);
        expect(widths()).toEqual([wa, wb + 24, wc - 24]);
    });

    test('keyboardResizeStep sets the default step', () => {
        const { api } = createDock({ keyboardResizeStep: 50 });
        add(api, 'a');
        add(api, 'b', { referencePanel: 'a', direction: 'below' });
        const a = groupOf(api, 'a');
        const h = a.height;
        activate(api, 'a');
        api.commands.resize('down');
        expect(a.height).toBe(h + 50);
    });

    test('in a nested split, moves the edge of the enclosing branch', () => {
        const { api } = irregular();
        const a = groupOf(api, 'a');
        const wa = a.width;
        activate(api, 'c1');
        // c1's left edge is the boundary between a and the b/c column.
        expect(api.commands.resize('left')).toBe(true);
        expect(a.width).toBe(wa - 24);
        expect(rectOf(groupOf(api, 'b')).left).toBe(wa - 24);
        // c1's top edge is shared with b.
        const hb = groupOf(api, 'b').height;
        expect(api.commands.resize('up')).toBe(true);
        expect(groupOf(api, 'b').height).toBe(hb - 24);
        // Nothing beyond the grid's outer edge.
        expect(api.commands.resize('down')).toBe(false);
    });

    test('lock.resize on the group or on any group that would change blocks it', () => {
        const { api } = irregular();
        activate(api, 'a');
        const width = groupOf(api, 'a').width;
        groupOf(api, 'a').api.setLock({ resize: true });
        expect(api.commands.resize('right')).toBe(false);
        groupOf(api, 'a').api.setLock({ resize: undefined });
        // c2 is in the column that would shrink.
        groupOf(api, 'c2').api.setLock({ resize: true });
        expect(api.commands.resize('right')).toBe(false);
        expect(groupOf(api, 'a').width).toBe(width);
        // b's bottom edge borders the c1 | c2 row, which would shrink.
        activate(api, 'b');
        expect(api.commands.resize('down')).toBe(false);
        // A lock elsewhere (a) does not block an edge it is not on.
        groupOf(api, 'c2').api.setLock({ resize: undefined });
        groupOf(api, 'a').api.setLock({ resize: true });
        expect(api.commands.resize('down')).toBe(true);
    });

    test('rails: a rail grows inward; a grid group next to a rail shrinks it', () => {
        const { dock, api } = irregular();
        const rail = addRail(api, 'left');
        const shell = (dock as any)._shellManager;
        const size = () => shell._getViewSize('left');
        const start = size();

        activate(api, 'left-panel');
        expect(api.activeGroup).toBe(rail);
        expect(api.commands.resize('right')).toBe(true);
        expect(size()).toBe(start + 24);
        expect(api.commands.resize('left')).toBe(false);
        expect(api.commands.resize('up')).toBe(false);

        activate(api, 'a');
        expect(api.commands.resize('left')).toBe(true);
        expect(size()).toBe(start);

        rail.api.setLock({ resize: true });
        expect(api.commands.resize('left')).toBe(false);
        expect(size()).toBe(start);
    });

    test('is undoable', () => {
        const { api } = irregular();
        activate(api, 'a');
        const before = api.toJSON();
        api.history.clear();
        api.commands.resize('right');
        expect(api.history.canUndo).toBe(true);
        api.history.undo();
        expect(api.toJSON().grid).toEqual(before.grid);
    });
});

describe('cycleGroup / cycleTab', () => {
    test('cycles visible non-empty groups in model order, rails included', () => {
        const { api } = irregular();
        const left = addRail(api, 'left');
        addRail(api, 'right', { collapsed: true });
        api.addGroup({ referenceGroup: groupOf(api, 'a'), direction: 'below' });
        activate(api, 'a');

        const seen: string[] = [];
        for (let i = 0; i < 6; i++) {
            api.commands.cycleGroup(1);
            seen.push(api.activeGroup!.activePanel?.id ?? 'empty');
        }
        // left rail, a, (empty skipped), b, c1, c2, (collapsed right skipped)
        expect(seen).toEqual(['b', 'c1', 'c2', 'left-panel', 'a', 'b']);

        activate(api, 'left-panel');
        api.commands.cycleGroup(-1);
        expect(api.activePanel?.id).toBe('c2');
        api.commands.cycleGroup(1);
        expect(api.activeGroup).toBe(left);
        expect(document.activeElement).toBe(contentOf(left));
    });

    test('cycleTab steps with wrap-around and selects by index', () => {
        const { api } = irregular();
        add(api, 'a2', { referencePanel: 'a', direction: 'within' });
        add(api, 'a3', { referencePanel: 'a', direction: 'within' });
        activate(api, 'a3');
        api.commands.cycleTab(1);
        expect(api.activePanel?.id).toBe('a');
        api.commands.cycleTab(-1);
        expect(api.activePanel?.id).toBe('a3');
        expect(api.commands.cycleTab({ index: 1 })).toBe(true);
        expect(api.activePanel?.id).toBe('a2');
        expect(api.commands.cycleTab({ index: 9 })).toBe(false);
        expect(api.commands.cycleTab({ index: 1 })).toBe(false);
        activate(api, 'b');
        expect(api.commands.cycleTab(1)).toBe(false);
    });
});

describe('moveToNext / moveToPrevious (P6)', () => {
    test('with an edge rail active they do not throw and land on the expected group', () => {
        const { api } = irregular();
        addRail(api, 'left');
        addRail(api, 'right');
        activate(api, 'left-panel');
        expect(() => api.moveToNext()).not.toThrow();
        expect(api.activePanel?.id).toBe('a');

        activate(api, 'right-panel');
        expect(() => api.moveToNext()).not.toThrow();
        expect(api.activePanel?.id).toBe('left-panel');

        activate(api, 'left-panel');
        expect(() => api.moveToPrevious()).not.toThrow();
        expect(api.activePanel?.id).toBe('right-panel');

        activate(api, 'a');
        api.moveToPrevious();
        expect(api.activePanel?.id).toBe('left-panel');
    });

    test('includePanel steps through tabs before groups', () => {
        const { api } = irregular();
        add(api, 'a2', { referencePanel: 'a', direction: 'within' });
        activate(api, 'a');
        api.moveToNext({ includePanel: true });
        expect(api.activePanel?.id).toBe('a2');
        api.moveToNext({ includePanel: true });
        expect(api.activePanel?.id).toBe('b');
        api.moveToPrevious({ includePanel: true });
        expect(api.activePanel?.id).toBe('a2');
    });

    test('works without any DOM ancestry', () => {
        const { dock, api } = irregular();
        addRail(api, 'top');
        activate(api, 'top-panel');
        // Detach the rail's element: P6's DOM walk would throw here.
        groupOf(api, 'top-panel').element.remove();
        expect(() => dock.moveToNext()).not.toThrow();
        expect(api.activePanel?.id).toBe('a');
    });
});

describe('maximizedNavigation', () => {
    function maximizedA(mode?: 'switch' | 'none' | 'exit') {
        const setup = irregular(mode ? { maximizedNavigation: mode } : {});
        activate(setup.api, 'a');
        groupOf(setup.api, 'a').api.maximize();
        expect(setup.api.hasMaximizedGroup()).toBe(true);
        return setup;
    }

    test("'switch' (default) maximizes the neighbour from the un-maximized layout", () => {
        const { api } = maximizedA();
        expect(api.commands.focus('right')).toBe(true);
        expect(groupOf(api, 'c1').api.isMaximized()).toBe(true);
        expect(api.activeGroup).toBe(groupOf(api, 'c1'));
        expect(api.commands.focus('up')).toBe(true);
        expect(groupOf(api, 'b').api.isMaximized()).toBe(true);

        // No neighbour: nothing changes.
        expect(api.commands.focus('up')).toBe(false);
        expect(groupOf(api, 'b').api.isMaximized()).toBe(true);
        expect(api.activeGroup).toBe(groupOf(api, 'b'));

        // Group cycling follows the same rule.
        expect(api.commands.cycleGroup(1)).toBe(true);
        expect(groupOf(api, 'c1').api.isMaximized()).toBe(true);
    });

    test("'none' does nothing; tab cycling still works", () => {
        const { api } = maximizedA('none');
        add(api, 'a2', { referencePanel: 'a', direction: 'within' });
        groupOf(api, 'a').api.maximize();
        expect(api.commands.focus('right')).toBe(false);
        expect(api.commands.cycleGroup(1)).toBe(false);
        expect(groupOf(api, 'a').api.isMaximized()).toBe(true);
        expect(api.commands.cycleTab(1)).toBe(true);
        expect(groupOf(api, 'a').api.isMaximized()).toBe(true);
    });

    test("'exit' restores the layout, then runs the command", () => {
        const { api } = maximizedA('exit');
        expect(api.commands.focus('right')).toBe(true);
        expect(api.hasMaximizedGroup()).toBe(false);
        expect(api.activeGroup).toBe(groupOf(api, 'c1'));
    });

    test('move, moveGroup, split and resize do nothing while maximized', () => {
        for (const mode of ['switch', 'none', 'exit'] as const) {
            const { api } = maximizedA(mode);
            add(api, 'a2', { referencePanel: 'a', direction: 'within' });
            groupOf(api, 'a').api.maximize();
            const before = api.toJSON();
            expect(api.commands.move('right')).toBe(false);
            expect(api.commands.moveGroup('right')).toBe(false);
            expect(api.commands.split('right', { mode: 'empty' })).toBe(false);
            expect(api.commands.resize('right')).toBe(false);
            expect(api.toJSON()).toEqual(before);
        }
    });
});

describe('toggleMaximize / toggleEdge', () => {
    test('toggleMaximize maximizes and restores the active grid group', () => {
        const { api } = irregular();
        activate(api, 'b');
        expect(api.commands.toggleMaximize()).toBe(true);
        expect(groupOf(api, 'b').api.isMaximized()).toBe(true);
        expect(api.commands.toggleMaximize()).toBe(true);
        expect(api.hasMaximizedGroup()).toBe(false);
        addRail(api, 'left');
        activate(api, 'left-panel');
        expect(api.commands.toggleMaximize()).toBe(false);
    });

    test('toggleEdge expands and focuses a rail, then collapses it and returns focus', () => {
        const { dock, api } = irregular();
        const rail = addRail(api, 'right', { collapsed: true });
        activate(api, 'c1');
        expect(api.commands.toggleEdge('right')).toBe(true);
        expect(dock.isEdgeGroupCollapsed(rail)).toBe(false);
        expect(api.activeGroup).toBe(rail);
        expect(document.activeElement).toBe(contentOf(rail));

        expect(api.commands.toggleEdge('right')).toBe(true);
        expect(dock.isEdgeGroupCollapsed(rail)).toBe(true);
        expect(api.activeGroup).toBe(groupOf(api, 'c1'));

        expect(api.commands.toggleEdge('left')).toBe(false);
    });
});

describe('registry', () => {
    test('lists dock.-prefixed commands with titles', () => {
        const { api } = createDock();
        const ids = api.commands.list().map((c) => c.id);
        for (const id of [
            'dock.focusLeft',
            'dock.focusRight',
            'dock.focusUp',
            'dock.focusDown',
            'dock.moveRight',
            'dock.moveGroupDown',
            'dock.splitRight',
            'dock.splitMoveRight',
            'dock.resizeLeft',
            'dock.nextGroup',
            'dock.previousGroup',
            'dock.nextTab',
            'dock.previousTab',
            'dock.selectTab',
            'dock.toggleMaximize',
            'dock.toggleEdgeLeft',
            'dock.undo',
            'dock.redo',
        ]) {
            expect(ids).toContain(id);
        }
        expect(new Set(ids).size).toBe(ids.length);
        for (const command of api.commands.list()) {
            expect(command.id.startsWith('dock.')).toBe(true);
            expect(command.title.length).toBeGreaterThan(0);
        }
        expect(
            api.commands.list().find((c) => c.id === 'dock.selectTab')?.args
        ).toEqual([expect.objectContaining({ name: 'index', optional: false })]);
    });

    test('execute runs commands by id with args', () => {
        const { api } = irregular();
        add(api, 'a2', { referencePanel: 'a', direction: 'within' });
        activate(api, 'a');
        expect(api.commands.execute('dock.focusRight')).toBe(true);
        expect(api.activePanel?.id).toBe('c1');
        expect(
            api.commands.execute('dock.splitDown', {
                panel: { id: 'x', component: 'default' },
            })
        ).toBe(true);
        expect(api.activePanel?.id).toBe('x');
        activate(api, 'a2');
        expect(api.commands.execute('dock.splitMoveRight')).toBe(true);
        expect(groupOf(api, 'a2')).not.toBe(groupOf(api, 'a'));
        activate(api, 'a');
        expect(api.commands.execute('dock.selectTab', { index: 0 })).toBe(false);
        const w = groupOf(api, 'a').width;
        api.commands.execute('dock.resizeRight', { step: 7 });
        expect(groupOf(api, 'a').width).toBe(w + 7);
    });

    test('an unknown id returns false with a dev warning', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { api } = createDock();
        expect(api.commands.execute('dock.nope')).toBe(false);
        expect(warn).toHaveBeenCalled();
    });

    test('dock.undo and dock.redo drive the history', () => {
        const { api } = irregular();
        activate(api, 'a');
        api.history.clear();
        api.commands.split('right', { mode: 'empty' });
        expect(api.groups).toHaveLength(5);
        expect(api.commands.execute('dock.undo')).toBe(true);
        expect(api.groups).toHaveLength(4);
        expect(api.commands.execute('dock.redo')).toBe(true);
        expect(api.groups).toHaveLength(5);
        expect(api.commands.undo()).toBe(true);
        expect(api.commands.redo()).toBe(true);
    });
});

describe('transactions and undo', () => {
    test('each command is one user transaction', () => {
        const { api } = irregular();
        add(api, 'a2', { referencePanel: 'a', direction: 'within' });
        const reasons: string[] = [];
        api.onDidMovePanel((e) => reasons.push(`move:${e.reason}`));
        api.onDidActivePanelChange((e) => reasons.push(`active:${e.reason}`));
        api.commands.move('right');
        expect(reasons).toEqual(['move:user']);
    });

    test('every layout-changing command is undoable', () => {
        const cases: [string, (api: DockApi) => unknown][] = [
            ['move', (api) => api.commands.move('right')],
            ['move split-off', (api) => api.commands.move('left')],
            ['moveGroup', (api) => api.commands.moveGroup('right')],
            ['split spawn', (api) =>
                api.commands.split('down', { panel: { id: 'n', component: 'default' } })],
            ['split empty', (api) => api.commands.split('down', { mode: 'empty' })],
            ['split move', (api) => api.commands.split('down', { mode: 'move' })],
            ['resize', (api) => api.commands.resize('right')],
            ['toggleMaximize', (api) => api.commands.toggleMaximize()],
            ['toggleEdge', (api) => api.commands.toggleEdge('left')],
        ];
        for (const [name, run] of cases) {
            const { api } = irregular();
            addRail(api, 'left');
            add(api, 'a2', { referencePanel: 'a', direction: 'within' });
            activate(api, 'a2');
            api.history.clear();
            const before = JSON.stringify(api.toJSON());
            expect(run(api), name).toBe(true);
            expect(JSON.stringify(api.toJSON()), name).not.toBe(before);
            expect(api.history.canUndo, name).toBe(true);
            api.history.undo();
            const after = api.toJSON();
            const expected = JSON.parse(before);
            // Undo restores layout, not which panel was active.
            expect(stripActive(after), name).toEqual(stripActive(expected));
        }
    });
});

function stripActive(layout: any): any {
    return JSON.parse(
        JSON.stringify(layout, (key, value) =>
            key === 'activeView' || key === 'activeGroup' ? undefined : value
        )
    );
}
