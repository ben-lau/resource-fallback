<script setup lang="ts">
import { inject, computed, nextTick, ref, watch, toRef, onBeforeUnmount } from 'vue';
import { sessionKey, type TideSession } from './session';
import { withBase } from 'vitepress';
import Mark from './Mark.vue';
import { clamp, pad, prefixes, type Frame } from './recovery';
import { describe, siteNames } from './copy';
const props = defineProps<{
  frames: Frame[];
  en: boolean;
  playing: boolean;
  compare: boolean;
  cursor: number;
  row: number;
  wait: number;
}>();
const emit = defineEmits<{
  play: [];
  seek: [value: number];
  scrub: [value: number | null];
  compare: [value: boolean];
  reset: [];
}>();
const t = (zh: string, en: string) => (props.en ? en : zh);
const names = computed(() => siteNames(props.en));
const current = computed(() => Math.floor(props.cursor));
const f = computed(() => props.frames[current.value]);
const shots = computed(() =>
  props.frames.map((item) => ({ ...item, ...describe(item, props.en, props.compare) })),
);
const shot = computed(() => shots.value[current.value]);
const total = computed(() => shots.value.length);
// Show the same leaf and curl as the book. Close-ups keep adjacent retries distinct.
function still({ kind, attempt }: Frame) {
  switch (kind) {
    case 'script':
      return 'above.jpg';
    case 'retry':
      return 'page-' + (attempt === 1 ? 3 : 4) + '.webp';
    case 'fallback':
      return 'page-5.webp';
    case 'ready':
      return 'page-9.webp';
    case 'success':
      return 'below.jpg';
    case 'end':
    case 'failed':
      return 'page-0.webp';
    default:
      return 'page-2.webp';
  }
}
const note = computed(() =>
  f.value.kind === 'retry' && f.value.site === 0
    ? t(
        '浏览器 ' + pad(props.row + 1) + ' 等待 ' + props.wait + ' ms 后重试主 CDN。',
        'Browser ' +
          pad(props.row + 1) +
          ' waited ' +
          props.wait +
          ' ms before retrying the primary CDN.',
      )
    : shot.value.note,
);
const links = computed(() =>
  names.value.map((name, i) => ({
    name,
    index: props.frames.findIndex(
      (a) => a.site === i && (i ? a.kind === 'fallback' : a.kind === 'miss' || total.value === 2),
    ),
  })),
);
const spans = computed(() => {
  const out = [];
  let i = 0;
  while (i < total.value) {
    const { kind: k, site } = props.frames[i];
    let j = i + 1,
      text = '',
      style = 'fail';
    if (k === 'script') {
      j = 2;
      if (total.value === 2) {
        style = 'ok';
        text = t('首次加载成功', 'First request succeeded');
      } else text = names.value[0];
    } else if (k === 'retry') {
      while (props.frames[j]?.kind === 'retry') j++;
      style = 'retry';
      text = t('同址重试', 'Retry') + (j > i + 1 ? ' × ' + (j - i) : '');
    } else if (k === 'fallback') {
      style = 'fallback';
      text = names.value[site];
    } else {
      const ok = props.frames.at(-1)?.kind === 'success';
      j = total.value;
      style = ok ? 'ok' : 'fail';
      text = ok ? t('新样式已加载', 'CSS loaded') : t('恢复失败', 'Failed');
    }
    out.push({ start: i, end: j, text, style });
    i = j;
  }
  return out;
});
const details = toRef(inject<TideSession>(sessionKey)!, 'details'),
  rail = ref<HTMLElement>(),
  tape = ref<HTMLElement>(),
  desk = ref<HTMLElement>();
let dragging = false;
let edgeScroll = 0,
  startX = 0,
  pointerX = 0;
