<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch, computed, nextTick } from 'vue';
import { useData } from 'vitepress';
import Mark from './tide/Mark.vue';

const props = defineProps<{ graph: string; id: string }>();
const { lang, isDark } = useData();
const t = (zh: string, en: string) => (lang.value.startsWith('en') ? en : zh);
const source = computed(() => decodeURIComponent(props.graph));
const svg = ref(''),
  failed = ref(false),
  zoom = ref(false);
const width = ref(0);
const viewport = ref<HTMLElement>();
let revision = 0;

async function draw() {
  const token = ++revision;
  failed.value = false;
  try {
    // Only article pages using Mermaid need its parser and layout engine.
    const { default: mermaid } = await import('mermaid');
    if (token !== revision) return;
    const dark = isDark.value;
    const ink = dark ? '#f2f5ff' : '#151d39';
    const paper = dark ? '#171d28' : '#fff';
    const tint = dark ? '#202d53' : '#e9eeff';
    const accent = dark ? '#92abff' : '#294ded';
    mermaid.initialize({
      startOnLoad: false,
      theme: 'base',
      themeVariables: {
        darkMode: dark,
        background: paper,
        fontFamily: 'Inter, Microsoft YaHei, sans-serif',
        primaryColor: tint,
        primaryBorderColor: accent,
        primaryTextColor: ink,
        lineColor: dark ? '#99adcb' : '#607094',
        textColor: ink,
        edgeLabelBackground: paper,
        clusterBkg: dark ? '#181f2c' : '#f4f6fb',
        clusterBorder: dark ? '#40516f' : '#b9c6e1',
        titleColor: ink,
        nodeTextColor: ink,
      },
    });
    const result = await mermaid.render(props.id + '-' + token, source.value);
    if (token !== revision) return;
    svg.value = result.svg;
    await nextTick();
    width.value = viewport.value?.querySelector('svg')?.viewBox.baseVal.width || 1100;
  } catch {
    if (token === revision) failed.value = true;
  }
}
onMounted(draw);
watch([isDark, source], draw);
watch(
  zoom,
  (open) => {
    const el = viewport.value;
    if (!el) return;
    el.scrollLeft = open ? (el.scrollWidth - el.clientWidth) / 2 : 0;
    el.scrollTop = 0;
  },
  { flush: 'post' },
);
onBeforeUnmount(() => {
  revision++;
});
</script>
<template>
  <figure class="rf-diagram" data-ui>
    <div class="controls">
      <span>{{ t('流程图', 'Flowchart') }}</span>
      <button v-if="svg && !failed" :aria-pressed="zoom" @click="zoom = !zoom">
        {{ zoom ? t('适应宽度', 'Fit to width') : t('放大查看', 'Zoom in') }}
        <Mark :name="zoom ? 'loop' : 'out'" />
      </button>
    </div>
    <pre v-if="failed" tabindex="0">{{ source }}</pre>
    <div
      v-else-if="svg"
      ref="viewport"
      class="viewport"
      :tabindex="zoom ? 0 : undefined"
      :class="{ zoom }"
    >
      <div :style="zoom ? { width: Math.max(940, width) + 'px' } : {}" v-html="svg"></div>
    </div>
    <div v-else class="pending" role="status">{{ t('正在绘制流程图…', 'Drawing diagram…') }}</div>
  </figure>
</template>
<style scoped>
.rf-diagram {
  margin: 24px 0;
  padding: 0 18px 18px;
  background: var(--rf-figure);
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
}
.controls,
.controls button {
  display: flex;
  gap: 8px;
  align-items: center;
  font-size: 13px;
  font-weight: 550;
}
.controls {
  justify-content: space-between;
  color: var(--vp-c-text-2);
  min-height: 52px;
  margin-bottom: 16px;
  border-bottom: 1px solid var(--vp-c-divider);
}
.controls button {
  color: var(--rf-accent);
  padding: 8px 0;
}
.viewport.zoom,
.rf-diagram pre {
  overflow: auto;
  max-height: 75vh;
}
.viewport :deep(svg) {
  display: block;
  margin: auto;
  height: auto;
}
.viewport.zoom > div {
  min-width: 140%;
}
.viewport.zoom :deep(svg) {
  max-width: none !important;
  width: 100%;
}
.pending {
  padding: 52px 0;
  font-size: 14px;
  text-align: center;
  color: var(--vp-c-text-2);
}
@media (max-width: 640px) {
  .rf-diagram {
    padding-inline: 10px;
  }
}
</style>
