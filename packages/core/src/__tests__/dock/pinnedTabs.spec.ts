import { DockComponent } from '../../dock/dockComponent';
import type { DockApi } from '../../api/component.api';
import type { DockComponentOptions } from '../../dock/options';
import type { DockGroupPanel } from '../../dock/dockGroupPanel';
import type {
    DockLayoutMutationEvent,
    SerializedDock,
} from '../../dock/dockComponent';
import type { IContentRenderer } from '../../dock/types';
import { LocalSelectionTransfer, PanelTransfer } from '../../dnd/dataTransfer';

/**
 * W1-18: pinned tabs (spec section 16, "Pinned tabs and tab groups").
 */

class TestContent implements IContentRenderer {
    readonly element = document.createElement('div');

    init(): void {
        //
    }
}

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
    dock.layout(1000, 800);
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

/** A dock with one group holding `ids`, in order. */
function withPanels(ids: string[]): {
    dock: DockComponent;
    api: DockApi;
    group: DockGroupPanel;
} {
    const { dock, api } = createDock();
    api.addPanel({ id: ids[0], component: 'c' });
    for (const id of ids.slice(1)) {
        api.addPanel({
            id,
            component: 'c',
            position: { referencePanel: ids[0], direction: 'within' },
        });
    }
    return { dock, api, group: api.getPanel(ids[0])!.group };
}

function order(group: DockGroupPanel): string[] {
    return group.panels.map((p) => p.id);
}

/** Tab order as the strip renders it. */
function stripOrder(group: DockGroupPanel): string[] {
    return (group.model as any).tabsContainer.panels;
}

function tabElement(group: DockGroupPanel, panelId: string): HTMLElement {
    const tabs = (group.model as any).tabsContainer.tabs;
    return tabs._tabMap.get(panelId).value.element;
}

function pin(api: DockApi, ...ids: string[]): void {
    for (const id of ids) {
        api.getPanel(id)!.api.setPinned(true);
    }
}

/** Drop the dragged panel on a group's tab strip. */
function dropOnStrip(
    dock: DockComponent,
    target: DockGroupPanel,
    from: { groupId: string; panelId: string },
    index: number,
    targetTabGroupId: string | null
): void {
    LocalSelectionTransfer.getInstance<PanelTransfer>().setData(
        [new PanelTransfer(dock.id, from.groupId, from.panelId)],
        PanelTransfer.prototype
    );
    try {
        (target.model as any).tabsContainer._onDrop.fire({
            event: new Event('drop'),
            index,
            targetTabGroupId,
        });
    } finally {
        LocalSelectionTransfer.getInstance().clearData(PanelTransfer.prototype);
    }
}