function seek(value: number) {
  emit('seek', clamp(value, 0, total.value - 1) + 0.015);
}
function move(e: PointerEvent) {
  if (!dragging) return;
  pointerX = e.clientX;
  scrubToPointer();
  if (!edgeScroll && Math.abs(pointerX - startX) > 4) pan();
}
function scrubToPointer() {
  const rect = tape.value!.getBoundingClientRect();
  const value = clamp(
    ((pointerX - rect.left) / rect.width) * total.value,
    0.01,
    total.value - 0.01,
  );
  emit('seek', value);
  emit('scrub', value - Math.floor(value));
}
// Continue dragging past the visible frames on a narrow screen.
function pan() {
  edgeScroll = 0;
  const el = rail.value;
  if (!dragging || !el || el.scrollWidth <= el.clientWidth) return;
  const { left, right } = el.getBoundingClientRect();
  const velocity = Math.min(0, pointerX - left - 38) + Math.max(0, pointerX - right + 38);
  const before = el.scrollLeft;
  el.scrollLeft += clamp(velocity / 3, -14, 14);
  if (before === el.scrollLeft) return;
  scrubToPointer();
  edgeScroll = requestAnimationFrame(pan);
}
function begin(e: PointerEvent) {
  if (e.button || !e.isPrimary || props.compare) return;
  dragging = true;
  startX = e.clientX;
  tape.value!.setPointerCapture(e.pointerId);
  move(e);
}
function stop() {
  if (!dragging) return;
  dragging = false;
  cancelAnimationFrame(edgeScroll);
  edgeScroll = 0;
  emit('scrub', null);
}
onBeforeUnmount(() => cancelAnimationFrame(edgeScroll));
function hold(e: PointerEvent) {
  if (e.button) return;
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  emit('compare', true);
}
function key(e: KeyboardEvent) {
  const keys = {
    ArrowLeft: current.value - 1,
    ArrowRight: current.value + 1,
    Home: 0,
    End: total.value - 1,
  };
  if (Object.hasOwn(keys, e.key)) {
    e.preventDefault();
    seek(keys[e.key as keyof typeof keys]);
  }
}
watch([current, total], async () => {
  await nextTick();
  const el = rail.value!;
  if (!el || dragging || el.scrollWidth <= el.clientWidth) return;
  const pos = (tape.value!.offsetWidth / total.value) * current.value;
  if (pos - el.scrollLeft < 8 || pos - el.scrollLeft > el.clientWidth - 140)
    el.scrollLeft = Math.max(0, pos - el.clientWidth * 0.24);
});
function explain(scroll = false) {
  details.value = scroll || !details.value;
  if (details.value) {
    if (props.playing) emit('play');
    nextTick(() => desk.value?.scrollIntoView({ block: 'nearest' }));
  }
}
defineExpose({ explain });
</script>
<template>
  <div id="desk" ref="desk">
    <div class="wide">
      <div class="transport">
        <div class="actions">
          <button
            :aria-label="t('上一帧', 'Previous frame')"
            :disabled="current === 0"
            @click="seek(current - 1)"
          >
            <Mark name="prev" />
          </button>
          <button
            id="play"
            :aria-label="playing ? t('暂停', 'Pause') : t('播放', 'Play')"
            @click="emit('play')"
          >
            <Mark :name="playing ? 'pause' : current === total - 1 ? 'loop' : 'play'" />
          </button>
          <button
            :aria-label="t('下一帧', 'Next frame')"
            :disabled="current === total - 1"
            @click="seek(current + 1)"
          >
            <Mark name="next" />
          </button>
        </div>
        <div class="counter">
          <b>{{ pad(current + 1) }}</b> / {{ pad(total) }}
        </div>
        <div class="readout" aria-live="polite">
          <strong>{{ shot.headline }}</strong
          ><span>{{ note }}</span>
        </div>
        <button id="explain" class="under" :aria-expanded="details" @click="explain()">
          {{ details ? t('收起原理', 'Close details') : t('这一帧的原理', 'Explain frame')
          }}<Mark name="down" />
        </button>
      </div>
      <div class="railport" ref="rail">
        <div
          id="timeline"
          ref="tape"
          role="slider"
          tabindex="0"
          :aria-label="t('故障分镜，按方向键逐帧查看', 'Failure timeline. Use the arrow keys.')"
          aria-valuemin="1"
          :aria-valuemax="total"
          :aria-valuenow="current + 1"
          :aria-valuetext="shot.headline + ' ' + note"
          :style="{ '--steps': total }"
          :class="{ long: total >= 9, landed: !compare && cursor >= total - 0.02 }"
          @keydown="key"
          @pointerdown="begin"
          @pointermove="move"
          @pointerup="stop"
          @lostpointercapture="stop"
          @pointercancel="stop"
        >
          <div id="shots">
            <div
              v-for="(item, n) in shots"
              :key="n"
              :class="['shot', { here: n === current }]"
              :data-kind="item.kind"
              :data-attempt="item.attempt"
            >
              <span
                class="still"
                aria-hidden="true"
                :style="{ backgroundImage: 'url(' + withBase('/tide/' + still(item)) + ')' }"
              ></span>
              <b>{{ item.title }}<Mark :name="item.icon" /></b><small>{{ item.code }}</small>
            </div>
          </div>
          <div class="ruler"></div>
          <div class="strands">
            <div class="strand">
              <span class="script" style="grid-column: 1/-1"
                ><b>{{ t('脚本', 'Script') }}</b
                >lazy-b.js {{ t('已就绪', 'ready') }}</span
              >
            </div>
            <div class="strand">
              <span
                v-for="item in spans"
                :key="item.start"
                :class="[item.style, { hot: current >= item.start && current < item.end }]"
                :style="{ gridColumn: 'span ' + (item.end - item.start) }"
                ><b v-if="!item.start">{{ t('样式', 'Style') }}</b
                >{{ item.text }}</span
              >
            </div>
            <div class="strand">
              <span class="pending" :style="{ gridColumn: 'span ' + (total - 1) }"
                ><b>{{ t('路由', 'Route') }}</b
                >{{ t('等原 link 的结果', 'Waiting for link') }}</span
              ><span
                :class="[
                  frames.at(-1)?.kind === 'success' ? 'ok' : 'fail',
                  { hot: current === total - 1 },
                ]"
                >{{
                  frames.at(-1)?.kind === 'success'
                    ? t('模块挂载', 'Mounted')
                    : t('交给业务', 'Rejected')
                }}</span
              >
            </div>
          </div>
          <div
            class="needle"
            :style="{ left: clamp((cursor / total) * 100, 0.16, 99.84) + '%' }"
          ></div>
        </div>
      </div>
      <div class="legend">
        <span
          ><Mark name="drag" />{{ t('拖动播放头，逐帧查看', 'Drag to scrub')
          }}<small>{{ t('模拟网络 · 按事件排序', 'Simulated network · event order') }}</small></span
        >
        <button
          id="compare"
          class="reset"
          :aria-pressed="compare"
          @pointerdown.prevent="hold"
          @pointerup="emit('compare', false)"
          @pointercancel="emit('compare', false)"
          @lostpointercapture="emit('compare', false)"
          @contextmenu.prevent
          @keydown.space.prevent="emit('compare', true)"
          @keydown.enter.prevent="emit('compare', true)"
          @keyup.space="emit('compare', false)"
          @keyup.enter="emit('compare', false)"
          @blur="emit('compare', false)"
        >
          <Mark name="compare" />{{
            compare
              ? t('松开恢复对照', 'Release to return')
              : t('按住看未接入时', 'Hold to compare')
          }}<kbd>C</kbd>
        </button>
        <button
          id="defaultMode"
          class="reset"
          :aria-label="t('还原默认场景', 'Reset scenario')"
          @click="emit('reset')"
        >
          <Mark name="loop" /><span>{{ t('还原默认场景', 'Reset scenario') }}</span>
        </button>
      </div>
      <section v-if="details && !compare" id="cutaway">
        <div>
          <div class="prefix">
            <strong>{{ t('地址前缀', 'URL prefix') }}</strong
            ><span>{{ t('点选已访问的站点', 'Jump to a host') }}</span>
            <div>
              <button
                v-for="(item, i) in links"
                :key="i"
                :disabled="item.index < 0"
                :aria-pressed="i === f.site"
                @click="seek(item.index)"
              >
                {{ item.name }}
              </button>
            </div>
            <code
              ><b :key="f.site">{{ prefixes[f.site] }}</b
              >assets/lazy-b.{{ f.kind === 'script' ? 'js' : 'css' }}</code
            >
          </div>
          <div class="trace">
            <span v-for="(entry, n) in shots.slice(0, current + 1)" :key="n"
              ><b>{{ entry.code }}</b
              >{{
                entry.kind === 'script'
                  ? 'assets/lazy-b.js'
                  : ['success', 'failed'].includes(entry.kind)
                    ? 'link → Webpack'
                    : prefixes[entry.site] + 'assets/lazy-b.css'
              }}</span
            >
          </div>
        </div>
        <div>
          <h3>{{ shot.headline }}</h3>
          <p>{{ shot.detail }}</p>
          <p>
            {{
              t(
                '故障由本地模拟，可用地址加载站内 CSS 文件。观察器和协调器来自本仓库。分镜按事件顺序回放，播放速度与网络耗时无关。',
                'Failures are simulated locally. Working candidates load a same-origin stylesheet through the library’s own observer and coordinator. Playback preserves event order, not network timing.',
              )
            }}
          </p>
          <a :href="withBase((en ? '/en' : '') + '/guide/recovery-lab')"
            >{{ t('复现这次故障', 'Reproduce the failure') }} ↗</a
          >
          <a :href="withBase((en ? '/en' : '') + '/design/architecture')"
            >{{ t('加载器原理', 'Loader design') }} ↗</a
          >
        </div>
      </section>
    </div>
  </div>
</template>
