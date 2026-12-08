import type {
    DockLayoutMutationKind} from '../../dock/dockComponent';
import {
    DockComponent
} from '../../dock/dockComponent';
import type { IContentRenderer } from '../../dock/types';

class TestPanel implements IContentRenderer {
    element = document.createElement('div');
    init(): void {
        // noop
    }
    layout(): void {
        // noop
    }
    dispose(): void {
        // noop
    }
}

/**
 * The onWillMutateLayout / onDidMutateLayout transaction boundary. Each
 * top-level structural mutation brackets once; compound operations (a move
 * that internally removes the source panel) bracket as a single transaction.
 */
describe('layout mutation events', () => {
    let container: HTMLElement;
    let dock: DockComponent;
    let will: DockLayoutMutationKind[];
    let did: DockLayoutMutationKind[];

    beforeEach(() => {
        container = document.createElement('div');
        dock = new DockComponent(container, {
            createComponent: () => new TestPanel(),
        });
        dock.layout(1000, 1000);
        will = [];
        did = [];
        dock.onWillMutateLayout((e) => will.push(e.kind));
        dock.onDidMutateLayout((e) => did.push(e.kind));
    });

    afterEach(() => dock.dispose());

    test('addPanel brackets one "add" transaction', () => {
        dock.addPanel({ id: 'p1', component: 'default' });
        expect(will).toEqual(['add']);
        expect(did).toEqual(['add']);
    });

    test('removePanel brackets one "remove" transaction', () => {
        const p1 = dock.addPanel({ id: 'p1', component: 'default' });
        will.length = 0;
        did.length = 0;

        dock.removePanel(p1);
        expect(will).toEqual(['remove']);
        expect(did).toEqual(['remove']);
    });

    test('a compound move fires once — nested removePanel does not double-fire', () => {
        const p1 = dock.addPanel({ id: 'p1', component: 'default' });
        const p2 = dock.addPanel({
            id: 'p2',
            component: 'default',
            position: { direction: 'right' },
        });
        will.length = 0;
        did.length = 0;

        dock.moveGroupOrPanel({
            from: { groupId: p2.group.id, panelId: p2.id },
            to: { group: p1.group, position: 'center' },
        });

        // Exactly one 'move' — the source-group teardown inside the move must
        // not leak its own transaction (depth counter).
        expect(will).toEqual(['move']);
        expect(did).toEqual(['move']);
    });

    test('removeGroup brackets one "remove" transaction', () => {
        const p1 = dock.addPanel({ id: 'p1', component: 'default' });
        will.length = 0;
        did.length = 0;

        dock.removeGroup(p1.group);
        expect(will).toEqual(['remove']);
        expect(did).toEqual(['remove']);
    });

    test('clear brackets one "clear" transaction', () => {
        dock.addPanel({ id: 'p1', component: 'default' });
        dock.addPanel({ id: 'p2', component: 'default' });
        will.length = 0;
        did.length = 0;

        dock.clear();
        expect(will).toEqual(['clear']);
        expect(did).toEqual(['clear']);
    });

    test('fromJSON fires a single "load" transaction, not N nested adds', () => {
        dock.addPanel({ id: 'p1', component: 'default' });
        dock.addPanel({ id: 'p2', component: 'default' });
        dock.addPanel({ id: 'p3', component: 'default' });
        const json = dock.toJSON();
        will.length = 0;
        did.length = 0;

        dock.fromJSON(json);
        expect(will).toEqual(['load']);
        expect(did).toEqual(['load']);
    });

    test('addGroup brackets one "add" transaction', () => {
        dock.addGroup();
        expect(will).toEqual(['add']);
        expect(did).toEqual(['add']);
    });

    test('closeAllGroups brackets a single "remove" transaction', () => {
        dock.addPanel({ id: 'p1', component: 'default' });
        dock.addPanel({
            id: 'p2',
            component: 'default',
            position: { direction: 'right' },
        });
        will.length = 0;
        did.length = 0;

        // Multiple panels across multiple groups must collapse into one
        // transaction, not one-per-panel.
        dock.closeAllGroups();
        expect(will).toEqual(['remove']);
        expect(did).toEqual(['remove']);
    });

    test('addEdgeGroup brackets one "add" transaction', () => {
        dock.addEdgeGroup('left', { id: 'edge-left' });
        expect(will).toEqual(['add']);
        expect(did).toEqual(['add']);
    });

    test('removeEdgeGroup brackets a single "remove" transaction', () => {
        dock.addEdgeGroup('left', { id: 'edge-left' });
        dock.addPanel({
            id: 'p1',
            component: 'default',
            position: { referenceGroup: 'edge-left' },
        });
        dock.addPanel({
            id: 'p2',
            component: 'default',
            position: { referenceGroup: 'edge-left' },
        });
        will.length = 0;
        did.length = 0;

        dock.removeEdgeGroup('left');
        expect(will).toEqual(['remove']);
        expect(did).toEqual(['remove']);
    });

    test('maximizeGroup brackets one "maximize" transaction', () => {
        const p1 = dock.addPanel({ id: 'p1', component: 'default' });
        dock.addPanel({
            id: 'p2',
            component: 'default',
            position: { direction: 'right' },
        });
        will.length = 0;
        did.length = 0;

        dock.maximizeGroup(p1.group);
        expect(will).toEqual(['maximize']);
        expect(did).toEqual(['maximize']);
    });

    test('exitMaximizedGroup brackets one "maximize" transaction', () => {
        const p1 = dock.addPanel({ id: 'p1', component: 'default' });
        dock.addPanel({
            id: 'p2',
            component: 'default',
            position: { direction: 'right' },
        });
        dock.maximizeGroup(p1.group);
        will.length = 0;
        did.length = 0;

        dock.exitMaximizedGroup();
        expect(will).toEqual(['maximize']);
        expect(did).toEqual(['maximize']);
    });

    test('maximize state survives a toJSON/fromJSON round-trip', () => {
        const p1 = dock.addPanel({ id: 'p1', component: 'default' });
        dock.addPanel({
            id: 'p2',
            component: 'default',
            position: { direction: 'right' },
        });
        dock.maximizeGroup(p1.group);
        expect(dock.hasMaximizedGroup()).toBe(true);

        const json = dock.toJSON();
        dock.fromJSON(json);

        // Confirms the seam fires on a restorable state — undo/redo via
        // fromJSON can put the maximize back.
        expect(dock.hasMaximizedGroup()).toBe(true);
    });

    describe('tab group mutations', () => {
        test('createTabGroup brackets one "tab-group" transaction', () => {
            const p1 = dock.addPanel({ id: 'p1', component: 'default' });
            will.length = 0;
            did.length = 0;

            dock.api.createTabGroup({ groupId: p1.group.id });
            expect(will).toEqual(['tab-group']);
            expect(did).toEqual(['tab-group']);
        });

        test('addPanelToTabGroup brackets one "tab-group" transaction', () => {
            const p1 = dock.addPanel({ id: 'p1', component: 'default' });
            const tg = dock.api.createTabGroup({ groupId: p1.group.id });
            will.length = 0;
            did.length = 0;

            dock.api.addPanelToTabGroup({
                groupId: p1.group.id,
                tabGroupId: tg.id,
                panelId: 'p1',
            });
            expect(will).toEqual(['tab-group']);
            expect(did).toEqual(['tab-group']);
        });

        test('moving a panel between tab groups fires one "tab-group", not two', () => {
            const p1 = dock.addPanel({ id: 'p1', component: 'default' });
            const tg1 = dock.api.createTabGroup({ groupId: p1.group.id });
            const tg2 = dock.api.createTabGroup({ groupId: p1.group.id });
            dock.api.addPanelToTabGroup({
                groupId: p1.group.id,
                tabGroupId: tg1.id,
                panelId: 'p1',
            });
            will.length = 0;
            did.length = 0;

            // The destination add internally removes p1 from tg1 first; that
            // nested removePanelFromTabGroup must not open its own transaction.
            dock.api.addPanelToTabGroup({
                groupId: p1.group.id,
                tabGroupId: tg2.id,
                panelId: 'p1',
            });
            expect(will).toEqual(['tab-group']);
            expect(did).toEqual(['tab-group']);
        });

        test('an "already in this group" no-op fires nothing', () => {
            const p1 = dock.addPanel({ id: 'p1', component: 'default' });
            const tg = dock.api.createTabGroup({ groupId: p1.group.id });
            dock.api.addPanelToTabGroup({
                groupId: p1.group.id,
                tabGroupId: tg.id,
                panelId: 'p1',
            });
            will.length = 0;
            did.length = 0;

            dock.api.addPanelToTabGroup({
                groupId: p1.group.id,
                tabGroupId: tg.id,
                panelId: 'p1',
            });
            expect(will).toEqual([]);
            expect(did).toEqual([]);
        });
    });

    test('onWillMutateLayout fires before onDidMutateLayout', () => {
        const order: string[] = [];
        dock.onWillMutateLayout(() => order.push('will'));
        dock.onDidMutateLayout(() => order.push('did'));

        dock.addPanel({ id: 'p1', component: 'default' });
        expect(order).toEqual(['will', 'did']);
    });

    describe('mutation origin', () => {
        let origins: string[];

        beforeEach(() => {
            origins = [];
            dock.onDidMutateLayout((e) => origins.push(e.origin));
        });

        test('a direct (component) mutation is tagged "user"', () => {
            // Driving the component directly models the DnD / tab-UI /
            // keyboard paths that never pass through the DockApi.
            dock.addPanel({ id: 'p1', component: 'default' });
            expect(origins).toEqual(['user']);
        });

        test('a programmatic DockApi mutation is tagged "api"', () => {
            dock.api.addPanel({ id: 'p1', component: 'default' });
            expect(origins).toEqual(['api']);
        });

        test('a programmatic tab-group mutation is tagged "api"', () => {
            const p1 = dock.addPanel({ id: 'p1', component: 'default' });
            origins.length = 0;

            dock.api.createTabGroup({ groupId: p1.group.id });
            expect(origins).toEqual(['api']);
        });

        test('origin restores to "user" after an api call completes', () => {
            dock.api.addPanel({ id: 'p1', component: 'default' });
            dock.addPanel({ id: 'p2', component: 'default' });
            expect(origins).toEqual(['api', 'user']);
            expect(dock.currentOrigin()).toBe('user');
        });
    });
});
