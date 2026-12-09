import { afterEach, describe, expect, test, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import {
    computed,
    defineComponent,
    h,
    nextTick,
    onMounted,
    onUnmounted,
    reactive,
    ref,
    watch,
    watchEffect,
} from 'vue';
import type { DockApi } from '@karapax/core';
import DockVue from '../dock/DockVue.vue';

/**
 * W1-12: `suspended` freezes a dock that stays mounted while another one is
 * shown. Panels neither re-render nor run watchers until it resumes, and
 * nothing is unmounted.
 */

async function settle(): Promise<void> {
    await flushPromises();
    await nextTick();
}

function apiOf(wrapper: ReturnType<typeof mount>, index = 0): DockApi {
    // `findAllComponents` skips the root, so a directly mounted DockVue is
    // the wrapper itself.
    const docks = wrapper.findAllComponents(DockVue);
    const dock = docks.length > 0 ? docks[index] : wrapper;
    return (dock.emitted('ready')![0][0] as { api: DockApi }).api;
}

/** A panel that counts every kind of work it does against shared state. */
function instrumentedPanel(state: { value: number }) {
    const work = {
        renders: vi.fn(),
        watches: vi.fn(),
        effects: vi.fn(),
        mounted: vi.fn(),
        unmounted: vi.fn(),
    };
    const Panel = defineComponent({
        props: ['params'],
        setup(props) {
            const id = props.params.api.id as string;
            const doubled = computed(() => state.value * 2);
            watch(
                () => state.value,
                (value) => work.watches(id, value)
            );
            watchEffect(() => work.effects(id, doubled.value));
            onMounted(() => work.mounted(id));
            onUnmounted(() => work.unmounted(id));
            return () => {
                work.renders(id);
                return h('div', { class: `panel-${id}` }, String(doubled.value));
            };
        },
    });
    const clear = () => Object.values(work).forEach((fn) => fn.mockClear());
    return { Panel, work, clear };
}

describe('DockVue suspended', () => {
    let wrapper: ReturnType<typeof mount> | undefined;

    afterEach(() => {
        wrapper?.unmount();
        wrapper = undefined;
    });

    test('reactive changes made while suspended do not reach panels until resume', async () => {
        const state = reactive({ value: 1 });
        const { Panel, work, clear } = instrumentedPanel(state);
        const Tab = defineComponent({
            props: ['params'],
            setup() {
                return () => {
                    work.renders('tab');
                    return h('span', { class: 'tab' }, String(state.value));
                };
            },
        });

        wrapper = mount(DockVue, {
            props: {
                components: { Panel },
                tabComponents: { Tab },
                suspended: false,
            },
            attachTo: document.body,
        });
        await settle();
        const api = apiOf(wrapper);
        api.addPanel({ id: 'a', component: 'Panel', tabComponent: 'Tab' });
        api.addPanel({
            id: 'b',
            component: 'Panel',
            renderer: 'always',
            position: { direction: 'right' },
        });
        await settle();
        expect(document.querySelector('.panel-a')!.textContent).toBe('2');
        const elementA = document.querySelector('.panel-a');
        const elementB = document.querySelector('.panel-b');
        clear();

        await wrapper.setProps({ suspended: true });
        expect(api.suspended).toBe(true);

        state.value = 2;
        await settle();
        state.value = 3;
        await settle();

        expect(work.renders).not.toHaveBeenCalled();
        expect(work.watches).not.toHaveBeenCalled();
        expect(work.effects).not.toHaveBeenCalled();
        // The DOM is stale but untouched and still in place.
        expect(document.querySelector('.panel-a')).toBe(elementA);
        expect(document.querySelector('.panel-b')).toBe(elementB);
        expect(elementA!.textContent).toBe('2');
        expect(document.querySelector('.tab')!.textContent).toBe('1');
        expect(elementA!.isConnected && elementB!.isConnected).toBe(true);

        await wrapper.setProps({ suspended: false });
        await settle();
        expect(api.suspended).toBe(false);

        // Each panel caught up exactly once, with the latest value only.
        expect(work.renders.mock.calls.map(([id]) => id).sort()).toEqual([
            'a',
            'b',
            'tab',
        ]);
        expect(work.watches.mock.calls.sort()).toEqual([
            ['a', 3],
            ['b', 3],
        ]);
        expect(document.querySelector('.panel-a')!.textContent).toBe('6');
        expect(document.querySelector('.panel-b')!.textContent).toBe('6');
        expect(document.querySelector('.tab')!.textContent).toBe('3');
        expect(document.querySelector('.panel-a')).toBe(elementA);
        expect(work.mounted).not.toHaveBeenCalled();
        expect(work.unmounted).not.toHaveBeenCalled();
    });

    test('a value that ends where it started causes no work at all', async () => {
        const state = reactive({ value: 1 });
        const { Panel, work, clear } = instrumentedPanel(state);
        wrapper = mount(DockVue, {
            props: { components: { Panel }, suspended: false },
            attachTo: document.body,
        });
        await settle();
        apiOf(wrapper).addPanel({ id: 'a', component: 'Panel' });
        await settle();
        clear();

        await wrapper.setProps({ suspended: true });
        state.value = 9;
        await settle();
        state.value = 1;
        await settle();
        await wrapper.setProps({ suspended: false });
        await settle();

        expect(work.watches).not.toHaveBeenCalled();
        expect(document.querySelector('.panel-a')!.textContent).toBe('2');
    });

    test('suspending through the api pauses panels before state changed in the same tick', async () => {
        // The Kleron case: the shown space flips and the old grid is hidden
        // by the same handler. The api call is synchronous, so the panels
        // are paused before the state they read changes.
        const state = reactive({ value: 1 });
        const { Panel, work, clear } = instrumentedPanel(state);
        wrapper = mount(DockVue, {
            props: { components: { Panel } },
            attachTo: document.body,
        });
        await settle();
        const api = apiOf(wrapper);
        api.addPanel({ id: 'a', component: 'Panel' });
        await settle();
        clear();

        api.updateOptions({ suspended: true });
        state.value = 50;
        await settle();

        expect(work.renders).not.toHaveBeenCalled();
        expect(work.watches).not.toHaveBeenCalled();
        expect(work.effects).not.toHaveBeenCalled();
        expect(document.querySelector('.panel-a')!.textContent).toBe('2');

        api.updateOptions({ suspended: false });
        await settle();
        expect(work.renders).toHaveBeenCalledTimes(1);
        expect(document.querySelector('.panel-a')!.textContent).toBe('100');
    });

    test('with several warm docks only the active one does work', async () => {
        const state = reactive({ value: 1 });
        const spaces = ['one', 'two', 'three'].map((name) => ({
            name,
            ...instrumentedPanel(state),
        }));
        const active = ref('one');
        const Host = defineComponent({
            setup() {
                return () =>
                    spaces.map((space) =>
                        h(DockVue, {
                            key: space.name,
                            components: { Panel: space.Panel },
                            suspended: active.value !== space.name,
                        })
                    );
            },
        });

        wrapper = mount(Host, { attachTo: document.body });
        await settle();
        spaces.forEach((space, index) => {
            const api = apiOf(wrapper!, index);
            api.addPanel({ id: `${space.name}-1`, component: 'Panel' });
            api.addPanel({
                id: `${space.name}-2`,
                component: 'Panel',
                position: { direction: 'right' },
            });
        });
        // Let every dock mount its panels once before measuring.
        active.value = 'two';
        await settle();
        active.value = 'three';
        await settle();
        active.value = 'one';
        await settle();
        spaces.forEach((space) => {
            expect(space.work.mounted).toHaveBeenCalledTimes(2);
            space.clear();
        });
        expect(spaces.map((_, i) => apiOf(wrapper!, i).suspended)).toEqual([
            false,
            true,
            true,
        ]);

        for (let i = 0; i < 5; i++) {
            state.value++;
            await settle();
        }

        const [one, two, three] = spaces;
        expect(one.work.renders).toHaveBeenCalledTimes(10);
        expect(one.work.watches).toHaveBeenCalledTimes(10);
        for (const idle of [two, three]) {
            expect(idle.work.renders).not.toHaveBeenCalled();
            expect(idle.work.watches).not.toHaveBeenCalled();
            expect(idle.work.effects).not.toHaveBeenCalled();
        }

        // Switching hands the work over: `two` catches up once, `one` stops.
        spaces.forEach((space) => space.clear());
        active.value = 'two';
        await settle();
        expect(two.work.renders).toHaveBeenCalledTimes(2);
        expect(two.work.watches).toHaveBeenCalledTimes(2);
        two.clear();

        state.value++;
        await settle();
        expect(two.work.renders).toHaveBeenCalledTimes(2);
        expect(one.work.renders).not.toHaveBeenCalled();
        expect(three.work.renders).not.toHaveBeenCalled();
        spaces.forEach((space) =>
            expect(space.work.unmounted).not.toHaveBeenCalled()
        );
    });

    test('a dock mounted suspended holds its panels back until it resumes', async () => {
        const state = reactive({ value: 1 });
        const { Panel, work } = instrumentedPanel(state);
        wrapper = mount(DockVue, {
            props: { components: { Panel }, suspended: true },
            attachTo: document.body,
        });
        await settle();
        const api = apiOf(wrapper);
        expect(api.suspended).toBe(true);

        api.addPanel({ id: 'a', component: 'Panel' });
        await settle();
        expect(work.mounted).not.toHaveBeenCalled();
        expect(api.getPanel('a')).toBeDefined();

        await wrapper.setProps({ suspended: false });
        await settle();
        expect(work.mounted).toHaveBeenCalledTimes(1);
        expect(document.querySelector('.panel-a')!.textContent).toBe('2');
    });

    test('a panel closed while suspended is unmounted on resume; unmounting while suspended cleans up', async () => {
        const state = reactive({ value: 1 });
        const { Panel, work } = instrumentedPanel(state);
        wrapper = mount(DockVue, {
            props: { components: { Panel }, suspended: false },
            attachTo: document.body,
        });
        await settle();
        const api = apiOf(wrapper);
        api.addPanel({ id: 'a', component: 'Panel' });
        const b = api.addPanel({ id: 'b', component: 'Panel' });
        await settle();

        await wrapper.setProps({ suspended: true });
        b.api.close();
        await settle();
        expect(work.unmounted).not.toHaveBeenCalled();

        await wrapper.setProps({ suspended: false });
        await settle();
        expect(work.unmounted.mock.calls).toEqual([['b']]);

        await wrapper.setProps({ suspended: true });
        wrapper.unmount();
        wrapper = undefined;
        expect(work.unmounted.mock.calls).toEqual([['b'], ['a']]);

        work.watches.mockClear();
        state.value = 77;
        await settle();
        expect(work.watches).not.toHaveBeenCalled();
    });
});
