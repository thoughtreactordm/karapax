import { fireEvent } from '@testing-library/dom';
import { DockComponent } from '../../dock/dockComponent';
import type { DockApi } from '../../api/component.api';
import type { DockComponentOptions } from '../../dock/options';
import type { DockGroupPanel } from '../../dock/dockGroupPanel';
import type { IContentRenderer } from '../../dock/types';
import type { Position } from '../../dnd/droptarget';
import { LocalSelectionTransfer, PanelTransfer } from '../../dnd/dataTransfer';
import { createOffsetDragOverEvent } from '../__test_utils__/utils';
import type { Box } from '../__test_utils__/compass';
import { stubLayout, zoneCentre, zonesOf } from '../__test_utils__/compass';

/**
 * W1-22: the drop compass in a dock (spec section 16), and keyboard move
 * mode.
 */

class TestContent implements IContentRenderer {
    readonly element = document.createElement('div');

    init(): void {
        //
    }
}

const WIDTH = 900;
const HEIGHT = 600;
const ROOT: Box = { left: 0, top: 0, width: WIDTH, height: HEIGHT };

const docks: DockComponent[] = [];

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
    return { dock, api: dock.api };
}

afterEach(() => {
    for (const dock of docks.splice(0)) {
        dock.dispose();
    }
    document.body.innerHTML = '';
    LocalSelectionTransfer.getInstance().clearData(PanelTransfer.prototype);
    vi.restoreAllMocks();
});

/** Three columns a | b | c, each 300px wide; b also holds b2. */
function columns(api: DockApi): Record<'a' | 'b' | 'c', DockGroupPanel> {
    api.addPanel({ id: 'a', component: 'default' });
    api.addPanel({
        id: 'b',
        component: 'default',
        position: { referencePanel: 'a', direction: 'right' },
    });
    api.addPanel({
        id: 'c',
        component: 'default',
        position: { referencePanel: 'b', direction: 'right' },
    });
    api.addPanel({
        id: 'b2',
        component: 'default',
        position: { referencePanel: 'b', direction: 'within' },
    });
    return {
        a: api.getPanel('a')!.group,
        b: api.getPanel('b')!.group,
        c: api.getPanel('c')!.group,
    };
}

function content(group: DockGroupPanel): HTMLElement {
    return (group.model as any).contentContainer.element;
}

function rootTargetElement(dock: DockComponent): HTMLElement {
    return (dock as any)._rootDropTargetService._html5Target.element;
}

function columnBox(index: number): Box {
    return { left: index * 300, top: 0, width: 300, height: HEIGHT };
}

/** Lay out the root and each column's group and content element. */
function layout(dock: DockComponent, groups: DockGroupPanel[]): void {
    const boxes = new Map<Element, Box>([[rootTargetElement(dock), ROOT]]);
    groups.forEach((group, i) => {
        boxes.set(group.element, columnBox(i));
        boxes.set(content(group), columnBox(i));
    });
    stubLayout(boxes);
}

function dragging<T>(
    dock: DockComponent,
    groupId: string,
    panelId: string | null,
    fn: () => T
): T {
    LocalSelectionTransfer.getInstance<PanelTransfer>().setData(
        [new PanelTransfer(dock.id, groupId, panelId)],
        PanelTransfer.prototype
    );
    try {
        return fn();
    } finally {
        LocalSelectionTransfer.getInstance().clearData(PanelTransfer.prototype);
    }
}

function dragOver(
    element: HTMLElement,
    point: { clientX: number; clientY: number }
): void {
    fireEvent.dragEnter(element);
    fireEvent(element, createOffsetDragOverEvent(point));
}

/** The groups' panel ids, left to right (top-level grid leaves). */
function columnsOf(api: DockApi): string[][] {
    const root = api.toJSON().grid.root as any;
    const leaves = (node: any): string[][] =>
        node.type === 'leaf'
            ? [node.data.views]
            : node.data.flatMap((child: any) => leaves(child));
    return leaves(root);
}

