import { afterEach, describe, expect, test, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import {
    computed,
    defineComponent,
    getCurrentScope,
    h,
    inject,
    nextTick,
    onMounted,
    onScopeDispose,
    onUnmounted,
    provide,
    ref,
    watch,
    watchEffect,
    type EffectScope,
    type InjectionKey,
} from 'vue';
import { createPinia, defineStore } from 'pinia';
import { createMemoryHistory, createRouter, useRoute, useRouter } from 'vue-router';
import type { DockApi } from '@karapax/core';
import DockVue from '../dock/DockVue.vue';
import DockPortals from '../DockPortals.vue';
import { VueRendererRegistry } from '../utils';

/**
 * W1-11 acceptance: panels live in the host's component tree with no wrapper
 * (provide/inject, Pinia, router), survive a move between groups without
 * remounting, and have every effect disposed when `DockVue` unmounts.
 */

async function settle(): Promise<void> {
    await flushPromises();
    await nextTick();
}

function apiOf(wrapper: ReturnType<typeof mount>): DockApi {
    const dock = wrapper.findComponent(DockVue);
    return (dock.emitted('ready')![0][0] as { api: DockApi }).api;
}

describe('DockVue teleport adapter', () => {
    let wrapper: ReturnType<typeof mount> | undefined;

    afterEach(() => {
        wrapper?.unmount();
        wrapper = undefined;
    });

    describe('provide / inject with no wrapper', () => {
        test('panel, tab and header-action components inject from above DockVue', async () => {
            const KEY: InjectionKey<string> = Symbol('host');
            const seen: Record<string, string | undefined> = {};
            const probe = (name: string) =>
                defineComponent({
                    name,
                    setup() {
                        seen[name] = inject(KEY);
                        seen[`${name}:app`] = inject<string>('app-level');
                        return () => h('span', name);
                    },
                });
            const Panel = probe('Panel');
            const Tab = probe('Tab');
            const Actions = probe('Actions');

            const Host = defineComponent({
                setup() {
                    provide(KEY, 'from-host');
                    return () =>
                        h(DockVue, {
                            components: { Panel },
                            tabComponents: { Tab },
                            rightHeaderActionsComponent: Actions,
                        });
                },
            });

            wrapper = mount(Host, {
                attachTo: document.body,
                global: { provide: { 'app-level': 'from-app' } },
            });
            await settle();
            apiOf(wrapper).addPanel({
                id: 'p1',
                component: 'Panel',
                tabComponent: 'Tab',
            });
            await settle();

            for (const name of ['Panel', 'Tab', 'Actions']) {
                expect(seen[name], name).toBe('from-host');
                expect(seen[`${name}:app`], name).toBe('from-app');
            }
        });

        test('a panel uses the host Pinia store and stays reactive to it', async () => {
            const useCounter = defineStore('counter', {
                state: () => ({ count: 1 }),
            });
            const Panel = defineComponent({
                setup() {
                    const store = useCounter();
                    return () => h('div', { class: 'count' }, String(store.count));
                },
            });

            const pinia = createPinia();
            wrapper = mount(DockVue, {
                props: { components: { Panel } },
                attachTo: document.body,
                global: { plugins: [pinia] },
            });
            await settle();
            apiOf(wrapper).addPanel({ id: 'p1', component: 'Panel' });
            await settle();

            expect(document.querySelector('.count')!.textContent).toBe('1');

            useCounter(pinia).count = 5;
            await settle();
            expect(document.querySelector('.count')!.textContent).toBe('5');
        });

        test('a panel resolves the host router and current route', async () => {
            const router = createRouter({
                history: createMemoryHistory(),
                routes: [
                    { path: '/', component: { render: () => null } },
                    { path: '/files/:name', component: { render: () => null } },
                ],
            });
            let panelRouter: unknown;
            const Panel = defineComponent({
                setup() {
                    panelRouter = useRouter();
                    const route = useRoute();
                    return () => h('div', { class: 'route' }, route.fullPath);
                },
            });

            router.push('/');
            await router.isReady();
            wrapper = mount(DockVue, {
                props: { components: { Panel } },
                attachTo: document.body,
                global: { plugins: [router] },
            });
            await settle();
            apiOf(wrapper).addPanel({ id: 'p1', component: 'Panel' });
            await settle();

            expect(panelRouter).toBe(router);
            expect(document.querySelector('.route')!.textContent).toBe('/');

            await router.push('/files/readme');
            await settle();
            expect(document.querySelector('.route')!.textContent).toBe(
                '/files/readme'
            );
        });

        test('a provider nested between the app and DockVue reaches panels (UI-library config pattern)', async () => {
            // Nuxt UI, Reka and similar libraries configure descendants with
            // a provider component, i.e. plain component-level provide.
            const CONFIG: InjectionKey<{ locale: string }> = Symbol('config');
            const ConfigProvider = defineComponent({
                props: { locale: { type: String, required: true } },
                setup(props, { slots }) {
                    provide(CONFIG, { locale: props.locale });
                    return () => slots.default?.();
                },
            });
            let locale: string | undefined;
            const Panel = defineComponent({
                setup() {
                    locale = inject(CONFIG)?.locale;
                    return () => h('div');
                },
            });

            wrapper = mount(ConfigProvider, {
                props: { locale: 'de' },
                slots: {
                    default: () => h(DockVue, { components: { Panel } }),
                },
                attachTo: document.body,
            });
            await settle();
            apiOf(wrapper).addPanel({ id: 'p1', component: 'Panel' });
            await settle();

            expect(locale).toBe('de');
        });
    });

    describe('moving a panel between groups', () => {
        function statefulPanel() {
            const mounted = vi.fn();
            const unmounted = vi.fn();
            const Panel = defineComponent({
                props: ['params'],
                setup(props) {
                    const clicks = ref(0);
                    onMounted(() => mounted(props.params.api.id));
                    onUnmounted(() => unmounted(props.params.api.id));
                    return () =>
                        h(
                            'button',
                            {
                                class: `btn-${props.params.api.id}`,
                                onClick: () => clicks.value++,
                            },
                            String(clicks.value)
                        );
                },
            });
            return { Panel, mounted, unmounted };
        }

        test.each(['onlyWhenVisible', 'always'] as const)(
            'keeps component state and does not remount (renderer: %s)',
            async (renderer) => {
                const { Panel, mounted, unmounted } = statefulPanel();
                wrapper = mount(DockVue, {
                    props: { components: { Panel } },
                    attachTo: document.body,
                });
                await settle();
                const api = apiOf(wrapper);
                const a = api.addPanel({ id: 'a', component: 'Panel', renderer });
                const b = api.addPanel({
                    id: 'b',
                    component: 'Panel',
                    position: { direction: 'right' },
                });
                await settle();

                const button = () =>
                    document.querySelector<HTMLButtonElement>('.btn-a')!;
                button().click();
                button().click();
                await settle();
                expect(button().textContent).toBe('2');
                const element = button();

                // Into the other group, as a tab.
                a.api.moveTo({ group: b.group });
                await settle();
                expect(a.group).toBe(b.group);
                expect(button().textContent).toBe('2');
                expect(button()).toBe(element);

                // Out again into a brand-new group.
                a.api.moveTo({ group: b.group, position: 'bottom' });
                await settle();
                expect(a.group).not.toBe(b.group);
                expect(button().textContent).toBe('2');
                expect(button()).toBe(element);

                button().click();
                await settle();
                expect(button().textContent).toBe('3');

                expect(mounted.mock.calls.filter(([id]) => id === 'a')).toHaveLength(1);
                expect(unmounted).not.toHaveBeenCalled();
            }
        );

        test('a custom tab component keeps its state across the move', async () => {
            const { Panel } = statefulPanel();
            const tabMounted = vi.fn();
            const Tab = defineComponent({
                props: ['params'],
                setup(props) {
                    const hovers = ref(0);
                    onMounted(() => tabMounted(props.params.api.id));
                    return () =>
                        h(
                            'span',
                            {
                                class: `tab-${props.params.api.id}`,
                                onMouseenter: () => hovers.value++,
                            },
                            String(hovers.value)
                        );
                },
            });
            wrapper = mount(DockVue, {
                props: { components: { Panel }, tabComponents: { Tab } },
                attachTo: document.body,
            });
            await settle();
            const api = apiOf(wrapper);
            const a = api.addPanel({ id: 'a', component: 'Panel', tabComponent: 'Tab' });
            const b = api.addPanel({
                id: 'b',
                component: 'Panel',
                tabComponent: 'Tab',
                position: { direction: 'right' },
            });
            await settle();

            const tab = () => document.querySelector<HTMLElement>('.tab-a')!;
            tab().dispatchEvent(new MouseEvent('mouseenter'));
            await settle();
            expect(tab().textContent).toBe('1');

            a.api.moveTo({ group: b.group });
            await settle();

            expect(tab().textContent).toBe('1');
            expect(tabMounted.mock.calls.filter(([id]) => id === 'a')).toHaveLength(1);
        });
    });

    describe('re-created renderers', () => {
        test('teleport entries are keyed by panel id', async () => {
            const Panel = defineComponent({ render: () => h('div') });
            const Tab = defineComponent({ render: () => h('span') });
            wrapper = mount(DockVue, {
                props: { components: { Panel }, tabComponents: { Tab } },
                attachTo: document.body,
            });
            await settle();
            apiOf(wrapper).addPanel({
                id: 'alpha',
                component: 'Panel',
                tabComponent: 'Tab',
            });
            await settle();

            const portals = wrapper.findComponent({ name: 'DockPortals' });
            const keys = (
                portals.props('entries') as { key: string }[]
            ).map((entry) => entry.key);
            expect(keys).toContain('content:alpha');
            expect(keys).toContain('tab:header:alpha');
            expect(new Set(keys).size).toBe(keys.length);
        });
    });

    describe('a renderer re-created for the same panel', () => {
        test('is patched in place: state survives and the DOM moves to the new target', async () => {
            const mounted = vi.fn();
            const Counter = defineComponent({
                setup() {
                    const clicks = ref(0);
                    onMounted(mounted);
                    return () =>
                        h(
                            'button',
                            { class: 'counter', onClick: () => clicks.value++ },
                            String(clicks.value)
                        );
                },
            });
            const registry = new VueRendererRegistry();
            const first = document.createElement('div');
            const second = document.createElement('div');
            document.body.append(first, second);

            wrapper = mount(DockPortals, {
                props: { entries: registry.entries },
                attachTo: document.body,
            });
            const old = registry.mount(Counter, first, {}, 'content:a');
            await settle();
            first.querySelector<HTMLButtonElement>('.counter')!.click();
            await settle();
            expect(first.querySelector('.counter')!.textContent).toBe('1');

            // Same tick: the old renderer goes, a new one takes the same key.
            old.dispose();
            registry.mount(Counter, second, {}, 'content:a');
            await settle();

            expect(first.querySelector('.counter')).toBeNull();
            expect(second.querySelector('.counter')!.textContent).toBe('1');
            expect(mounted).toHaveBeenCalledTimes(1);

            first.remove();
            second.remove();
        });
    });

    describe('unmounting DockVue', () => {
        test('disposes every panel effect scope and stops their effects', async () => {
            const scopes: EffectScope[] = [];
            const disposed = vi.fn();
            const watchRuns = vi.fn();
            const effectRuns = vi.fn();
            const source = ref(0);

            const Panel = defineComponent({
                props: ['params'],
                setup(props) {
                    scopes.push(getCurrentScope()!);
                    onScopeDispose(() => disposed(props.params.api.id));
                    const doubled = computed(() => source.value * 2);
                    watch(source, () => watchRuns(props.params.api.id));
                    watchEffect(() => effectRuns(doubled.value));
                    return () => h('div', String(doubled.value));
                },
            });
            const Tab = defineComponent({
                props: ['params'],
                setup(props) {
                    scopes.push(getCurrentScope()!);
                    onScopeDispose(() => disposed(`tab:${props.params.api.id}`));
                    watch(source, () => watchRuns(`tab:${props.params.api.id}`));
                    return () => h('span', String(source.value));
                },
            });

            wrapper = mount(DockVue, {
                props: { components: { Panel }, tabComponents: { Tab } },
                attachTo: document.body,
            });
            await settle();
            const api = apiOf(wrapper);
            // Visible, hidden-in-a-tab, always-rendered and edge-rail panels.
            api.addPanel({ id: 'p1', component: 'Panel', tabComponent: 'Tab' });
            api.addPanel({ id: 'p2', component: 'Panel', tabComponent: 'Tab' });
            api.addPanel({
                id: 'p3',
                component: 'Panel',
                tabComponent: 'Tab',
                renderer: 'always',
                position: { direction: 'right' },
            });
            api.addEdgeGroup('left', { id: 'rail' });
            api.addPanel({
                id: 'p4',
                component: 'Panel',
                position: { referenceGroup: 'rail', direction: 'within' },
            });
            await settle();

            expect(scopes).toHaveLength(7);
            expect(scopes.every((scope) => scope.active)).toBe(true);

            source.value = 1;
            await settle();
            expect(watchRuns).toHaveBeenCalledTimes(7);
            watchRuns.mockClear();
            effectRuns.mockClear();

            wrapper.unmount();
            wrapper = undefined;

            expect(scopes.every((scope) => !scope.active)).toBe(true);
            expect(disposed.mock.calls.map(([id]) => id).sort()).toEqual([
                'p1',
                'p2',
                'p3',
                'p4',
                'tab:p1',
                'tab:p2',
                'tab:p3',
            ]);

            // Nothing left is listening to the reactive source.
            source.value = 2;
            await settle();
            expect(watchRuns).not.toHaveBeenCalled();
            expect(effectRuns).not.toHaveBeenCalled();
        });

        test('removing a single panel disposes only that panel', async () => {
            const disposed = vi.fn();
            const Panel = defineComponent({
                props: ['params'],
                setup(props) {
                    onScopeDispose(() => disposed(props.params.api.id));
                    return () => h('div');
                },
            });
            wrapper = mount(DockVue, {
                props: { components: { Panel } },
                attachTo: document.body,
            });
            await settle();
            const api = apiOf(wrapper);
            api.addPanel({ id: 'p1', component: 'Panel' });
            const p2 = api.addPanel({ id: 'p2', component: 'Panel' });
            await settle();

            p2.api.close();
            await settle();

            expect(disposed.mock.calls).toEqual([['p2']]);
        });
    });
});

describe('no detached render roots', () => {
    test('packages/vue/src never calls createApp or a detached render()', () => {
        const sources = import.meta.glob(['../**/*.ts', '../**/*.vue'], {
            query: '?raw',
            import: 'default',
            eager: true,
        }) as Record<string, string>;
        // Paths are relative to this directory, so `./` is another test file.
        const files = Object.entries(sources).filter(([path]) =>
            path.startsWith('../')
        );
        expect(files.length).toBeGreaterThan(5);

        for (const [path, source] of files) {
            const code = source
                .replace(/\/\*[\s\S]*?\*\//g, '')
                .replace(/^\s*\/\/.*$/gm, '');
            expect(code, path).not.toMatch(/\bcreateApp\s*\(/);
            expect(code, path).not.toMatch(/\bcreateVNode\s*\(/);
            expect(code, path).not.toMatch(/(?<![.\w])render\s*\(/);
            expect(code, path).not.toMatch(/\bmountVueComponent\b/);
        }
    });
});
