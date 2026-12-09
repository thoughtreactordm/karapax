import { inject, type InjectionKey, type Ref } from 'vue';
import type { DockSpacing } from '@karapax/core';

/** The theme in use: flush or spaced cards, flipped live from the top bar. */
export const SPACING: InjectionKey<Readonly<Ref<DockSpacing>>> = Symbol('spacing');

export function useSpacing(): Readonly<Ref<DockSpacing>> {
    const spacing = inject(SPACING);
    if (!spacing) {
        throw new Error('playground: useSpacing() outside the shell');
    }
    return spacing;
}
