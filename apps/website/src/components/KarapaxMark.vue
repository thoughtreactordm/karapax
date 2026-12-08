<script setup lang="ts">
// A rounded shell split into three panes: the "carapace" over a layout.
const gradientId = `kp-mark-${Math.random().toString(36).slice(2, 8)}`;
</script>

<template>
    <svg
        viewBox="0 0 32 32"
        fill="none"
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
        <rect
            x="2"
            y="2"
            width="28"
            height="28"
            rx="8"
            :fill="`url(#${gradientId})`"
        />
        <path
            d="M13 2v28M13 17.5h17"
            stroke="#1a1325"
            stroke-opacity="0.85"
            stroke-width="2.25"
        />
        <rect
            x="2.75"
            y="2.75"
            width="26.5"
            height="26.5"
            rx="7.25"
            stroke="#fff"
            stroke-opacity="0.22"
            stroke-width="1.5"
        />
    </svg>
</template>
