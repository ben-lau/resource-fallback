<script setup lang="ts">
import { computed } from 'vue';
import { useJournal } from './useJournal';
import Mark from '../tide/Mark.vue';

const { t, session } = useJournal();
const steps = computed(() => [
  [
    '0.0.4',
    'prefix',
    t('保留正确的路径', 'Keep the asset path'),
    '/app/assets/b.js',
    '/static/assets/b.js',
  ],
  [
    '0.1.0',
    'dependencies',
    t('等待模块的全部依赖', 'Wait for all dependencies'),
    'import()',
    'JS + CSS',
  ],
  [
    '0.3.0',
    'ownership',
    t('共享恢复决策', 'Share recovery decisions'),
    'Observer · Vite · Webpack',
    'RecoveryCoordinator',
  ],
  ['0.3.2', 'css', t('唤醒等待中的加载器', 'Wake the waiting loader'), 'HTTP 200', 'link · load'],
  [
    '0.3.3',
    'clients',
    t('同时服务新旧标签页', 'Serve two releases at once'),
    'client A · client B',
    'manifest A · manifest B',
  ],
  [
    '0.4.0',
    'deployment',
    t('在构建阶段发现风险', 'Catch risks during builds'),
    'PluginOptions',
    t('构建诊断', 'Build diagnostics'),
  ],
]);
const pick = computed(() => steps.value[session.milestone]);
</script>
<template>
  <section class="rf-experiment history" data-ui :aria-label="t('版本时间线', 'Release timeline')">
    <div class="releases">
      <button
        v-for="([version], i) in steps"
        :key="version"
        :aria-pressed="i === session.milestone"
        @click="session.milestone = i"
      >
        v{{ version }}
      </button>
    </div>
    <div class="details" aria-live="polite">
      <div class="rf-change" :key="pick[1]">
        <span>{{ pick[2] }}</span>
        <div class="diff">
          <b>{{ pick[3] }}</b
          ><Mark name="right" /><b>{{ pick[4] }}</b>
        </div>
      </div>
      <a :href="'#' + pick[1]">{{ t('读这次改动', 'Read this change') }} <Mark name="down" /></a>
    </div>
  </section>
</template>
<style scoped>
.releases {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  position: relative;
}
.releases button {
  position: relative;
  padding: 0 0 32px;
  color: var(--vp-c-text-2);
  font: 13px/1.5 var(--vp-font-family-mono);
}
.releases button:before {
  content: '';
  position: absolute;
  bottom: 14px;
  left: 0;
  right: 0;
  height: 1px;
  background: var(--vp-c-divider);
}
.releases button:after {
  content: '';
  position: absolute;
  bottom: 11px;
  left: calc(50% - 4px);
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--vp-c-text-3);
  transition: transform 0.22s;
}
.releases button[aria-pressed='true'],
.releases button:hover {
  color: var(--rf-accent);
  font-weight: 650;
}
.releases button[aria-pressed='true']:after,
.releases button:hover:after {
  transform: scale(1.35);
  background: var(--rf-signal);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--rf-signal) 14%, transparent);
}
.details {
  display: flex;
  align-items: center;
  gap: 10px 16px;
  justify-content: space-between;
  flex-wrap: wrap;
  padding: 20px 24px;
  background: var(--vp-c-bg-soft);
  border-radius: 12px;
  margin-top: 9px;
}
.details span {
  font-weight: 630;
  font-size: 17px;
}
.diff,
.details a {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 14px;
}
.diff {
  margin-top: 8px;
  font: 13px/1.6 var(--vp-font-family-mono);
}
.diff b {
  font-weight: 500;
}
.diff b:last-child {
  color: var(--rf-positive);
}
@container (width < 560px) {
  .releases {
    grid-template-columns: repeat(3, 1fr);
    row-gap: 10px;
  }
  .details {
    padding: 16px;
  }
}
</style>
