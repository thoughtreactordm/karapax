import {
    describe,
    test,
    expect,
    beforeEach,
    afterEach
} from 'vitest';
import type {
    DockGroupPanel,
    DockGroupPanelApi,
    DockGroupPanelModel,
    IDockPanel} from '@karapax/core';
import {
    DockEmitter
} from '@karapax/core';
import {
    VueHeaderActionsRenderer,
    VuePart,
    VueRendererRegistry,
    findComponent,
    resolveComponent,
} from '../utils';

describe('Utils', () => {
    test('should export VuePart class', () => {
        expect(VuePart).toBeDefined();
        expect(typeof VuePart).toBe('function');
    });

    test('should export findComponent function', () => {
        expect(findComponent).toBeDefined();
        expect(typeof findComponent).toBe('function');
    });
});

describe('findComponent', () => {
    test('should find component in instance components', () => {
        const testComponent = { template: '<div>Test</div>' };
        const mockInstance = {
            components: {
                'test-component': testComponent,
            },
            appContext: { components: {} },
            parent: null,
        } as any;

        const found = findComponent(mockInstance, 'test-component');
        expect(found).toBe(testComponent);
    });

    test('should find component in app context', () => {
        const testComponent = { template: '<div>Test</div>' };
        const mockInstance = {
            components: {},
            appContext: {
                components: {
                    'global-component': testComponent,
                },
            },
            parent: null,
        } as any;

        const found = findComponent(mockInstance, 'global-component');
        expect(found).toBe(testComponent);
    });

    test('should throw error when component not found', () => {
        const mockInstance = {
            components: {},
            appContext: { components: {} },
            parent: null,
        } as any;

        expect(() => findComponent(mockInstance, 'non-existent')).toThrow(
            "Failed to find Vue Component 'non-existent'"
        );
    });

    test('should find component in explicit components map without instance/app registration', () => {
        const testComponent = { template: '<div>Explicit</div>' };
        const mockInstance = {
            components: {},
            appContext: { components: {} },
            parent: null,
        } as any;

        const found = findComponent(mockInstance, 'explicit', {
            explicit: testComponent as any,
        });
        expect(found).toBe(testComponent);
    });

    test('explicit components map takes priority over instance components', () => {
        const instanceComponent = { template: '<div>Instance</div>' };
        const explicitComponent = { template: '<div>Explicit</div>' };
        const mockInstance = {
            components: { 'shared-name': instanceComponent },
            appContext: { components: {} },
            parent: null,
        } as any;

        const found = findComponent(mockInstance, 'shared-name', {
            'shared-name': explicitComponent as any,
        });
        expect(found).toBe(explicitComponent);
    });

    test('explicit components map takes priority over app context', () => {
        const globalComponent = { template: '<div>Global</div>' };
        const explicitComponent = { template: '<div>Explicit</div>' };
        const mockInstance = {
            components: {},
            appContext: { components: { 'shared-name': globalComponent } },
            parent: null,
        } as any;

        const found = findComponent(mockInstance, 'shared-name', {
            'shared-name': explicitComponent as any,
        });
        expect(found).toBe(explicitComponent);
    });

    test('falls through to instance walk when name not in components map', () => {
        const instanceComponent = { template: '<div>Instance</div>' };
        const mockInstance = {
            components: { 'only-in-instance': instanceComponent },
            appContext: { components: {} },
            parent: null,
        } as any;

        const found = findComponent(mockInstance, 'only-in-instance', {
            other: { template: '<div>Other</div>' } as any,
        });
        expect(found).toBe(instanceComponent);
    });

    test('falls through to app context when name not in components map or instance', () => {
        const globalComponent = { template: '<div>Global</div>' };
        const mockInstance = {
            components: {},
            appContext: { components: { 'only-global': globalComponent } },
            parent: null,
        } as any;

        const found = findComponent(mockInstance, 'only-global', {
            other: { template: '<div>Other</div>' } as any,
        });
        expect(found).toBe(globalComponent);
    });

    test('still throws when name not in components map and not registered anywhere', () => {
        const mockInstance = {
            components: {},
            appContext: { components: {} },
            parent: null,
        } as any;

        expect(() =>
            findComponent(mockInstance, 'missing', {
                other: { template: '<div>Other</div>' } as any,
            })
        ).toThrow("Failed to find Vue Component 'missing'");
    });

    test('treats empty components map identically to no map', () => {
        const globalComponent = { template: '<div>Global</div>' };
        const mockInstance = {
            components: {},
            appContext: { components: { foo: globalComponent } },
            parent: null,
        } as any;

        const found = findComponent(mockInstance, 'foo', {});
        expect(found).toBe(globalComponent);
    });
});

