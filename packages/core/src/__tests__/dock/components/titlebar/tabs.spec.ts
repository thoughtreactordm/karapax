import type { Mock } from 'vitest';
import { Tabs } from '../../../../dock/components/titlebar/tabs';
import { fromPartial } from '@total-typescript/shoehorn';
import type { DockGroupPanel } from '../../../../dock/dockGroupPanel';
import type { DockComponent } from '../../../../dock/dockComponent';
import {
    LocalSelectionTransfer,
    PanelTransfer,
} from '../../../../dnd/dataTransfer';
import type { IDockPanel } from '../../../../dock/dockPanel';
import type { ITabRenderer } from '../../../../dock/types';
import type { IDockPanelModel } from '../../../../dock/dockPanelModel';
import { fireEvent } from '@testing-library/dom';
import { createOffsetDragOverEvent } from '../../../__test_utils__/utils';
import type { TabDropIndexEvent } from '../../../../dock/components/titlebar/tabsContainer';

function createMockPanel(id: string): IDockPanel {
    const tabRenderer: ITabRenderer = {
        element: document.createElement('div'),
        init: vi.fn(),
        update: vi.fn(),
        dispose: vi.fn(),
    };
    return fromPartial<IDockPanel>({
        id,
        view: fromPartial<IDockPanelModel>({ tab: tabRenderer }),
    });
}

function createTabsForDropTest() {
    const accessor = fromPartial<DockComponent>({
        id: 'test-accessor-id',
        options: {}, // theme?.tabAnimation: undefined = default (no smooth animation)
        onDidOptionsChange: vi.fn().mockReturnValue({ dispose: vi.fn() }),
        withOrigin: vi.fn((_origin: string, fn: () => unknown) => fn()),
    });
    const group = fromPartial<DockGroupPanel>({
        id: 'test-group-id',
        model: fromPartial({
            canDisplayOverlay: vi.fn().mockReturnValue(true),
            dropTargetContainer: undefined,
            getTabGroupForPanel: vi.fn().mockReturnValue(null),
        }),
    });
    const tabs = new Tabs(group, accessor, { showTabsOverflowControl: false });
    return { tabs, accessor, group };
}

function getTabElements(tabs: Tabs): HTMLElement[] {
    return (tabs as any)._tabs.map((t: any) => t.value.element);
}

/**
 * Simulates dragging over one half of a tab, then dropping.
 * Returns the index fired on tabs.onDrop, or undefined if no overlay was shown.
 *
 * The tab elements are mocked to 80×30px. With activationSize=50%, the
 * midpoint is at x=40, so clientX=20 → 'left', clientX=60 → 'right'.
 */
function simulateDropOnTab(
    tabs: Tabs,
    targetTabIndex: number,
    side: 'left' | 'right'
): number | undefined {
    const elements = getTabElements(tabs);
    const targetEl = elements[targetTabIndex];

    vi.spyOn(targetEl, 'offsetWidth', 'get').mockReturnValue(80);
    vi.spyOn(targetEl, 'offsetHeight', 'get').mockReturnValue(30);

    const drops: TabDropIndexEvent[] = [];
    tabs.onDrop((e) => drops.push(e));

    fireEvent.dragEnter(targetEl);
    fireEvent(
        targetEl,
        createOffsetDragOverEvent({
            clientX: side === 'left' ? 20 : 60,
            clientY: 0,
        })
    );

    const dropzone = targetEl.querySelector('.kx-drop-target-dropzone');
    if (!dropzone) {
        return undefined;
    }

    fireEvent.drop(dropzone);
    return drops.length > 0 ? drops[0].index : undefined;
}

