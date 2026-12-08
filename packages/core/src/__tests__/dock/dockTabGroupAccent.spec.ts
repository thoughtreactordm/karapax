import { DockComponent } from '../../dock/dockComponent';
import { Emitter } from '../../events';
import type { IContentRenderer } from '../../dock/types';
import type {
    DockTabGroupColorEntry} from '../../dock/tabGroupAccent';
import {
    DEFAULT_TAB_GROUP_COLORS
} from '../../dock/tabGroupAccent';

class TestPanel implements IContentRenderer {
    element: HTMLElement = document.createElement('div');
    readonly _onDidDispose = new Emitter<void>();
    readonly onDidDispose = this._onDidDispose.event;
    isDisposed = false;
    constructor(
        public readonly id: string,
        public readonly component: string
    ) {}
    init(): void {}
    layout(): void {}
    update(): void {}
    toJSON(): object {
        return { id: this.component };
    }
    focus(): void {}
    dispose(): void {
        this.isDisposed = true;
        this._onDidDispose.fire();
    }
}

function setup(
    extraOptions: {
        tabGroupColors?: DockTabGroupColorEntry[];
        tabGroupAccent?: 'palette' | 'off';
    } = {}
) {
    const container = document.createElement('div');
    const dock = new DockComponent(container, {
        createComponent(options) {
            return new TestPanel(options.id, options.name);
        },
        ...extraOptions,
    });
    dock.layout(500, 500);
    return { container, dock };
}

/**
 * Force synchronous chip rendering. updateTabGroups is normally batched
 * via queueMicrotask so the chip element doesn't appear in the DOM until
 * after the microtask drains.
 */
function flushChips(dock: DockComponent): void {
    for (const group of dock.groups) {
        (group.model as any).tabsContainer.tabs.updateTabGroups();
    }
}

