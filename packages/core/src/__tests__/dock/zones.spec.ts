import { fireEvent } from '@testing-library/dom';
import { DockComponent } from '../../dock/dockComponent';
import type { DockApi } from '../../api/component.api';
import type { DockComponentOptions } from '../../dock/options';
import type { DockGroupPanel } from '../../dock/dockGroupPanel';
import type { SerializedDock } from '../../dock/dockComponent';
import type { IContentRenderer } from '../../dock/types';
import type { Position } from '../../dnd/droptarget';
import type { PlacementResolver } from '../../dock/zones';
import { LocalSelectionTransfer, PanelTransfer } from '../../dnd/dataTransfer';

/**
 * W1-17: zones, group locks and the placement resolver (spec section 14).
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

function groupOf(api: DockApi, panelId: string): DockGroupPanel {
    return api.getPanel(panelId)!.group;
}

/** Run `fn` while `panelId` (or the whole group when `null`) is dragged. */
function dragging<T>(
    dock: DockComponent,
    groupId: string,
    panelId: string | null,
    fn: () => T,
    tabGroupId?: string
): T {
    LocalSelectionTransfer.getInstance<PanelTransfer>().setData(
        [new PanelTransfer(dock.id, groupId, panelId, tabGroupId)],
        PanelTransfer.prototype
    );
    try {
        return fn();
    } finally {
        LocalSelectionTransfer.getInstance().clearData(PanelTransfer.prototype);
    }
}

/** Drop a panel (or group) on a group's content area. */
function dropOnContent(
    dock: DockComponent,
    target: DockGroupPanel,
    position: Position,
    from: { groupId: string; panelId: string | null }
): void {
    dragging(dock, from.groupId, from.panelId, () => {
        const dropTarget = (target.model as any).contentContainer.dropTarget;
        dropTarget._onDrop.fire({ position, nativeEvent: new Event('drop') });
    });
}

/** Drop on the dock's outer edge. */
function dropOnRoot(
    dock: DockComponent,
    position: Position,
    from: { groupId: string; panelId: string | null }
): void {
    dragging(dock, from.groupId, from.panelId, () => {
        const target = (dock as any)._rootDropTargetService._html5Target;
        target._onDrop.fire({ position, nativeEvent: new Event('drop') });
    });
}

/** Drag a sash by `delta` px along its axis. */
function dragSash(sash: HTMLElement, delta: number): void {
    fireEvent(
        sash,
        new MouseEvent('pointerdown', { clientX: 500, clientY: 400, bubbles: true })
    );
    fireEvent(
        document,
        new MouseEvent('pointermove', {
            clientX: 500 + delta,
            clientY: 400 + delta,
        })
    );
    fireEvent(document, new MouseEvent('pointerup', { clientX: 500 + delta }));
}

/** Three groups side by side: a | b | c. */
function threeColumns(api: DockApi): void {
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
}

function gridSashes(dock: DockComponent): HTMLElement[] {
    return Array.from(
        dock.rootElement.querySelectorAll<HTMLElement>('.kx-sash')
    );
}

