<script setup lang="ts">
import type {
    DockApi} from '@karapax/core';
import {
    type DockOptions,
    PROPERTY_KEYS_DOCK,
    type DockFrameworkOptions,
    type DockIDisposable,
    createDock,
} from '@karapax/core';
import {
    ref,
    onMounted,
    watch,
    onBeforeUnmount,
    markRaw,
    getCurrentInstance,
} from 'vue';
import {
    VueGroupDragGhostRenderer,
    VueHeaderActionsRenderer,
    VueTabGroupChipRenderer,
    VueRenderer,
    VueRendererRegistry,
    findComponent,
    resolveComponent,
} from '../utils';
import DockPortals from '../DockPortals.vue';
import type { IDockVueProps, VueEvents } from './types';

const DEFAULT_VUE_TAB = 'props.defaultTabComponent';

function extractCoreOptions(props: IDockVueProps): DockOptions {
    const coreOptions = (
        PROPERTY_KEYS_DOCK as (keyof DockOptions)[]
    ).reduce((obj, key) => {
        (obj as any)[key] = props[key];
        return obj;
    }, {} as Partial<DockOptions>);

    return coreOptions as DockOptions;
}

/**
 * The template renders multiple root nodes (the host element plus
 * `<DockPortals>`), so Vue cannot automatically forward fallthrough
 * attributes such as `style` and `class`. Disable automatic inheritance and
 * bind `$attrs` explicitly onto the host element below so consumer-supplied
 * attributes continue to reach the root dock container.
 */
defineOptions({ inheritAttrs: false });

const emit = defineEmits<VueEvents>();

const props = defineProps<IDockVueProps>();

const el = ref<HTMLElement | null>(null);
const instance = ref<DockApi | null>(null);
const eventDisposables: DockIDisposable[] = [];

PROPERTY_KEYS_DOCK.forEach((coreOptionKey) => {
    watch(
        () => props[coreOptionKey],
        (newValue, oldValue) => {
            if (instance.value) {
                instance.value.updateOptions({ [coreOptionKey]: newValue });
            }
        }
    );
});

const inst = getCurrentInstance()!;

/**
 * Components are mounted into dock's DOM via `<Teleport>` (rendered by
 * `<DockPortals>` below) rather than detached `render()` roots, keeping
 * panels in the Vue component tree. See {@link VueRendererRegistry}.
 */
const registry = new VueRendererRegistry();

watch(
    () => props.tabGroupChipComponent,
    (newValue) => {
        if (instance.value) {
            instance.value.updateOptions({
                createTabGroupChipComponent: newValue
                    ? () => {
                          const component = resolveComponent(newValue, inst);
                          return new VueTabGroupChipRenderer(
                              component!,
                              inst,
                              registry
                          );
                      }
                    : undefined,
            });
        }
    }
);

watch(
    () => props.groupDragGhostComponent,
    (newValue) => {
        if (instance.value) {
            instance.value.updateOptions({
                createGroupDragGhostComponent: newValue
                    ? () => {
                          const component = resolveComponent(newValue, inst);
                          return new VueGroupDragGhostRenderer(
                              component!,
                              inst,
                              registry
                          );
                      }
                    : undefined,
            });
        }
    }
);

watch(
    () => props.defaultTabComponent,
    (newValue) => {
        if (instance.value) {
            const coreDefault =
                typeof newValue === 'string'
                    ? newValue
                    : newValue
                      ? DEFAULT_VUE_TAB
                      : undefined;
            instance.value.updateOptions({
                defaultTabComponent: coreDefault,
                createTabComponent(options) {
                    let component =
                        options.name === DEFAULT_VUE_TAB
                            ? null
                            : findComponent(
                                  inst,
                                  options.name,
                                  props.tabComponents
                              );

                    if (!component && newValue) {
                        component = resolveComponent(newValue, inst) ?? null;
                    }

                    if (component) {
                        return new VueRenderer(component, inst, registry);
                    }
                    return undefined;
                },
            });
        }
    }
);

watch(
    () => props.rightHeaderActionsComponent,
    (newValue) => {
        if (instance.value) {
            instance.value.updateOptions({
                createRightHeaderActionComponent: newValue
                    ? (group) => {
                          const component = resolveComponent(newValue, inst);
                          return new VueHeaderActionsRenderer(
                              component!,
                              inst,
                              group,
                              registry
                          );
                      }
                    : undefined,
            });
        }
    }
);

watch(
    () => props.leftHeaderActionsComponent,
    (newValue) => {
        if (instance.value) {
            instance.value.updateOptions({
                createLeftHeaderActionComponent: newValue
                    ? (group) => {
                          const component = resolveComponent(newValue, inst);
                          return new VueHeaderActionsRenderer(
                              component!,
                              inst,
                              group,
                              registry
                          );
                      }
                    : undefined,
            });
        }
    }
);

