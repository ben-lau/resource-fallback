<script setup lang="ts">
import { inject } from 'vue';
import { withBase } from 'vitepress';
defineProps<{ items: { href: string; label: string }[]; english: boolean }>();
// VitePress closes its menu on a route change, but these links also jump within a page.
const close = inject<() => void>('close-screen');
</script>

<template>
  <nav class="rf-phone-top" :aria-label="english ? 'Experiments and guides' : '实验与指南'">
    <a v-for="item in items" :key="item.href" :href="item.href" @click="close">{{ item.label }}</a>
    <a :href="withBase((english ? '/en' : '') + '/guide/quick-start')" @click="close">
      {{ english ? 'Quick start' : '快速接入' }} ↗
    </a>
  </nav>
</template>
