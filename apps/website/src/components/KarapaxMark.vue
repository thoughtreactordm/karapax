<script setup lang="ts">
// A layout seen from above: the sashes spell a "K" (stem, junction bar, arm
// and leg, each a separate rounded sash) and the panels fill the spaces.
const gradientId = `kp-mark-${Math.random().toString(36).slice(2, 8)}`;
</script>

<template>
    <svg
        viewBox="0 0 32 32"
        aria-hidden="true"
    >
        <defs>
            <linearGradient
                :id="gradientId"
                x1="0"
                y1="0"
                x2="32"
                y2="32"
                gradientUnits="userSpaceOnUse"
            >
                <stop
                    offset="0"
                    stop-color="#c084fc"
                />
                <stop
                    offset="0.58"
                    stop-color="#8b5cf6"
                />
                <stop
                    offset="1"
                    stop-color="#5b21b6"
                />
            </linearGradient>
        </defs>
        <g
            fill="#8b5cf6"
            fill-opacity="0.3"
        >
            <rect
                x="7"
                y="4"
                width="10"
                height="9"
                rx="1.5"
            />
            <rect
                x="24"
                y="4"
                width="4"
                height="9"
                rx="1.5"
            />
            <rect
                x="7"
                y="20"
                width="18"
                height="8"
                rx="1.5"
            />
        </g>
        <path
            d="M3.5 3.5V28.5M8 16.5H28.5M20.5 3.5V12M28.5 21V28.5"
            fill="none"
            :stroke="`url(#${gradientId})`"
            stroke-width="3"
            stroke-linecap="round"
        />
    </svg>
</template>