describe('dropOverlay option', () => {
    test("defaults to 'regions': no compass, the inherited overlay", () => {
        const { dock, api } = createDock();
        const { a, b, c } = columns(api);
        layout(dock, [a, b, c]);
        expect(dock.options.dropOverlay).toBeUndefined();

        dragging(dock, b.id, 'b2', () => {
            dragOver(content(a), { clientX: 30, clientY: 300 });
        });
        expect(dock.element.querySelector('.kx-compass')).toBeNull();
        expect((a.model as any).contentContainer.dropTarget.state).toBe('left');
    });

    test('can be switched live with updateOptions', () => {
        const { dock, api } = createDock();
        const { a, b, c } = columns(api);
        layout(dock, [a, b, c]);
        dock.updateOptions({ dropOverlay: 'compass' });

        dragging(dock, b.id, 'b2', () => {
            dragOver(content(a), { clientX: 30, clientY: 300 });
        });
        expect(zonesOf(content(a))).toHaveLength(5);
        expect((a.model as any).contentContainer.dropTarget.state).toBeUndefined();

        dock.updateOptions({ dropOverlay: 'regions' });
        dragging(dock, b.id, 'b2', () => {
            dragOver(content(a), { clientX: 30, clientY: 300 });
        });
        expect(dock.element.querySelector('.kx-compass')).toBeNull();
        expect((a.model as any).contentContainer.dropTarget.state).toBe('left');
    });
});

describe('group compass', () => {
    function setup(options: Partial<DockComponentOptions> = {}) {
        const { dock, api } = createDock({ dropOverlay: 'compass', ...options });
        const groups = columns(api);
        layout(dock, [groups.a, groups.b, groups.c]);
        return { dock, api, ...groups };
    }

    test('drops beside the group on an edge zone', () => {
        const { dock, api, a, b } = setup();
        dragging(dock, b.id, 'b2', () => {
            dragOver(content(a), zoneCentre('group', 'left', columnBox(0)));
            expect(
                content(a)
                    .querySelector("[data-compass-zone='left']")!
                    .hasAttribute('data-hover')
            ).toBe(true);
            fireEvent.drop(content(a));
        });
        expect(columnsOf(api)).toEqual([['b2'], ['a'], ['b'], ['c']]);
        expect(dock.element.querySelector('.kx-compass')).toBeNull();
    });

    test('tabs into the group on the center zone', () => {
        const { dock, api, a, b } = setup();
        dragging(dock, b.id, 'b2', () => {
            dragOver(content(a), zoneCentre('group', 'center', columnBox(0)));
            fireEvent.drop(content(a));
        });
        expect(api.getPanel('b2')!.group).toBe(a);
    });

    test('a drop off every zone does nothing', () => {
        const { dock, api, a, b } = setup();
        dragging(dock, b.id, 'b2', () => {
            dragOver(content(a), { clientX: 60, clientY: 100 });
            fireEvent.drop(content(a));
        });
        expect(api.getPanel('b2')!.group).toBe(b);
        expect(columnsOf(api)).toEqual([['a'], ['b', 'b2'], ['c']]);
    });

    test('api.onWillShowOverlay fires with the hovered zone and can veto', () => {
        const { dock, api, a, b } = setup();
        const seen: string[] = [];
        api.onWillShowOverlay((e) => {
            seen.push(`${e.kind}:${e.position}`);
            if (e.kind === 'content' && e.position === 'right') {
                e.preventDefault();
            }
        });
        dragging(dock, b.id, 'b2', () => {
            dragOver(content(a), zoneCentre('group', 'right', columnBox(0)));
            expect(content(a).querySelector('[data-hover]')).toBeNull();
            fireEvent.drop(content(a));
        });
        expect(seen).toContain('content:right');
        expect(api.getPanel('b2')!.group).toBe(b);
    });

    test('lock.split hides the edge targets', () => {
        const { dock, a, b } = setup();
        a.api.setLock({ split: true });
        dragging(dock, b.id, 'b2', () => {
            dragOver(content(a), zoneCentre('group', 'left', columnBox(0)));
        });
        expect(zonesOf(content(a))).toEqual(['center']);
        expect((a.model as any).contentContainer.dropTarget.state).toBeUndefined();
    });

    test('lock.stack hides the center target', () => {
        const { dock, a, b } = setup();
        a.api.setLock({ stack: true });
        dragging(dock, b.id, 'b2', () => {
            dragOver(content(a), zoneCentre('group', 'center', columnBox(0)));
        });
        expect(zonesOf(content(a))).toEqual(['left', 'right', 'top', 'bottom']);
        expect((a.model as any).contentContainer.dropTarget.state).toBeUndefined();
    });

    test('lock.stack still offers the center to a reorder within the group', () => {
        const { dock, b } = setup();
        b.api.setLock({ stack: true });
        dragging(dock, b.id, 'b2', () => {
            dragOver(content(b), zoneCentre('group', 'center', columnBox(1)));
        });
        expect(zonesOf(content(b))).toEqual([
            'center',
            'left',
            'right',
            'top',
            'bottom',
        ]);
    });

    test('split and stack locked together: no compass on the group', () => {
        const { dock, a, b } = setup();
        a.api.setLock({ split: true, stack: true });
        dragging(dock, b.id, 'b2', () => {
            dragOver(content(a), zoneCentre('group', 'center', columnBox(0)));
        });
        expect(content(a).querySelector('.kx-compass')).toBeNull();
    });

    test("a zone whose accepts refuses the panel shows no targets", () => {
        const { dock, a, b } = setup({
            zones: { tools: { accepts: (panel) => panel.id !== 'b2' } },
        });
        a.api.setZone('tools');
        dragging(dock, b.id, 'b2', () => {
            dragOver(content(a), zoneCentre('group', 'center', columnBox(0)));
        });
        expect(content(a).querySelector('.kx-compass')).toBeNull();

        dragging(dock, b.id, 'b', () => {
            dragOver(content(a), zoneCentre('group', 'center', columnBox(0)));
        });
        expect(zonesOf(content(a))).toHaveLength(5);
    });
});