describe('group locks', () => {
    test('defaults to all false, with no data-lock attribute', () => {
        const { api } = createDock();
        api.addPanel({ id: 'a', component: 'default' });
        const group = groupOf(api, 'a');

        expect(group.api.lock).toEqual({
            split: false,
            stack: false,
            resize: false,
            move: false,
        });
        expect(group.element.dataset.lock).toBeUndefined();
        expect(api.toJSON().grid.root).toEqual(
            expect.objectContaining({ type: 'branch' })
        );
        expect(JSON.stringify(api.toJSON())).not.toContain('"lock"');
    });

    test('setLock merges flags, mirrors them on data-lock, and undefined inherits again', () => {
        const { api } = createDock();
        api.addPanel({ id: 'a', component: 'default' });
        const group = groupOf(api, 'a');

        group.api.setLock({ stack: true });
        group.api.setLock({ resize: true });
        expect(group.api.lock).toEqual({
            split: false,
            stack: true,
            resize: true,
            move: false,
        });
        expect(group.element.dataset.lock).toBe('stack resize');

        group.api.setLock({ stack: undefined });
        expect(group.api.lock.stack).toBe(false);
        expect(group.element.dataset.lock).toBe('resize');
    });

    describe('split', () => {
        test('blocks edge drops beside the group, not stacking into it', () => {
            const { dock, api } = createDock();
            threeColumns(api);
            const target = groupOf(api, 'a');
            target.api.setLock({ split: true });
            const source = groupOf(api, 'b');

            dragging(dock, source.id, 'b', () => {
                for (const position of ['left', 'right', 'top', 'bottom'] as const) {
                    expect(dock.canDropOnGroup(target, position, 'content')).toBe(false);
                }
                expect(dock.canDropOnGroup(target, 'center', 'content')).toBe(true);
                expect(dock.canDropOnGroup(target, 'center', 'tab')).toBe(true);
            });

            const groupsBefore = api.groups.length;
            dropOnContent(dock, target, 'left', { groupId: source.id, panelId: 'b' });
            expect(api.groups.length).toBe(groupsBefore);
            expect(groupOf(api, 'b')).toBe(source);
        });

        test('round-trips through toJSON / fromJSON', () => {
            const { api } = createDock();
            api.addPanel({ id: 'a', component: 'default' });
            groupOf(api, 'a').api.setLock({ split: true });

            const { api: other } = createDock();
            other.fromJSON(api.toJSON());

            expect(groupOf(other, 'a').api.lock).toEqual({
                split: true,
                stack: false,
                resize: false,
                move: false,
            });
        });
    });

    describe('stack', () => {
        test('blocks center, tab and header drops from other groups; edges still split', () => {
            const { dock, api } = createDock();
            threeColumns(api);
            const target = groupOf(api, 'a');
            target.api.setLock({ stack: true });
            const source = groupOf(api, 'b');

            dragging(dock, source.id, 'b', () => {
                expect(dock.canDropOnGroup(target, 'center', 'content')).toBe(false);
                expect(dock.canDropOnGroup(target, 'center', 'tab')).toBe(false);
                expect(dock.canDropOnGroup(target, 'center', 'header_space')).toBe(false);
                expect(dock.canDropOnGroup(target, 'left', 'content')).toBe(true);
            });

            dropOnContent(dock, target, 'center', { groupId: source.id, panelId: 'b' });
            expect(target.panels.map((p) => p.id)).toEqual(['a']);
        });

        test('still lets the group reorder its own tabs', () => {
            const { dock, api } = createDock();
            api.addPanel({ id: 'a', component: 'default' });
            api.addPanel({ id: 'a2', component: 'default' });
            const group = groupOf(api, 'a');
            group.api.setLock({ stack: true });

            dragging(dock, group.id, 'a2', () => {
                expect(dock.canDropOnGroup(group, 'center', 'tab')).toBe(true);
            });
        });

        test('shows no content overlay in the center', () => {
            const { dock, api } = createDock();
            threeColumns(api);
            const target = groupOf(api, 'a');
            target.api.setLock({ stack: true });
            const element = target.element.querySelector<HTMLElement>(
                '.kx-content-container'
            )!;
            vi.spyOn(element, 'offsetHeight', 'get').mockReturnValue(100);
            vi.spyOn(element, 'offsetWidth', 'get').mockReturnValue(100);

            dragging(dock, groupOf(api, 'b').id, 'b', () => {
                fireEvent.dragEnter(element);
                const over = new Event('dragover', { bubbles: true });
                Object.defineProperty(over, 'clientX', { value: 50 });
                Object.defineProperty(over, 'clientY', { value: 50 });
                fireEvent(element, over);
                expect(
                    element.getElementsByClassName('kx-drop-target-dropzone')
                ).toHaveLength(0);
                fireEvent.dragEnd(element);
            });
        });

        test('round-trips through toJSON / fromJSON', () => {
            const { api } = createDock();
            api.addPanel({ id: 'a', component: 'default' });
            groupOf(api, 'a').api.setLock({ stack: true });

            const json = api.toJSON();
            api.fromJSON(json);

            expect(groupOf(api, 'a').api.lock.stack).toBe(true);
            expect(groupOf(api, 'a').api.lock.split).toBe(false);
        });
    });

    describe('resize', () => {
        test('a sash drag leaves a resize-locked group its size', () => {
            const { dock, api } = createDock();
            threeColumns(api);
            const a = groupOf(api, 'a');
            const b = groupOf(api, 'b');
            const widthA = a.api.width;
            a.api.setLock({ resize: true });

            dragSash(gridSashes(dock)[0], 120);
            expect(a.api.width).toBe(widthA);

            // The sash between b and c doesn't touch a either.
            const widthB = b.api.width;
            dragSash(gridSashes(dock)[1], 60);
            expect(a.api.width).toBe(widthA);
            expect(b.api.width).toBe(widthB + 60);
        });

        test('without the lock the same drag resizes it', () => {
            const { dock, api } = createDock();
            threeColumns(api);
            const a = groupOf(api, 'a');
            const widthA = a.api.width;

            dragSash(gridSashes(dock)[0], 120);
            expect(a.api.width).toBe(widthA + 120);
        });

        test('is released after the gesture, and API resizes still apply', () => {
            const { dock, api } = createDock();
            threeColumns(api);
            const a = groupOf(api, 'a');
            a.api.setLock({ resize: true });

            dragSash(gridSashes(dock)[0], 120);
            a.api.setSize({ width: 250 });
            expect(a.api.width).toBe(250);
        });

        test.each([false, true])(
            'pins a rail against its own sash (locked=%p)',
            (locked) => {
                const { dock, api } = createDock();
                api.addPanel({ id: 'main', component: 'default' });
                api.addEdgeGroup('left', { id: 'left-rail', initialSize: 240 });
                api.addPanel({
                    id: 'tool',
                    component: 'default',
                    position: { referenceGroup: 'left-rail', direction: 'within' },
                });
                const rail = api.getEdgeGroup('left')!;
                rail.setLock({ resize: locked });
                // One grid group, so the only sash is the rail's.
                const sashes = gridSashes(dock);
                expect(sashes).toHaveLength(1);
                const before = api.toJSON().edgeGroups!.left!.size;

                dragSash(sashes[0], 80);
                expect(api.toJSON().edgeGroups!.left!.size).toBe(
                    locked ? before : before + 80
                );
            }
        );

        test('round-trips through toJSON / fromJSON', () => {
            const { api } = createDock();
            api.addPanel({ id: 'a', component: 'default' });
            groupOf(api, 'a').api.setLock({ resize: true });

            const { api: other } = createDock();
            other.fromJSON(api.toJSON());

            expect(groupOf(other, 'a').api.lock.resize).toBe(true);
        });
    });

    describe('move', () => {
        test('the group cannot be dragged anywhere; its panels still can', () => {
            const { dock, api } = createDock();
            threeColumns(api);
            const locked = groupOf(api, 'a');
            locked.api.setLock({ move: true });
            const target = groupOf(api, 'b');

            dragging(dock, locked.id, null, () => {
                expect(dock.canDropOnGroup(target, 'center', 'content')).toBe(false);
                expect(dock.canDropOnGroup(target, 'left', 'content')).toBe(false);
                expect(dock.canDropAtRoot()).toBe(false);
            });
            dragging(dock, locked.id, 'a', () => {
                expect(dock.canDropOnGroup(target, 'center', 'content')).toBe(true);
            });
        });

        test('its group drag handle is cancelled', () => {
            const { api } = createDock();
            api.addPanel({ id: 'a', component: 'default' });
            const group = groupOf(api, 'a');
            group.api.setLock({ move: true });
            const voidContainer = (group.model as any).tabsContainer.voidContainer;
            const source = voidContainer.dragSource;
            expect(source.isMoveLocked()).toBe(true);
        });

        test('round-trips through toJSON / fromJSON', () => {
            const { api } = createDock();
            api.addPanel({ id: 'a', component: 'default' });
            groupOf(api, 'a').api.setLock({ move: true });

            const { api: other } = createDock();
            other.fromJSON(api.toJSON());

            expect(groupOf(other, 'a').api.lock.move).toBe(true);
        });
    });

    test("a zone's lock applies to its groups; the group's own flag wins", () => {
        const { api } = createDock({
            zones: { chat: { lock: { stack: true, resize: true } } },
        });
        api.addPanel({ id: 'a', component: 'default' });
        const group = groupOf(api, 'a');

        group.api.setZone('chat');
        expect(group.api.lock).toEqual({
            split: false,
            stack: true,
            resize: true,
            move: false,
        });

        group.api.setLock({ resize: false });
        expect(group.api.lock.resize).toBe(false);
        expect(group.api.lock.stack).toBe(true);

        // The zone's lock is code: it is not saved with the group.
        const leaf = JSON.stringify(api.toJSON());
        expect(leaf).toContain('"lock":{"resize":false}');
        expect(leaf).toContain('"zone":"chat"');
    });

    test('reads upstream `locked` from old layouts', () => {
        const { api } = createDock();
        api.addPanel({ id: 'a', component: 'default' });
        const json = api.toJSON() as any;
        json.grid.root.data[0].data.locked = 'no-drop-target';

        api.fromJSON(json);
        expect(groupOf(api, 'a').api.lock.split).toBe(true);
        expect(groupOf(api, 'a').api.lock.stack).toBe(true);

        json.grid.root.data[0].data.locked = true;
        api.fromJSON(json);
        expect(groupOf(api, 'a').api.lock.split).toBe(false);
        expect(groupOf(api, 'a').api.lock.stack).toBe(true);
    });
});

