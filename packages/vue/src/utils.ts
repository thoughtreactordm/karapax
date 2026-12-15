import type {
    DockApi,
    DockGroupPanel,
    DockPanelApi,
    IContentRenderer,
    HeaderActionsInitParameters,
    IDockGroupPanel,
    IGroupDragGhostRenderer,
    IHeaderActionsRenderer,
    ITabGroupChipRenderer,
    ITabGroup,
    ITabRenderer,
    PanelUpdateEvent,
    Parameters,
    TabPartInitParameters,
} from '@karapax/core';
import type { IDockHeaderActionsProps, IDockPanelHeaderProps } from './dock/types';
import {
    DockCompositeDisposable,
    DockMutableDisposable,
} from '@karapax/core';
import {
    type ComponentOptionsBase,
    markRaw,
    shallowReactive,
    shallowRef,
    type ShallowRef,
    type Component,
    type ComponentInternalInstance,
} from 'vue';

export type ComponentInterface = ComponentOptionsBase<
    any,
    any,
    any,
    any,
    any,
    any,
    any,
    any
>;

export type VueComponent<T = any> = Component<T>;

export function findComponent(
    parent: ComponentInternalInstance,
    name: string,
    components?: Record<string, VueComponent | undefined>
): VueComponent | null {
    if (components?.[name]) {
        return components[name] as VueComponent;
    }

    let instance = parent as any;
    let component: any = null;

    while (!component && instance) {
        component = instance.components?.[name];
        instance = instance.parent;
    }

    if (!component) {
        component = parent.appContext.components?.[name];
    }

    if (!component) {
        throw new Error(`Failed to find Vue Component '${name}'`);
    }

    return component as VueComponent;
}

export function resolveComponent(
    value: string | VueComponent | undefined,
    parent: ComponentInternalInstance,
    components?: Record<string, VueComponent | undefined>
): VueComponent | undefined {
    if (value === undefined) {
        return undefined;
    }
    if (typeof value !== 'string') {
        return value;
    }
    return findComponent(parent, value, components) ?? undefined;
}

export interface VueMountDisposable {
    update: (props: Record<string, any>) => void;
    dispose: () => void;
}

/**
 * A single component to be teleported by the host's `<DockPortals>`.
 *
 * `props` is a {@link ShallowRef} so reassigning it triggers a re-render
 * without Vue deeply proxying the value — the params object carries raw
 * dock API instances that must NOT be made reactive.
 */
export interface VueMountEntry {
    /**
     * `v-for` key. Derived from what is being rendered (for example
     * `content:<panel id>`), so a renderer that is disposed and re-created
     * for the same panel within one tick is patched in place by Vue and the
     * component keeps its state instead of remounting.
     */
    readonly key: string;
    readonly component: VueComponent;
    readonly target: HTMLElement;
    readonly props: ShallowRef<Record<string, any>>;
}

let nextMountEntryId = 0;

/**
 * Shared, reactive registry of the components a host (`DockVue.vue`,
 * `SplitviewVue.vue`, ...) renders via `<Teleport>`. It is the only way the
 * adapter mounts anything: there is no detached `render()` root.
 *
 * Teleporting keeps each panel a true descendant of the host in the Vue
 * component tree, so framework features that walk the tree work natively:
 * KeepAlive (`onActivated`/`onDeactivated`), `provide`/`inject`, `<Suspense>`
 * and error boundaries.
 */
export class VueRendererRegistry {
    readonly entries = shallowReactive<VueMountEntry[]>([]);

    private uniqueKey(key: string | undefined): string {
        if (key === undefined) {
            return `mount:${nextMountEntryId++}`;
        }
        if (!this.entries.some((entry) => entry.key === key)) {
            return key;
        }
        return `${key}#${nextMountEntryId++}`;
    }

    /**
     * @param key stable identity for the entry (see {@link VueMountEntry.key}).
     * Two live entries never share a key: a second mount under a key that
     * is still in use (for example the overflow-menu copy of a tab) gets a
     * unique suffix.
     */
    mount(
        component: VueComponent,
        target: HTMLElement,
        props: Record<string, any>,
        key?: string
    ): VueMountDisposable {
        const entry: VueMountEntry = {
            key: this.uniqueKey(key),
            component: markRaw(component),
            target,
            props: shallowRef(props),
        };
        this.entries.push(entry);

        return {
            update: (newProps: Record<string, any>) => {
                entry.props.value = { ...entry.props.value, ...newProps };
            },
            dispose: () => {
                const index = this.entries.indexOf(entry);
                if (index !== -1) {
                    this.entries.splice(index, 1);
                }
            },
        };
    }
}

abstract class AbstractVueRenderer {
    /** Stable teleport key, set by the subclass once it knows what it renders. */
    protected _key: string | undefined;

    protected readonly _element: HTMLElement;
    protected _renderDisposable: VueMountDisposable | undefined;

    get element(): HTMLElement {
        return this._element;
    }

    constructor(
        protected readonly component: VueComponent,
        protected readonly registry: VueRendererRegistry
    ) {
        this._element = document.createElement('div');
        this.element.className = 'kx-vue-part';
        this.element.style.height = '100%';
        this.element.style.width = '100%';
    }

