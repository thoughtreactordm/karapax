import { VoidContainer } from '../../../../dock/components/titlebar/voidContainer';
import { fromPartial } from '@total-typescript/shoehorn';
import type { DockComponent } from '../../../../dock/dockComponent';
import type { DockGroupPanel } from '../../../../dock/dockGroupPanel';
import type { DockGroupPanelModel } from '../../../../dock/dockGroupPanelModel';
import {
    LocalSelectionTransfer,
    PanelTransfer,
} from '../../../../dnd/dataTransfer';
import type { IGroupDragGhostRenderer } from '../../../../dock/framework';
import { fireEvent } from '@testing-library/dom';
import { PointerDragController } from '../../../../dnd/pointer/pointerDragController';

describe('voidContainer', () => {
    test('that `pointerDown` triggers activation', () => {
        const accessor = fromPartial<DockComponent>({
            doSetGroupActive: vi.fn(),
            options: {},
        });
        const group = fromPartial<DockGroupPanel>({});
        const cut = new VoidContainer(accessor, group);

        expect(accessor.doSetGroupActive).not.toHaveBeenCalled();

        fireEvent.pointerDown(cut.element);
        expect(accessor.doSetGroupActive).toHaveBeenCalledWith(group);
    });

    describe('disableDnd option', () => {
        test('that void container is draggable by default (disableDnd not set)', () => {
            const accessor = fromPartial<DockComponent>({
                options: {},
            });
            const group = fromPartial<DockGroupPanel>({});
            const cut = new VoidContainer(accessor, group);

            expect(cut.element.draggable).toBe(true);
        });

        test('that void container is draggable when disableDnd is false', () => {
            const accessor = fromPartial<DockComponent>({
                options: { disableDnd: false },
            });
            const group = fromPartial<DockGroupPanel>({});
            const cut = new VoidContainer(accessor, group);

            expect(cut.element.draggable).toBe(true);
        });

        test('that void container is not draggable when disableDnd is true', () => {
            const accessor = fromPartial<DockComponent>({
                options: { disableDnd: true },
            });
            const group = fromPartial<DockGroupPanel>({});
            const cut = new VoidContainer(accessor, group);

            expect(cut.element.draggable).toBe(false);
        });

        test('that updateDragAndDropState updates draggable attribute based on disableDnd option', () => {
            const options = { disableDnd: false };
            const accessor = fromPartial<DockComponent>({
                options,
            });
            const group = fromPartial<DockGroupPanel>({});
            const cut = new VoidContainer(accessor, group);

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

        test('that void container has kx-draggable class when draggable', () => {
            const accessor = fromPartial<DockComponent>({
                options: { disableDnd: false },
            });
            const group = fromPartial<DockGroupPanel>({});
            const cut = new VoidContainer(accessor, group);

            expect(cut.element.classList.contains('kx-draggable')).toBe(true);
        });

        test('that void container does not have kx-draggable class when not draggable', () => {
            const accessor = fromPartial<DockComponent>({
                options: { disableDnd: true },
            });
            const group = fromPartial<DockGroupPanel>({});
            const cut = new VoidContainer(accessor, group);

            expect(cut.element.classList.contains('kx-draggable')).toBe(false);
        });

        test('that updateDragAndDropState updates kx-draggable class based on disableDnd option', () => {
            const options = { disableDnd: false };
            const accessor = fromPartial<DockComponent>({
                options,
            });
            const group = fromPartial<DockGroupPanel>({});
            const cut = new VoidContainer(accessor, group);

            expect(cut.element.classList.contains('kx-draggable')).toBe(true);

            // Simulate option change
            options.disableDnd = true;
            cut.updateDragAndDropState();
            expect(cut.element.classList.contains('kx-draggable')).toBe(false);

            // Change back
            options.disableDnd = false;
            cut.updateDragAndDropState();
            expect(cut.element.classList.contains('kx-draggable')).toBe(true);
        });

        test('that dragstart is prevented when disableDnd is true', () => {
            const accessor = fromPartial<DockComponent>({
                options: { disableDnd: true },
            });
            const group = fromPartial<DockGroupPanel>({
                api: {
                    location: { type: 'grid' },
                },
            });
            const cut = new VoidContainer(accessor, group);

            const event = new Event('dragstart');
            const spy = vi.spyOn(event, 'preventDefault');
            fireEvent(cut.element, event);
            expect(spy).toHaveBeenCalledTimes(1);

            cut.dispose();
        });

        test('that dragstart is not prevented when disableDnd is false', () => {
            const accessor = fromPartial<DockComponent>({
                options: { disableDnd: false },
            });
            const group = fromPartial<DockGroupPanel>({
                api: {
                    location: { type: 'grid' },
                },
            });
            const cut = new VoidContainer(accessor, group);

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
            });
            const group = fromPartial<DockGroupPanel>({
                api: {
                    location: { type: 'grid' },
                },
            });
            const cut = new VoidContainer(accessor, group);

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

        test('that onDragStart is not fired when disableDnd is true', () => {
            const accessor = fromPartial<DockComponent>({
                options: { disableDnd: true },
            });
            const group = fromPartial<DockGroupPanel>({
                api: {
                    location: { type: 'grid' },
                },
            });
            const cut = new VoidContainer(accessor, group);

            const spy = vi.fn();
            cut.onDragStart(spy);

            fireEvent.dragStart(cut.element);
            expect(spy).toHaveBeenCalledTimes(0);

            cut.dispose();
        });
    });

    describe('HTML5 drag cancellation predicate', () => {

        test('edge group with zero panels: dragstart is prevented', () => {
            const accessor = fromPartial<DockComponent>({
                options: {},
            });
            const group = fromPartial<DockGroupPanel>({
                api: { location: { type: 'edge', position: 'left' } },
                size: 0,
            });
            const cut = new VoidContainer(accessor, group);

            const event = new Event('dragstart');
            const spy = vi.spyOn(event, 'preventDefault');
            fireEvent(cut.element, event);
            expect(spy).toHaveBeenCalledTimes(1);

            cut.dispose();
        });

        test('edge group with panels: dragstart is allowed', () => {
            const accessor = fromPartial<DockComponent>({
                options: {},
            });
            const group = fromPartial<DockGroupPanel>({
                api: { location: { type: 'edge', position: 'left' } },
                size: 1,
            });
            const cut = new VoidContainer(accessor, group);

            const event = new Event('dragstart');
            const spy = vi.spyOn(event, 'preventDefault');
            fireEvent(cut.element, event);
            expect(spy).toHaveBeenCalledTimes(0);

            cut.dispose();
        });

        test('grid group: dragstart is allowed regardless of shiftKey', () => {
            const accessor = fromPartial<DockComponent>({
                options: {},
            });
            const group = fromPartial<DockGroupPanel>({
                api: { location: { type: 'grid' } },
            });
            const cut = new VoidContainer(accessor, group);

            const event = new Event('dragstart');
            const spy = vi.spyOn(event, 'preventDefault');
            fireEvent(cut.element, event);
            expect(spy).toHaveBeenCalledTimes(0);

            cut.dispose();
        });
    });

    describe('pointer (touch) drag', () => {
        afterEach(() => {
            PointerDragController.getInstance().cancel();
            LocalSelectionTransfer.getInstance().clearData(
                PanelTransfer.prototype
            );
        });

        test('a touch press held past the initiation delay sets up a group PanelTransfer (panelId=null)', () => {
            vi.useFakeTimers();
            const accessor = fromPartial<DockComponent>({
                doSetGroupActive: vi.fn(),
                id: 'componentId',
                options: {},
            });
            const group = fromPartial<DockGroupPanel>({
                id: 'groupId',
                api: { location: { type: 'grid' } },
                size: 1,
            });
            const cut = new VoidContainer(accessor, group);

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
            // null panelId is the marker for a whole-group drag
            expect(data[0].panelId).toBeNull();

            cut.dispose();
            vi.useRealTimers();
        });

        test('disableDnd suppresses the touch drag', () => {
            const accessor = fromPartial<DockComponent>({
                doSetGroupActive: vi.fn(),
                id: 'componentId',
                options: { disableDnd: true },
            });
            const group = fromPartial<DockGroupPanel>({
                id: 'groupId',
                api: { location: { type: 'grid' } },
                size: 1,
            });
            const cut = new VoidContainer(accessor, group);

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

            cut.dispose();
        });
    });

    describe('stack-locked group (regression #990)', () => {
        function setup(stackLocked: boolean) {
            // The dock's answer for this group: lock.stack refuses header drops.
            const accessor = fromPartial<DockComponent>({
                id: 'testcomponentid',
                options: {},
                doSetGroupActive: vi.fn(),
                canDropOnGroup: vi.fn().mockReturnValue(!stackLocked),
            });

            const groupView = fromPartial<DockGroupPanelModel>({
                canDisplayOverlay: vi.fn().mockReturnValue(true),
                dropTargetContainer: undefined,
            });

            const group = fromPartial<DockGroupPanel>({
                id: 'testgroupid',
                model: groupView,
                api: fromPartial<DockGroupPanel['api']>({}),
            });

            const cut = new VoidContainer(accessor, group);

            vi.spyOn(cut.element, 'offsetHeight', 'get').mockImplementation(
                () => 100
            );
            vi.spyOn(cut.element, 'offsetWidth', 'get').mockImplementation(
                () => 100
            );

            return { cut, groupView };
        }

        afterEach(() => {
            LocalSelectionTransfer.getInstance().clearData(
                PanelTransfer.prototype
            );
        });

        test(
            'does not display a drop overlay when stack-locked, even for same-accessor drags',
            () => {
                const { cut, groupView } = setup(true);

                LocalSelectionTransfer.getInstance().setData(
                    [
                        new PanelTransfer(
                            'testcomponentid',
                            'anothergroupid',
                            'panel1'
                        ),
                    ],
                    PanelTransfer.prototype
                );

                fireEvent.dragEnter(cut.element);
                fireEvent.dragOver(cut.element);

                expect(
                    cut.element.parentElement?.getElementsByClassName(
                        'kx-drop-target-dropzone'
                    ).length ?? 0
                ).toBe(0);
                // short-circuited before consulting the group model
                expect(groupView.canDisplayOverlay).not.toHaveBeenCalled();

                cut.dispose();
            }
        );

        test('still displays a drop overlay for same-accessor drags when not locked', () => {
            const { cut } = setup(false);

            LocalSelectionTransfer.getInstance().setData(
                [
                    new PanelTransfer(
                        'testcomponentid',
                        'anothergroupid',
                        'panel1'
                    ),
                ],
                PanelTransfer.prototype
            );

            fireEvent.dragEnter(cut.element);
            fireEvent.dragOver(cut.element);

            expect(
                cut.element.getElementsByClassName('kx-drop-target-dropzone')
            ).toHaveLength(1);

            cut.dispose();
        });
    });

    describe('custom group drag ghost (createGroupDragGhostComponent)', () => {
        afterEach(() => {
            LocalSelectionTransfer.getInstance().clearData(
                PanelTransfer.prototype
            );
        });

        test('factory is invoked, init is called, and dispose runs after drag start', () => {
            vi.useFakeTimers();

            const ghostElement = document.createElement('div');
            ghostElement.textContent = 'custom-ghost';

            const init = vi.fn();
            const dispose = vi.fn();
            const renderer: IGroupDragGhostRenderer = {
                element: ghostElement,
                init,
                dispose,
            };
            const factory = vi.fn((_group: unknown) => renderer);

            const fakeApi = { id: 'api-id' };
            const accessor = fromPartial<DockComponent>({
                id: 'accessor_id',
                api: fakeApi as any,
                options: { createGroupDragGhostComponent: factory },
                doSetGroupActive: vi.fn(),
                // The custom-ghost resolution lives in the AdvancedDnD module
                // (covered by its own tests). Here we stub the host's ghost
                // builder — exactly what DockComponent provides to
                // VoidContainer — to verify VoidContainer drives the lifecycle.
                buildGroupDragGhost: (g: any) => {
                    const r = factory(g);
                    r.init?.({ group: g, api: fakeApi as any });
                    return { element: r.element, dispose: () => r.dispose?.() };
                },
            });
            const group = fromPartial<DockGroupPanel>({
                id: 'g1',
                api: { location: { type: 'grid' } },
                size: 3,
            });

            const cut = new VoidContainer(accessor, group);

            const setDragImage = vi.fn();
            const event = new Event('dragstart');
            Object.defineProperty(event, 'dataTransfer', {
                value: {
                    setDragImage,
                    setData: vi.fn(),
                    items: [],
                } as unknown as DataTransfer,
            });
            fireEvent(cut.element, event);

            expect(factory).toHaveBeenCalledWith(group);
            expect(init).toHaveBeenCalledWith({ group, api: fakeApi });
            expect(dispose).not.toHaveBeenCalled();

            vi.runAllTimers();
            expect(dispose).toHaveBeenCalledTimes(1);

            cut.dispose();
            vi.useRealTimers();
        });

        test('default "Multiple Panels" ghost is used when no factory is provided', () => {
            vi.useFakeTimers();

            const accessor = fromPartial<DockComponent>({
                id: 'accessor_id',
                options: {},
                doSetGroupActive: vi.fn(),
            });
            const group = fromPartial<DockGroupPanel>({
                id: 'g1',
                api: { location: { type: 'grid' } },
                size: 4,
            });

            const cut = new VoidContainer(accessor, group);

            const setDragImage = vi.fn();
            const event = new Event('dragstart');
            Object.defineProperty(event, 'dataTransfer', {
                value: {
                    setDragImage,
                    setData: vi.fn(),
                    items: [],
                } as unknown as DataTransfer,
            });
            fireEvent(cut.element, event);

            expect(setDragImage).toHaveBeenCalledTimes(1);
            const ghost = setDragImage.mock.calls[0][0] as HTMLElement;
            expect(ghost.textContent).toBe('Multiple Panels (4)');
            // Regression: a plain block-level div appended to body stretches
            // to viewport width and renders as a horizontal bar.
            expect(ghost.style.display).toBe('inline-block');

            vi.runAllTimers();

            cut.dispose();
            vi.useRealTimers();
        });
    });
});