describe('tabs', () => {

    describe('updateDragAndDropState', () => {
        test('that updateDragAndDropState calls updateDragAndDropState on all tabs', () => {
            const cut = new Tabs(
                fromPartial<DockGroupPanel>({}),
                fromPartial<DockComponent>({
                    options: {},
                }),
                {
                    showTabsOverflowControl: true,
                }
            );

            // Mock tab to verify the method is called
            const mockTab1 = { updateDragAndDropState: vi.fn() };
            const mockTab2 = { updateDragAndDropState: vi.fn() };

            // Add mock tabs to the internal tabs array
            (cut as any)._tabs = [{ value: mockTab1 }, { value: mockTab2 }];

            cut.updateDragAndDropState();

            expect(mockTab1.updateDragAndDropState).toHaveBeenCalledTimes(1);
            expect(mockTab2.updateDragAndDropState).toHaveBeenCalledTimes(1);
        });
    });

    describe('edge panel tab click behaviour', () => {
        function makePanel(id: string): IDockPanel {
            return fromPartial<IDockPanel>({
                id,
                view: {
                    tab: { element: document.createElement('div') },
                },
            });
        }

        function makeGroup(
            activePanel: IDockPanel,
            isCollapsedFn: () => boolean,
            expandMock: Mock,
            collapseMock: Mock,
            openPanelMock: Mock
        ): DockGroupPanel {
            return fromPartial<DockGroupPanel>({
                activePanel,
                api: {
                    location: { type: 'edge' },
                    isCollapsed: isCollapsedFn,
                    expand: expandMock,
                    collapse: collapseMock,
                },
                model: {
                    openPanel: openPanelMock,
                    canDisplayOverlay: vi.fn(),
                    dropTargetContainer: undefined,
                },
            });
        }

        function makeAccessor(): DockComponent {
            return fromPartial<DockComponent>({
                options: {},
                doSetGroupActive: vi.fn(),
                onDidOptionsChange: vi
                    .fn()
                    .mockReturnValue({ dispose: vi.fn() }),
            });
        }

        test('clicking active tab in collapsed fixed group expands it', () => {
            const panel1 = makePanel('panel1');
            const panel2 = makePanel('panel2');
            const expandMock = vi.fn();
            const collapseMock = vi.fn();
            const openPanelMock = vi.fn();

            const group = makeGroup(
                panel1,
                () => true,
                expandMock,
                collapseMock,
                openPanelMock
            );
            const cut = new Tabs(group, makeAccessor(), {
                showTabsOverflowControl: false,
            });
            cut.openPanel(panel1);
            cut.openPanel(panel2);

            fireEvent.click(cut.tabs[0].element);

            expect(expandMock).toHaveBeenCalledTimes(1);
            expect(collapseMock).not.toHaveBeenCalled();
            expect(openPanelMock).not.toHaveBeenCalled();
        });

        test('clicking active tab in expanded fixed group collapses it', () => {
            const panel1 = makePanel('panel1');
            const panel2 = makePanel('panel2');
            const expandMock = vi.fn();
            const collapseMock = vi.fn();
            const openPanelMock = vi.fn();

            const group = makeGroup(
                panel1,
                () => false,
                expandMock,
                collapseMock,
                openPanelMock
            );
            const cut = new Tabs(group, makeAccessor(), {
                showTabsOverflowControl: false,
            });
            cut.openPanel(panel1);
            cut.openPanel(panel2);

            fireEvent.click(cut.tabs[0].element);

            expect(collapseMock).toHaveBeenCalledTimes(1);
            expect(expandMock).not.toHaveBeenCalled();
            expect(openPanelMock).not.toHaveBeenCalled();
        });

        test('clicking non-active tab in collapsed fixed group activates panel and expands group', () => {
            const panel1 = makePanel('panel1');
            const panel2 = makePanel('panel2');
            const expandMock = vi.fn();
            const collapseMock = vi.fn();
            const openPanelMock = vi.fn();

            const group = makeGroup(
                panel1,
                () => true,
                expandMock,
                collapseMock,
                openPanelMock
            );
            const cut = new Tabs(group, makeAccessor(), {
                showTabsOverflowControl: false,
            });
            cut.openPanel(panel1);
            cut.openPanel(panel2);

            fireEvent.click(cut.tabs[1].element);

            expect(openPanelMock).toHaveBeenCalledWith(panel2);
            expect(expandMock).toHaveBeenCalledTimes(1);
            expect(collapseMock).not.toHaveBeenCalled();
        });

        test('clicking non-active tab in expanded fixed group only activates panel', () => {
            const panel1 = makePanel('panel1');
            const panel2 = makePanel('panel2');
            const expandMock = vi.fn();
            const collapseMock = vi.fn();
            const openPanelMock = vi.fn();

            const group = makeGroup(
                panel1,
                () => false,
                expandMock,
                collapseMock,
                openPanelMock
            );
            const cut = new Tabs(group, makeAccessor(), {
                showTabsOverflowControl: false,
            });
            cut.openPanel(panel1);
            cut.openPanel(panel2);

            fireEvent.click(cut.tabs[1].element);

            expect(openPanelMock).toHaveBeenCalledWith(panel2);
            expect(expandMock).not.toHaveBeenCalled();
            expect(collapseMock).not.toHaveBeenCalled();
        });
    });

    describe('vertical smooth animation drop', () => {
        afterEach(() => {
            LocalSelectionTransfer.getInstance<PanelTransfer>().clearData(
                PanelTransfer.prototype
            );
            vi.restoreAllMocks();
        });

        /**
         * Regression: after the source tab collapses to height:0 in vertical
         * smooth mode, the cursor may be over the empty space in _tabsList rather
         * than over a child tab element. The _tabsList dragover listener must call
         * event.preventDefault() so the browser treats _tabsList as a valid drop
         * target; without it the drop event never fires.
         */
        test('dragover on tab strip calls preventDefault, enabling drop on empty space', () => {
            const accessor = fromPartial<DockComponent>({
                id: 'test-accessor-id',
                options: {
                    theme: {
                        name: 'test',
                        className: 'test',
                        tabAnimation: 'smooth',
                    },
                },
                onDidOptionsChange: vi
                    .fn()
                    .mockReturnValue({ dispose: vi.fn() }),
            });
            const group = fromPartial<DockGroupPanel>({
                id: 'test-group-id',
                model: fromPartial({
                    canDisplayOverlay: vi.fn().mockReturnValue(true),
                    dropTargetContainer: undefined,
                    getTabGroupForPanel: vi.fn().mockReturnValue(null),
                }),
            });
            const tabs = new Tabs(group, accessor, {
                showTabsOverflowControl: false,
            });
            tabs.direction = 'vertical';

            tabs.openPanel(createMockPanel('panel-a'), 0);
            tabs.openPanel(createMockPanel('panel-b'), 1);
            tabs.openPanel(createMockPanel('panel-c'), 2);

            LocalSelectionTransfer.getInstance<PanelTransfer>().setData(
                [
                    new PanelTransfer(
                        'test-accessor-id',
                        'test-group-id',
                        'panel-a'
                    ),
                ],
                PanelTransfer.prototype
            );

            // Simulate what dragstart sets up
            (tabs as any)._animState = {
                sourceTabId: 'panel-a',
                sourceIndex: 0,
                tabPositions: (tabs as any).snapshotTabPositions(),
                chipPositions: new Map(),
                currentInsertionIndex: null,
                targetTabGroupId: null,
                sourceTabGroupId: null,
                sourceGroupPanelIds: null,
                sourceChipWidth: 0,
                cursorOffsetFromDragLeft: 0,
                sourceGapWidth: 0,
                containerLeft: 0,
            };

            const tabsList = (tabs as any)._tabsList as HTMLElement;
            const drops: TabDropIndexEvent[] = [];
            tabs.onDrop((e) => drops.push(e));

            // Fire dragover on _tabsList (empty space where source tab collapsed)
            const dragOverEvent = createOffsetDragOverEvent({
                clientX: 0,
                clientY: 5,
            });
            tabsList.dispatchEvent(dragOverEvent);

            // The fix: preventDefault must have been called so _tabsList is a
            // valid drop target even when the cursor is not over a child tab.
            expect(dragOverEvent.defaultPrevented).toBe(true);

            // drop should now fire and emit the correct index
            fireEvent.drop(tabsList);
            expect(drops).toHaveLength(1);
        });
    });

    describe('tab drop index', () => {
        afterEach(() => {
            LocalSelectionTransfer.getInstance<PanelTransfer>().clearData(
                PanelTransfer.prototype
            );
            vi.restoreAllMocks();
        });

        test('same-group: dropping on left half of a tab inserts before it (no source-removal adjustment needed)', () => {
            // [A(0), B(1), C(2)], drag C over left of A → insertionIndex=0, sourceIndex=2
            // 2 < 0 is false → adjustedIndex=0 → openPanel at 0 → [C, A, B]
            const { tabs } = createTabsForDropTest();
            tabs.openPanel(createMockPanel('panel-a'), 0);
            tabs.openPanel(createMockPanel('panel-b'), 1);
            tabs.openPanel(createMockPanel('panel-c'), 2);

            LocalSelectionTransfer.getInstance<PanelTransfer>().setData(
                [
                    new PanelTransfer(
                        'test-accessor-id',
                        'test-group-id',
                        'panel-c'
                    ),
                ],
                PanelTransfer.prototype
            );

            const index = simulateDropOnTab(tabs, 0, 'left');
            expect(index).toBe(0);
        });

        test('same-group: dropping on right half adjusts index for source removal', () => {
            // [A(0), B(1), C(2)], drag A over right of C → insertionIndex=3, sourceIndex=0
            // 0 < 3 → adjustedIndex=2 → remove A then openPanel at 2 → [B, C, A]
            const { tabs } = createTabsForDropTest();
            tabs.openPanel(createMockPanel('panel-a'), 0);
            tabs.openPanel(createMockPanel('panel-b'), 1);
            tabs.openPanel(createMockPanel('panel-c'), 2);

            LocalSelectionTransfer.getInstance<PanelTransfer>().setData(
                [
                    new PanelTransfer(
                        'test-accessor-id',
                        'test-group-id',
                        'panel-a'
                    ),
                ],
                PanelTransfer.prototype
            );

            const index = simulateDropOnTab(tabs, 2, 'right');
            expect(index).toBe(2);
        });

        test('same-group: dropping on left half also adjusts when source is before target', () => {
            // [A(0), B(1), C(2)], drag A over left of C → insertionIndex=2, sourceIndex=0
            // 0 < 2 → adjustedIndex=1 → remove A then openPanel at 1 → [B, A, C]
            const { tabs } = createTabsForDropTest();
            tabs.openPanel(createMockPanel('panel-a'), 0);
            tabs.openPanel(createMockPanel('panel-b'), 1);
            tabs.openPanel(createMockPanel('panel-c'), 2);

            LocalSelectionTransfer.getInstance<PanelTransfer>().setData(
                [
                    new PanelTransfer(
                        'test-accessor-id',
                        'test-group-id',
                        'panel-a'
                    ),
                ],
                PanelTransfer.prototype
            );

            const index = simulateDropOnTab(tabs, 2, 'left');
            expect(index).toBe(1);
        });

        test('cross-group: dropping on left half inserts before target tab', () => {
            // [A(0), B(1), C(2)], external panel over left of B → insertionIndex=1
            // sourceIndex=-1 (not in group) → adjustedIndex=1 → openPanel at 1
            const { tabs } = createTabsForDropTest();
            tabs.openPanel(createMockPanel('panel-a'), 0);
            tabs.openPanel(createMockPanel('panel-b'), 1);
            tabs.openPanel(createMockPanel('panel-c'), 2);

            LocalSelectionTransfer.getInstance<PanelTransfer>().setData(
                [
                    new PanelTransfer(
                        'test-accessor-id',
                        'other-group-id',
                        'panel-x'
                    ),
                ],
                PanelTransfer.prototype
            );

            const index = simulateDropOnTab(tabs, 1, 'left');
            expect(index).toBe(1);
        });

        test('cross-group: dropping on right half inserts after target tab', () => {
            // [A(0), B(1), C(2)], external panel over right of B → insertionIndex=2
            // sourceIndex=-1 → adjustedIndex=2 → openPanel at 2
            const { tabs } = createTabsForDropTest();
            tabs.openPanel(createMockPanel('panel-a'), 0);
            tabs.openPanel(createMockPanel('panel-b'), 1);
            tabs.openPanel(createMockPanel('panel-c'), 2);

            LocalSelectionTransfer.getInstance<PanelTransfer>().setData(
                [
                    new PanelTransfer(
                        'test-accessor-id',
                        'other-group-id',
                        'panel-x'
                    ),
                ],
                PanelTransfer.prototype
            );

            const index = simulateDropOnTab(tabs, 1, 'right');
            expect(index).toBe(2);
        });

        test('dropping on a group chip inserts before the group (group is first in tabs)', () => {
            // [chip, A(0,in groupX), B(1,in groupX), C(2)]
            // Drag C over the chip → insert before groupX at index 0.
            // sourceIndex=2, insertionIndex=0, 2 < 0 is false → adjustedIndex=0.
            const { tabs, group } = createTabsForDropTest();
            tabs.openPanel(createMockPanel('panel-a'), 0);
            tabs.openPanel(createMockPanel('panel-b'), 1);
            tabs.openPanel(createMockPanel('panel-c'), 2);

            const noopEvent = () => ({ dispose: vi.fn() });
            const groupX = {
                id: 'group-x',
                panelIds: ['panel-a', 'panel-b'],
                collapsed: false,
                label: '',
                color: undefined,
                onDidChange: noopEvent,
                onDidPanelChange: noopEvent,
                onDidCollapseChange: noopEvent,
            };
            (group.model as any).getTabGroups = () => [groupX];
            tabs.updateTabGroups();

            LocalSelectionTransfer.getInstance<PanelTransfer>().setData(
                [
                    new PanelTransfer(
                        'test-accessor-id',
                        'test-group-id',
                        'panel-c'
                    ),
                ],
                PanelTransfer.prototype
            );

            const chipEl = (tabs as any)._tabGroupManager._chipRenderers.get(
                'group-x'
            ).chip.element as HTMLElement;
            vi.spyOn(chipEl, 'offsetWidth', 'get').mockReturnValue(40);
            vi.spyOn(chipEl, 'offsetHeight', 'get').mockReturnValue(30);

            const drops: TabDropIndexEvent[] = [];
            tabs.onDrop((e) => drops.push(e));

            fireEvent.dragEnter(chipEl);
            fireEvent(
                chipEl,
                createOffsetDragOverEvent({ clientX: 10, clientY: 0 })
            );

            const dropzone = chipEl.querySelector('.kx-drop-target-dropzone');
            expect(dropzone).not.toBeNull();

            fireEvent.drop(dropzone!);

            expect(drops).toHaveLength(1);
            expect(drops[0].index).toBe(0);
            expect(drops[0].targetTabGroupId).toBeNull();
        });

        test('dropping a cross-group panel on a chip inserts before the group at firstTabIdx', () => {
            // [X(0), chip, A(1,in groupY), B(2,in groupY)]
            // External drag (different group) onto chip → insert at index 1
            // (firstTabIdx of groupY). sourceIndex=-1 → no adjustment.
            const { tabs, group } = createTabsForDropTest();
            tabs.openPanel(createMockPanel('panel-x'), 0);
            tabs.openPanel(createMockPanel('panel-a'), 1);
            tabs.openPanel(createMockPanel('panel-b'), 2);

            const noopEvent = () => ({ dispose: vi.fn() });
            const groupY = {
                id: 'group-y',
                panelIds: ['panel-a', 'panel-b'],
                collapsed: false,
                label: '',
                color: undefined,
                onDidChange: noopEvent,
                onDidPanelChange: noopEvent,
                onDidCollapseChange: noopEvent,
            };
            (group.model as any).getTabGroups = () => [groupY];
            tabs.updateTabGroups();

            LocalSelectionTransfer.getInstance<PanelTransfer>().setData(
                [
                    new PanelTransfer(
                        'test-accessor-id',
                        'other-group-id',
                        'panel-z'
                    ),
                ],
                PanelTransfer.prototype
            );

            const chipEl = (tabs as any)._tabGroupManager._chipRenderers.get(
                'group-y'
            ).chip.element as HTMLElement;
            vi.spyOn(chipEl, 'offsetWidth', 'get').mockReturnValue(40);
            vi.spyOn(chipEl, 'offsetHeight', 'get').mockReturnValue(30);

            const drops: TabDropIndexEvent[] = [];
            tabs.onDrop((e) => drops.push(e));

            fireEvent.dragEnter(chipEl);
            fireEvent(
                chipEl,
                createOffsetDragOverEvent({ clientX: 10, clientY: 0 })
            );

            const dropzone = chipEl.querySelector('.kx-drop-target-dropzone');
            expect(dropzone).not.toBeNull();

            fireEvent.drop(dropzone!);

            expect(drops).toHaveLength(1);
            expect(drops[0].index).toBe(1);
            expect(drops[0].targetTabGroupId).toBeNull();
        });
    });

    describe('delete', () => {
        test('does not throw when id is not present on an empty tabs list', () => {
            const cut = new Tabs(
                fromPartial<DockGroupPanel>({}),
                fromPartial<DockComponent>({
                    options: {},
                }),
                {
                    showTabsOverflowControl: false,
                }
            );

            expect(() => cut.delete('does-not-exist')).not.toThrow();
        });

        test('does not throw when deleting an id after the tabs list has been emptied', () => {
            const panel1 = createMockPanel('panel1');

            const cut = new Tabs(
                fromPartial<DockGroupPanel>({}),
                fromPartial<DockComponent>({
                    options: {},
                    onDidOptionsChange: vi
                        .fn()
                        .mockReturnValue({ dispose: vi.fn() }),
                }),
                {
                    showTabsOverflowControl: false,
                }
            );

            cut.openPanel(panel1);
            cut.delete('panel1');
            expect(cut.tabs).toHaveLength(0);

            expect(() => cut.delete('panel1')).not.toThrow();
        });
    });

    describe('keyboard tab close', () => {
        function createClosablePanel(id: string): {
            panel: IDockPanel;
            close: Mock;
        } {
            const close = vi.fn();
            const panel = fromPartial<IDockPanel>({
                id,
                api: fromPartial({ close }),
                view: fromPartial<IDockPanelModel>({
                    tab: {
                        element: document.createElement('div'),
                        init: vi.fn(),
                        update: vi.fn(),
                        dispose: vi.fn(),
                    },
                }),
            });
            return { panel, close };
        }

        test.each(['Delete', 'Backspace'])(
            'pressing %s on a focused tab closes its panel',
            (key) => {
                const { tabs, accessor } = createTabsForDropTest();
                const panels = ['p1', 'p2', 'p3'].map((id) =>
                    createClosablePanel(id)
                );
                panels.forEach(({ panel }) => tabs.openPanel(panel));

                fireEvent.keyDown(getTabElements(tabs)[1], { key });

                expect(panels[1].close).toHaveBeenCalledTimes(1);
                // A key press is a user gesture.
                expect(accessor.withOrigin).toHaveBeenCalledWith(
                    'user',
                    expect.any(Function)
                );
                expect(panels[0].close).not.toHaveBeenCalled();
                expect(panels[2].close).not.toHaveBeenCalled();
            }
        );

        test('ignores the key when focus is not on a tab element', () => {
            const { tabs } = createTabsForDropTest();
            const { panel, close } = createClosablePanel('p1');
            tabs.openPanel(panel);

            fireEvent.keyDown((tabs as any)._tabsList, { key: 'Delete' });

            expect(close).not.toHaveBeenCalled();
        });
    });

    describe('focusActiveTab', () => {
        test('moves DOM focus to the tab of the group active panel', () => {
            const { tabs } = createTabsForDropTest();
            document.body.appendChild(tabs.element);

            const p1 = createMockPanel('p1');
            const p2 = createMockPanel('p2');
            tabs.openPanel(p1);
            tabs.openPanel(p2);
            // The group reports p2 as active.
            (tabs as any).group.activePanel = p2;

            tabs.focusActiveTab();

            expect(document.activeElement).toBe(getTabElements(tabs)[1]);
            tabs.element.remove();
        });

        test('does not throw when there are no tabs', () => {
            const { tabs } = createTabsForDropTest();
            expect(() => tabs.focusActiveTab()).not.toThrow();
        });
    });

    describe('direction', () => {
        test('direction setter toggles CSS classes', () => {
            const cut = new Tabs(
                fromPartial<DockGroupPanel>({}),
                fromPartial<DockComponent>({
                    options: {},
                }),
                {
                    showTabsOverflowControl: true,
                }
            );

            // the tab list is the root element now that scrolling is native
            const tabsList = cut.element;
            expect(tabsList.classList.contains('kx-tabs-container')).toBe(true);

            expect(tabsList).toBeTruthy();

            // default direction is horizontal
            expect(cut.direction).toBe('horizontal');

            cut.direction = 'vertical';
            expect(cut.direction).toBe('vertical');
            expect(
                tabsList.classList.contains('kx-tabs-container-vertical')
            ).toBeTruthy();
            expect(tabsList.classList.contains('kx-vertical')).toBeTruthy();
            expect(tabsList.classList.contains('kx-horizontal')).toBeFalsy();

            cut.direction = 'horizontal';
            expect(cut.direction).toBe('horizontal');
            expect(
                tabsList.classList.contains('kx-tabs-container-vertical')
            ).toBeFalsy();
            expect(tabsList.classList.contains('kx-horizontal')).toBeTruthy();
            expect(tabsList.classList.contains('kx-vertical')).toBeFalsy();
        });
    });
});
