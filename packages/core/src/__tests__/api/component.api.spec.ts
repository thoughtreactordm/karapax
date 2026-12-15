import {
    SplitviewApi,
    GridviewApi,
    DockApi,
} from '../../api/component.api';
import type { GridviewComponent } from '../../gridview/gridviewComponent';
import type { SplitviewComponent } from '../../splitview/splitviewComponent';
import type { DockComponent } from '../../dock/dockComponent';

describe('component.api', () => {
    describe('splitview', () => {
        test('splitviewapi', () => {
            const list: (keyof SplitviewComponent)[] = [
                'minimumSize',
                'maximumSize',
                'height',
                'width',
                'length',
                'orientation',
                'onDidLayoutChange',
                'onDidAddView',
                'onDidRemoveView',
                'panels',
                'focus',
                'toJSON',
            ];

            for (const _ of list) {
                const f = vi.fn();

                const component: Partial<SplitviewComponent> = {
                    [_]: f(),
                };

                const cut = new SplitviewApi(<SplitviewComponent>component);

                (cut as any)[_];

                expect(f).toHaveBeenCalledTimes(1);
            }
        });
    });

    describe('gridview', () => {
        test('gridviewapi', () => {
            const list: (keyof GridviewComponent)[] = [
                'minimumHeight',
                'maximumHeight',
                'minimumWidth',
                'maximumWidth',
                'width',
                'height',
                'onDidLayoutChange',
                'orientation',
                'focus',
                'toJSON',
                'onDidActiveGroupChange',
                'onDidAddGroup',
                'onDidRemoveGroup',
                'onDidLayoutFromJSON',
            ];

            for (const _ of list) {
                const f = vi.fn();

                const component: Partial<GridviewComponent> = {
                    [_]: f(),
                };

                const cut = new GridviewApi(<GridviewComponent>component);

                (cut as any)[_];

                expect(f).toHaveBeenCalledTimes(1);
            }
        });
    });

    describe('dock', () => {
        test('dockapi', () => {
            const list: (keyof DockComponent)[] = [
                'minimumHeight',
                'maximumHeight',
                'minimumWidth',
                'maximumWidth',
                'width',
                'height',
                'size',
                'totalPanels',
                'onDidLayoutChange',
                'panels',
                'groups',
                'activeGroup',
                'activePanel',
                'focus',
                'closeAllGroups',
                'toJSON',
                'onDidActiveGroupChange',
                'onDidAddGroup',
                'onDidRemoveGroup',
                'onDidActivePanelChange',
                'onDidAddPanel',
                'onDidRemovePanel',
                'onDidLayoutFromJSON',
            ];

            for (const _ of list) {
                const f = vi.fn();

                // Layout events come from the transactional stream; the
                // rest is read straight off the component.
                const component: Partial<DockComponent> = _.startsWith(
                    'onDid'
                )
                    ? ({
                          get committed() {
                              return { [_]: f() };
                          },
                      } as unknown as Partial<DockComponent>)
                    : { [_]: f() };

                const cut = new DockApi(<DockComponent>component);

                (cut as any)[_];

                expect(f).toHaveBeenCalledTimes(1);
            }
        });
    });
});