describe('root compass', () => {
    function setup(options: Partial<DockComponentOptions> = {}) {
        const { dock, api } = createDock({ dropOverlay: 'compass', ...options });
        const groups = columns(api);
        layout(dock, [groups.a, groups.b, groups.c]);
        return { dock, api, ...groups };
    }

    function rootZone(dock: DockComponent, position: Position): HTMLElement {
        return rootTargetElement(dock).querySelector(
            `:scope > .kx-compass > [data-compass-zone='${position}']`
        )!;
    }

    test('shows an outer-edge target per side (no center) during a drag over a group', () => {
        const { dock, a, b } = setup();
        dragging(dock, b.id, 'b2', () => {
            dragOver(content(a), zoneCentre('group', 'center', columnBox(0)));
        });
        expect(zonesOf(rootTargetElement(dock))).toEqual([
            'left',
            'right',
            'top',
            'bottom',
        ]);
        // The group's compass is still the one in play.
        expect((a.model as any).contentContainer.dropTarget.state).toBe('center');
    });

    test.each([
        ['left', [['b2'], ['a'], ['b'], ['c']]],
        ['right', [['a'], ['b'], ['c'], ['b2']]],
    ] as const)('docks beside the whole layout on the %s target', (position, expected) => {
        const { dock, api, a, b } = setup();
        dragging(dock, b.id, 'b2', () => {
            dragOver(content(a), zoneCentre('group', 'center', columnBox(0)));
            // The edge target is the topmost element under the pointer.
            const zone = rootZone(dock, position);
            dragOver(zone, zoneCentre('root', position, ROOT));
            expect(zone.hasAttribute('data-hover')).toBe(true);
            fireEvent.drop(zone);
        });
        expect(columnsOf(api)).toEqual(expected);
        expect(dock.element.querySelector('.kx-compass')).toBeNull();
    });

    test('top and bottom targets dock across the whole layout', () => {
        const { dock, api, a, b } = setup();
        dragging(dock, b.id, 'b2', () => {
            dragOver(content(a), zoneCentre('group', 'center', columnBox(0)));
            const zone = rootZone(dock, 'bottom');
            dragOver(zone, zoneCentre('root', 'bottom', ROOT));
            fireEvent.drop(zone);
        });
        const root = api.toJSON().grid.root as any;
        expect(root.data).toHaveLength(2);
        expect(root.data[1].data.views).toEqual(['b2']);
    });

    test('an edge target wins over the group compass beneath it', () => {
        const { dock, a, b } = setup();
        dragging(dock, b.id, 'b2', () => {
            // The root's left target sits over group a's content.
            dragOver(content(a), zoneCentre('root', 'left', ROOT));
        });
        const root = (dock as any)._rootDropTargetService._html5Target;
        expect(root.state).toBe('left');
        expect((a.model as any).contentContainer.dropTarget.state).toBeUndefined();
    });

    test('a vetoed edge target is not hovered and does not drop', () => {
        const { dock, api, a, b } = setup();
        api.onWillShowOverlay((e) => {
            if (e.kind === 'edge') {
                e.preventDefault();
            }
        });
        dragging(dock, b.id, 'b2', () => {
            dragOver(content(a), zoneCentre('group', 'center', columnBox(0)));
            const zone = rootZone(dock, 'left');
            dragOver(zone, zoneCentre('root', 'left', ROOT));
            expect(zone.hasAttribute('data-hover')).toBe(false);
            fireEvent.drop(zone);
        });
        expect(columnsOf(api)).toEqual([['a'], ['b', 'b2'], ['c']]);
    });

    test('a protected source zone hides the outer-edge targets', () => {
        const { dock, a, b } = setup({ zones: { chat: { protected: true } } });
        b.api.setZone('chat');
        dragging(dock, b.id, 'b2', () => {
            dragOver(content(a), zoneCentre('group', 'center', columnBox(0)));
        });
        expect(rootTargetElement(dock).querySelector(':scope > .kx-compass')).toBeNull();
    });

    test('dndEdges: false hides them', () => {
        const { dock, a, b } = setup({ dndEdges: false });
        dragging(dock, b.id, 'b2', () => {
            dragOver(content(a), zoneCentre('group', 'center', columnBox(0)));
        });
        expect(rootTargetElement(dock).querySelector(':scope > .kx-compass')).toBeNull();
    });

    test('offers a center target while the grid is empty', () => {
        const { dock } = createDock({ dropOverlay: 'compass' });
        stubLayout(new Map([[rootTargetElement(dock), ROOT]]));
        const root = rootTargetElement(dock);
        // An external drag (no panel data), as from outside the dock.
        dragOver(root, zoneCentre('root', 'center', ROOT));
        expect(zonesOf(root)).toEqual(['center', 'left', 'right', 'top', 'bottom']);
    });
});

