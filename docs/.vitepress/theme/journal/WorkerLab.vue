<script setup lang="ts">
import { computed } from 'vue';
import { withBase } from 'vitepress';
import { useJournal } from './useJournal';
import Mark from '../tide/Mark.vue';
const { t, link, session } = useJournal();
const assets = { image: 'cover.webp', font: 'tide.woff2', script: 'chunk.js' };
const script = computed(() => session.asset === 'script');
const covered = computed(() => script.value || (session.controlled && session.listed));
const note = computed(() => {
  if (script.value)
    return t(
      '这是带 data-webpack 标记的分块。页面中的 Webpack 加载器接手，两个 SW 条件都不参与。',
      'This chunk carries data-webpack. The Webpack loader on the page handles it independently of both SW conditions.',
    );
  if (!session.controlled)
    return t(
      '页面未受控，Worker 看不到这次请求。仅注册 Worker 不保证当前页面已经受控。',
      'The worker never sees this request. Registration alone does not put the current page under its control.',
    );
  if (!session.listed)
    return t(
      'Worker 收到了请求，但清单里没有这条受管地址。请求直接透传给网络。',
      'The worker sees the request but the manifest does not list the URL as managed. It passes through to the network.',
    );
  return t(
    'Worker 识别出清单中的地址，主站请求失败后可以尝试备用站。',
    'The worker recognizes the managed URL and can try the backup after the primary request fails.',
  );
});
</script>
<template>
  <section
    class="rf-experiment worker"
    data-ui
    :aria-label="t('资源接管实验', 'Resource ownership experiment')"
  >
    <div class="instruments">
      <strong>{{ t('谁能接住这次失败？', 'Who handles the failure?') }}</strong>
      <div class="rf-choice">
        <button
          v-for="(file, key) in assets"
          :key="key"
          :aria-pressed="session.asset === key"
          @click="session.asset = key"
        >
          {{ file }}
        </button>
      </div>
    </div>
    <div class="field">
      <div
        class="proof"
        :class="{
          missing: !covered && session.asset === 'image',
          plain: !covered && session.asset === 'font',
        }"
        aria-hidden="true"
      >
        <img :src="withBase('/tide/below.jpg')" alt="" loading="lazy" />
        <div class="type">Tide<span>.</span><small>OCEAN JOURNAL</small></div>
        <div v-if="script" class="load">chunk.js <Mark name="check" /></div>
        <div v-if="!covered && session.asset === 'image'" class="lost">cover.webp ×</div>
      </div>
      <div class="switches">
        <button
          v-for="key of ['controlled', 'listed'] as const"
          :key="key"
          role="switch"
          :disabled="script"
          :aria-checked="session[key]"
          @click="session[key] = !session[key]"
        >
          <span>{{
            key === 'controlled'
              ? t('页面已受 SW 控制', 'SW controls the page')
              : t('清单包含该资源', 'Listed in the manifest')
          }}</span
          ><i></i>
        </button>
        <div role="status" class="verdict" :class="{ skip: !covered }">
          <Mark :name="covered ? 'check' : 'close'" />
          {{ script ? 'Webpack' : covered ? 'Service Worker' : t('未接管', 'Pass through') }}
        </div>
      </div>
    </div>
    <div class="note">
      <b>{{
        t('模拟主站网络故障，备用站可用。', 'Simulated network outage with a working backup.')
      }}</b>
      {{ note }}
      <a :href="link(script ? '/guide/webpack' : '/guide/sw-operations')"
        >{{ script ? 'Webpack' : t('检查 SW 状态', 'Check SW status') }} ↗</a
      >
    </div>
  </section>
</template>
<style scoped>
.field {
  display: grid;
  grid-template-columns: 1.2fr 1fr;
  align-items: stretch;
  gap: 4.5%;
  margin-bottom: 15px;
}
.proof {
  min-height: 204px;
  position: relative;
  isolation: isolate;
  border-radius: 12px;
  background:
    repeating-linear-gradient(-45deg, transparent 0 7px, var(--rf-quiet) 7px 8px),
    var(--vp-c-bg-soft);
  overflow: hidden;
}
.proof img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition:
    opacity 0.35s,
    transform 0.6s var(--rf-ease);
}
.proof .type {
  position: absolute;
  bottom: 12%;
  left: 7%;
  font:
    700 clamp(60px, 9cqi, 88px)/1 'Times New Roman',
    serif;
  color: #fff;
  letter-spacing: -0.09em;
}
.type span {
  color: #ff562e;
}
.proof small {
  display: block;
  font:
    600 9px/1.5 Arial,
    sans-serif;
  letter-spacing: 0.2em;
  padding-left: 4px;
}
.proof .load,
.lost {
  position: absolute;
  display: flex;
  align-items: center;
  gap: 8px;
  top: 16px;
  right: 16px;
  padding: 5px 10px;
  border-radius: 6px;
  background: var(--vp-c-bg);
  font: 12px/1.5 var(--vp-font-family-mono);
}
.lost {
  color: var(--rf-failure);
}
.missing img {
  transform: translateY(100%);
  opacity: 0;
}
.missing .type {
  color: var(--vp-c-text-2);
}
.plain .type {
  font: 40px/1.5 monospace;
  letter-spacing: 0;
}
.switches {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 2px;
}
.switches button {
  display: flex;
  align-items: center;
  gap: 10px;
  justify-content: space-between;
  font-size: 14px;
  text-align: left;
  color: var(--vp-c-text-1);
  padding: 12px 0;
  border-bottom: 1px solid var(--vp-c-divider);
}
.switches button:disabled {
  opacity: 0.5;
  cursor: default;
}
.switches button i {
  width: 34px;
  height: 20px;
  background: var(--vp-c-text-3);
  display: block;
  flex-shrink: 0;
  border-radius: 15px;
  padding: 3px;
}
.switches button i::after {
  display: block;
  width: 14px;
  height: 14px;
  content: '';
  background: #fff;
  border-radius: 50%;
  transition: transform 0.25s var(--rf-ease);
}
.switches button[aria-checked='true'] i {
  background: var(--vp-c-brand-3);
}
.switches button[aria-checked='true'] i::after {
  transform: translateX(14px);
}
.verdict {
  display: flex;
  align-items: center;
  gap: 9px;
  color: var(--rf-positive);
  font-weight: 680;
  font-size: 18px;
  margin-top: 14px;
}
.skip {
  color: var(--rf-failure);
}
@container (width<600px) {
  .field {
    display: block;
  }
  .proof {
    min-height: 172px;
    margin-bottom: 7px;
  }
  .switches button {
    padding: 10px 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .proof img,
  .switches button i::after {
    transition: none;
  }
}
</style>