describe('zones', () => {
    test('groups carry a zone label as data-zone, saved in toJSON', () => {
        const { api } = createDock();
        api.addPanel({ id: 'a', component: 'default' });
        const group = groupOf(api, 'a');

        group.api.setZone('editors');
        expect(group.api.zone).toBe('editors');
        expect(group.element.dataset.zone).toBe('editors');

        const { api: other } = createDock();
        other.fromJSON(api.toJSON());
        expect(groupOf(other, 'a').api.zone).toBe('editors');
    });

    test('addGroup takes a zone, and a group split off a zoned group joins it', () => {
        const { api } = createDock();
        const group = api.addGroup({ direction: 'right', zone: 'tools' });
        expect(group.api.zone).toBe('tools');

        const beside = api.addGroup({
            referenceGroup: group,
            direction: 'right',
        });
        expect(beside.api.zone).toBe('tools');

        api.addPanel({ id: 'x', component: 'default', position: { referenceGroup: group } });
        api.addPanel({
            id: 'y',
            component: 'default',
            position: { referencePanel: 'x', direction: 'below' },
        });
        expect(groupOf(api, 'y').api.zone).toBe('tools');
    });

    test('a drop beside a zoned group lands in that zone; a drop on the outer edge does not', () => {
        const { dock, api } = createDock();
        threeColumns(api);
        groupOf(api, 'a').api.setZone('tools');
        api.addPanel({ id: 'b2', component: 'default', position: { referencePanel: 'b' } });

        dropOnContent(dock, groupOf(api, 'a'), 'bottom', {
            groupId: groupOf(api, 'b').id,
            panelId: 'b2',
        });
        expect(groupOf(api, 'b2')).not.toBe(groupOf(api, 'a'));
        expect(groupOf(api, 'b2').api.zone).toBe('tools');

        dropOnRoot(dock, 'right', { groupId: groupOf(api, 'b2').id, panelId: 'b2' });
        expect(groupOf(api, 'b2').api.zone).toBeUndefined();
    });

    test('accepts filters drops into the zone, beside it too', () => {
        const { dock, api } = createDock({
            zones: {
                chat: { accepts: (panel) => panel.component === 'chat' },
            },
        });
        api.addPanel({ id: 'chat-1', component: 'chat' });
        groupOf(api, 'chat-1').api.setZone('chat');
        api.addPanel({
            id: 'editor',
            component: 'editor',
            position: { referencePanel: 'chat-1', direction: 'left' },
        });
        api.addPanel({
            id: 'chat-2',
            component: 'chat',
            position: { referencePanel: 'editor', direction: 'within' },
        });
        // The split above joined the zone; move it out for this test.
        groupOf(api, 'editor').api.setZone(undefined);
        const chat = groupOf(api, 'chat-1');
        const from = groupOf(api, 'editor').id;

        dragging(dock, from, 'editor', () => {
            expect(dock.canDropOnGroup(chat, 'center', 'content')).toBe(false);
            expect(dock.canDropOnGroup(chat, 'right', 'content')).toBe(false);
        });
        dragging(dock, from, 'chat-2', () => {
            expect(dock.canDropOnGroup(chat, 'center', 'content')).toBe(true);
        });
    });

    test('with no zones or locks configured, every drop is allowed', () => {
        const { dock, api } = createDock();
        threeColumns(api);
        const target = groupOf(api, 'a');
        dragging(dock, groupOf(api, 'b').id, 'b', () => {
            for (const position of ['left', 'right', 'top', 'bottom', 'center'] as const) {
                expect(dock.canDropOnGroup(target, position, 'content')).toBe(true);
            }
            expect(dock.canDropAtRoot()).toBe(true);
        });
    });
});

