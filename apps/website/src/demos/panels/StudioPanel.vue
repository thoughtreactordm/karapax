<script setup lang="ts">
import type { IDockPanelProps } from '@karapax/vue';

type View = 'arrange' | 'mixer' | 'browser' | 'inspector' | 'keys';

const props = defineProps<{ params: IDockPanelProps<{ view: View }> }>();
const view = props.params.params.view;

// [start, length] in sixteenths of the visible range.
const tracks = [
    { name: 'Drums', hue: 'a', clips: [[0, 4], [4, 4], [8, 4], [12, 4]] },
    { name: 'Bass', hue: 'b', clips: [[0, 8], [8, 6]] },
    { name: 'Rhodes', hue: 'c', clips: [[2, 5], [9, 7]] },
    { name: 'Lead vox', hue: 'd', clips: [[4, 3], [8, 3], [12, 3]] },
    { name: 'Strings', hue: 'b', clips: [[8, 8]] },
];

const channels = [
    { name: 'Drums', level: 78, pan: -4 },
    { name: 'Bass', level: 64, pan: 0 },
    { name: 'Rhodes', level: 52, pan: 18 },
    { name: 'Vox', level: 70, pan: 0 },
    { name: 'Strings', level: 40, pan: -22 },
    { name: 'Master', level: 74, pan: 0 },
];

const samples = ['Kick 808 long', 'Kick tight', 'Snare brush', 'Hat closed 03', 'Hat open 01', 'Clap room', 'Shaker loop 92', 'Rim dry', 'Tom floor'];
const notes = [[0, 5, 3], [3, 3, 2], [5, 6, 2], [7, 2, 4], [11, 4, 2], [13, 6, 3]];
</script>

<template>
    <!-- Arrangement -->
    <div
        v-if="view === 'arrange'"
        class="st-arrange"
    >
        <div class="st-ruler">
            <span
                v-for="bar in 4"
                :key="bar"
            >{{ bar + 16 }}</span>
        </div>
        <div
            v-for="track in tracks"
            :key="track.name"
            class="st-track"
        >
            <p>{{ track.name }}</p>
            <div class="st-lane">
                <span
                    v-for="([start, length], index) in track.clips"
                    :key="index"
                    class="st-clip"
                    :data-hue="track.hue"
                    :style="{ left: `${(start! / 16) * 100}%`, width: `calc(${(length! / 16) * 100}% - 2px)` }"
                />
            </div>
        </div>
        <span
            class="st-playhead"
            aria-hidden="true"
        />
    </div>

    <!-- Mixer -->
    <div
        v-else-if="view === 'mixer'"
        class="st-mixer"
    >
        <div
            v-for="channel in channels"
            :key="channel.name"
            class="st-channel"
        >
            <div class="st-fader">
                <span
                    class="st-meter"
                    :style="{ height: `${channel.level}%` }"
                />
                <span
                    class="st-cap"
                    :style="{ bottom: `calc(${channel.level}% - 4px)` }"
                />
            </div>
            <p>{{ channel.name }}</p>
        </div>
    </div>

    <!-- Browser -->
    <ul
        v-else-if="view === 'browser'"
        class="st-browser"
    >
        <li
            v-for="sample in samples"
            :key="sample"
        >
            {{ sample }}
        </li>
    </ul>

    <!-- Piano roll -->
    <div
        v-else-if="view === 'keys'"
        class="st-roll"
    >
        <span
            v-for="([start, row, length], index) in notes"
            :key="index"
            class="st-note"
            :style="{ left: `${(start! / 16) * 100}%`, top: `${row! * 11 + 6}%`, width: `${(length! / 16) * 100}%` }"
        />
    </div>

    <!-- Inspector -->
    <dl
        v-else
        class="st-inspector"
    >
        <div><dt>Clip</dt><dd>Rhodes, bar 19</dd></div>
        <div><dt>Length</dt><dd>1 bar 3 beats</dd></div>
        <div><dt>Gain</dt><dd>-3.5 dB</dd></div>
        <div><dt>Transpose</dt><dd>+2 st</dd></div>
        <div><dt>Fade in</dt><dd>12 ms</dd></div>
        <div><dt>Warp</dt><dd>Complex</dd></div>
    </dl>
</template>
