<script setup lang="ts">
import { ref, computed, nextTick, watch, onMounted } from 'vue';
import { useJournal } from './useJournal';
const props = defineProps<{ path: string }>();
const { t, link } = useJournal();
const labs = ref(false);
const holder = ref<HTMLElement>();
// VitePress only closes its drawer on a different page, not on a local fragment.
function visit(event: MouseEvent) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (holder.value?.closest('.VPSidebar.open')) {
    document.querySelector<HTMLElement>('.Layout > .VPBackdrop')?.click();
  }
}
const items = computed(() => [
  [
    '/guide/',
    t('样式对比', 'Compare styles'),
    'CSS',
    'M3 6h18v13H3zM12 2v20m-5-8 2-2-2-2m10 0-2 2 2 2',
  ],
  [
    '/guide/coverage',
    t('资源接管', 'Resource coverage'),
    'SW',
    'M4 13V5l8-3 8 3v8q-2 6-8 9-6-3-8-9Zm4-1 3 3 5-6',
  ],
  [
    '/guide/quick-start',
    t('生成安装命令', 'Install commands'),
    'CLI',
    'M3 5h18v14H3zM6 9l3 3-3 3m6 0h5',
  ],
  [
    '/guide/recovery-lab#events',
    t('故障回放', 'Replay a failure'),
    'LOG',
    'M2 6v6h6m-5 0a9 9 0 1 1 2 6m5-10 6 4-6 4z',
  ],
  [
    '/guide/configuration',
    t('重试预算', 'Retry budget'),
    'MS',
    'M3 20h18M6 16v-3h2v3m4 0V9h2v7m4 0V4h2v12',
  ],
  [
    '/guide/url-preview',
    t('地址拼接', 'Rewrite a URL'),
    'URL',
    'M7 8 4 11a5 5 0 0 0 7 7l2-2m4-1 3-3a5 5 0 0 0-7-7l-2 2M8 15l8-8',
  ],
  [
    '/design/architecture#ownership-lab',
    t('请求路径', 'Request paths'),
    'FLOW',
    'M5 6v8q0 4 4 4h7m-1-4 4 4-4 4M5 11h7q5 0 5-6m-3 2 3-4 4 3',
  ],
  [
    '/experience/evolution#css',
    t('原节点实验', 'Original node'),
    'DOM',
    'M3 4h18v16H3zM3 9h18M9 9v11',
  ],
  [
    '/reference/',
    t('事件实参', 'Event payloads'),
    'API',
    'M9 3H7q-2 0-2 3v3q0 3-3 3 3 0 3 3v3q0 3 2 3h2M15 3h2q2 0 2 3v3q0 3 3 3-3 0-3 3v3q0 3-2 3h-2',
  ],
]);
async function follow() {
  await nextTick();
  const rail = holder.value?.closest('.VPSidebar');
  const active = rail?.querySelector(labs.value ? '[aria-current="page"]' : '.is-active > .item');
  if (!rail || !active) return;
  const rect = active.getBoundingClientRect();
  if (rect.bottom > rail.clientHeight || rect.top < 132)
    rail.scrollTop += rect.top - rail.clientHeight * 0.48;
}
onMounted(follow);
watch([() => props.path, labs], follow, { flush: 'post' });
</script>
<template>
  <div class="rf-volume" ref="holder" :class="{ 'labs-open': labs }">
    <div class="selector">
      <button :aria-pressed="!labs" @click="labs = false">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M2 5q5-2 10 1q5-3 10-1v14q-5-2-10 1q-5-3-10-1zM12 6v14M5 9l4 .5m-4 3l4 .5" />
        </svg>
        {{ t('章节目录', 'Chapters') }}
      </button>
      <button :aria-pressed="labs" @click="labs = true">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12h4l3-9 5 18 3-9h5" /></svg>
        {{ t('互动实验', 'Labs') }}
      </button>
    </div>
    <div class="labs" v-if="labs">
      <a
        v-for="[path, title, code, icon] in items"
        :key="path"
        :href="link(path)"
        @click="visit"
        :aria-current="path.split('#')[0] === props.path ? 'page' : undefined"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="icon" /></svg>
        {{ title }} <small>{{ code }}</small>
      </a>
    </div>
  </div>
</template>
<style scoped>
.rf-volume {
  display: block;
  margin-bottom: 0;
}
.rf-volume:not(.labs-open) {
  position: sticky;
  z-index: 2;
  top: 0;
  margin-top: -14px;
  padding-top: 14px;
  background: var(--vp-c-bg);
}
.selector {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 0 0 16px;
}
.selector button,
.labs a {
  display: flex;
  align-items: center;
  gap: 7px;
  font-weight: 540;
  color: var(--vp-c-text-3);
  font-size: 14px;
  line-height: 20px;
}
.selector button[aria-pressed='true'] {
  font-weight: 670;
  color: var(--vp-c-text-1);
}
.selector button[aria-pressed='true'] svg,
.selector button:hover,
.labs a:is(:hover, [aria-current]) {
  color: var(--rf-accent);
}
.rf-volume svg {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.75;
  stroke-linejoin: round;
  stroke-linecap: round;
  flex: none;
  width: 18px;
  height: 18px;
  color: inherit;
}
.labs a {
  min-height: 53px;
  font-weight: 520;
  gap: 10px;
  color: var(--vp-c-text-1);
  border-top: 1px solid var(--rf-quiet);
  padding-block: 9px;
}
.labs small {
  font: 10px/1 var(--vp-font-family-mono);
  margin-left: auto;
  color: var(--vp-c-text-3);
}
.labs a[aria-current] small {
  color: var(--rf-accent);
}
.labs a[aria-current] svg {
  color: var(--rf-signal);
}
@media (prefers-reduced-motion: no-preference) {
  .labs {
    animation: rf-enter 0.33s var(--rf-ease) both;
  }
  .labs a svg {
    transition: transform 0.26s var(--rf-ease);
  }
  .labs a:hover svg {
    transform: translateY(-2px);
  }
}
</style>
