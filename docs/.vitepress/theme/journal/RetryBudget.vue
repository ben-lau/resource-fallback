<script setup lang="ts">
import { computed } from 'vue';
import { RETRY_DEFAULTS, backoff } from '../../../../packages/core/src/runtime/retry';
import { useJournal } from './useJournal';
const { t, session, link } = useJournal();
const budget = session.budget;
const sites = computed(() => [
  t('主 CDN', 'Primary'),
  t('备用 CDN', 'Backup'),
  t('源站', 'Origin'),
]);
const delays = computed(() =>
  Array.from({ length: budget.max }, (_, i) =>
    backoff(i + 1, { ...RETRY_DEFAULTS, baseDelay: budget.delay, max: budget.max, jitter: false }),
  ),
);
const total = computed(() => delays.value.reduce((sum, x) => sum + x, 0) * budget.target);
const count = computed(() => budget.target * (1 + budget.max) + Number(budget.target < 3));
</script>

<template>
  <section
    class="rf-experiment budget"
    data-ui
    :aria-label="t('重试预算模拟', 'Retry budget simulator')"
  >
    <div class="instruments">
      <strong>{{ t('第几个地址能成功？', 'Which host responds first?') }}</strong>
      <div class="rf-choice">
        <button
          v-for="(option, i) in [...sites, t('全失败', 'None')]"
          :key="option"
          :aria-pressed="budget.target === i"
          @click="budget.target = i"
        >
          {{ option }}
        </button>
      </div>
    </div>
    <div class="timing">
      <div class="result" aria-live="polite">
        <span
          >{{ t('共请求', 'Requests') }} <b>{{ count }}</b> {{ t('次', '') }}</span
        >
        <span
          >{{ t('累计退避', 'Backoff') }} <b>{{ total }}</b> ms</span
        >
      </div>
      <div
        class="hosts"
        :key="budget.max + '-' + budget.target + '-' + budget.delay"
        aria-hidden="true"
      >
        <div
          v-for="(host, i) in sites"
          :key="i"
          :class="{ idle: i > budget.target, success: i === budget.target }"
        >
          <div class="bars">
            <i v-if="i <= budget.target" :style="{ '--order': i * (budget.max + 1) }"></i>
            <template v-if="i < budget.target">
              <i
                v-for="(ms, j) in delays"
                :key="j"
                :style="{
                  '--order': i * (budget.max + 1) + j + 1,
                  '--height': 10 + (ms / RETRY_DEFAULTS.maxDelay) * 64 + 'px',
                }"
              />
            </template>
          </div>
          <span>{{ host }}</span>
          <small>{{
            i > budget.target
              ? '—'
              : i === budget.target
                ? t('第 1 次成功', 'First try')
                : t(
                    1 + budget.max + ' 次失败',
                    1 + budget.max + (budget.max ? ' failures' : ' failure'),
                  )
          }}</small>
        </div>
      </div>
      <div class="knobs">
        <label
          >retry.max <output>{{ budget.max }}</output
          ><input type="range" min="0" max="5" v-model.number="budget.max" aria-label="retry.max"
        /></label>
        <label
          >baseDelay <output>{{ budget.delay }} ms</output
          ><input
            type="range"
            min="100"
            max="1000"
            step="100"
            v-model.number="budget.delay"
            aria-label="baseDelay"
        /></label>
      </div>
    </div>
    <div class="note">
      {{ t('同一地址的退避间隔', 'Backoff per failed host') }}　<b>{{
        delays.length ? delays.join(' → ') + ' ms' : t('不重试', 'No retries')
      }}</b
      ><br />
      {{
        t(
          '模拟每个失败地址都耗尽重试，首个可用地址一次成功。关闭抖动，单次等待上限 3 秒，忽略网络耗时、超时与熔断。',
          'Each unavailable host exhausts its retries. The first available host succeeds immediately. Delays cap at 3 s with no jitter. Network time, timeouts and circuit breaking are excluded.',
        )
      }}
      <a :href="link('/guide/configuration#timeouts')"
        >{{ t('核对超时预算', 'Check timeouts') }} ↗</a
      >
    </div>
  </section>
</template>

<style scoped>
.timing {
  padding: 22px 26px;
  border-radius: 14px;
  background: linear-gradient(145deg, var(--vp-c-brand-soft), var(--vp-c-bg-soft));
  margin-bottom: 14px;
}
.result,
.knobs {
  display: flex;
  align-items: center;
  gap: 5cqi;
  flex-wrap: wrap;
}
.result span {
  font-size: 14px;
  color: var(--vp-c-text-2);
}
.result b {
  color: var(--vp-c-text-1);
  font: 650 clamp(24px, 4cqi, 36px)/1 var(--vp-font-family-base);
  letter-spacing: -0.045em;
  font-variant-numeric: tabular-nums;
  margin-inline: 4px;
}
.hosts {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
  margin-block: 14px 23px;
}
.hosts > div {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  color: var(--vp-c-text-1);
  font-weight: 600;
  font-size: 14px;
  line-height: 1.55;
}
.hosts .idle,
.hosts small {
  color: var(--vp-c-text-3);
}
.hosts small {
  font-size: 12px;
  font-weight: 420;
}
.hosts .success small {
  color: var(--rf-positive);
  font-weight: 560;
}
.bars {
  width: 100%;
  height: 82px;
  display: flex;
  align-items: end;
  gap: 4px;
  padding: 0 7px 3px;
  margin-bottom: 7px;
  background: repeating-linear-gradient(0deg, var(--rf-quiet) 0 1px, transparent 1px 20px);
}
.bars i {
  display: block;
  width: 15%;
  height: var(--height, 9px);
  background: var(--rf-accent);
  border-radius: 4px 4px 1px 1px;
  transform-origin: bottom;
}
.bars i:first-child {
  background: var(--rf-signal);
}
.success .bars i:first-child {
  background: var(--rf-positive);
}
.knobs label {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
  flex: 1;
  min-width: 130px;
  font: 13px/1.55 var(--vp-font-family-mono);
}
.knobs output {
  font-weight: 650;
  color: var(--rf-accent);
}
.knobs input {
  grid-column: span 2;
  cursor: ew-resize;
  width: 100%;
  height: 22px;
  accent-color: var(--rf-accent);
}
@media (prefers-reduced-motion: no-preference) {
  .bars i {
    animation: bar 0.34s var(--rf-ease) calc(var(--order) * 35ms) both;
  }
}
@keyframes bar {
  from {
    transform: scaleY(0.04);
  }
}
@container (width < 520px) {
  .timing {
    padding: 16px;
  }
  .result span,
  .hosts > div {
    font-size: 13px;
  }
  .bars {
    padding-inline: 2px;
    gap: 2px;
  }
  .hosts small {
    width: 100%;
  }
  .knobs {
    gap: 10px 20px;
  }
  .knobs label {
    min-width: 150px;
  }
}
</style>
