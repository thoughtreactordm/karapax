import { DockviewComponent } from '../../dockview/dockviewComponent';
import { DockviewGroupPanel } from '../../dockview/dockviewGroupPanel';

describe('gridviewPanel', () => {
    test('get panel', () => {
        const accessorMock = vi.fn(function () {
            return {
                onDidAddPanel: vi.fn(),
                onDidRemovePanel: vi.fn(),
                options: {},
                onDidOptionsChange: vi.fn(),
            } as any;
        });

        const accessor = new accessorMock();

        const cut = new DockviewGroupPanel(accessor, 'id', {});

        expect(cut.params).toBeUndefined();

        cut.update({ params: { variableA: 'A', variableB: 'B' } });

        expect(cut.params).toEqual({ variableA: 'A', variableB: 'B' });
    });
});