describe('resolveComponent', () => {
    const mockInstance = {
        components: {},
        appContext: { components: {} },
        parent: null,
    } as any;

    test('returns undefined when value is undefined', () => {
        expect(resolveComponent(undefined, mockInstance)).toBeUndefined();
    });

    test('returns the component directly when value is a component object', () => {
        const component = { template: '<div>Direct</div>' } as any;
        expect(resolveComponent(component, mockInstance)).toBe(component);
    });

    test('looks up string names via findComponent', () => {
        const component = { template: '<div>Named</div>' };
        const inst = {
            components: { 'my-name': component },
            appContext: { components: {} },
            parent: null,
        } as any;

        expect(resolveComponent('my-name', inst)).toBe(component);
    });

    test('looks up string names in the components map when provided', () => {
        const component = { template: '<div>Mapped</div>' };
        expect(
            resolveComponent('mapped', mockInstance, {
                mapped: component as any,
            })
        ).toBe(component);
    });

    test('returns the component object even when components map does not contain it', () => {
        // Direct component refs bypass the map entirely.
        const component = { template: '<div>Direct</div>' } as any;
        expect(
            resolveComponent(component, mockInstance, { other: {} as any })
        ).toBe(component);
    });

    test('throws when string name is not resolvable', () => {
        expect(() => resolveComponent('missing', mockInstance)).toThrow(
            "Failed to find Vue Component 'missing'"
        );
    });
});

describe('VuePart', () => {
    let container: HTMLElement;
    let testComponent: any;
    let registry: VueRendererRegistry;
    let vuePart: VuePart;

    beforeEach(() => {
        container = document.createElement('div');

        testComponent = {
            template:
                '<div class="vue-part">{{ params.title }} - {{ params.data }}</div>',
            props: ['params', 'api', 'containerApi'],
        };

        registry = new VueRendererRegistry();

        const mockProps = {
            params: { title: 'Test Title', data: 'test data' },
            api: { id: 'test-api' },
            containerApi: { id: 'container-api' },
        };

        vuePart = new VuePart(container, testComponent, mockProps, registry);
    });

    test('should create VuePart instance', () => {
        expect(vuePart).toBeInstanceOf(VuePart);
        expect(vuePart.constructor.name).toBe('VuePart');
    });

    test('should have required methods', () => {
        expect(typeof vuePart.init).toBe('function');
        expect(typeof vuePart.update).toBe('function');
        expect(typeof vuePart.dispose).toBe('function');
    });

    test('should handle update before init gracefully', () => {
        expect(() =>
            vuePart.update({ params: { title: 'New' } })
        ).not.toThrow();
    });

    test('should handle dispose before init gracefully', () => {
        expect(() => vuePart.dispose()).not.toThrow();
    });

    test('init registers one teleport entry targeting the element, dispose removes it', () => {
        vuePart.init();

        expect(registry.entries).toHaveLength(1);
        expect(registry.entries[0].target).toBe(container);
        expect(registry.entries[0].props.value.params).toEqual({
            title: 'Test Title',
            data: 'test data',
        });

        vuePart.update({ params: { title: 'New' } });
        expect(registry.entries[0].props.value.params).toEqual({
            title: 'New',
        });
        expect(registry.entries[0].props.value.api).toEqual({ id: 'test-api' });

        vuePart.dispose();
        expect(registry.entries).toHaveLength(0);
    });
});