describe('protected zones', () => {
    function chatDock(extra: Partial<DockComponentOptions> = {}) {
        const created = createDock({
            zones: {
                chat: {
                    protected: true,
                    accepts: (panel) => panel.component === 'chat',
                },
            },
            ...extra,
        });
        const { api } = created;
        api.addPanel({ id: 'editor', component: 'editor' });
        api.addPanel({
            id: 'chat-1',
            component: 'chat',
            position: { referencePanel: 'editor', direction: 'right' },
        });
        groupOf(api, 'chat-1').api.setZone('chat');
        return { ...created, chat: groupOf(api, 'chat-1') };
    }

    test('stays as an empty slot when its last panel is closed', () => {
        const { api, chat } = chatDock();
        api.getPanel('chat-1')!.api.close();

        expect(api.groups).toContain(chat);
        expect(chat.panels).toHaveLength(0);
        expect(chat.api.location.type).toBe('grid');
    });

    test('stays as an empty slot when its last panel is moved out by the API', () => {
        const { api, chat } = chatDock();
        api.getPanel('chat-1')!.api.moveTo({ group: groupOf(api, 'editor') });
        expect(api.groups).toContain(chat);
        expect(chat.panels).toHaveLength(0);

        api.addPanel({ id: 'chat-2', component: 'chat', position: { referenceGroup: chat } });
        api.getPanel('chat-2')!.api.moveTo({
            group: groupOf(api, 'editor'),
            position: 'right',
        });
        expect(api.groups).toContain(chat);
        expect(groupOf(api, 'chat-2').api.zone).toBeUndefined();
    });

    test('a whole-group API move to another zone leaves the slot behind', () => {
        const { api, chat } = chatDock();
        chat.api.moveTo({ group: groupOf(api, 'editor'), position: 'left' });

        expect(api.groups).toContain(chat);
        expect(chat.panels).toHaveLength(0);
        const moved = groupOf(api, 'chat-1');
        expect(moved).not.toBe(chat);
        expect(moved.api.zone).toBeUndefined();
    });

    test('its panels cannot be dragged to another zone, only within it', () => {
        const { dock, api, chat } = chatDock();
        api.addPanel({ id: 'chat-2', component: 'chat', position: { referenceGroup: chat } });
        const editor = groupOf(api, 'editor');

        dragging(dock, chat.id, 'chat-2', () => {
            expect(dock.canDropOnGroup(editor, 'center', 'content')).toBe(false);
            expect(dock.canDropOnGroup(editor, 'right', 'content')).toBe(false);
            expect(dock.canDropAtRoot()).toBe(false);
            // Splitting inside the zone is fine.
            expect(dock.canDropOnGroup(chat, 'bottom', 'content')).toBe(true);
        });

        dropOnContent(dock, editor, 'center', { groupId: chat.id, panelId: 'chat-2' });
        expect(groupOf(api, 'chat-2')).toBe(chat);

        dropOnContent(dock, chat, 'bottom', { groupId: chat.id, panelId: 'chat-2' });
        expect(groupOf(api, 'chat-2')).not.toBe(chat);
        expect(groupOf(api, 'chat-2').api.zone).toBe('chat');
    });

    test('rejects drops that accepts refuses', () => {
        const { dock, api, chat } = chatDock();
        api.addPanel({
            id: 'editor-2',
            component: 'editor',
            position: { referencePanel: 'editor' },
        });
        dropOnContent(dock, chat, 'center', {
            groupId: groupOf(api, 'editor').id,
            panelId: 'editor-2',
        });
        expect(chat.panels.map((p) => p.id)).toEqual(['chat-1']);
    });

    test('survives clear(), emptied', () => {
        const { api, chat } = chatDock();
        api.clear();

        expect(api.groups).toEqual([chat]);
        expect(chat.panels).toHaveLength(0);
        expect(api.panels).toHaveLength(0);
        expect(chat.api.location.type).toBe('grid');
    });

    function omittingLayout(): SerializedDock {
        const { api: source } = createDock();
        source.addPanel({ id: 'one', component: 'editor' });
        source.addPanel({
            id: 'two',
            component: 'editor',
            position: { referencePanel: 'one', direction: 'below' },
        });
        return source.toJSON();
    }

    test('survives a fromJSON that omits it, at its side and size', () => {
        const { api, chat: before } = chatDock();
        before.api.setSize({ width: 300 });

        api.fromJSON(omittingLayout());

        const chat = api.groups.find((g) => g.api.zone === 'chat')!;
        expect(chat).toBeDefined();
        expect(chat.panels).toHaveLength(0);
        expect(chat.api.width).toBe(300);
        // Right-hand side: it follows the restored layout's columns.
        const others = api.groups.filter((g) => g !== chat);
        expect(others.length).toBeGreaterThan(0);
        for (const group of others) {
            expect(
                (group.element.compareDocumentPosition(chat.element) &
                    Node.DOCUMENT_POSITION_FOLLOWING) !==
                    0
            ).toBe(true);
        }
        expect(api.getPanel('one')).toBeDefined();
    });

    test('keeps the same group object when the restored layout leaves its id free', () => {
        const { api, chat } = chatDock();
        const json = omittingLayout();
        // Give the restored groups ids that can't collide.
        const rename = (node: any): void => {
            if (node.type === 'leaf') {
                node.data.id = `restored-${node.data.id}`;
            } else {
                node.data.forEach(rename);
            }
        };
        rename(json.grid.root);

        api.fromJSON(json);
        expect(api.groups).toContain(chat);
        expect(chat.api.location.type).toBe('grid');
    });

    test('a fromJSON that mentions the zone replaces it', () => {
        const { api } = chatDock();
        const json: SerializedDock = api.toJSON();
        api.addPanel({ id: 'extra', component: 'editor' });

        api.fromJSON(json);
        const chats = api.groups.filter((g) => g.api.zone === 'chat');
        expect(chats).toHaveLength(1);
        expect(chats[0].panels.map((p) => p.id)).toEqual(['chat-1']);
    });

    test('only removeZone removes it', () => {
        const { api, chat } = chatDock();
        api.removeGroup(chat);
        expect(api.groups).toContain(chat);

        api.removeZone('chat');
        expect(api.groups).not.toContain(chat);
        expect(api.getPanel('chat-1')).toBeUndefined();
        expect(api.getPanel('editor')).toBeDefined();
    });

    test('a zone with several groups loses its extra empty groups normally', () => {
        const { api, chat } = chatDock();
        api.addPanel({
            id: 'chat-2',
            component: 'chat',
            position: { referencePanel: 'chat-1', direction: 'below' },
        });
        const second = groupOf(api, 'chat-2');
        expect(second.api.zone).toBe('chat');

        api.getPanel('chat-2')!.api.close();
        expect(api.groups).not.toContain(second);
        api.getPanel('chat-1')!.api.close();
        expect(api.groups).toContain(chat);
    });

    test('setZonePolicy changes the rules at runtime', () => {
        const { api, chat } = chatDock();
        api.setZonePolicy('chat', undefined);
        api.getPanel('chat-1')!.api.close();
        expect(api.groups).not.toContain(chat);
    });
});

