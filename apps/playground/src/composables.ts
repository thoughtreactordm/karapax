import { ref } from 'vue';

/** Remount a scenario's dock from scratch: bind `key` to it, call `reset()`. */
export function useResettable() {
    const key = ref(0);
    return {
        key,
        reset: () => {
            key.value++;
        },
    };
}