describe('VueRendererRegistry', () => {
    const component = { render: () => null } as any;

    test('uses the given key, and a generated one when none is given', () => {
        const registry = new VueRendererRegistry();
        registry.mount(component, document.createElement('div'), {}, 'content:a');
        registry.mount(component, document.createElement('div'), {});

        expect(registry.entries[0].key).toBe('content:a');
        expect(registry.entries[1].key).toMatch(/^mount:\d+$/);
    });

    test('never hands the same key to two live entries', () => {
        const registry = new VueRendererRegistry();
        const first = registry.mount(component, document.createElement('div'), {}, 'tab:a');
        registry.mount(component, document.createElement('div'), {}, 'tab:a');

        const keys = registry.entries.map((entry) => entry.key);
        expect(keys[0]).toBe('tab:a');
        expect(keys[1]).not.toBe('tab:a');
        expect(keys[1].startsWith('tab:a#')).toBe(true);

        // Once the first is gone the key is free again.
        first.dispose();
        registry.mount(component, document.createElement('div'), {}, 'tab:a');
        expect(registry.entries.map((entry) => entry.key)).toContain('tab:a');
        expect(new Set(registry.entries.map((entry) => entry.key)).size).toBe(2);
    });
});

describe('VueHeaderActionsRenderer', () => {
    let onDidAddPanel: DockEmitter<any>;
    let onDidRemovePanel: DockEmitter<any>;
    let onDidActivePanelChange: DockEmitter<any>;
    let onDidActiveChange: DockEmitter<any>;
    let onDidLocationChange: DockEmitter<any>;
    let groupPanel: DockGroupPanel;
    let registry: VueRendererRegistry;
    let mockComponent: any;
    let panels: IDockPanel[];
    let activePanel: IDockPanel | undefined;
    let isGroupActive: boolean;

    beforeEach(() => {
        onDidAddPanel = new DockEmitter();
        onDidRemovePanel = new DockEmitter();
        onDidActivePanelChange = new DockEmitter();
        onDidActiveChange = new DockEmitter();
        onDidLocationChange = new DockEmitter();

        panels = [{ id: 'panel-1' } as IDockPanel];
        activePanel = panels[0];
        isGroupActive = true;

        const groupModel = {
            onDidAddPanel: onDidAddPanel.event,
            onDidRemovePanel: onDidRemovePanel.event,
            onDidActivePanelChange: onDidActivePanelChange.event,
            get panels() {
                return panels;
            },
            get activePanel() {
                return activePanel;
            },
        } as Partial<DockGroupPanelModel> as DockGroupPanelModel;

        const groupApi = {
            onDidActiveChange: onDidActiveChange.event,
            onDidLocationChange: onDidLocationChange.event,
            location: { type: 'grid' },
            get isActive() {
                return isGroupActive;
            },
        } as Partial<DockGroupPanelApi> as DockGroupPanelApi;

        groupPanel = {
            api: groupApi,
            model: groupModel,
        } as Partial<DockGroupPanel> as DockGroupPanel;

        registry = new VueRendererRegistry();

        mockComponent = {
            template: '<div>header actions</div>',
            props: ['params'],
        };
    });

    afterEach(() => {
        onDidAddPanel.dispose();
        onDidRemovePanel.dispose();
        onDidActivePanelChange.dispose();
        onDidActiveChange.dispose();
        onDidLocationChange.dispose();
    });

    test('should create element with correct class and styles', () => {
        const renderer = new VueHeaderActionsRenderer(
            mockComponent,
            groupPanel,
            registry
        );

        expect(renderer.element).toBeInstanceOf(HTMLElement);
        expect(renderer.element.className).toBe('kx-vue-part');
        expect(renderer.element.style.height).toBe('100%');
        expect(renderer.element.style.width).toBe('100%');
    });

    const initArgs = (containerApi: any = {}) => ({
        api: groupPanel.api,
        containerApi,
        group: groupPanel as any,
    });

    const create = () =>
        new VueHeaderActionsRenderer(mockComponent, groupPanel, registry);

    /** The props the teleported header-actions component currently receives. */
    const currentParams = () => registry.entries[0].props.value.params;

    test('should pass enriched IDockHeaderActionsProps on init', () => {
        const renderer = create();
        const mockContainerApi = {} as any;

        renderer.init(initArgs(mockContainerApi));

        expect(registry.entries).toHaveLength(1);
        expect(registry.entries[0].target).toBe(renderer.element);
        expect(currentParams()).toEqual(
            expect.objectContaining({
                api: groupPanel.api,
                containerApi: mockContainerApi,
                panels: panels,
                activePanel: activePanel,
                isGroupActive: true,
                group: groupPanel,
            })
        );

        renderer.dispose();
        expect(registry.entries).toHaveLength(0);
    });

    test('should update panels reactively when onDidAddPanel fires', () => {
        const renderer = create();
        renderer.init(initArgs());

        panels = [...panels, { id: 'panel-2' } as IDockPanel];
        onDidAddPanel.fire(undefined);

        expect(currentParams().panels).toBe(panels);
        expect(currentParams().panels).toHaveLength(2);

        renderer.dispose();
    });

    test('should update panels reactively when onDidRemovePanel fires', () => {
        const renderer = create();
        renderer.init(initArgs());

        panels = [];
        onDidRemovePanel.fire(undefined);

        expect(currentParams().panels).toEqual([]);

        renderer.dispose();
    });

    test('should update activePanel reactively when onDidActivePanelChange fires', () => {
        const renderer = create();
        renderer.init(initArgs());
        expect(currentParams().activePanel).toBe(panels[0]);

        activePanel = undefined;
        onDidActivePanelChange.fire(undefined);

        expect(currentParams().activePanel).toBeUndefined();

        renderer.dispose();
    });

    test('should update isGroupActive reactively when onDidActiveChange fires', () => {
        const renderer = create();
        renderer.init(initArgs());

        isGroupActive = false;
        onDidActiveChange.fire(undefined);

        expect(currentParams().isGroupActive).toBe(false);

        renderer.dispose();
    });

    test('should dispose event subscriptions on dispose', () => {
        const renderer = create();
        renderer.init(initArgs());
        const entry = registry.entries[0];
        const propsAtDispose = entry.props.value;

        renderer.dispose();

        // After dispose, firing events must not touch the (removed) entry.
        isGroupActive = false;
        onDidAddPanel.fire(undefined);
        onDidRemovePanel.fire(undefined);
        onDidActivePanelChange.fire(undefined);
        onDidActiveChange.fire(undefined);

        expect(registry.entries).toHaveLength(0);
        expect(entry.props.value).toBe(propsAtDispose);
    });

    test('should dispose the previous mount when init is called again', () => {
        const renderer = create();

        renderer.init(initArgs());
        const first = registry.entries[0];
        renderer.init(initArgs());

        expect(registry.entries).toHaveLength(1);
        expect(registry.entries[0]).not.toBe(first);

        renderer.dispose();
    });

    test('should handle dispose before init gracefully', () => {
        expect(() => create().dispose()).not.toThrow();
    });

    test('every group event hands the component a fresh props object', () => {
        const renderer = create();
        renderer.init(initArgs());
        const entry = registry.entries[0];

        const fires = [
            () => onDidAddPanel.fire(undefined),
            () => onDidRemovePanel.fire(undefined),
            () => onDidActivePanelChange.fire(undefined),
            () => onDidActiveChange.fire(undefined),
            () =>
                onDidLocationChange.fire({
                    location: { type: 'edge', position: 'left' },
                }),
        ];

        for (const fire of fires) {
            const before = entry.props.value;
            fire();
            expect(entry.props.value).not.toBe(before);
        }

        renderer.dispose();
    });

    test('should preserve full params including api after reactive updates', () => {
        // Partial updates (isGroupActive, location) must not discard api and
        // the other fields.
        const renderer = create();
        const mockContainerApi = {} as any;
        renderer.init(initArgs(mockContainerApi));

        isGroupActive = false;
        onDidActiveChange.fire(undefined);
        onDidLocationChange.fire({
            location: { type: 'edge', position: 'left' },
        });

        expect(currentParams()).toEqual(
            expect.objectContaining({
                api: groupPanel.api,
                containerApi: mockContainerApi,
                panels: panels,
                activePanel: activePanel,
                isGroupActive: false,
                group: groupPanel,
            })
        );

        renderer.dispose();
    });
});