describe('Kleron chat zone: { stack: true }', () => {
    test('allows a split beside the group and blocks stacking into it', () => {
        const { dock, api } = createDock({
            zones: { chat: { protected: true, lock: { stack: true } } },
        });
        api.addPanel({ id: 'editor', component: 'editor' });
        api.addPanel({ id: 'editor-2', component: 'editor' });
        api.addPanel({
            id: 'chat-1',
            component: 'chat',
            position: { referencePanel: 'editor', direction: 'right' },
        });
        const chat = groupOf(api, 'chat-1');
        chat.api.setZone('chat');
        const editor = groupOf(api, 'editor');

        dragging(dock, editor.id, 'editor-2', () => {
            expect(dock.canDropOnGroup(chat, 'center', 'content')).toBe(false);
            expect(dock.canDropOnGroup(chat, 'center', 'tab')).toBe(false);
            expect(dock.canDropOnGroup(chat, 'center', 'header_space')).toBe(false);
            expect(dock.canDropOnGroup(chat, 'left', 'content')).toBe(true);
        });

        dropOnContent(dock, chat, 'center', { groupId: editor.id, panelId: 'editor-2' });
        expect(chat.panels.map((p) => p.id)).toEqual(['chat-1']);

        dropOnContent(dock, chat, 'left', { groupId: editor.id, panelId: 'editor-2' });
        const split = groupOf(api, 'editor-2');
        expect(split).not.toBe(chat);
        expect(split).not.toBe(editor);
        expect(split.api.zone).toBe('chat');
    });
});