    /**
     * Teleport `component` into `this.element` through the host's registry,
     * which keeps it inside the host's Vue component tree.
     */
    protected mount(props: Record<string, any>): void {
        this._renderDisposable?.dispose();
        this._renderDisposable = this.registry.mount(
            this.component,
            this.element,
            props,
            this._key
        );
    }
}

export class VueRenderer
    extends AbstractVueRenderer
    implements ITabRenderer, IContentRenderer
{
    private _api: DockPanelApi | undefined;
    private _containerApi: DockApi | undefined;

    init(parameters: TabPartInitParameters): void {
        this._api = parameters.api;
        this._containerApi = parameters.containerApi;
        // `tabLocation` is only set for tab renderers.
        const role = parameters.tabLocation
            ? `tab:${parameters.tabLocation}`
            : 'content';
        this._key = `${role}:${parameters.api.id}`;

        const props: IDockPanelHeaderProps = {
            params: parameters.params,
            api: parameters.api,
            containerApi: parameters.containerApi,
            tabLocation: parameters.tabLocation,
        };

        this.mount({ params: props });
    }

    update(event: PanelUpdateEvent<Parameters>): void {
        if (!this._api || !this._containerApi) {
            return;
        }

        const params = event.params;
        this._renderDisposable?.update({
            params: {
                params: params,
                api: this._api,
                containerApi: this._containerApi,
            },
        });
    }

    dispose(): void {
        this._renderDisposable?.dispose();
    }
}

export class VueHeaderActionsRenderer
    extends AbstractVueRenderer
    implements IHeaderActionsRenderer
{
    private readonly _mutableDisposable = new DockMutableDisposable();
    private _baseProps: HeaderActionsInitParameters | undefined;

    constructor(
        component: VueComponent,
        private readonly group: DockGroupPanel,
        registry: VueRendererRegistry
    ) {
        super(component, registry);
    }

    init(props: HeaderActionsInitParameters): void {
        this._baseProps = props;

        this._mutableDisposable.value = new DockCompositeDisposable(
            this.group.model.onDidAddPanel(() => {
                this.updateProps();
            }),
            this.group.model.onDidRemovePanel(() => {
                this.updateProps();
            }),
            this.group.model.onDidActivePanelChange(() => {
                this.updateProps();
            }),
            props.api.onDidActiveChange(() => {
                this.updateProps();
            }),
            props.api.onDidLocationChange(() => {
                this.updateProps();
            })
        );

        this.mount({ params: this.buildEnrichedProps() });
    }

    dispose(): void {
        this._mutableDisposable.dispose();
        this._renderDisposable?.dispose();
    }

    private buildEnrichedProps(): IDockHeaderActionsProps {
        return {
            ...this._baseProps!,
            panels: this.group.model.panels,
            activePanel: this.group.model.activePanel,
            isGroupActive: this.group.api.isActive,
            group: this.group,
            headerPosition: this.group.model.headerPosition,
            location: this.group.api.location,
        };
    }

    private updateProps(): void {
        this._renderDisposable?.update({ params: this.buildEnrichedProps() });
    }
}

export class VueTabGroupChipRenderer
    extends AbstractVueRenderer
    implements ITabGroupChipRenderer
{
    constructor(
        component: VueComponent,
        registry: VueRendererRegistry
    ) {
        super(component, registry);
        this.element.style.height = '';
        this.element.style.width = '';
        this.element.style.display = 'inline-flex';
    }

    init(params: { tabGroup: ITabGroup; api: DockApi }): void {
        this.mount({
            params: {
                tabGroup: params.tabGroup,
                api: params.api,
            },
        });
    }

    update(params: { tabGroup: ITabGroup }): void {
        this._renderDisposable?.update({
            params: { tabGroup: params.tabGroup },
        });
    }

    dispose(): void {
        this._renderDisposable?.dispose();
    }
}

export class VueGroupDragGhostRenderer
    extends AbstractVueRenderer
    implements IGroupDragGhostRenderer
{
    constructor(
        component: VueComponent,
        registry: VueRendererRegistry
    ) {
        super(component, registry);
        this.element.style.height = '';
        this.element.style.width = '';
        this.element.style.display = 'inline-flex';
    }

    init(params: { group: IDockGroupPanel; api: DockApi }): void {
        this.mount({
            params: {
                group: params.group,
                api: params.api,
            },
        });
    }

    dispose(): void {
        this._renderDisposable?.dispose();
    }
}

export class VuePart<T extends Record<string, any> = any> {
    private _renderDisposable: VueMountDisposable | undefined;

    constructor(
        private readonly element: HTMLElement,
        private readonly vueComponent: VueComponent<T>,
        private props: T,
        private readonly registry: VueRendererRegistry,
        private readonly key?: string
    ) {}

    init(): void {
        this._renderDisposable?.dispose();
        this._renderDisposable = this.registry.mount(
            this.vueComponent as VueComponent,
            this.element,
            this.props,
            this.key
        );
    }

    update(props: T): void {
        this.props = { ...this.props, ...props };
        this._renderDisposable?.update(this.props);
    }

    dispose(): void {
        this._renderDisposable?.dispose();
    }
}
