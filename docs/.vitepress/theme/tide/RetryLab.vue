<script setup lang="ts">
import { inject, computed, ref, toRef, onBeforeUnmount, watch } from 'vue';
import { sessionKey, type TideSession } from './session';
import { withBase } from 'vitepress';
import Mark from './Mark.vue';
import { timings, clamp, busiestWindow, pad, type Settings } from './recovery';
const props = defineProps<{ settings: Settings; en: boolean; row: number; reduced: boolean }>();
const emit = defineEmits<{
  update: [settings: Partial<Settings>];
  select: [row: number];
  inspect: [attempt: number];
}>();
const t = (zh: string, en: string) => (props.en ? en : zh);
const active = toRef(inject<TideSession>(sessionKey)!, 'active'),
  hover = ref(-1),
  plot = ref<HTMLElement>(),
  sweep = ref(false);
const reference = computed(() => timings(props.settings, 0, false));
const rows = computed(() => Array.from({ length: 32 }, (_, n) => timings(props.settings, n)));
const sample = computed(() => rows.value[props.row]);
const range = computed(() => reference.value.at(-1)! * 1.28);
const peak = computed(() => busiestWindow(rows.value));
// A 50 ms interval can be wider than the empty space after the final retry.
const peakStart = computed(() => Math.min(peak.value.from, Math.floor(range.value) - 50));
const hits = computed(
  () =>
    rows.value.filter((r) => r.some((n) => n > 0 && n >= hover.value && n < hover.value + 50))
      .length,
);
const ticks = computed(() => {
  const step = [50, 100, 200, 250, 500, 1000, 2000].find((v) => v > range.value / 12) ?? 2000;
  return Array.from({ length: Math.floor(range.value / step) + 1 }, (_, n) => n * step);
});
const left = (d: number) => (d / range.value) * 100 + '%';
watch(
  () => props.settings.max,
  (n) => (active.value = Math.min(n, active.value)),
);
function choose(e: PointerEvent) {
  const box = plot.value!.getBoundingClientRect();
  const time = clamp((e.clientX - box.left) / box.width) * range.value;
  hover.value = clamp(Math.round(time) - 25, 0, Math.floor(range.value) - 50);
  if (e.buttons !== 1 && e.type !== 'pointerdown') return;
  const y = clamp(Math.round(((e.clientY - box.top) * 31) / box.height), 0, 31);
  emit('select', y);
  let i = 1;
  for (let k = 2; k <= props.settings.max; k++)
    if (Math.abs(rows.value[y][k] - time) < Math.abs(rows.value[y][i] - time)) i = k;
  active.value = i;
}
function key(e: KeyboardEvent) {
  if (e.key === 'Enter') return emit('inspect', active.value);
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
  e.preventDefault();
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
    active.value = clamp(active.value + (e.key === 'ArrowLeft' ? -1 : 1), 1, props.settings.max);
  else
    emit(
      'select',
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? 31
          : clamp(props.row + (e.key === 'ArrowUp' ? -1 : 1), 0, 31),
    );
}
let timer: number,
  animation: Animation[] = [];