describe('placementResolver', () => {
    function setup(resolver: PlacementResolver) {
        const created = createDock({
            zones: { terminal: {}, chat: { lock: { stack: true } } },
            placementResolver: resolver,
        });
        const { api } = created;
        api.addPanel({ id: 'editor', component: 'editor' });
        api.addPanel({
            id: 'term',
            component: 'terminal',
            position: { referencePanel: 'editor', direction: 'below' },
        });
        groupOf(api, 'term').api.setZone('terminal');
        api.addPanel({
            id: 'chat-1',
            component: 'chat',
            position: { referencePanel: 'editor', direction: 'right' },
        });
        groupOf(api, 'chat-1').api.setZone('chat');
        groupOf(api, 'editor').api.setActive();
        return created;
    }

    test('routes new panels by type', () => {
        const resolver = vi.fn<PlacementResolver>((panel) =>
            panel.component === 'terminal' ? { zone: 'terminal' } : undefined
        );
        const { api } = setup(resolver);
        resolver.mockClear();

        api.addPanel({ id: 'term-2', component: 'terminal' });
        groupOf(api, 'editor').api.setActive();
        api.addPanel({ id: 'editor-2', component: 'editor' });

        expect(groupOf(api, 'term-2')).toBe(groupOf(api, 'term'));
        expect(groupOf(api, 'editor-2')).toBe(groupOf(api, 'editor'));
        expect(resolver).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'term-2', component: 'terminal' }),
            expect.objectContaining({
                source: 'addPanel',
                reason: 'api',
                proposed: expect.objectContaining({ position: 'center' }),
            })
        );
    });

    test('is not called when addPanel has a position', () => {
        const resolver = vi.fn<PlacementResolver>(() => undefined);
        const { api } = setup(resolver);
        resolver.mockClear();

        api.addPanel({
            id: 'x',
            component: 'editor',
            position: { referencePanel: 'editor' },
        });
        expect(resolver).not.toHaveBeenCalled();
    });

    test('{ zone, direction } splits beside the zone, and the new group joins it', () => {
        const { api } = setup((panel) =>
            panel.component === 'chat'
                ? { zone: 'chat', direction: 'below' }
                : undefined
        );
        api.addPanel({ id: 'chat-2', component: 'chat' });

        const group = groupOf(api, 'chat-2');
        expect(group).not.toBe(groupOf(api, 'chat-1'));
        expect(group.api.zone).toBe('chat');
    });

    test('can reject a drop', () => {
        const { dock, api } = setup((_panel, context) =>
            context.source === 'drop' ? 'reject' : undefined
        );
        api.addPanel({ id: 'editor-2', component: 'editor', position: { referencePanel: 'editor' } });
        const editor = groupOf(api, 'editor');

        dropOnContent(dock, groupOf(api, 'term'), 'center', {
            groupId: editor.id,
            panelId: 'editor-2',
        });
        expect(groupOf(api, 'editor-2')).toBe(editor);
    });

    test('can redirect a drop, and sees the proposed target', () => {
        const resolver = vi.fn<PlacementResolver>((panel, context) =>
            context.source === 'drop' && panel.component === 'terminal'
                ? { zone: 'terminal' }
                : undefined
        );
        const { dock, api } = setup(resolver);
        api.addPanel({ id: 'term-2', component: 'terminal', position: { referencePanel: 'editor' } });
        const editor = groupOf(api, 'editor');

        dropOnContent(dock, editor, 'right', { groupId: editor.id, panelId: 'term-2' });

        expect(groupOf(api, 'term-2')).toBe(groupOf(api, 'term'));
        expect(resolver).toHaveBeenLastCalledWith(
            expect.objectContaining({ id: 'term-2', panel: api.getPanel('term-2') }),
            expect.objectContaining({
                source: 'drop',
                reason: 'user',
                proposed: { group: editor, position: 'right', index: undefined },
            })
        );
    });

    test("redirecting a drop into the panel's own group leaves it in place", () => {
        const { dock, api } = setup((panel, context) =>
            context.source === 'drop' ? { group: panel.panel!.group } : undefined
        );
        const term = groupOf(api, 'term');

        dropOnContent(dock, groupOf(api, 'editor'), 'center', {
            groupId: term.id,
            panelId: 'term',
        });
        expect(groupOf(api, 'term')).toBe(term);
        expect(api.groups).toContain(term);
        expect(term.panels.map((p) => p.id)).toEqual(['term']);
    });

    test('an invalid result falls back to the default with a dev warning', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        let result: ReturnType<PlacementResolver> = { group: 'no-such-group' };
        const { api } = setup(() => result);
        warn.mockClear();

        api.addPanel({ id: 'p1', component: 'editor' });
        expect(groupOf(api, 'p1')).toBe(groupOf(api, 'editor'));
        expect(warn).toHaveBeenCalledTimes(1);

        // Stacking into a stack-locked zone breaks its lock.
        result = { zone: 'chat' };
        api.addPanel({ id: 'p2', component: 'editor' });
        expect(groupOf(api, 'p2')).toBe(groupOf(api, 'editor'));

        // 'reject' only applies to drops.
        result = 'reject';
        api.addPanel({ id: 'p3', component: 'editor' });
        expect(groupOf(api, 'p3')).toBe(groupOf(api, 'editor'));

        expect(warn).toHaveBeenCalledTimes(3);
        expect(warn.mock.calls[0][0]).toMatch(/^karapax: placementResolver/);
    });

    test('an invalid drop result falls back to the drop as proposed', () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { dock, api } = setup((_panel, context) =>
            context.source === 'drop' ? { zone: 'chat' } : undefined
        );
        api.addPanel({ id: 'editor-2', component: 'editor', position: { referencePanel: 'editor' } });
        const editor = groupOf(api, 'editor');
        const term = groupOf(api, 'term');

        dropOnContent(dock, term, 'center', { groupId: editor.id, panelId: 'editor-2' });
        expect(groupOf(api, 'editor-2')).toBe(term);
    });
});
