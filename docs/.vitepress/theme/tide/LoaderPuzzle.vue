<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useData, withBase } from 'vitepress';
import Mark from './Mark.vue';

const { lang } = useData();
const t = (zh: string, en: string) => (lang.value.startsWith('en') ? en : zh);
const state = ref<'waiting' | 'missed' | 'mounted'>('waiting');
let original: HTMLLinkElement, replacement: HTMLLinkElement;

onMounted(() => {
  // Both nodes remain detached. Only the original owns the loader's listener.
  original = document.createElement('link');
  replacement = document.createElement('link');
  original.addEventListener('load', () => (state.value = 'mounted'));
});

function notify(node: HTMLLinkElement) {
  if (state.value === 'mounted') return;
  node.dispatchEvent(new Event('load'));
  if (node !== original) state.value = 'missed';
}
</script>

<template>
  <div class="loader-puzzle" data-ui :data-state="state">
    <div class="spread" aria-hidden="true">
      <img
        v-for="n in [5, 14]"
        :key="n"
        :src="withBase('/tide/page-' + n + '.webp')"
        loading="lazy"
        alt=""
      />
    </div>
    <div class="prompt">
      <small>lazy-b.css <span>200 OK</span></small>
      <strong>{{ t('把 load 事件发给谁？', 'Which link needs the load event?') }}</strong>
      <div class="choices">
        <button :disabled="state === 'mounted'" @click="notify(replacement)">
          {{ t('替换节点', 'Replacement') }}
        </button>
        <button :disabled="state === 'mounted'" @click="notify(original)">
          {{ t('原节点', 'Original') }}
        </button>
        <button
          class="again"
          :aria-label="t('重置实验', 'Reset experiment')"
          @click="state = 'waiting'"
        >
          <Mark name="loop" />
        </button>
      </div>
      <div role="status">
        {{
          state === 'mounted'
            ? t(
                '原节点的监听器收到 load，等待结束。翻页完成。',
                'The original listener received load. The page turn completes.',
              )
            : state === 'missed'
              ? t(
                  '样式已经加载。这个节点上没有等待翻页的监听器。',
                  'The CSS has loaded, but the page turn is listening on another link.',
                )
              : t(
                  '模拟备用站返回样式。网页仍在等加载器的通知。',
                  'The backup has returned the CSS. The page is still waiting for the loader.',
                )
        }}
      </div>
    </div>
  </div>
</template>

<style scoped>
.loader-puzzle {
  display: grid;
  grid-template-columns: 38% 1fr;
  align-items: center;
  gap: 4%;
  padding: 24px 0;
  margin: 20px 0 28px;
  border-block: 1px solid var(--vp-c-divider);
}
.spread {
  display: grid;
  filter: drop-shadow(0 8px 8px #08153726);
}
.spread img {
  grid-area: 1/1;
  width: 100%;
  aspect-ratio: 3/2;
  object-fit: contain;
  transition:
    opacity 0.32s,
    transform 0.45s cubic-bezier(0.22, 1, 0.36, 1);
}
.spread img:last-child {
  opacity: 0;
  transform: translateX(7px) rotate(2deg);
}
[data-state='mounted'] img:first-child {
  opacity: 0;
  transform: translateX(-8px) rotate(-2deg);
}
[data-state='mounted'] img:last-child {
  opacity: 1;
  transform: none;
}
[data-state='missed'] img:first-child {
  animation: rf-stuck 0.39s ease;
}
@keyframes rf-stuck {
  35% {
    transform: translateX(-6px) rotate(-1deg);
  }
  70% {
    transform: translateX(2px);
  }
}
.prompt small {
  display: block;
  font: 13px/1.5 var(--vp-font-family-mono);
  color: var(--vp-c-text-2);
}
.prompt small span {
  color: var(--vp-c-green-1);
  margin-left: 10px;
}
.prompt strong {
  display: block;
  margin-top: 10px;
  font-size: clamp(19px, 2vw, 25px);
  font-weight: 700;
  letter-spacing: -0.03em;
  line-height: 1.3;
}
.choices {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
  margin: 16px 0 10px;
}
.choices button {
  padding: 6px 15px;
  border-radius: 24px;
  border: 1px solid var(--vp-c-divider);
  color: var(--vp-c-text-1);
  font-size: 14px;
  font-weight: 550;
}
.choices .again {
  padding: 10px;
  color: var(--vp-c-text-2);
}
.choices button:enabled:hover,
[data-state='mounted'] .choices button:nth-child(2) {
  background: var(--rf-accent);
  border-color: var(--rf-accent);
  color: var(--rf-on-accent);
}
[data-state='missed'] .choices button:first-child {
  border-color: var(--rf-failure);
  color: var(--rf-failure);
  background: color-mix(in srgb, var(--rf-failure) 9%, var(--vp-c-bg));
}
[role='status'] {
  color: var(--vp-c-text-2);
  min-height: 3.3em;
  line-height: 1.6;
  font-size: 14px;
}
@media (max-width: 639px) {
  .loader-puzzle {
    display: block;
    padding-block: 16px;
  }
  .spread {
    max-width: 250px;
    margin: 0 auto 12px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .spread img {
    transition: none;
    animation: none !important;
  }
}
</style>