watch(
    () => props.prefixHeaderActionsComponent,
    (newValue) => {
        if (instance.value) {
            instance.value.updateOptions({
                createPrefixHeaderActionComponent: newValue
                    ? (group) => {
                          const component = resolveComponent(newValue, inst);
                          return new VueHeaderActionsRenderer(
                              component!,
                              inst,
                              group,
                              registry
                          );
                      }
                    : undefined,
            });
        }
    }
);

onMounted(() => {
    if (!el.value) {
        throw new Error('karapax: element is not mounted');
    }

    if (!inst) {
        throw new Error('karapax: getCurrentInstance() returned null');
    }

    const frameworkOptions: DockFrameworkOptions = {
        createComponent(options) {
            const component = findComponent(
                inst,
                options.name,
                props.components
            );
            return new VueRenderer(component!, inst, registry);
        },
        createTabComponent(options) {
            let component =
                options.name === DEFAULT_VUE_TAB
                    ? null
                    : findComponent(inst, options.name, props.tabComponents);

            if (!component && props.defaultTabComponent) {
                component =
                    resolveComponent(props.defaultTabComponent, inst) ?? null;
            }

            if (component) {
                return new VueRenderer(component, inst, registry);
            }
            return undefined;
        },
        createLeftHeaderActionComponent: props.leftHeaderActionsComponent
            ? (group) => {
                  const component = resolveComponent(
                      props.leftHeaderActionsComponent,
                      inst
                  );
                  return new VueHeaderActionsRenderer(
                      component!,
                      inst,
                      group,
                      registry
                  );
              }
            : undefined,
        createPrefixHeaderActionComponent: props.prefixHeaderActionsComponent
            ? (group) => {
                  const component = resolveComponent(
                      props.prefixHeaderActionsComponent,
                      inst
                  );
                  return new VueHeaderActionsRenderer(
                      component!,
                      inst,
                      group,
                      registry
                  );
              }
            : undefined,
        createRightHeaderActionComponent: props.rightHeaderActionsComponent
            ? (group) => {
                  const component = resolveComponent(
                      props.rightHeaderActionsComponent,
                      inst
                  );
                  return new VueHeaderActionsRenderer(
                      component!,
                      inst,
                      group,
                      registry
                  );
              }
            : undefined,
    };

    const coreOptions = extractCoreOptions(props);

    if (typeof props.defaultTabComponent === 'string') {
        frameworkOptions.defaultTabComponent = props.defaultTabComponent;
    } else if (props.defaultTabComponent) {
        frameworkOptions.defaultTabComponent = DEFAULT_VUE_TAB;
    }

    if (props.tabGroupChipComponent) {
        const chipValue = props.tabGroupChipComponent;
        coreOptions.createTabGroupChipComponent = () => {
            const component = resolveComponent(chipValue, inst);
            return new VueTabGroupChipRenderer(component!, inst, registry);
        };
    }

    if (props.groupDragGhostComponent) {
        const ghostValue = props.groupDragGhostComponent;
        coreOptions.createGroupDragGhostComponent = () => {
            const component = resolveComponent(ghostValue, inst);
            return new VueGroupDragGhostRenderer(component!, inst, registry);
        };
    }

    const api = createDock(el.value, {
        ...coreOptions,
        ...frameworkOptions,
    });

    const { clientWidth, clientHeight } = el.value;
    api.layout(clientWidth, clientHeight);

    /**
     * !!! THIS IS VERY IMPORTANT
     *
     * Since we store a reference to `DockComponent` within the Vue.js world Vue.js will 'deeply Proxyify' the object
     * since this is how Vue.js does its reactivity magic.
     *
     * We do not want Vue.js to touch the `DockComponent` reference since it does not need to be reactive in accordance
     * to the Vue.js reactivity model and since `DockComponent` is written in plain TypeScript allowing Vue.js
     * to proxify the reference will cause all kinds of unexpected issues
     *
     * @see https://vuejs.org/guide/extras/reactivity-in-depth.html
     * @see https://vuejs.org/api/reactivity-advanced.html#markraw
     */
    instance.value = markRaw(api);

    eventDisposables.push(
        api.onDidDrop((event) => emit('didDrop', event)),
        api.onWillDrop((event) => emit('willDrop', event))
    );

    emit('ready', { api });
});

onBeforeUnmount(() => {
    eventDisposables.forEach((d) => d.dispose());
    eventDisposables.length = 0;
    if (instance.value) {
        instance.value.dispose();
    }
});
</script>

<template>
    <div
        ref="el"
        v-bind="$attrs"
    />
    <DockPortals :entries="registry.entries" />
</template>
