import { DockPanelApiImpl } from '../../api/dockPanelApi';
import type { DockComponent } from '../../dock/dockComponent';
import type { DockPanel } from '../../dock/dockPanel';
import { DockGroupPanel } from '../../dock/dockGroupPanel';
import { fromPartial } from '@total-typescript/shoehorn';

describe('groupPanelApi', () => {
    test('title', () => {
        const accessor = fromPartial<DockComponent>({
            onDidAddPanel: vi.fn(),
            onDidRemovePanel: vi.fn(),
            options: {},
            onDidOptionsChange: vi.fn(),
        });

        const panelMock = vi.fn(function () {
            return {
                update: vi.fn(),
                setTitle: vi.fn(),
            } as any;
        });

        const panel = new panelMock();
        const group = fromPartial<DockGroupPanel>({
            api: {
                onDidVisibilityChange: vi.fn(),
                onDidLocationChange: vi.fn(),
                onDidActiveChange: vi.fn(),
            },
        });

        const cut = new DockPanelApiImpl(
            panel,
            group,
            <DockComponent>accessor,
            'fake-component'
        );

        cut.setTitle('test_title');
        expect(panel.setTitle).toHaveBeenCalledTimes(1);
        expect(panel.setTitle).toHaveBeenCalledWith('test_title');
    });

    test('updateParameters', () => {
        const groupPanel: Partial<DockPanel> = {
            id: 'test_id',
            update: vi.fn(),
        };

        const accessor = fromPartial<DockComponent>({
            onDidAddPanel: vi.fn(),
            onDidRemovePanel: vi.fn(),
            options: {},
            onDidOptionsChange: vi.fn(),
        });

        const groupViewPanel = new DockGroupPanel(
            <DockComponent>accessor,
            '',
            {}
        );

        const cut = new DockPanelApiImpl(
            <DockPanel>groupPanel,
            <DockGroupPanel>groupViewPanel,
            <DockComponent>accessor,
            'fake-component'
        );

        cut.updateParameters({ keyA: 'valueA' });

        expect(groupPanel.update).toHaveBeenCalledWith({
            params: { keyA: 'valueA' },
        });
        expect(groupPanel.update).toHaveBeenCalledTimes(1);
    });

    test('onDidGroupChange', () => {
        const groupPanel: Partial<DockPanel> = {
            id: 'test_id',
        };

        const accessor = fromPartial<DockComponent>({
            onDidAddPanel: vi.fn(),
            onDidRemovePanel: vi.fn(),
            options: {},
            onDidOptionsChange: vi.fn(),
        });

        const groupViewPanel = new DockGroupPanel(
            <DockComponent>accessor,
            '',
            {}
        );

        const cut = new DockPanelApiImpl(
            <DockPanel>groupPanel,
            <DockGroupPanel>groupViewPanel,
            <DockComponent>accessor,
            'fake-component'
        );

        let events = 0;

        const disposable = cut.onDidGroupChange(() => {
            events++;
        });

        expect(events).toBe(0);
        expect(cut.group).toBe(groupViewPanel);

        const groupViewPanel2 = new DockGroupPanel(
            <DockComponent>accessor,
            '',
            {}
        );
        cut.group = groupViewPanel2;
        expect(events).toBe(1);
        expect(cut.group).toBe(groupViewPanel2);

        disposable.dispose();
    });
});
