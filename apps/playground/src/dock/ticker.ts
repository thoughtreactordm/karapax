import { reactive, ref } from 'vue';

/**
 * A reactive counter that ticks while something holds it, and per-space
 * render counts written by TickPanel. A suspended dock pauses its panels'
 * effects, so their render counts stand still while the tick moves on.
 */
export const tick = ref(0);
export const renders = reactive(new Map<string, number>());

let holders = 0;
let timer: ReturnType<typeof setInterval> | undefined;

/** Start ticking (every `ms`); call the returned function to let go. */
export function holdTicker(ms = 200): () => void {
    if (holders++ === 0) {
        tick.value = 0;
        renders.clear();
        timer = setInterval(() => tick.value++, ms);
    }
    let held = true;
    return () => {
        if (!held) {
            return;
        }
        held = false;
        if (--holders === 0) {
            clearInterval(timer);
            timer = undefined;
        }
    };
}

export function countRender(space: string): void {
    renders.set(space, (renders.get(space) ?? 0) + 1);
}
