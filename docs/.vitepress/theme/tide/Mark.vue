<script setup lang="ts">
const paths = {
  play: 'M7 4v16l13-8Z',
  pause: 'M8 5v14M16 5v14',
  prev: 'M6 5v14m12-14v14L8 12Z',
  next: 'M18 5v14M6 5v14l10-7Z',
  right: 'M4 12h16m-7-7 7 7-7 7',
  up: 'M12 20V4m-7 7 7-7 7 7',
  down: 'M5 9l7 7 7-7',
  out: 'M5 19 19 5H6m13 0v13',
  diag: 'M5 5l14 14H6m13 0V6',
  loop: 'M4 5v6h6M4.5 10a8 8 0 1 1 2 7',
  check: 'm4 12 5 5L20 6',
  close: 'M5 5l14 14M5 19 19 5',
  drag: 'M5 8l-4 4 4 4M19 8l4 4-4 4M10 5v14M14 5v14',
  copy: 'M9 9h11v11H9zM15 6V4H4v11h2',
  compare: 'M12 2a10 10 0 1 1 0 20A10 10 0 0 1 12 2Zm0 0v20a10 10 0 0 1 0-20Z',
  shuffle:
    'M3 5h3c5 0 6 14 12 14h3m-3-3 3 3-3 3M3 19h3c1 0 2-1 3-3M14 8c1-2 2-3 4-3h3m-3-3 3 3-3 3',
};
defineProps<{ name: keyof typeof paths }>();
</script>
<template>
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    :fill="['play', 'prev', 'next', 'compare'].includes(name) ? 'currentColor' : 'none'"
    fill-rule="evenodd"
    stroke="currentColor"
    :stroke-width="name === 'pause' ? 3 : 1.85"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path :d="paths[name]" />
  </svg>
</template>