function replay() {
  clearTimeout(timer);
  if (props.reduced) {
    hover.value = peakStart.value;
    plot.value?.focus({ preventScroll: true });
    return;
  }
  sweep.value = false;
  timer = window.setTimeout(() => {
    sweep.value = true;
    timer = window.setTimeout(() => (sweep.value = false), 2350);
  }, 30);
}
function fly(el: HTMLElement, attempt: number) {
  active.value = clamp(attempt, 1, props.settings.max);
  if (props.reduced || !plot.value) return;
  const origin = el.getBoundingClientRect();
  const dest = plot.value.getBoundingClientRect();
  const parent = plot.value!;
  animation.forEach((a) => a.cancel());
  animation = rows.value.map((row, n) => {
    const angle = (n * Math.PI) / 16;
    const startX = origin.left + origin.width * (0.5 + Math.cos(angle) * 0.32) - dest.left;
    const startY = origin.top + origin.height * (0.5 + Math.sin(angle) * 0.35) - dest.top;
    const endX = (dest.width * row[active.value]) / range.value;
    const endY = (dest.height * n) / 31;
    const dot = document.createElement('i');
    dot.className = 'rf-flight';
    parent.append(dot);
    const pos = (x: number, y: number) => 'translate(' + x + 'px,' + y + 'px)';
    const a = dot.animate(
      [
        { transform: pos(startX, startY), opacity: 0 },
        { opacity: 1, offset: 0.12 },
        {
          transform: pos((startX + endX) / 2 + Math.cos(angle) * 75, (startY + endY) / 2 - 80),
          offset: 0.48,
          opacity: 1,
        },
        { transform: pos(endX, endY), opacity: 0.25 },
      ],
      { duration: 870, delay: n * 4, easing: 'cubic-bezier(.38,0,.24,1)' },
    );
    a.onfinish = a.oncancel = () => dot.remove();
    return a;
  });
}
onBeforeUnmount(() => {
  clearTimeout(timer);
  animation.forEach((a) => a.cancel());
});
defineExpose({ fly });
</script>
<template>
  <section id="pulse" :aria-label="t('重试实验', 'Retry lab')">
    <div class="wide">
      <div class="label-line">
        <span><i class="record"></i>{{ t('实验', 'LAB') }} 02 &nbsp;/&nbsp; RETRY</span
        ><span>{{ t('32 个浏览器 · 同时失败', '32 browsers · one outage') }}</span>
      </div>
      <div class="pulse-head">
        <div>
          <h2>
            {{ t('同时失败，', 'Fail together. ')
            }}<span>{{ t('错开重试。', 'Retry apart.') }}</span>
          </h2>
          <p>
            {{
              t(
                '32 位读者同时翻页，每行是一个浏览器。关掉抖动，看重试如何重叠。',
                '32 readers turn the page at once. Each row is a browser. Turn jitter off to see retries pile up.',
              )
            }}
          </p>
        </div>
        <button
          id="jitter"
          role="switch"
          :aria-label="t('随机抖动', 'Jitter')"
          :aria-checked="settings.jitter"
          @click="emit('update', { jitter: !settings.jitter })"
        >
          <span>{{ t('随机抖动', 'Jitter') }} <code v-if="!en">jitter</code></span
          ><i></i><b>{{ settings.jitter ? t('开', 'On') : t('关', 'Off') }}</b>
        </button>
      </div>
      <div class="graph" :class="{ sweeping: sweep, aligned: !settings.jitter }">
        <div class="graph-head">
          <b>{{ t('浏览器', 'Browser') }} {{ pad(row + 1) }}</b>
          <div class="row-times">
            <template v-for="(time, i) in sample.slice(1)" :key="i">
              <button :aria-pressed="active === i + 1" @click="active = i + 1">
                +{{ time - sample[i] }} ms
              </button> </template
            ><span>= {{ sample.at(-1) }} ms</span>
          </div>
          <button class="under" id="toFrame" @click="emit('inspect', active)">
            {{ t('看第 ' + active + ' 次重试', 'Inspect retry ' + active) }}<Mark name="up" />
          </button>
        </div>
        <div
          ref="plot"
          id="plot"
          role="slider"
          tabindex="0"
          aria-valuemin="1"
          aria-valuemax="32"
          :aria-valuenow="row + 1"
          :aria-label="
            t('浏览器编号，左右键切换重试轮次', 'Browser number. Left and right select retry.')
          "
          :aria-valuetext="row + 1 + ' / 32 · ' + sample[active] + ' ms'"
          @keydown="key"
          @pointerdown="choose"
          @pointermove="choose"
          @pointerleave="hover = -1"
          @blur="hover = -1"
        >
          <div
            v-for="(time, k) in reference"
            class="rf-axis"
            :key="k"
            :style="{ left: left(time) }"
          >
            <b
              ><span>{{ k ? t('重试 ', 'Retry ') : t('失败', 'Error') }}</span
              >{{ k || '' }}<small :data-time="time">{{ time }} ms</small></b
            >
          </div>
          <div
            v-if="hover < 0 && !sweep"
            class="peak-window"
            aria-hidden="true"
            :style="{ left: left(peakStart), width: left(50) }"
          ></div>
          <span v-for="tick in ticks" :key="tick" class="rf-tick" :style="{ left: left(tick) }">{{
            tick
          }}</span>
          <div
            v-for="(points, n) in rows"
            :key="n"
            class="rf-row"
            :class="{ selected: n === row }"
            :style="{ top: (n / 31) * 100 + '%' }"
          >
            <small v-if="n === row || (Math.abs(n - row) > 1 && (n % 4 === 0 || n === 31))">{{
              pad(n + 1)
            }}</small>
            <i
              v-for="(time, k) in points"
              :key="k"
              class="rf-dot"
              :class="{ highlight: n === row && active === k }"
              :style="{ left: left(time), '--arrival': (time / range) * 2300 + 'ms' }"
              :data-step="k"
            ></i>
          </div>
          <div v-if="hover >= 0" class="probe" :style="{ left: left(hover), width: left(50) }">
            <span
              :style="{
                transform: 'translateX(-' + clamp((hover / range) * 135 - 17, 0, 100) + '%)',
              }"
              >{{ hover }}–{{ hover + 50 }} ms · {{ hits }} {{ t('次', 'retries') }}</span
            >
          </div>
          <div v-if="sweep" class="scan"></div>
        </div>
        <div class="graph-foot">
          <span>
            <b class="peak-time">{{ peakStart }}–{{ peakStart + 50 }} ms</b>
            {{
              t(
                '第 ' + settings.max + ' 轮最密集的 50 ms 内，',
                'Peak 50 ms in round ' + settings.max + ' · ',
              )
            }}<strong>{{ peak.count }} / 32</strong>
            {{ t('个浏览器发起重试。', 'browsers retry.') }}</span
          ><span>{{
            t('模拟退避等待，忽略网络耗时', 'Backoff only · excludes network time')
          }}</span>
        </div>
      </div>
      <div id="adjust">
        <button class="gold" @click="replay">
          <Mark :name="reduced ? 'up' : 'play'" />{{
            reduced ? t('查看峰值', 'Inspect peak') : t('重播节拍', 'Replay')
          }}
        </button>
        <button
          class="text-link"
          :disabled="!settings.jitter"
          @click="emit('update', { seed: settings.seed + 1 })"
        >
          <Mark name="shuffle" />{{ t('重新抽样', 'Resample') }}
        </button>
        <label
          >{{ t('初始等待', 'Base delay')
          }}<input
            type="range"
            min="100"
            max="1000"
            step="50"
            :value="settings.baseDelay"
            @input="
              emit('update', { baseDelay: Number(($event.target as HTMLInputElement).value) })
            "
          /><output>{{ settings.baseDelay }} ms</output></label
        >
        <div id="counts">
          {{ t('同址重试', 'Retries') }}
          <button
            v-for="n in 3"
            :key="n"
            :aria-pressed="settings.max === n"
            @click="emit('update', { max: n })"
          >
            {{ n }}
          </button>
        </div>
        <a class="under" href="#setup"
          >{{ t('带着参数接入', 'Use these settings') }}<Mark name="diag"
        /></a>
      </div>
      <p class="theory">
        {{
          t(
            '每轮等待翻倍，先按 3,000 ms 封顶，再按设置独立浮动 ±25%。本次不含抖动的单轮等待为 ',
            'Each wait doubles up to 3,000 ms, then optional jitter adds ±25%. Baseline waits are ',
          )
        }}<code
          >{{
            reference
              .slice(1)
              .map((v, i) => v - reference[i])
              .join(' → ')
          }}
          ms</code
        >{{ t('。点选任意一行，回看它的重试分镜。', '. Pick a row to inspect its retries.') }}
        <a :href="withBase((en ? '/en' : '') + '/guide/configuration')"
          >{{ t('查看配置', 'Configuration') }} ↗</a
        >
      </p>
    </div>
  </section>
</template>