describe('pinned tabs', () => {
    describe('API and state', () => {
        test('setPinned / isPinned / onDidPinnedChange', () => {
            const { api } = withPanels(['a', 'b']);
            const panel = api.getPanel('b')!;
            const events: boolean[] = [];
            panel.api.onDidPinnedChange((e) => events.push(e.isPinned));

            expect(panel.api.isPinned).toBe(false);
            panel.api.setPinned(true);
            expect(panel.api.isPinned).toBe(true);
            panel.api.setPinned(true); // no-op
            panel.api.setPinned(false);
            expect(panel.api.isPinned).toBe(false);
            expect(events).toEqual([true, false]);
        });

        test('data-pinned follows the pin state; no built-in visuals', () => {
            const { api, group } = withPanels(['a', 'b']);
            expect(tabElement(group, 'b').hasAttribute('data-pinned')).toBe(
                false
            );
            pin(api, 'b');
            expect(tabElement(group, 'b').hasAttribute('data-pinned')).toBe(
                true
            );
            expect(tabElement(group, 'b').getAttribute('style') ?? '').toBe('');
            api.getPanel('b')!.api.setPinned(false);
            expect(tabElement(group, 'b').hasAttribute('data-pinned')).toBe(
                false
            );
        });

        test('a re-created tab carries data-pinned from the start', () => {
            const { api, group } = withPanels(['a', 'b', 'c']);
            pin(api, 'c');
            // `c` was moved in the strip, so its tab was rebuilt.
            expect(tabElement(group, 'c').hasAttribute('data-pinned')).toBe(
                true
            );
        });
    });

    describe('ordering', () => {
        test('pinning moves a tab to the end of the leading pinned section', () => {
            const { api, group } = withPanels(['a', 'b', 'c', 'd']);
            pin(api, 'c');
            expect(order(group)).toEqual(['c', 'a', 'b', 'd']);
            pin(api, 'd');
            expect(order(group)).toEqual(['c', 'd', 'a', 'b']);
            expect(stripOrder(group)).toEqual(['c', 'd', 'a', 'b']);
            expect(group.model.pinnedCount).toBe(2);
        });

        test('unpinning puts the tab right after the pinned section', () => {
            const { api, group } = withPanels(['a', 'b', 'c', 'd']);
            pin(api, 'a', 'b', 'c');
            api.getPanel('a')!.api.setPinned(false);
            expect(order(group)).toEqual(['b', 'c', 'a', 'd']);
            expect(stripOrder(group)).toEqual(['b', 'c', 'a', 'd']);
        });

        test('the active tab keeps its active state when repositioned', () => {
            const { api, group } = withPanels(['a', 'b', 'c']);
            api.getPanel('c')!.api.setActive();
            pin(api, 'c');
            expect(group.activePanel?.id).toBe('c');
            expect(tabElement(group, 'c').hasAttribute('data-active')).toBe(
                true
            );
        });

        test('new tabs land after the pinned section, even at index 0', () => {
            const { api, group } = withPanels(['a', 'b']);
            pin(api, 'b');
            api.addPanel({
                id: 'x',
                component: 'c',
                position: { referenceGroup: group.id, index: 0 },
            });
            expect(order(group)).toEqual(['b', 'x', 'a']);
        });

        test('reordering is allowed only among pinned tabs', () => {
            const { api, group } = withPanels(['a', 'b', 'c', 'd']);
            pin(api, 'a', 'b');

            // Pinned within the pinned section: allowed.
            api.getPanel('b')!.api.moveTo({ group, index: 0 });
            expect(order(group)).toEqual(['b', 'a', 'c', 'd']);

            // Pinned into the loose section: held at the section end.
            api.getPanel('b')!.api.moveTo({ group, index: 3 });
            expect(order(group)).toEqual(['a', 'b', 'c', 'd']);
            expect(api.getPanel('b')!.api.isPinned).toBe(true);

            // Loose into the pinned section: held just after it.
            api.getPanel('d')!.api.moveTo({ group, index: 0 });
            expect(order(group)).toEqual(['a', 'b', 'd', 'c']);
        });

        test('a pinned tab moved to another group stays pinned and leads it', () => {
            const { api, group } = withPanels(['a', 'b']);
            api.addPanel({
                id: 'x',
                component: 'c',
                position: { referencePanel: 'a', direction: 'right' },
            });
            const other = api.getPanel('x')!.group;
            api.addPanel({
                id: 'y',
                component: 'c',
                position: { referenceGroup: other.id },
            });
            pin(api, 'a');
            api.getPanel('a')!.api.moveTo({ group: other, index: 2 });
            expect(order(other)).toEqual(['a', 'x', 'y']);
            expect(api.getPanel('a')!.api.isPinned).toBe(true);
            expect(order(group)).toEqual(['b']);
        });
    });

    describe('tab groups', () => {
        test('pinning takes a tab out of its tab group', () => {
            const { api, group } = withPanels(['a', 'b', 'c']);
            const tg = api.createTabGroup({ groupId: group.id });
            api.addPanelToTabGroup({
                groupId: group.id,
                tabGroupId: tg.id,
                panelId: 'b',
            });
            api.addPanelToTabGroup({
                groupId: group.id,
                tabGroupId: tg.id,
                panelId: 'c',
            });

            pin(api, 'c');
            expect(group.model.getTabGroupForPanel('c')).toBeUndefined();
            expect(tg.panelIds).toEqual(['b']);
            expect(order(group)).toEqual(['c', 'a', 'b']);

            // The last member leaving destroys the tab group.
            pin(api, 'b');
            expect(group.model.getTabGroups()).toHaveLength(0);
        });

        test('adding a pinned tab to a tab group unpins it', () => {
            const { api, group } = withPanels(['a', 'b', 'c']);
            const tg = api.createTabGroup({ groupId: group.id });
            api.addPanelToTabGroup({
                groupId: group.id,
                tabGroupId: tg.id,
                panelId: 'c',
            });
            pin(api, 'a');

            api.addPanelToTabGroup({
                groupId: group.id,
                tabGroupId: tg.id,
                panelId: 'a',
                index: 1,
            });
            expect(api.getPanel('a')!.api.isPinned).toBe(false);
            expect(tg.panelIds).toEqual(['c', 'a']);
            expect(order(group)).toEqual(['b', 'c', 'a']);
        });

        test('unpinning returns a loose tab, not a tab-group member', () => {
            const { api, group } = withPanels(['a', 'b', 'c']);
            const tg = api.createTabGroup({ groupId: group.id });
            api.addPanelToTabGroup({
                groupId: group.id,
                tabGroupId: tg.id,
                panelId: 'b',
            });
            pin(api, 'c');
            api.getPanel('c')!.api.setPinned(false);
            expect(group.model.getTabGroupForPanel('c')).toBeUndefined();
            expect(order(group)[0]).toBe('c');
        });

        test('a tab group cannot move into the pinned section', () => {
            const { api, group } = withPanels(['a', 'b', 'c', 'd']);
            pin(api, 'a', 'b');
            const tg = api.createTabGroup({ groupId: group.id });
            api.addPanelToTabGroup({
                groupId: group.id,
                tabGroupId: tg.id,
                panelId: 'd',
            });
            group.model.moveTabGroup(tg.id, 0);
            expect(order(group)).toEqual(['a', 'b', 'd', 'c']);
        });
    });

    describe('drag and drop', () => {
        test('dropping a pinned tab into a tab group unpins it, in one transaction', () => {
            const { dock, api, group } = withPanels(['a', 'b', 'c', 'd']);
            const tg = api.createTabGroup({ groupId: group.id });
            for (const id of ['c', 'd']) {
                api.addPanelToTabGroup({
                    groupId: group.id,
                    tabGroupId: tg.id,
                    panelId: id,
                });
            }
            pin(api, 'a');
            expect(order(group)).toEqual(['a', 'b', 'c', 'd']);

            const mutations: DockLayoutMutationEvent[] = [];
            api.onDidMutateLayout((e) => mutations.push(e));

            // Between c and d, after `a` is lifted out: index 2.
            dropOnStrip(dock, group, { groupId: group.id, panelId: 'a' }, 2, tg.id);

            expect(api.getPanel('a')!.api.isPinned).toBe(false);
            expect(tg.panelIds).toEqual(['c', 'a', 'd']);
            expect(order(group)).toEqual(['b', 'c', 'a', 'd']);
            expect(mutations.map((m) => m.kind)).toEqual(['move']);
        });

        test('dropping a pinned tab among loose tabs keeps it pinned, at the section end', () => {
            const { dock, api, group } = withPanels(['a', 'b', 'c', 'd']);
            pin(api, 'a', 'b');
            dropOnStrip(dock, group, { groupId: group.id, panelId: 'a' }, 3, null);
            expect(api.getPanel('a')!.api.isPinned).toBe(true);
            expect(order(group)).toEqual(['b', 'a', 'c', 'd']);
        });

        test('dropping a loose tab into the pinned section puts it after the section', () => {
            const { dock, api, group } = withPanels(['a', 'b', 'c', 'd']);
            pin(api, 'a', 'b');
            dropOnStrip(dock, group, { groupId: group.id, panelId: 'd' }, 0, null);
            expect(api.getPanel('d')!.api.isPinned).toBe(false);
            expect(order(group)).toEqual(['a', 'b', 'd', 'c']);
        });

        test('a pinned tab dropped into another group\'s tab group is unpinned there', () => {
            const { dock, api } = withPanels(['a', 'b']);
            api.addPanel({
                id: 'x',
                component: 'c',
                position: { referencePanel: 'a', direction: 'right' },
            });
            const other = api.getPanel('x')!.group;
            const tg = api.createTabGroup({ groupId: other.id });
            api.addPanelToTabGroup({
                groupId: other.id,
                tabGroupId: tg.id,
                panelId: 'x',
            });
            pin(api, 'a');
            const source = api.getPanel('a')!.group;

            dropOnStrip(dock, other, { groupId: source.id, panelId: 'a' }, 1, tg.id);

            expect(api.getPanel('a')!.group).toBe(other);
            expect(api.getPanel('a')!.api.isPinned).toBe(false);
            expect(tg.panelIds).toEqual(['x', 'a']);
        });

        test('a vetoed drop leaves the pinned tab pinned and in place', () => {
            const { dock, api, group } = withPanels(['a', 'b', 'c']);
            const tg = api.createTabGroup({ groupId: group.id });
            api.addPanelToTabGroup({
                groupId: group.id,
                tabGroupId: tg.id,
                panelId: 'c',
            });
            pin(api, 'a');
            dock.onWillDrop((e) => e.preventDefault());

            dropOnStrip(dock, group, { groupId: group.id, panelId: 'a' }, 2, tg.id);

            expect(api.getPanel('a')!.api.isPinned).toBe(true);
            expect(order(group)).toEqual(['a', 'b', 'c']);
        });

        describe('drag-over gap', () => {
            function constrain(
                group: DockGroupPanel,
                sourceTabId: string,
                index: number,
                targetTabGroupId: string | null = null
            ): number {
                const tabs = (group.model as any).tabsContainer.tabs;
                tabs._animState = { sourceTabId, sourceTabGroupId: null };
                try {
                    return tabs.constrainToPinnedSection(index, targetTabGroupId);
                } finally {
                    tabs._animState = null;
                }
            }

            test('a pinned tab\'s gap stays inside the pinned section', () => {
                const { api, group } = withPanels(['a', 'b', 'c', 'd']);
                pin(api, 'a', 'b');
                expect(constrain(group, 'a', 0)).toBe(0);
                expect(constrain(group, 'a', 2)).toBe(2);
                expect(constrain(group, 'a', 4)).toBe(2);
            });

            test('a loose tab\'s gap stays after the pinned section', () => {
                const { api, group } = withPanels(['a', 'b', 'c', 'd']);
                pin(api, 'a', 'b');
                expect(constrain(group, 'd', 0)).toBe(2);
                expect(constrain(group, 'd', 3)).toBe(3);
            });

            test('a pinned tab heading into a tab group is not constrained', () => {
                const { api, group } = withPanels(['a', 'b', 'c', 'd']);
                pin(api, 'a');
                expect(constrain(group, 'a', 3, 'tg-x')).toBe(3);
            });
        });
    });

    describe('bulk close', () => {
        test('closeOthers skips pinned panels, as one transaction', () => {
            const { api, group } = withPanels(['a', 'b', 'c', 'd']);
            pin(api, 'a');
            const mutations: string[] = [];
            api.onDidMutateLayout((e) => mutations.push(e.kind));

            api.getPanel('c')!.api.closeOthers();

            expect(order(group)).toEqual(['a', 'c']);
            expect(mutations).toEqual(['remove']);
        });

        test('closeOthers on a pinned panel keeps the other pinned ones', () => {
            const { api, group } = withPanels(['a', 'b', 'c']);
            pin(api, 'a', 'b');
            api.getPanel('a')!.api.closeOthers();
            expect(order(group)).toEqual(['a', 'b']);
        });

        test('clear() removes pinned panels by default', () => {
            const { api } = withPanels(['a', 'b']);
            pin(api, 'a');
            api.clear();
            expect(api.panels).toHaveLength(0);
            expect(api.groups).toHaveLength(0);
        });

        test('clear({ keepPinned }) keeps pinned panels and their groups', () => {
            const { api, group } = withPanels(['a', 'b', 'c']);
            api.addPanel({
                id: 'x',
                component: 'c',
                position: { referencePanel: 'a', direction: 'right' },
            });
            pin(api, 'b');

            api.clear({ keepPinned: true });

            expect(api.panels.map((p) => p.id)).toEqual(['b']);
            expect(api.groups).toEqual([group]);
            expect(group.activePanel?.id).toBe('b');
        });

        test('clear({ keepPinned }) keeps pinned panels in edge rails', () => {
            const { api } = createDock();
            api.addPanel({ id: 'main', component: 'c' });
            api.addEdgeGroup('left', { id: 'left-rail' });
            for (const id of ['r1', 'r2']) {
                api.addPanel({
                    id,
                    component: 'c',
                    position: { referenceGroup: 'left-rail', direction: 'within' },
                });
            }
            pin(api, 'r2');

            api.clear({ keepPinned: true });

            expect(api.panels.map((p) => p.id)).toEqual(['r2']);
            expect(api.getEdgeGroup('left')).toBeDefined();
        });
    });

    describe('serialization', () => {
        test('toJSON marks pinned panels only', () => {
            const { api, group } = withPanels(['a', 'b']);
            pin(api, 'b');
            const json = api.toJSON();
            expect(json.panels.b.pinned).toBe(true);
            expect('pinned' in JSON.parse(JSON.stringify(json.panels.a))).toBe(
                false
            );
            const views = (json.grid.root as any).data[0].data.views;
            expect(views).toEqual(['b', 'a']);
            expect(order(group)).toEqual(['b', 'a']);
        });

        test('round-trips through fromJSON', () => {
            const { api, group } = withPanels(['a', 'b', 'c', 'd']);
            const tg = api.createTabGroup({ groupId: group.id });
            api.addPanelToTabGroup({
                groupId: group.id,
                tabGroupId: tg.id,
                panelId: 'd',
            });
            pin(api, 'c', 'a');
            const json = api.toJSON();

            const { api: restored } = createDock();
            restored.fromJSON(json);

            const g = restored.getPanel('a')!.group;
            expect(order(g)).toEqual(['c', 'a', 'b', 'd']);
            expect(restored.panels.filter((p) => p.api.isPinned).map((p) => p.id))
                .toEqual(['c', 'a']);
            expect(tabElement(g, 'c').hasAttribute('data-pinned')).toBe(true);
            expect(g.model.getTabGroupForPanel('d')?.panelIds).toEqual(['d']);
            expect(restored.toJSON()).toEqual(json);
        });

        test('fromJSON with reuseExistingPanels applies the saved pin state', () => {
            const { api, group } = withPanels(['a', 'b']);
            const unpinned = api.toJSON();
            pin(api, 'b');
            expect(order(group)).toEqual(['b', 'a']);

            api.fromJSON(unpinned, { reuseExistingPanels: true });
            const g = api.getPanel('a')!.group;
            expect(api.getPanel('b')!.api.isPinned).toBe(false);
            expect(order(g)).toEqual(['a', 'b']);
        });

        test('a saved tab group naming a pinned panel does not take it', () => {
            const { api, group } = withPanels(['a', 'b']);
            pin(api, 'a');
            const json = api.toJSON() as SerializedDock;
            const data = (json.grid.root as any).data[0].data;
            data.tabGroups = [
                { id: 'tg-1', panelIds: ['a', 'b'], collapsed: false },
            ];

            const { api: restored } = createDock();
            restored.fromJSON(json);
            const g = restored.getPanel('a')!.group;
            expect(g.model.getTabGroupForPanel('a')).toBeUndefined();
            expect(g.model.getTabGroupForPanel('b')?.id).toBe('tg-1');
            expect(order(g)).toEqual(['a', 'b']);
            expect(order(group)).toEqual(['a', 'b']);
        });

        test('out-of-order saved views still restore pinned first', () => {
            const { api } = withPanels(['a', 'b']);
            pin(api, 'b');
            const json = api.toJSON();
            (json.grid.root as any).data[0].data.views = ['a', 'b'];

            const { api: restored } = createDock();
            restored.fromJSON(json);
            expect(order(restored.getPanel('a')!.group)).toEqual(['b', 'a']);
        });
    });

    describe('transactions', () => {
        test('a pin change is one mutation, tagged with its reason, and a layout change', async () => {
            const { api } = withPanels(['a', 'b']);
            const log: string[] = [];
            api.onDidMutateLayout((e) => log.push(`${e.kind}:${e.reason}`));
            api.onDidLayoutChange((e) => log.push(`layout:${e.reason}`));

            pin(api, 'b');
            await Promise.resolve();

            expect(log).toEqual(['pin:api', 'layout:api']);
        });

        test('inside a batch it takes the batch reason', () => {
            const { api } = withPanels(['a', 'b']);
            const log: string[] = [];
            api.onDidMutateLayout((e) => log.push(`${e.kind}:${e.reason}`));

            api.batch(() => pin(api, 'b'), { reason: 'kleron:pin' });

            expect(log).toEqual(['batch:kleron:pin']);
        });

        test('a failing batch rolls the pin back', () => {
            const { api, group } = withPanels(['a', 'b', 'c']);
            const tg = api.createTabGroup({ groupId: group.id });
            api.addPanelToTabGroup({
                groupId: group.id,
                tabGroupId: tg.id,
                panelId: 'c',
            });
            const before = api.toJSON();

            expect(() =>
                api.batch(() => {
                    pin(api, 'c');
                    throw new Error('boom');
                })
            ).toThrow('boom');

            expect(api.toJSON()).toEqual(before);
            expect(api.getPanel('c')!.api.isPinned).toBe(false);
            const g = api.getPanel('c')!.group;
            expect(g.model.getTabGroupForPanel('c')).toBeDefined();
        });

        test('restoring a snapshot taken before pinning undoes it', () => {
            const { api } = withPanels(['a', 'b']);
            const snapshot = api.toJSON();
            pin(api, 'b');
            api.fromJSON(snapshot, { reuseExistingPanels: true });
            expect(api.getPanel('b')!.api.isPinned).toBe(false);
            expect(api.toJSON()).toEqual(snapshot);
        });
    });
});
