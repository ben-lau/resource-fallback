<script setup lang="ts">
import { inject, computed, toRef, ref, onBeforeUnmount } from 'vue';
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
const step = ref(0);
const reading = ref(false);
let timer: number;
const notes = computed(
  () =>
    [
      [
        t(
          '样式请求失败，原 link 上的加载器仍在等结果。',
          'The stylesheet failed. The loader is waiting on the original link.',
        ),
        t(
          '观察器捕获错误，识别出这是一份外部样式表。',
          'The observer catches the error and identifies an external stylesheet.',
        ),
        t(
          '协调器按规则选择下一个地址，替换节点加载样式。',
          'The coordinator picks the next URL and a replacement link loads the stylesheet.',
        ),
        t(
          '替换节点加载成功，原 link 收到补发的 load。',
          'The replacement loaded. The original link receives the forwarded load event.',
        ),
      ],
      [
        t(
          '应用发起一次动态导入，等待模块 Promise。',
          'The app calls import() and awaits a module promise.',
        ),
        t(
          '构建时改写的导入把请求交给 Vite 适配器。',
          'The rewritten import calls the Vite adapter.',
        ),
        t(
          '匹配前缀后，协调器为失败的导入选择候选地址。',
          'After a prefix match, the coordinator picks a fallback URL for the failed import.',
        ),
        t(
          '候选模块加载成功，应用收到模块命名空间。',
          'The fallback import resolves with the module namespace.',
        ),
      ],
      [
        t(
          'Webpack 运行时为异步分块创建加载任务。',
          'The Webpack runtime starts the async chunk request.',
        ),
        t(
          '分块脚本由 Webpack 加载器负责，Observer 跳过。',
          'The Webpack loader owns the chunk. The observer skips it.',
        ),
        t(
          '协调器决定同址重试还是切换候选。',
          'The coordinator chooses a retry or a different URL.',
        ),
        t(
          'Webpack 完成分块注册，应用的异步导入才能继续。',
          'Webpack registers the chunk so the import can continue.',
        ),
      ],
      [
        t('受控页面发出图片请求。', 'A controlled page requests the image.'),
        t('已启用的 Worker 收到 fetch 事件。', 'The active worker receives the fetch event.'),
        t(
          'Worker 在清单中找到这张图片，并按规则尝试恢复。',
          'The worker finds the image in the manifest and applies the recovery rule.',
        ),
        t(
          'Worker 把成功的响应交回浏览器，图片才得以显示。',
          'The worker returns the recovered response so the browser can display the image.',
        ),
      ],
    ][index.value],
);
function select(n: number) {
  clearInterval(timer);
  reading.value = false;
  step.value = n;
}
function run() {
  if (reading.value) {
    select(step.value);
    return;
  }
  select(0);
  reading.value = true;
  timer = window.setInterval(() => {
    step.value++;
    if (step.value === 3) select(3);
  }, 1700);
}
onBeforeUnmount(() => clearInterval(timer));
</script>
<template>
  <div class="ownership-lab rf-experiment" data-ui>
    <div class="instruments">
      <div class="routes rf-choice">
        <button
          v-for="(item, i) in routes"
          :key="item.file"
          :aria-pressed="index === i"
          @click="
            index = i;
            select(0);
          "
        >
          {{ item.file }}
        </button>
      </div>
      <button class="run" @click="run">
        <Mark :name="reading ? 'pause' : 'play'" />{{
          reading ? t('暂停', 'Pause') : t('播放路径', 'Play path')
        }}
      </button>
    </div>
    <div class="map">
      <div class="path" :key="route.file">
        <button
          v-for="(label, n) in route.steps"
          :key="label"
          :class="{ done: n < step }"
          :aria-pressed="n === step"
          @click="select(n)"
        >
          <i>0{{ n + 1 }}</i>
          <span>{{ label }}</span>
        </button>
      </div>
      <div class="explanation" aria-live="polite">
        <div class="rf-change" :key="route.file + step">{{ notes[step] }}</div>
      </div>
    </div>
    <div class="note">
      {{ route.text }}
      <a :href="withBase((en ? '/en' : '') + route.url)"
        >{{ t('查看接入方式', 'Integration guide') }} ↗</a
      >
    </div>
  </div>
</template>
<style scoped>
.run {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  color: var(--rf-accent);
  padding: 7px 0;
}
.map {
  padding: 26px 18px 15px;
  border-radius: 14px;
  margin-bottom: 16px;
  background:
    radial-gradient(var(--rf-quiet) 0.85px, transparent 1px) 0 0 / 13px 13px,
    var(--vp-c-bg-soft);
}
.path {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  row-gap: 16px;
}
.path button {
  display: grid;
  justify-items: center;
  align-content: start;
  gap: 8px;
  position: relative;
  isolation: isolate;
  font-weight: 620;
  font-size: clamp(13px, 1.75cqi, 16px);
}
.path i {
  display: grid;
  place-items: center;
  position: relative;
  z-index: 1;
  width: 40px;
  height: 40px;
  background: var(--vp-c-bg-elv);
  color: var(--vp-c-text-2);
  border: 1px solid var(--vp-c-divider);
  font: 14px var(--vp-font-family-mono);
  border-radius: 50%;
}
.path button[aria-pressed='true'] {
  color: var(--rf-accent);
}
.path button:hover i,
.path button.done i {
  border-color: var(--rf-accent);
  color: var(--rf-accent);
}
.path button[aria-pressed='true'] i {
  background: var(--rf-accent);
  border-color: var(--rf-accent);
  color: var(--rf-on-accent);
  box-shadow: 0 0 0 5px color-mix(in srgb, var(--rf-accent) 14%, transparent);
}
.path button:not(:last-child):before,
.path button:not(:last-child):after {
  content: '';
  position: absolute;
  top: 19px;
  left: 50%;
  width: 100%;
  height: 2px;
  background: repeating-linear-gradient(90deg, var(--vp-c-text-3) 0 3px, transparent 3px 6px);
  opacity: 0.45;
}
.path button:not(:last-child):after {
  background: var(--rf-accent);
  transform: scaleX(0);
  transform-origin: left;
  opacity: 1;
}
.path button.done:after {
  transform: scaleX(1);
}
.explanation {
  margin: 19px auto 0;
  text-align: center;
  line-height: 1.65;
  font-size: 15px;
  background: var(--rf-paper);
  border-radius: 8px;
  padding: 12px;
  border: 1px solid var(--rf-quiet);
}
@container (width < 540px) {
  .map {
    padding: 20px 12px 12px;
  }
  .path {
    grid-template-columns: repeat(2, 1fr);
  }
  .path button:nth-child(2):before,
  .path button:nth-child(2):after {
    display: none;
  }
  .routes.rf-choice button {
    padding: 6px 7px;
    font-size: 11px;
  }
  .instruments {
    gap: 5px;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .path button:after,
  .path i {
    transition:
      transform 0.45s var(--rf-ease),
      background-color 0.2s;
  }
}
</style>
