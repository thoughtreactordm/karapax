import { DockComponent } from '../../dock/dockComponent';
import { AllModules } from '../../dock/allModules';
import type { IContentRenderer } from '../../dock/types';

class TestPanel implements IContentRenderer {
    element = document.createElement('div');
    init(): void {
        // noop
    }
    layout(): void {
        // noop
    }
    dispose(): void {
        // noop
    }
}

/**
 * Every module must be independently removable: with any single module filtered
 * out, the core component must still construct, run the base layout operations
 * (add / split / maximize / serialize / remove), and dispose without throwing.
 * This is the contract that makes the eventual package split a lift-and-move —
 * if removing a module breaks core, the boundary is leaking and needs fixing.
 */
describe('module removability', () => {
    const exercise = (excludedName: string | null): void => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const modules = excludedName
            ? AllModules.filter((m) => m.moduleName !== excludedName)
            : AllModules;
        const dock = new DockComponent(container, {
            createComponent: () => new TestPanel(),
            // internal seam — register a subset
            modules,
        } as never);
        dock.layout(800, 600);

        const p1 = dock.addPanel({ id: 'p1', component: 'default' });
        dock.addPanel({
            id: 'p2',
            component: 'default',
            position: { direction: 'right' },
        });
        p1.api.group.api.maximize();
        p1.api.group.api.exitMaximized();
        // panel-reference ops before serialize (fromJSON recreates panels)
        dock.removePanel(p1);
        const json = dock.toJSON();
        dock.fromJSON(json);

        dock.dispose();
        container.remove();
    };

    test('baseline — all modules present', () => {
        expect(() => exercise(null)).not.toThrow();
    });

    AllModules.forEach((module) => {
        test(`core operates with "${module.moduleName}" removed`, () => {
            expect(() => exercise(module.moduleName)).not.toThrow();
        });
    });
});
