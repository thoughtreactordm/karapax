import type { ComponentInternalInstance, EffectScope, VNode } from 'vue';

/**
 * Pause every component effect under `root` (the root included) and return
 * the function that resumes them.
 *
 * Each Vue component owns a detached `EffectScope`, so pausing a parent does
 * not pause its children: the rendered tree is walked and every scope found
 * is paused. While paused, a reactive change only marks an effect dirty;
 * resuming re-runs what changed. Watchers whose source ended up where it
 * started do not fire at all.
 *
 * Nothing under `root` can render while paused, so no new component mounts
 * there until resume. A scope stopped meanwhile (its component unmounted)
 * ignores the resume.
 */
export function pauseComponentTree(root: ComponentInternalInstance): () => void {
    const scopes: EffectScope[] = [];
    collectInstance(root, scopes);

    for (const scope of scopes) {
        scope.pause();
    }

    return () => {
        for (const scope of scopes) {
            scope.resume();
        }
    };
}

function collectInstance(
    instance: ComponentInternalInstance,
    out: EffectScope[]
): void {
    // `scope` is internal to Vue's typings; every instance has one.
    out.push((instance as unknown as { scope: EffectScope }).scope);
    collectVNode(instance.subTree, out);
}

function collectVNode(vnode: VNode | null | undefined, out: EffectScope[]): void {
    if (!vnode) {
        return;
    }

    if (vnode.component) {
        collectInstance(vnode.component, out);
        return;
    }

    if (vnode.suspense) {
        collectVNode(vnode.suspense.activeBranch, out);
        return;
    }

    // Elements, fragments and teleports keep their children in an array.
    if (Array.isArray(vnode.children)) {
        for (const child of vnode.children) {
            if (child && typeof child === 'object' && !Array.isArray(child)) {
                collectVNode(child as VNode, out);
            }
        }
    }
}
