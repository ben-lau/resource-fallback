<script setup lang="ts">
import { inject, computed, toRef } from 'vue';
import { sessionKey, type TideSession } from './session';
import { useData, withBase } from 'vitepress';
import Mark from './Mark.vue';
const { lang } = useData();
const en = computed(() => lang.value.startsWith('en'));
const t = (zh: string, english: string) => (en.value ? english : zh);
const index = toRef(inject<TideSession>(sessionKey)!, 'ownership');
const routes = computed(() => [
  {
    file: 'lazy-b.css',
    steps: ['link · error', 'Observer', 'Coordinator', 'link · load'],
    text: t(
      '观察器接管已经失败的样式表，协调器安排后续请求。替换节点成功，还要通知原 link 上的加载器。',
      'The observer takes over a failed stylesheet. After the coordinator recovers it, the original link still needs a load event.',
    ),
    url: '/guide/recovery-lab',
  },
  {
    file: 'import()',
    steps: ['import()', 'Vite', 'Coordinator', 'Module'],
    text: t(
      'Vite 构建插件接入动态导入。匹配规则的模块沿候选地址恢复，最终把模块交给调用方。未匹配的导入沿用原生语义。',
      'The Vite plugin instruments dynamic imports. Matched modules can use candidate URLs and resolve the caller’s import. Unmatched imports stay native.',
    ),
    url: '/guide/vite',
  },
  {
    file: 'chunk.js',
    steps: ['Webpack', 'Chunk loader', 'Coordinator', 'Registration'],
    text: t(
      'Webpack 保留自己的分块注册流程。带有 data-webpack 标识的分块脚本由对应加载器接管，DOM 观察器跳过它。',
      'Webpack retains chunk registration. The chunk loader handles tagged scripts while the DOM observer skips scripts marked with data-webpack.',
    ),
    url: '/guide/webpack',
  },
  {
    file: 'cover.webp',
    steps: ['fetch', 'Service Worker', 'Manifest', 'Response'],
    text: t(
      '需选择启用 Hybrid SW，且页面已受控。只有清单中归 Worker 管理的资源才会进入这条路径，脚本与样式表仍在页面侧。',
      'Opt in to Hybrid SW and wait for a controlled page. Only worker-owned assets in the manifest take this path. Scripts and stylesheets stay on the page.',
    ),
    url: '/guide/service-worker',
  },
]);
const route = computed(() => routes.value[index.value]);
</script>
<template>
  <div class="ownership-lab" data-ui>
    <div class="routes">
      <button
        v-for="(item, i) in routes"
        :key="item.file"
        :aria-pressed="index === i"
        @click="index = i"
      >
        {{ item.file }}
      </button>
    </div>
    <div class="path" :key="route.file">
      <div v-for="(step, n) in route.steps" :key="step" :style="{ animationDelay: n * 105 + 'ms' }">
        <small>0{{ n + 1 }}</small
        >{{ step }}<Mark v-if="n < 3" name="right" />
      </div>
    </div>
    <p aria-live="polite">{{ route.text }}</p>
    <a :href="withBase((en ? '/en' : '') + route.url)"
      >{{ t('查看对应接入方式', 'Open the related guide') }} ↗</a
    >
  </div>
</template>
<style scoped>
.ownership-lab {
  padding: 20px 0 26px;
  border-bottom: 1px solid var(--vp-c-divider);
}
.routes,
.path {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.routes button {
  padding: 6px 11px;
  border-radius: 7px;
  background: var(--vp-c-bg-soft);
  font: 13px/1.6 var(--vp-font-family-mono);
}
.routes button[aria-pressed='true'] {
  background: var(--rf-accent);
  color: var(--rf-on-accent);
}
.path {
  margin: 20px 0;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
}
.path div {
  position: relative;
  font-size: 14px;
  border-top: 2px solid var(--rf-accent);
  padding: 8px 2px;
  font-weight: 600;
  animation: step 0.38s both;
}
.path small {
  display: block;
  color: var(--rf-accent);
  font-family: var(--vp-font-family-mono);
}
.path svg {
  position: absolute;
  right: 6px;
  top: 12px;
  color: var(--rf-accent);
}
.ownership-lab p {
  min-height: 5em;
  font-size: 15px;
}
.ownership-lab a {
  font-size: 14px;
}
@keyframes step {
  from {
    opacity: 0;
    transform: translateX(-6px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@media (max-width: 620px) {
  .path {
    grid-template-columns: repeat(2, 1fr);
  }
  .routes button {
    font-size: 12px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .path div {
    animation: none;
  }
}
</style>