describe('DockComponent — tab group accent', () => {
    test('default palette is the built-in 9 colors', () => {
        const { dock } = setup();
        expect(dock.api.tabGroupColors).toEqual(DEFAULT_TAB_GROUP_COLORS);
        expect(dock.tabGroupColorPalette.enabled).toBe(true);
        dock.dispose();
    });

    test('custom tabGroupColors replaces the default palette', () => {
        const custom: DockTabGroupColorEntry[] = [
            { id: 'brand', value: '#123456', label: 'Brand' },
            { id: 'accent', value: '#abcdef' },
        ];
        const { dock } = setup({ tabGroupColors: custom });

        expect(dock.api.tabGroupColors).toEqual(custom);
        expect(dock.tabGroupColorPalette.has('brand')).toBe(true);
        expect(dock.tabGroupColorPalette.has('blue')).toBe(false);

        dock.dispose();
    });

    test('custom palette resolves chip color through configured value', () => {
        const { dock } = setup({
            tabGroupColors: [
                { id: 'brand', value: '#123456' },
                { id: 'accent', value: '#abcdef' },
            ],
        });

        const panel = dock.addPanel({
            id: 'panel1',
            component: 'default',
        });

        const tabGroup = dock.api.createTabGroup({
            groupId: panel.api.group.id,
            label: 'Brand',
            color: 'brand',
        });
        dock.api.addPanelToTabGroup({
            groupId: panel.api.group.id,
            tabGroupId: tabGroup.id,
            panelId: panel.id,
        });
        flushChips(dock);

        const chipEl = panel.api.group.element.querySelector(
            '.kx-tab-group-chip'
        ) as HTMLElement | null;
        expect(chipEl).toBeTruthy();
        expect(chipEl!.style.getPropertyValue('--kx-tab-group-color')).toBe(
            '#123456'
        );

        dock.dispose();
    });

    test('tabGroupAccent: "off" disables accent everywhere', () => {
        const { dock } = setup({ tabGroupAccent: 'off' });

        expect(dock.tabGroupColorPalette.enabled).toBe(false);

        const panel = dock.addPanel({
            id: 'panel1',
            component: 'default',
        });

        const tabGroup = dock.api.createTabGroup({
            groupId: panel.api.group.id,
            label: 'Test',
            color: 'blue',
        });
        dock.api.addPanelToTabGroup({
            groupId: panel.api.group.id,
            tabGroupId: tabGroup.id,
            panelId: panel.id,
        });
        flushChips(dock);

        const chipEl = panel.api.group.element.querySelector(
            '.kx-tab-group-chip'
        ) as HTMLElement | null;
        expect(chipEl).toBeTruthy();
        expect(chipEl!.style.getPropertyValue('--kx-tab-group-color')).toBe('');
        expect(
            chipEl!.classList.contains('kx-tab-group-chip--accent-off')
        ).toBe(true);

        // Color data is still preserved on the group
        expect(tabGroup.color).toBe('blue');

        dock.dispose();
    });

    test('updateOptions can toggle tabGroupAccent at runtime', () => {
        const { dock } = setup();

        const panel = dock.addPanel({
            id: 'panel1',
            component: 'default',
        });
        const tabGroup = dock.api.createTabGroup({
            groupId: panel.api.group.id,
            label: 'Test',
            color: 'blue',
        });
        dock.api.addPanelToTabGroup({
            groupId: panel.api.group.id,
            tabGroupId: tabGroup.id,
            panelId: panel.id,
        });
        flushChips(dock);

        const chipEl = () =>
            panel.api.group.element.querySelector(
                '.kx-tab-group-chip'
            ) as HTMLElement;

        expect(chipEl().style.getPropertyValue('--kx-tab-group-color')).toBe(
            'var(--kx-tab-group-color-blue)'
        );

        dock.updateOptions({ tabGroupAccent: 'off' });

        expect(chipEl().style.getPropertyValue('--kx-tab-group-color')).toBe(
            ''
        );
        expect(
            chipEl().classList.contains('kx-tab-group-chip--accent-off')
        ).toBe(true);

        dock.updateOptions({ tabGroupAccent: 'palette' });

        expect(chipEl().style.getPropertyValue('--kx-tab-group-color')).toBe(
            'var(--kx-tab-group-color-blue)'
        );

        dock.dispose();
    });

    test('updateOptions can swap palette at runtime', () => {
        const { dock } = setup();

        const panel = dock.addPanel({
            id: 'panel1',
            component: 'default',
        });
        const tabGroup = dock.api.createTabGroup({
            groupId: panel.api.group.id,
            label: 'Brand',
            color: 'brand',
        });
        dock.api.addPanelToTabGroup({
            groupId: panel.api.group.id,
            tabGroupId: tabGroup.id,
            panelId: panel.id,
        });
        flushChips(dock);

        const chipEl = () =>
            panel.api.group.element.querySelector(
                '.kx-tab-group-chip'
            ) as HTMLElement;

        // Before swap: 'brand' isn't in default palette → falls through as literal
        expect(chipEl().style.getPropertyValue('--kx-tab-group-color')).toBe(
            'brand'
        );

        dock.updateOptions({
            tabGroupColors: [{ id: 'brand', value: '#123456' }],
        });

        expect(chipEl().style.getPropertyValue('--kx-tab-group-color')).toBe(
            '#123456'
        );

        dock.dispose();
    });

    test('componentParams round-trip through serialization', () => {
        const { dock } = setup();

        const panel = dock.addPanel({
            id: 'panel1',
            component: 'default',
        });
        const tabGroup = dock.api.createTabGroup({
            groupId: panel.api.group.id,
            label: 'WithParams',
            componentParams: { icon: 'star', priority: 1 },
        });
        dock.api.addPanelToTabGroup({
            groupId: panel.api.group.id,
            tabGroupId: tabGroup.id,
            panelId: panel.id,
        });

        expect(tabGroup.componentParams).toEqual({
            icon: 'star',
            priority: 1,
        });

        const serialized = panel.api.group.toJSON();
        expect(serialized.tabGroups).toBeDefined();
        expect(serialized.tabGroups![0].componentParams).toEqual({
            icon: 'star',
            priority: 1,
        });

        dock.dispose();
    });

    test('opt-out preserves color data through serialization round-trip', () => {
        const { dock } = setup({ tabGroupAccent: 'off' });

        const panel = dock.addPanel({
            id: 'panel1',
            component: 'default',
        });
        const tabGroup = dock.api.createTabGroup({
            groupId: panel.api.group.id,
            label: 'Test',
            color: 'blue',
        });
        dock.api.addPanelToTabGroup({
            groupId: panel.api.group.id,
            tabGroupId: tabGroup.id,
            panelId: panel.id,
        });

        const serialized = panel.api.group.toJSON();
        expect(serialized.tabGroups![0].color).toBe('blue');

        dock.dispose();
    });
});
