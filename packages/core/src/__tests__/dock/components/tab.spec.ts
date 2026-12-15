import { fireEvent } from '@testing-library/dom';
import {
    LocalSelectionTransfer,
    PanelTransfer,
} from '../../../dnd/dataTransfer';
import type { DockComponent } from '../../../dock/dockComponent';
import type { DockGroupPanel } from '../../../dock/dockGroupPanel';
import type { DockGroupPanelModel } from '../../../dock/dockGroupPanelModel';
import { Tab } from '../../../dock/components/tab/tab';
import type { IDockPanel } from '../../../dock/dockPanel';
import { PointerDragController } from '../../../dnd/pointer/pointerDragController';
import { fromPartial } from '@total-typescript/shoehorn';

describe('tab', () => {
    test('that a new tab has no data-active attribute', () => {
        const accessor = fromPartial<DockComponent>({
            onDidOptionsChange: vi
                .fn()
                .mockReturnValue({ dispose: vi.fn() }),
            options: {},
        });
        const groupMock = vi.fn();

        const cut = new Tab(
            { id: 'panelId' } as IDockPanel,
            accessor,
            new groupMock()
        );

        expect(cut.element.className).toBe('kx-tab');
        expect(cut.element.hasAttribute('data-active')).toBe(false);
    });

    test('that data-active follows setActive', () => {
        const accessor = fromPartial<DockComponent>({
            onDidOptionsChange: vi
                .fn()
                .mockReturnValue({ dispose: vi.fn() }),
            options: {},
        });
        const groupMock = vi.fn();

        const cut = new Tab(
            { id: 'panelId' } as IDockPanel,
            accessor,
            new groupMock()
        );

        cut.setActive(true);
        expect(cut.element.className).toBe('kx-tab');
        expect(cut.element.getAttribute('data-active')).toBe('');

        cut.setActive(false);
        expect(cut.element.className).toBe('kx-tab');
        expect(cut.element.hasAttribute('data-active')).toBe(false);
    });

    test('that an external event does not render a drop target and calls through to the group model', () => {
        const accessor = fromPartial<DockComponent>({
            onDidOptionsChange: vi
                .fn()
                .mockReturnValue({ dispose: vi.fn() }),
            id: 'testcomponentid',
            options: {},
        });

        const groupView = fromPartial<DockGroupPanelModel>({
            canDisplayOverlay: vi.fn(),
        });

        const groupPanel = fromPartial<DockGroupPanel>({
            id: 'testgroupid',
            model: groupView,
        });

        const cut = new Tab(
            { id: 'panelId' } as IDockPanel,
            accessor,
            groupPanel
        );

        vi.spyOn(cut.element, 'offsetHeight', 'get').mockImplementation(
            () => 100
        );
        vi.spyOn(cut.element, 'offsetWidth', 'get').mockImplementation(
            () => 100
        );

        fireEvent.dragEnter(cut.element);
        fireEvent.dragOver(cut.element);

        expect(groupView.canDisplayOverlay).toHaveBeenCalled();

        expect(
            cut.element.getElementsByClassName('kx-drop-target-dropzone')
        ).toHaveLength(0);
    });

    test('that if you drag over yourself a drop target is shown', () => {
        const accessor = fromPartial<DockComponent>({
            onDidOptionsChange: vi
                .fn()
                .mockReturnValue({ dispose: vi.fn() }),
            id: 'testcomponentid',
            options: {},
        });

        const groupView = fromPartial<DockGroupPanelModel>({
            canDisplayOverlay: vi.fn(),
        });

        const groupPanel = fromPartial<DockGroupPanel>({
            id: 'testgroupid',
            model: groupView,
        });

        const cut = new Tab(
            { id: 'panel1' } as IDockPanel,
            accessor,
            groupPanel
        );

        vi.spyOn(cut.element, 'offsetHeight', 'get').mockImplementation(
            () => 100
        );
        vi.spyOn(cut.element, 'offsetWidth', 'get').mockImplementation(
            () => 100
        );

        LocalSelectionTransfer.getInstance().setData(
            [new PanelTransfer('testcomponentid', 'anothergroupid', 'panel1')],
            PanelTransfer.prototype
        );

        fireEvent.dragEnter(cut.element);
        fireEvent.dragOver(cut.element);

        expect(groupView.canDisplayOverlay).toHaveBeenCalledTimes(0);

        expect(
            cut.element.getElementsByClassName('kx-drop-target-dropzone')
        ).toHaveLength(1);
    });

    test('that if you drag over another tab a drop target is shown', () => {
        const accessor = fromPartial<DockComponent>({
            onDidOptionsChange: vi
                .fn()
                .mockReturnValue({ dispose: vi.fn() }),
            id: 'testcomponentid',
            options: {},
        });

        const groupView = fromPartial<DockGroupPanelModel>({
            canDisplayOverlay: vi.fn(),
        });

        const groupPanel = fromPartial<DockGroupPanel>({
            id: 'testgroupid',
            model: groupView,
        });

        const cut = new Tab(
            { id: 'panel1' } as IDockPanel,
            accessor,
            groupPanel
        );

        vi.spyOn(cut.element, 'offsetHeight', 'get').mockImplementation(
            () => 100
        );
        vi.spyOn(cut.element, 'offsetWidth', 'get').mockImplementation(
            () => 100
        );

        LocalSelectionTransfer.getInstance().setData(
            [new PanelTransfer('testcomponentid', 'anothergroupid', 'panel2')],
            PanelTransfer.prototype
        );

        fireEvent.dragEnter(cut.element);
        fireEvent.dragOver(cut.element);

        expect(groupView.canDisplayOverlay).toHaveBeenCalledTimes(0);

        expect(
            cut.element.getElementsByClassName('kx-drop-target-dropzone')
        ).toHaveLength(1);
    });

    test('that dropping on a tab with the same id but from a different component should not render a drop over and call through to the group model', () => {
        const accessor = fromPartial<DockComponent>({
            onDidOptionsChange: vi
                .fn()
                .mockReturnValue({ dispose: vi.fn() }),
            id: 'testcomponentid',
            options: {},
        });

        const groupView = fromPartial<DockGroupPanelModel>({
            canDisplayOverlay: vi.fn(),
        });

        const groupPanel = fromPartial<DockGroupPanel>({
            id: 'testgroupid',
            model: groupView,
        });

        const cut = new Tab(
            { id: 'panel1' } as IDockPanel,
            accessor,
            groupPanel
        );

        vi.spyOn(cut.element, 'offsetHeight', 'get').mockImplementation(
            () => 100
        );
        vi.spyOn(cut.element, 'offsetWidth', 'get').mockImplementation(
            () => 100
        );

        LocalSelectionTransfer.getInstance().setData(
            [
                new PanelTransfer(
                    'anothercomponentid',
                    'anothergroupid',
                    'panel1'
                ),
            ],
            PanelTransfer.prototype
        );

        fireEvent.dragEnter(cut.element);
        fireEvent.dragOver(cut.element);

        expect(groupView.canDisplayOverlay).toHaveBeenCalledTimes(1);

        expect(
            cut.element.getElementsByClassName('kx-drop-target-dropzone')
        ).toHaveLength(0);
    });

    test('that dropping on a tab from a different component should not render a drop over and call through to the group model', () => {
        const accessor = fromPartial<DockComponent>({
            onDidOptionsChange: vi
                .fn()
                .mockReturnValue({ dispose: vi.fn() }),
            id: 'testcomponentid',
            options: {},
        });

        const groupView = fromPartial<DockGroupPanelModel>({
            canDisplayOverlay: vi.fn(),
        });

        const groupPanel = fromPartial<DockGroupPanel>({
            id: 'testgroupid',
            model: groupView,
        });

        const cut = new Tab(
            { id: 'panel1' } as IDockPanel,
            accessor,
            groupPanel
        );

        vi.spyOn(cut.element, 'offsetHeight', 'get').mockImplementation(
            () => 100
        );
        vi.spyOn(cut.element, 'offsetWidth', 'get').mockImplementation(
            () => 100
        );

        LocalSelectionTransfer.getInstance().setData(
            [
                new PanelTransfer(
                    'anothercomponentid',
                    'anothergroupid',
                    'panel2'
                ),
            ],
            PanelTransfer.prototype
        );

        fireEvent.dragEnter(cut.element);
        fireEvent.dragOver(cut.element);

        expect(groupView.canDisplayOverlay).toHaveBeenCalledTimes(1);

        expect(
            cut.element.getElementsByClassName('kx-drop-target-dropzone')
        ).toHaveLength(0);
    });

    describe('pointer (touch) drag', () => {
        afterEach(() => {
            PointerDragController.getInstance().cancel();
            // Clear any panel transfer data between tests so tests don't
            // poison each other through the LocalSelectionTransfer singleton.
            LocalSelectionTransfer.getInstance().clearData(
                PanelTransfer.prototype
            );
        });

        test('a touch press held past the initiation delay then moved sets up a PanelTransfer and fires onDragStart', () => {
            vi.useFakeTimers();
            const accessor = fromPartial<DockComponent>({
                onDidOptionsChange: vi
                    .fn()
                    .mockReturnValue({ dispose: vi.fn() }),
                id: 'componentId',
                options: {},
            });
            const groupPanel = fromPartial<DockGroupPanel>({
                id: 'groupId',
            });

            const cut = new Tab(
                { id: 'panelId' } as IDockPanel,
                accessor,
                groupPanel
            );

            const onDragStart = vi.fn();
            cut.onDragStart(onDragStart);

            fireEvent.pointerDown(cut.element, {
                pointerId: 1,
                pointerType: 'touch',
                clientX: 0,
                clientY: 0,
            });
            vi.advanceTimersByTime(300);
            fireEvent.pointerMove(window, {
                pointerId: 1,
                pointerType: 'touch',
                clientX: 50,
                clientY: 0,
            });

            expect(onDragStart).toHaveBeenCalledTimes(1);
            const transfer =
                LocalSelectionTransfer.getInstance<PanelTransfer>();
            expect(transfer.hasData(PanelTransfer.prototype)).toBe(true);
            const data = transfer.getData(PanelTransfer.prototype)!;
            expect(data[0].viewId).toBe('componentId');
            expect(data[0].groupId).toBe('groupId');
            expect(data[0].panelId).toBe('panelId');

            cut.dispose();
            vi.useRealTimers();
        });

        test('a quick swipe in any direction begins the drag (tabs always grab on flick)', () => {
            vi.useFakeTimers();
            const accessor = fromPartial<DockComponent>({
                onDidOptionsChange: vi
                    .fn()
                    .mockReturnValue({ dispose: vi.fn() }),
                id: 'componentId',
                options: {},
            });
            const groupPanel = fromPartial<DockGroupPanel>({
                id: 'groupId',
            });

            const cut = new Tab(
                { id: 'panelId' } as IDockPanel,
                accessor,
                groupPanel
            );

            const onDragStart = vi.fn();
            cut.onDragStart(onDragStart);

            fireEvent.pointerDown(cut.element, {
                pointerId: 1,
                pointerType: 'touch',
                clientX: 0,
                clientY: 0,
            });
            // A downward flick past pressTolerance, before the initiation
            // delay fires — drag intent in any direction begins the drag
            // (strip-scrolling lives on the empty container space, not on
            // tabs themselves).
            fireEvent.pointerMove(window, {
                pointerId: 1,
                pointerType: 'touch',
                clientX: 0,
                clientY: 50,
            });

            expect(onDragStart).toHaveBeenCalledTimes(1);

            cut.dispose();
            vi.useRealTimers();
        });

        test('a mouse pointerdown does not engage the pointer flow (HTML5 path stays in charge)', () => {
            const accessor = fromPartial<DockComponent>({
                onDidOptionsChange: vi
                    .fn()
                    .mockReturnValue({ dispose: vi.fn() }),
                id: 'componentId',
                options: {},
            });
            const groupPanel = fromPartial<DockGroupPanel>({
                id: 'groupId',
            });

            const cut = new Tab(
                { id: 'panelId' } as IDockPanel,
                accessor,
                groupPanel
            );

            const onDragStart = vi.fn();
            cut.onDragStart(onDragStart);

            fireEvent.pointerDown(cut.element, {
                pointerId: 1,
                pointerType: 'mouse',
                clientX: 0,
                clientY: 0,
            });
            fireEvent.pointerMove(window, {
                pointerId: 1,
                pointerType: 'mouse',
                clientX: 50,
                clientY: 0,
            });

            expect(onDragStart).not.toHaveBeenCalled();
            expect(
                LocalSelectionTransfer.getInstance().hasData(
                    PanelTransfer.prototype
                )
            ).toBe(false);

            cut.dispose();
        });
    });

    describe('disableDnd option', () => {
        test('that tab is draggable by default (disableDnd not set)', () => {
            const accessor = fromPartial<DockComponent>({
                onDidOptionsChange: vi
                    .fn()
                    .mockReturnValue({ dispose: vi.fn() }),
                options: {},
            });
            const groupMock = vi.fn();

            const cut = new Tab(
                { id: 'panelId' } as IDockPanel,
                accessor,
                new groupMock()
            );

            expect(cut.element.draggable).toBe(true);
        });

        test('that tab is draggable when disableDnd is false', () => {
            const accessor = fromPartial<DockComponent>({
                onDidOptionsChange: vi
                    .fn()
                    .mockReturnValue({ dispose: vi.fn() }),
                options: { disableDnd: false },
            });
            const groupMock = vi.fn();

            const cut = new Tab(
                { id: 'panelId' } as IDockPanel,
                accessor,
                new groupMock()
            );

            expect(cut.element.draggable).toBe(true);
        });

        test('that tab is not draggable when disableDnd is true', () => {
            const accessor = fromPartial<DockComponent>({
                onDidOptionsChange: vi
                    .fn()
                    .mockReturnValue({ dispose: vi.fn() }),
                options: { disableDnd: true },
            });
            const groupMock = vi.fn();

            const cut = new Tab(
                { id: 'panelId' } as IDockPanel,
                accessor,
                new groupMock()
            );

            expect(cut.element.draggable).toBe(false);
        });

        test('that updateDragAndDropState updates draggable attribute based on disableDnd option', () => {
            const options = { disableDnd: false };
            const accessor = fromPartial<DockComponent>({
                options,
                onDidOptionsChange: vi
                    .fn()
                    .mockReturnValue({ dispose: vi.fn() }),
            });
            const groupMock = vi.fn();

            const cut = new Tab(
                { id: 'panelId' } as IDockPanel,
                accessor,
                new groupMock()
            );

            expect(cut.element.draggable).toBe(true);

            // Simulate option change
            options.disableDnd = true;
            cut.updateDragAndDropState();
            expect(cut.element.draggable).toBe(false);

            // Change back
            options.disableDnd = false;
            cut.updateDragAndDropState();
            expect(cut.element.draggable).toBe(true);
        });

        test('that dragstart is prevented when disableDnd is true', () => {
            const accessor = fromPartial<DockComponent>({
                onDidOptionsChange: vi
                    .fn()
                    .mockReturnValue({ dispose: vi.fn() }),
                options: { disableDnd: true },
            });
            const groupMock = vi.fn();

            const cut = new Tab(
                { id: 'panelId' } as IDockPanel,
                accessor,
                new groupMock()
            );

            const event = new Event('dragstart');
            const spy = vi.spyOn(event, 'preventDefault');
            fireEvent(cut.element, event);
            expect(spy).toHaveBeenCalledTimes(1);

            cut.dispose();
        });

        test('that dragstart is not prevented when disableDnd is false', () => {
            const accessor = fromPartial<DockComponent>({
                onDidOptionsChange: vi
                    .fn()
                    .mockReturnValue({ dispose: vi.fn() }),
                options: { disableDnd: false },
            });
            const groupMock = vi.fn();

            const cut = new Tab(
                { id: 'panelId' } as IDockPanel,
                accessor,
                new groupMock()
            );

            const event = new Event('dragstart');
            const spy = vi.spyOn(event, 'preventDefault');
            fireEvent(cut.element, event);
            expect(spy).toHaveBeenCalledTimes(0);

            cut.dispose();
        });

        test('that updateDragAndDropState updates drag handler disabled state', () => {
            const options = { disableDnd: false };
            const accessor = fromPartial<DockComponent>({
                options,
                onDidOptionsChange: vi
                    .fn()
                    .mockReturnValue({ dispose: vi.fn() }),
            });
            const groupMock = vi.fn();

            const cut = new Tab(
                { id: 'panelId' } as IDockPanel,
                accessor,
                new groupMock()
            );

            // Initially not disabled
            let event = new Event('dragstart');
            let spy = vi.spyOn(event, 'preventDefault');
            fireEvent(cut.element, event);
            expect(spy).toHaveBeenCalledTimes(0);

            // Simulate option change to disabled
            options.disableDnd = true;
            cut.updateDragAndDropState();
            event = new Event('dragstart');
            spy = vi.spyOn(event, 'preventDefault');
            fireEvent(cut.element, event);
            expect(spy).toHaveBeenCalledTimes(1);

            // Change back to enabled
            options.disableDnd = false;
            cut.updateDragAndDropState();
            event = new Event('dragstart');
            spy = vi.spyOn(event, 'preventDefault');
            fireEvent(cut.element, event);
            expect(spy).toHaveBeenCalledTimes(0);

            cut.dispose();
        });

        test('that touch pointerdown does NOT promote to a drag when disableDnd is true', () => {
            const accessor = fromPartial<DockComponent>({
                onDidOptionsChange: vi
                    .fn()
                    .mockReturnValue({ dispose: vi.fn() }),
                id: 'componentId',
                options: { disableDnd: true },
            });
            const groupPanel = fromPartial<DockGroupPanel>({
                id: 'groupId',
            });

            const cut = new Tab(
                { id: 'panelId' } as IDockPanel,
                accessor,
                groupPanel
            );

            const onDragStart = vi.fn();
            cut.onDragStart(onDragStart);

            fireEvent.pointerDown(cut.element, {
                pointerId: 1,
                pointerType: 'touch',
                clientX: 0,
                clientY: 0,
            });
            fireEvent.pointerMove(window, {
                pointerId: 1,
                pointerType: 'touch',
                clientX: 50,
                clientY: 0,
            });

            expect(onDragStart).not.toHaveBeenCalled();
            // No transfer data should have been set.
            expect(
                LocalSelectionTransfer.getInstance().hasData(
                    PanelTransfer.prototype
                )
            ).toBe(false);

            cut.dispose();
            PointerDragController.getInstance().cancel();
        });

        test('that onDragStart is not fired when disableDnd is true', () => {
            const accessor = fromPartial<DockComponent>({
                onDidOptionsChange: vi
                    .fn()
                    .mockReturnValue({ dispose: vi.fn() }),
                options: { disableDnd: true },
            });
            const groupMock = vi.fn();

            const cut = new Tab(
                { id: 'panelId' } as IDockPanel,
                accessor,
                new groupMock()
            );

            const spy = vi.fn();
            cut.onDragStart(spy);

            fireEvent.dragStart(cut.element);
            expect(spy).toHaveBeenCalledTimes(0);

            cut.dispose();
        });
    });
});
