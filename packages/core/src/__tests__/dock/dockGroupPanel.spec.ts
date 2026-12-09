import type { DockComponent } from '../../dock/dockComponent';
import { DockGroupPanel } from '../../dock/dockGroupPanel';
import { fromPartial } from '@total-typescript/shoehorn';
import type { GroupOptions } from '../../dock/dockGroupPanelModel';
import type { IDockPanel } from '../../dock/dockPanel';
import { DockPanel } from '../../dock/dockPanel';
import { DockPanelModelMock } from '../__mocks__/mockDockPanelModel';
import type { IContentRenderer, ITabRenderer } from '../../dock/types';
import type { OverlayRenderContainer } from '../../overlay/overlayRenderContainer';
import { ContentContainer } from '../../dock/components/panel/content';

describe('dockGroupPanel', () => {
    test('default minimum/maximium width/height', () => {
        const accessor = fromPartial<DockComponent>({
            onDidActivePanelChange: vi.fn(),
            onDidAddPanel: vi.fn(),
            onDidRemovePanel: vi.fn(),
            options: {},
            onDidOptionsChange: vi.fn(),
        });
        const options = fromPartial<GroupOptions>({});
        const cut = new DockGroupPanel(accessor, 'test_id', options);

        expect(cut.minimumWidth).toBe(100);
        expect(cut.minimumHeight).toBe(100);
        expect(cut.maximumHeight).toBe(Number.MAX_SAFE_INTEGER);
        expect(cut.maximumWidth).toBe(Number.MAX_SAFE_INTEGER);
    });

    test('that onDidActivePanelChange is configured at inline', () => {
        const accessor = fromPartial<DockComponent>({
            onDidActivePanelChange: vi.fn(),
            onDidAddPanel: vi.fn(),
            onDidRemovePanel: vi.fn(),
            options: {},
            api: {},
            renderer: 'always',
            overlayRenderContainer: {
                attach: vi.fn(),
                detatch: vi.fn(),
                updateStripSide: vi.fn(),
            },
            doSetGroupActive: vi.fn(),
            onDidOptionsChange: vi.fn(),
        });
        const options = fromPartial<GroupOptions>({});

        const cut = new DockGroupPanel(accessor, 'test_id', options);

        let counter = 0;

        cut.api.onDidActivePanelChange((event) => {
            counter++;
        });

        cut.model.openPanel(
            fromPartial<IDockPanel>({
                updateParentGroup: vi.fn(),
                view: {
                    tab: { element: document.createElement('div') },
                    content: new ContentContainer(accessor, cut.model),
                },
                api: {
                    renderer: 'onlyWhenVisible',
                    onDidTitleChange: vi.fn(),
                    onDidParametersChange: vi.fn(),
                },
                layout: vi.fn(),
                runEvents: vi.fn(),
            })
        );

        expect(counter).toBe(1);
    });

    test('group constraints', () => {
        const accessor = fromPartial<DockComponent>({
            onDidActivePanelChange: vi.fn(),
            onDidAddPanel: vi.fn(),
            onDidRemovePanel: vi.fn(),
            doSetGroupActive: vi.fn(),
            overlayRenderContainer: fromPartial<OverlayRenderContainer>({
                attach: vi.fn(),
                detatch: vi.fn(),
                updateStripSide: vi.fn(),
            }),
            options: {},
            onDidOptionsChange: vi.fn(),
        });
        const options = fromPartial<GroupOptions>({});
        const cut = new DockGroupPanel(accessor, 'test_id', options);

        cut.api.setConstraints({
            minimumHeight: 10,
            maximumHeight: 100,
            minimumWidth: 20,
            maximumWidth: 200,
        });

        // initial constraints

        expect(cut.minimumWidth).toBe(20);
        expect(cut.minimumHeight).toBe(10);
        expect(cut.maximumHeight).toBe(100);
        expect(cut.maximumWidth).toBe(200);

        const panelModel = new DockPanelModelMock(
            'content_component',
            fromPartial<IContentRenderer>({
                element: document.createElement('div'),
            }),
            'tab_component',
            fromPartial<ITabRenderer>({
                element: document.createElement('div'),
            })
        );

        const panel = new DockPanel(
            'panel_id',
            'component_id',
            undefined,
            accessor,
            accessor.api,
            cut,
            panelModel,
            {
                renderer: 'onlyWhenVisible',
                minimumWidth: 21,
                minimumHeight: 11,
                maximumHeight: 101,
                maximumWidth: 201,
            }
        );

        cut.model.openPanel(panel);

        // explicit group constraints now override panel constraints

        expect(cut.minimumWidth).toBe(20); // group constraint overrides panel constraint
        expect(cut.minimumHeight).toBe(10); // group constraint overrides panel constraint
        expect(cut.maximumHeight).toBe(100); // group constraint overrides panel constraint
        expect(cut.maximumWidth).toBe(200); // group constraint overrides panel constraint

        const panel2 = new DockPanel(
            'panel_id',
            'component_id',
            undefined,
            accessor,
            accessor.api,
            cut,
            panelModel,
            {
                renderer: 'onlyWhenVisible',
                minimumWidth: 22,
                minimumHeight: 12,
                maximumHeight: 102,
                maximumWidth: 202,
            }
        );

        cut.model.openPanel(panel2);

        // explicit group constraints still override panel constraints

        expect(cut.minimumWidth).toBe(20); // group constraint overrides panel constraint
        expect(cut.minimumHeight).toBe(10); // group constraint overrides panel constraint
        expect(cut.maximumHeight).toBe(100); // group constraint overrides panel constraint
        expect(cut.maximumWidth).toBe(200); // group constraint overrides panel constraint

        const panel3 = new DockPanel(
            'panel_id',
            'component_id',
            undefined,
            accessor,
            accessor.api,
            cut,
            panelModel,
            {
                renderer: 'onlyWhenVisible',
            }
        );

        cut.model.openPanel(panel3);

        // active panel without specified constraints so falls back to group constraints

        expect(cut.minimumWidth).toBe(20);
        expect(cut.minimumHeight).toBe(10);
        expect(cut.maximumHeight).toBe(100);
        expect(cut.maximumWidth).toBe(200);
    });
});
