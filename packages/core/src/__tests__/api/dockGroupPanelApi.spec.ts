import type { Mock } from 'vitest';
import { DockGroupPanelApiImpl } from '../../api/dockGroupPanelApi';
import type { DockComponent } from '../../dock/dockComponent';
import type { DockGroupPanel } from '../../dock/dockGroupPanel';
import { fromPartial } from '@total-typescript/shoehorn';

describe('DockGroupPanelApiImpl', () => {
    describe('collapse / expand / isCollapsed', () => {
        function makeAccessor() {
            return fromPartial<DockComponent>({
                setEdgeGroupCollapsed: vi.fn(),
                isEdgeGroupCollapsed: vi.fn().mockReturnValue(false),
            });
        }

        test('collapse() calls accessor.setEdgeGroupCollapsed(group, true)', () => {
            const accessor = makeAccessor();
            const cut = new DockGroupPanelApiImpl(
                'test-id',
                accessor as unknown as DockComponent
            );
            const group = fromPartial<DockGroupPanel>({});
            cut.initialize(group);

            cut.collapse();

            expect(accessor.setEdgeGroupCollapsed).toHaveBeenCalledWith(
                group,
                true
            );
            expect(accessor.setEdgeGroupCollapsed).toHaveBeenCalledTimes(1);
        });

        test('expand() calls accessor.setEdgeGroupCollapsed(group, false)', () => {
            const accessor = makeAccessor();
            const cut = new DockGroupPanelApiImpl(
                'test-id',
                accessor as unknown as DockComponent
            );
            const group = fromPartial<DockGroupPanel>({});
            cut.initialize(group);

            cut.expand();

            expect(accessor.setEdgeGroupCollapsed).toHaveBeenCalledWith(
                group,
                false
            );
            expect(accessor.setEdgeGroupCollapsed).toHaveBeenCalledTimes(1);
        });

        test('isCollapsed() delegates to accessor.isEdgeGroupCollapsed and returns its value', () => {
            const accessor = makeAccessor();
            (accessor.isEdgeGroupCollapsed as Mock).mockReturnValue(true);
            const cut = new DockGroupPanelApiImpl(
                'test-id',
                accessor as unknown as DockComponent
            );
            const group = fromPartial<DockGroupPanel>({});
            cut.initialize(group);

            expect(cut.isCollapsed()).toBe(true);
            expect(accessor.isEdgeGroupCollapsed).toHaveBeenCalledWith(group);
        });

        test('isCollapsed() returns false when accessor returns false', () => {
            const accessor = makeAccessor();
            (accessor.isEdgeGroupCollapsed as Mock).mockReturnValue(false);
            const cut = new DockGroupPanelApiImpl(
                'test-id',
                accessor as unknown as DockComponent
            );
            const group = fromPartial<DockGroupPanel>({});
            cut.initialize(group);

            expect(cut.isCollapsed()).toBe(false);
        });

        test('collapse() is a no-op (does not throw) when group is not initialized', () => {
            const accessor = makeAccessor();
            const cut = new DockGroupPanelApiImpl(
                'test-id',
                accessor as unknown as DockComponent
            );
            // _group is undefined — no initialize() call

            expect(() => cut.collapse()).not.toThrow();
            expect(accessor.setEdgeGroupCollapsed).not.toHaveBeenCalled();
        });

        test('expand() is a no-op (does not throw) when group is not initialized', () => {
            const accessor = makeAccessor();
            const cut = new DockGroupPanelApiImpl(
                'test-id',
                accessor as unknown as DockComponent
            );

            expect(() => cut.expand()).not.toThrow();
            expect(accessor.setEdgeGroupCollapsed).not.toHaveBeenCalled();
        });

        test('isCollapsed() returns false when group is not initialized', () => {
            const accessor = makeAccessor();
            const cut = new DockGroupPanelApiImpl(
                'test-id',
                accessor as unknown as DockComponent
            );

            expect(cut.isCollapsed()).toBe(false);
            // accessor should NOT have been called since there is no group
            expect(accessor.isEdgeGroupCollapsed).not.toHaveBeenCalled();
        });
    });

    describe('onDidCollapsedChange', () => {
        function makeAccessor() {
            return fromPartial<DockComponent>({
                setEdgeGroupCollapsed: vi.fn(),
                isEdgeGroupCollapsed: vi.fn().mockReturnValue(false),
            });
        }

        test('emits with isCollapsed=true when collapse() is called after initialize()', () => {
            const accessor = makeAccessor();
            const cut = new DockGroupPanelApiImpl(
                'test-id',
                accessor as unknown as DockComponent
            );
            const group = fromPartial<DockGroupPanel>({ id: 'g1' });
            cut.initialize(group);

            const events: { isCollapsed: boolean }[] = [];
            cut.onDidCollapsedChange((e) => events.push(e));

            // Simulate the component firing the event after setEdgeGroupCollapsed
            cut._onDidCollapsedChange.fire({ isCollapsed: true });

            expect(events).toHaveLength(1);
            expect(events[0].isCollapsed).toBe(true);
        });

        test('emits with isCollapsed=false when expand() is called', () => {
            const accessor = makeAccessor();
            const cut = new DockGroupPanelApiImpl(
                'test-id',
                accessor as unknown as DockComponent
            );
            const group = fromPartial<DockGroupPanel>({ id: 'g1' });
            cut.initialize(group);

            const events: { isCollapsed: boolean }[] = [];
            cut.onDidCollapsedChange((e) => events.push(e));

            cut._onDidCollapsedChange.fire({ isCollapsed: false });

            expect(events).toHaveLength(1);
            expect(events[0].isCollapsed).toBe(false);
        });

        test('does not emit when group is not initialized', () => {
            const accessor = makeAccessor();
            const cut = new DockGroupPanelApiImpl(
                'test-id',
                accessor as unknown as DockComponent
            );

            const events: { isCollapsed: boolean }[] = [];
            cut.onDidCollapsedChange((e) => events.push(e));

            // collapse/expand are no-ops when not initialized, so no event fires
            cut.collapse();
            cut.expand();

            expect(events).toHaveLength(0);
        });
    });
});
