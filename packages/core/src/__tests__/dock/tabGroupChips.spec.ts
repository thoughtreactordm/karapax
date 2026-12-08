import { DockComponent } from '../../dock/dockComponent';
import type { IContentRenderer } from '../../dock/types';
import { CompositeDisposable } from '../../lifecycle';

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
 * Tab-group lifecycle events (onDidCreateTabGroup / onDidDestroyTabGroup /
 * onDidAddPanelToTabGroup / onDidRemovePanelFromTabGroup / onDidTabGroupChange)
 * are fired by TabGroupChipsModule's per-group forwarding. The underlying
 * createTabGroup/addPanelToTabGroup operations live in the group model; the
 * module forwards their events to the component.
 */
describe('tab group events (TabGroupChipsModule)', () => {
    let container: HTMLElement;
    let dock: DockComponent;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        dock = new DockComponent(container, {
            createComponent: () => new TestPanel(),
        });
    });

    afterEach(() => {
        dock.dispose();
        container.remove();
    });

    test('fromJSON with tab groups fires correct events', () => {
        dock.layout(1000, 1000);

        // Set up panels and tab groups first
        const panel1 = dock.addPanel({
            id: 'panel1',
            component: 'default',
        });
        dock.addPanel({
            id: 'panel2',
            component: 'default',
        });

        const groupId = panel1.group.id;
        const tg = dock.api.createTabGroup({
            groupId,
            label: 'Events',
            color: 'green',
        });
        dock.api.addPanelToTabGroup({
            groupId,
            tabGroupId: tg.id,
            panelId: 'panel1',
        });
        dock.api.addPanelToTabGroup({
            groupId,
            tabGroupId: tg.id,
            panelId: 'panel2',
        });

        const state = dock.toJSON();

        // Now restore from JSON and track events on the new groups
        dock.fromJSON(state);

        const restoredGroup = dock.api.panels[0].group;

        const created: string[] = [];
        const destroyed: string[] = [];
        const panelsAdded: { tgId: string; panelId: string }[] = [];
        const panelsRemoved: { tgId: string; panelId: string }[] = [];
        const changes: string[] = [];

        const disposable = new CompositeDisposable(
            dock.api.onDidCreateTabGroup((e) =>
                created.push(e.tabGroup.id)
            ),
            dock.api.onDidDestroyTabGroup((e) =>
                destroyed.push(e.tabGroup.id)
            ),
            dock.api.onDidAddPanelToTabGroup((e) =>
                panelsAdded.push({
                    tgId: e.tabGroup.id,
                    panelId: e.panelId,
                })
            ),
            dock.api.onDidRemovePanelFromTabGroup((e) =>
                panelsRemoved.push({
                    tgId: e.tabGroup.id,
                    panelId: e.panelId,
                })
            ),
            dock.api.onDidTabGroupChange((e) => changes.push(e.tabGroup.id))
        );

        // Create a new tab group and verify events fire
        const newTg = dock.api.createTabGroup({
            groupId: restoredGroup.id,
            label: 'New',
            color: 'purple',
        });
        expect(created).toEqual([newTg.id]);

        // Add a panel to the new group (panel1 is already in the
        // restored tab group, so it will be removed from there first)
        dock.api.addPanelToTabGroup({
            groupId: restoredGroup.id,
            tabGroupId: newTg.id,
            panelId: 'panel1',
        });
        // One removal from the restored group, one addition to newTg
        expect(panelsRemoved).toHaveLength(1);
        expect(panelsAdded).toHaveLength(1);
        expect(panelsAdded[0]).toEqual({
            tgId: newTg.id,
            panelId: 'panel1',
        });

        // Change the group label — should fire change event
        newTg.setLabel('Updated');
        expect(changes).toContain(newTg.id);

        // Remove the panel
        panelsRemoved.length = 0;
        dock.api.removePanelFromTabGroup({
            groupId: restoredGroup.id,
            panelId: 'panel1',
        });
        expect(panelsRemoved).toHaveLength(1);
        expect(panelsRemoved[0]).toEqual({
            tgId: newTg.id,
            panelId: 'panel1',
        });

        // Tab group should auto-destroy when empty
        expect(destroyed).toContain(newTg.id);

        disposable.dispose();
    });

    test('tab group events fire for all lifecycle operations', () => {
        dock.layout(1000, 1000);

        const panel1 = dock.addPanel({
            id: 'panel1',
            component: 'default',
        });
        dock.addPanel({
            id: 'panel2',
            component: 'default',
        });
        dock.addPanel({
            id: 'panel3',
            component: 'default',
        });

        const groupId = panel1.group.id;

        const created: string[] = [];
        const destroyed: string[] = [];
        const panelsAdded: { tgId: string; panelId: string }[] = [];
        const panelsRemoved: { tgId: string; panelId: string }[] = [];
        const changes: string[] = [];

        const disposable = new CompositeDisposable(
            dock.api.onDidCreateTabGroup((e) =>
                created.push(e.tabGroup.id)
            ),
            dock.api.onDidDestroyTabGroup((e) =>
                destroyed.push(e.tabGroup.id)
            ),
            dock.api.onDidAddPanelToTabGroup((e) =>
                panelsAdded.push({
                    tgId: e.tabGroup.id,
                    panelId: e.panelId,
                })
            ),
            dock.api.onDidRemovePanelFromTabGroup((e) =>
                panelsRemoved.push({
                    tgId: e.tabGroup.id,
                    panelId: e.panelId,
                })
            ),
            dock.api.onDidTabGroupChange((e) => changes.push(e.tabGroup.id))
        );

        // 1. Create
        const tg = dock.api.createTabGroup({
            groupId,
            label: 'Test',
            color: 'blue',
        });
        expect(created).toEqual([tg.id]);

        // 2. Add panels
        dock.api.addPanelToTabGroup({
            groupId,
            tabGroupId: tg.id,
            panelId: 'panel1',
        });
        dock.api.addPanelToTabGroup({
            groupId,
            tabGroupId: tg.id,
            panelId: 'panel2',
        });
        dock.api.addPanelToTabGroup({
            groupId,
            tabGroupId: tg.id,
            panelId: 'panel3',
        });
        expect(panelsAdded).toEqual([
            { tgId: tg.id, panelId: 'panel1' },
            { tgId: tg.id, panelId: 'panel2' },
            { tgId: tg.id, panelId: 'panel3' },
        ]);

        // 3. Change label and color
        changes.length = 0;
        tg.setLabel('Updated');
        tg.setColor('red');
        expect(changes).toHaveLength(2);

        // 4. Collapse and expand
        tg.collapse();
        tg.expand();

        // 5. Remove one panel
        dock.api.removePanelFromTabGroup({
            groupId,
            panelId: 'panel2',
        });
        expect(panelsRemoved).toEqual([{ tgId: tg.id, panelId: 'panel2' }]);

        // 6. Dissolve — should remove remaining panels and destroy
        panelsRemoved.length = 0;
        dock.api.dissolveTabGroup({
            groupId,
            tabGroupId: tg.id,
        });

        expect(panelsRemoved).toEqual(
            expect.arrayContaining([
                { tgId: tg.id, panelId: 'panel1' },
                { tgId: tg.id, panelId: 'panel3' },
            ])
        );
        expect(destroyed).toEqual([tg.id]);

        disposable.dispose();
    });

    test('regression: tab-group events fire on a source group born during moveGroup-from-edge', () => {
        // moveGroup from an edge group to the grid creates a fresh `source`
        // group via this.createGroup() and adds it via gridview.addView(...) —
        // bypassing doAddGroup, so BaseGrid._onDidAdd never fires for source.
        // TabGroupChipsModule attaches per-group event forwarding via
        // host.onDidAddGroup (driven by BaseGrid._onDidAdd through the
        // gated callback in DockComponent); since neither path fires,
        // attachToGroup never runs and subsequent api.createTabGroup on
        // the moved-source group doesn't propagate to dock.api.onDidCreateTabGroup.
        const c = document.createElement('div');
        const dock = new DockComponent(c, {
            createComponent: () => new TestPanel(),
        });
        dock.addEdgeGroup('left', { id: 'left-group' });
        dock.layout(1000, 800);

        const edgeGroup = dock.groups.find(
            (g) => g.api.location.type === 'edge'
        )!;

        const target = dock.addPanel({ id: 'center', component: 'default' });
        dock.addPanel({
            id: 'edge-p1',
            component: 'default',
            position: { referenceGroup: edgeGroup.id },
        });

        // Move the edge group to the grid — internally creates a fresh
        // `source` group via createGroup + gridview.addView (the path that
        // bypasses doAddGroup / _onDidAddGroup).
        dock.moveGroup({
            from: { group: edgeGroup },
            to: { group: target.api.group, position: 'right' },
        });

        const movedPanel = dock.getGroupPanel('edge-p1')!;
        const movedGroup = movedPanel.group;

        // Subscribe AFTER the move so we can prove the event propagates.
        const events: string[] = [];
        dock.api.onDidCreateTabGroup((e) => events.push(e.tabGroup.id));

        // Trigger a tab-group operation on the moved-source group.
        const tg = dock.api.createTabGroup({
            groupId: movedGroup.id,
            label: 'test',
        });

        // Should fire — but doesn't if attachToGroup never ran.
        expect(events).toEqual([tg.id]);

        dock.dispose();
    });

    test('onDidLayoutChange fires when tab groups are created, mutated, collapsed, or destroyed', () => {
        vi.useFakeTimers();
        dock.layout(1000, 1000);

        const panel1 = dock.addPanel({
            id: 'panel_1',
            component: 'default',
        });
        const panel2 = dock.addPanel({
            id: 'panel_2',
            component: 'default',
            position: { referenceGroup: panel1.group },
        });
        vi.runAllTimers();

        const didLayoutChangeHandler = vi.fn();
        dock.onDidLayoutChange(didLayoutChangeHandler);

        // create tab group
        const tg = dock.api.createTabGroup({
            groupId: panel1.group.id,
            label: 'My Group',
            color: 'red',
        });
        vi.runAllTimers();
        expect(didLayoutChangeHandler).toHaveBeenCalledTimes(1);

        // add panels to tab group
        dock.api.addPanelToTabGroup({
            groupId: panel1.group.id,
            tabGroupId: tg.id,
            panelId: panel1.id,
        });
        vi.runAllTimers();
        expect(didLayoutChangeHandler).toHaveBeenCalledTimes(2);

        dock.api.addPanelToTabGroup({
            groupId: panel1.group.id,
            tabGroupId: tg.id,
            panelId: panel2.id,
        });
        vi.runAllTimers();
        expect(didLayoutChangeHandler).toHaveBeenCalledTimes(3);

        // collapse tab group
        tg.collapse();
        vi.runAllTimers();
        expect(didLayoutChangeHandler).toHaveBeenCalledTimes(4);

        // remove a panel from the tab group (group still has panel2 so
        // it is not auto-destroyed)
        dock.api.removePanelFromTabGroup({
            groupId: panel1.group.id,
            panelId: panel1.id,
        });
        vi.runAllTimers();
        expect(didLayoutChangeHandler).toHaveBeenCalledTimes(5);

        // explicitly dissolve the tab group
        dock.api.dissolveTabGroup({
            groupId: panel1.group.id,
            tabGroupId: tg.id,
        });
        vi.runAllTimers();
        expect(didLayoutChangeHandler).toHaveBeenCalledTimes(6);

        vi.useRealTimers();
    });
});