describe('keyboard move mode', () => {
    function setup(options: Partial<DockComponentOptions> = {}) {
        const { dock, api } = createDock({ dropOverlay: 'compass', ...options });
        const groups = columns(api);
        layout(dock, [groups.a, groups.b, groups.c]);
        api.getPanel('b2')!.api.setActive();
        return { dock, api, ...groups };
    }

    function key(name: string, init: KeyboardEventInit = {}): KeyboardEvent {
        const event = new KeyboardEvent('keydown', {
            key: name,
            bubbles: true,
            cancelable: true,
            ...init,
        });
        document.body.dispatchEvent(event);
        return event;
    }

    function target(api: DockApi) {
        const mode = api.commands.moveMode;
        return mode && { group: mode.group?.id, position: mode.position };
    }

    function hovered(element: HTMLElement): string | undefined {
        return element.querySelector<HTMLElement>(':scope > .kx-compass')?.dataset
            .hover;
    }

    test('arrows walk the targets, Enter commits', () => {
        const { dock, api, a, b } = setup();
        expect(api.commands.startMoveMode()).toBe(true);
        expect(dock.rootElement.hasAttribute('data-move-mode')).toBe(true);
        // Its own group: split targets only, none picked yet.
        expect(zonesOf(content(b))).toEqual(['left', 'right', 'top', 'bottom']);
        expect(target(api)).toEqual({ group: b.id, position: undefined });

        key('ArrowLeft');
        expect(target(api)).toEqual({ group: b.id, position: 'left' });
        expect(hovered(content(b))).toBe('left');
        expect(content(b).querySelector('.kx-drop-target-selection')).not.toBeNull();

        key('ArrowLeft');
        expect(target(api)).toEqual({ group: a.id, position: 'center' });
        expect(content(b).querySelector('.kx-compass')).toBeNull();
        expect(hovered(content(a))).toBe('center');

        key('ArrowRight');
        expect(target(api)).toEqual({ group: a.id, position: 'right' });
        key('ArrowLeft');
        expect(target(api)).toEqual({ group: a.id, position: 'center' });

        key('ArrowLeft');
        expect(target(api)).toEqual({ group: a.id, position: 'left' });
        key('ArrowLeft');
        // No neighbour: the layout's outer edge.
        expect(target(api)).toEqual({ group: undefined, position: 'left' });
        expect(hovered(rootTargetElement(dock))).toBe('left');
        key('ArrowLeft');
        expect(target(api)).toEqual({ group: undefined, position: 'left' });
        key('ArrowRight');
        expect(target(api)).toEqual({ group: a.id, position: 'left' });

        const enter = key('Enter');
        expect(enter.defaultPrevented).toBe(true);
        expect(columnsOf(api)).toEqual([['b2'], ['a'], ['b'], ['c']]);
        expect(api.commands.moveMode).toBeUndefined();
        expect(dock.rootElement.hasAttribute('data-move-mode')).toBe(false);
        expect(dock.element.querySelector('.kx-compass')).toBeNull();
    });

    test('committing on the outer edge docks beside the whole layout', () => {
        const { api } = setup();
        api.commands.startMoveMode();
        for (const name of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight']) {
            key(name);
        }
        expect(target(api)).toEqual({ group: undefined, position: 'right' });
        key('Enter');
        expect(columnsOf(api)).toEqual([['a'], ['b'], ['c'], ['b2']]);
    });

    test('Escape cancels without moving', () => {
        const { dock, api, b } = setup();
        api.commands.startMoveMode();
        key('ArrowLeft');
        key('ArrowLeft');
        const escape = key('Escape');
        expect(escape.defaultPrevented).toBe(true);
        expect(api.commands.moveMode).toBeUndefined();
        expect(api.getPanel('b2')!.group).toBe(b);
        expect(dock.element.querySelector('.kx-compass')).toBeNull();
        expect(dock.element.querySelector('.kx-drop-target-dropzone')).toBeNull();
    });

    test('Enter with no target picked keeps the mode on', () => {
        const { api, b } = setup();
        api.commands.startMoveMode();
        key('Enter');
        expect(target(api)?.group).toBe(b.id);
        api.commands.cancelMoveMode();
    });

    test('locked targets are skipped', () => {
        const { api, c } = setup();
        c.api.setLock({ stack: true });
        api.commands.startMoveMode();
        key('ArrowRight');
        key('ArrowRight');
        // c refuses tabs: the edge facing us instead of its center.
        expect(target(api)).toEqual({ group: c.id, position: 'left' });
        api.commands.cancelMoveMode();
    });

    test('groups that refuse every target are passed over', () => {
        const { api } = setup({
            zones: { tools: { accepts: (panel) => panel.id !== 'b2' } },
        });
        api.getPanel('a')!.group.api.setZone('tools');
        api.getPanel('b2')!.api.setActive();
        api.commands.startMoveMode();
        key('ArrowLeft');
        key('ArrowLeft');
        expect(target(api)).toEqual({ group: undefined, position: 'left' });
        api.commands.cancelMoveMode();
    });

    test('a protected source zone never reaches the outer edge', () => {
        const { api, a } = setup({ zones: { chat: { protected: true } } });
        a.api.setZone('chat');
        api.getPanel('a')!.api.setActive();
        api.commands.startMoveMode();
        key('ArrowLeft');
        expect(target(api)).toEqual({ group: a.id, position: undefined });
        api.commands.cancelMoveMode();
    });

    test('a move-locked source group cannot start the mode', () => {
        const { api, b } = setup();
        b.api.setLock({ move: true });
        expect(api.commands.startMoveMode()).toBe(false);
        expect(api.commands.moveMode).toBeUndefined();
    });

    test('keys are left alone outside the mode and with modifiers', () => {
        const { api } = setup();
        expect(key('ArrowLeft').defaultPrevented).toBe(false);
        api.commands.startMoveMode();
        expect(key('ArrowLeft', { ctrlKey: true }).defaultPrevented).toBe(false);
        expect(api.commands.moveMode?.position).toBeUndefined();
        api.commands.cancelMoveMode();
    });

    test('runs through the command registry', () => {
        const { api, a } = setup();
        const ids = api.commands.list().map((info) => info.id);
        expect(ids).toEqual(
            expect.arrayContaining([
                'dock.startMoveMode',
                'dock.moveModeLeft',
                'dock.moveModeRight',
                'dock.moveModeUp',
                'dock.moveModeDown',
                'dock.moveModeCommit',
                'dock.moveModeCancel',
            ])
        );
        const execute = vi.spyOn(api.commands, 'execute');
        expect(api.commands.execute('dock.startMoveMode')).toBe(true);
        key('ArrowLeft');
        expect(execute).toHaveBeenCalledWith('dock.moveModeLeft');
        api.commands.execute('dock.moveModeLeft');
        api.commands.execute('dock.moveModeCommit');
        expect(api.getPanel('b2')!.group).toBe(a);
    });

    test("in 'regions' mode it previews without a compass", () => {
        const { dock, api, b } = setup({ dropOverlay: 'regions' });
        api.commands.startMoveMode();
        key('ArrowLeft');
        expect(dock.element.querySelector('.kx-compass')).toBeNull();
        expect(content(b).querySelector('.kx-drop-target-selection')).not.toBeNull();
        api.commands.cancelMoveMode();
    });

    test('is undone as one step', () => {
        const { api, b } = setup();
        api.commands.startMoveMode();
        key('ArrowLeft');
        key('ArrowLeft');
        key('Enter');
        expect(api.getPanel('b2')!.group).not.toBe(b);
        api.history.undo();
        expect(api.getPanel('b2')!.group.id).toBe(b.id);
    });
});
