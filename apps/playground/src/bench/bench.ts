import {
    inject,
    shallowRef,
    triggerRef,
    type InjectionKey,
    type ShallowRef,
} from 'vue';
import type { DockApi, DockGroupPanel, IDockPanel } from '@karapax/core';

type Subscription = { dispose(): void };

/**
 * What the bench tools (event log, layout inspector, attribute readout)
 * look at: the dock the current scenario registered, plus reactive views of
 * its state so scenario toolbars can follow the active panel.
 */
export interface Bench {
    /** The scenario's dock, once it is ready. */
    readonly api: ShallowRef<DockApi | undefined>;
    /** The element the dock is mounted in (for DOM readouts). */
    readonly element: ShallowRef<HTMLElement | undefined>;
    readonly activePanel: ShallowRef<IDockPanel | undefined>;
    readonly activeGroup: ShallowRef<DockGroupPanel | undefined>;
    /** Bumped on every committed layout mutation; read it to recompute. */
    readonly revision: ShallowRef<number>;
    attach(api: DockApi, element: HTMLElement): void;
    detach(api: DockApi): void;
}

export const BENCH: InjectionKey<Bench> = Symbol('bench');

export function createBench(): Bench {
    const api = shallowRef<DockApi>();
    const element = shallowRef<HTMLElement>();
    const activePanel = shallowRef<IDockPanel>();
    const activeGroup = shallowRef<DockGroupPanel>();
    const revision = shallowRef(0);
    let subs: Subscription[] = [];

    const sync = () => {
        activePanel.value = api.value?.activePanel;
        activeGroup.value = api.value?.activeGroup;
        revision.value++;
        triggerRef(activePanel);
        triggerRef(activeGroup);
    };

    return {
        api,
        element,
        activePanel,
        activeGroup,
        revision,
        attach(next, el) {
            subs.forEach((s) => s.dispose());
            api.value = next;
            element.value = el;
            subs = [
                next.onDidActivePanelChange(sync),
                next.onDidActiveGroupChange(sync),
                next.onDidMutateLayout(sync),
                next.onDidLayoutChange(sync),
                // Pinning is a layout mutation, but tab-group collapse is not.
                next.onDidTabGroupCollapsedChange(sync),
            ];
            sync();
        },
        detach(previous) {
            if (api.value !== previous) {
                return;
            }
            subs.forEach((s) => s.dispose());
            subs = [];
            api.value = undefined;
            element.value = undefined;
            sync();
        },
    };
}

export function useBench(): Bench {
    const bench = inject(BENCH);
    if (!bench) {
        throw new Error('playground: useBench() outside the shell');
    }
    return bench;
}
