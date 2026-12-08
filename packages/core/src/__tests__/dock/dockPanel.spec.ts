import type { DockComponent } from '../../dock/dockComponent';
import type { DockApi } from '../../api/component.api';
import { DockPanel } from '../../dock/dockPanel';
import type { IDockPanelModel } from '../../dock/dockPanelModel';
import type { DockGroupPanel } from '../../dock/dockGroupPanel';
import { fromPartial } from '@total-typescript/shoehorn';

describe('dockPanel', () => {
    test('update title', () => {
        const api = fromPartial<DockApi>({});
        const accessor = fromPartial<DockComponent>({});
        const group = fromPartial<DockGroupPanel>({
            api: {
                onDidVisibilityChange: vi.fn(),
                onDidLocationChange: vi.fn(),
                onDidActiveChange: vi.fn(),
            },
        });
        const model = fromPartial<IDockPanelModel>({
            update: vi.fn(),
            init: vi.fn(),
            dispose: vi.fn(),
            setTitle: vi.fn(),
        });

        const cut = new DockPanel(
            'fake-id',
            'fake-component',
            undefined,
            accessor,
            api,
            group,
            model,
            {
                renderer: 'onlyWhenVisible',
            }
        );

        let latestTitle: string | undefined = undefined;

        const disposable = cut.api.onDidTitleChange((event) => {
            latestTitle = event.title;
        });

        expect(cut.title).toBeUndefined();

        cut.init({ title: 'new title', params: {} });
        expect(latestTitle).toBe('new title');
        expect(cut.title).toBe('new title');

        cut.setTitle('another title');
        expect(latestTitle).toBe('another title');
        expect(cut.title).toBe('another title');

        disposable.dispose();
    });

    test('that .setTitle updates the title', () => {
        const api = fromPartial<DockApi>({});
        const accessor = fromPartial<DockComponent>({});
        const group = fromPartial<DockGroupPanel>({
            api: {
                onDidVisibilityChange: vi.fn(),
                onDidLocationChange: vi.fn(),
                onDidActiveChange: vi.fn(),
            },
        });
        const model = fromPartial<IDockPanelModel>({
            update: vi.fn(),
            init: vi.fn(),
            setTitle: vi.fn(),
        });

        const cut = new DockPanel(
            'fake-id',
            'fake-component',
            undefined,
            accessor,
            api,
            group,
            model,
            {
                renderer: 'onlyWhenVisible',
            }
        );

        cut.init({ title: 'myTitle', params: {} });
        expect(cut.title).toBe('myTitle');

        cut.setTitle('newTitle');
        expect(cut.title).toBe('newTitle');

        cut.api.setTitle('new title 2');
        expect(cut.title).toBe('new title 2');
    });

    test('dispose cleanup', () => {
        const api = fromPartial<DockApi>({});
        const accessor = fromPartial<DockComponent>({});
        const group = fromPartial<DockGroupPanel>({
            api: {
                onDidVisibilityChange: vi
                    .fn()
                    .mockReturnValue({ dispose: vi.fn() }),
                onDidLocationChange: vi
                    .fn()
                    .mockReturnValue({ dispose: vi.fn() }),
                onDidActiveChange: vi
                    .fn()
                    .mockReturnValue({ dispose: vi.fn() }),
            },
        });
        const model = fromPartial<IDockPanelModel>({
            update: vi.fn(),
            init: vi.fn(),
            dispose: vi.fn(),
            setTitle: vi.fn(),
        });

        const cut = new DockPanel(
            'fake-id',
            'fake-component',
            undefined,
            accessor,
            api,
            group,
            model,
            {
                renderer: 'onlyWhenVisible',
            }
        );

        cut.init({ params: {}, title: 'title' });

        cut.dispose();

        expect(model.dispose).toHaveBeenCalled();
    });

    test('get params', () => {
        const api = fromPartial<DockApi>({});
        const accessor = fromPartial<DockComponent>({});
        const group = fromPartial<DockGroupPanel>({
            api: {
                onDidVisibilityChange: vi.fn(),
                onDidLocationChange: vi.fn(),
                onDidActiveChange: vi.fn(),
            },
        });
        const model = fromPartial<IDockPanelModel>({
            update: vi.fn(),
            init: vi.fn(),
            dispose: vi.fn(),
            setTitle: vi.fn(),
        });

        const cut = new DockPanel(
            'fake-id',
            'fake-component',
            undefined,
            accessor,
            api,
            group,
            model,
            {
                renderer: 'onlyWhenVisible',
            }
        );

        expect(cut.params).toBeUndefined();

        cut.update({ params: { variableA: 'A', variableB: 'B' } });

        expect(cut.params).toEqual({ variableA: 'A', variableB: 'B' });
    });

    test('setSize propagates to underlying group', () => {
        const api = fromPartial<DockApi>({});
        const accessor = fromPartial<DockComponent>({});
        const group = fromPartial<DockGroupPanel>({
            api: {
                onDidVisibilityChange: vi.fn(),
                onDidLocationChange: vi.fn(),
                onDidActiveChange: vi.fn(),
                setSize: vi.fn(),
            },
        });
        const model = fromPartial<IDockPanelModel>({
            update: vi.fn(),
            init: vi.fn(),
            dispose: vi.fn(),
            setTitle: vi.fn(),
        });

        const cut = new DockPanel(
            'fake-id',
            'fake-component',
            undefined,
            accessor,
            api,
            group,
            model,
            {
                renderer: 'onlyWhenVisible',
            }
        );

        cut.api.setSize({ height: 123, width: 456 });

        expect(group.api.setSize).toHaveBeenCalledWith({
            height: 123,
            width: 456,
        });
        expect(group.api.setSize).toHaveBeenCalledTimes(1);
    });

    test('updateParameter', () => {
        const api = fromPartial<DockApi>({});
        const accessor = fromPartial<DockComponent>({});
        const group = fromPartial<DockGroupPanel>({
            api: {
                onDidVisibilityChange: vi.fn(),
                onDidLocationChange: vi.fn(),
                onDidActiveChange: vi.fn(),
            },
        });
        const model = fromPartial<IDockPanelModel>({
            update: vi.fn(),
            init: vi.fn(),
            dispose: vi.fn(),
            setTitle: vi.fn(),
        });

        const cut = new DockPanel(
            'fake-id',
            'fake-component',
            undefined,
            accessor,
            api,
            group,
            model,
            {
                renderer: 'onlyWhenVisible',
            }
        );

        cut.init({ params: { a: '1', b: '2' }, title: 'A title' });
        expect(cut.params).toEqual({ a: '1', b: '2' });

        // update 'a' and add 'c'
        cut.update({ params: { a: '-1', c: '3' } });
        expect(cut.params).toEqual({ a: '-1', b: '2', c: '3' });
        expect(model.update).toHaveBeenCalledWith({
            params: { a: '-1', b: '2', c: '3' },
        });

        cut.update({ params: { d: '4', e: '5', f: '6' } });
        expect(cut.params).toEqual({
            a: '-1',
            b: '2',
            c: '3',
            d: '4',
            e: '5',
            f: '6',
        });
        expect(model.update).toHaveBeenCalledWith({
            params: { a: '-1', b: '2', c: '3', d: '4', e: '5', f: '6' },
        });

        cut.update({
            params: {
                d: '',
                e: null,
                f: undefined,
                g: '',
                h: null,
                i: undefined,
            },
        });
        expect(cut.params).toEqual({
            a: '-1',
            b: '2',
            c: '3',
            d: '',
            e: null,
            g: '',
            h: null,
        });
        expect(model.update).toHaveBeenCalledWith({
            params: { a: '-1', b: '2', c: '3', d: '', e: null, g: '', h: null },
        });
    });
});
