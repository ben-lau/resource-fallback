<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { withBase } from 'vitepress';
import { clamp, type Frame } from './recovery';
import { pressBook, printSpread } from './paper';
import { siteNames } from './copy';
import Mark from './Mark.vue';

const props = defineProps<{
  frame: Frame;
  en: boolean;
  max: number;
  reduced: boolean;
  playing: boolean;
  compare: boolean;
  scrub: number | null;
}>();
const emit = defineEmits<{ turn: []; pull: []; explain: [] }>();
const t = (zh: string, en: string) => (props.en ? en : zh);
const turn = ref<HTMLButtonElement>(),
  canvas = ref<HTMLCanvasElement>();
const real = ref(false),
  ambient = ref(true),
  held = ref(false),
  edge = ref(0);
const still = ref(2);
const img = (i: number) => withBase('/tide/page-' + i + '.webp');
const complete = computed(() => props.frame.kind === 'success');
const loaded = computed(() => complete.value || props.frame.kind === 'ready');
const tag = computed(() => {
  const { site: i, kind, attempt: a } = props.frame;
  const name = siteNames(props.en)[i];
  return {
    script: t('等待样式', 'Waiting for CSS'),
    miss: t('CSS 首次加载失败', 'First request failed'),
    retry: name + t(' · 重试 ', ' · Retry ') + a + ' / ' + props.max,
    fallback: i === 1 ? t('切换备用站', 'Try backup') : t('切换源站', 'Try origin'),
    ready: t('样式已加载', 'CSS loaded'),
    end: t('重试已用尽', 'Exhausted'),
    success: name + t(' 加载成功', ' loaded'),
    failed: t('翻页失败', 'Turn failed'),
  }[kind];
});
const hint = computed(() => {
  if (held.value && complete.value) return t('松手翻到下一页', 'Release to finish');
  if (props.frame.kind === 'failed') return t('再试一次', 'Try again');
  if (complete.value) return t('翻回上一页', 'Turn back');
  if (held.value)
    return loaded.value
      ? t('样式已到，等待通知', 'Waiting for load')
      : t('正在等样式…', 'Waiting for CSS…');
  if (props.playing) return t('暂停翻页', 'Pause');
  return t('向左拖动页角', 'Drag the corner left');
});
const pose = computed(
  () =>
    ({
      script: 0.265,
      miss: 0.401,
      retry: 0.411 + Math.min(4, props.frame.attempt) * 0.018,
      fallback: 0.47,
      ready: 0.532,
      end: 0.29,
      success: 1,
      failed: 0.006,
    })[props.frame.kind],
);
const marks = [
  0.005, 0.265, 0.401, 0.447, 0.49, 0.532, 0.587, 0.642, 0.697, 0.752, 0.807, 0.862, 0.917, 0.972,
  1,
];
let draw: ReturnType<typeof pressBook> = null;
let live = false,
  visible = true,
  raf = 0,
  last = 0,
  time = 0,
  beat = 0,
  from = 0.401,
  progress = 0.401,
  started = 0,
  duration = 0,
  ink = 0;
let x = 0,
  y = 0,
  lean = 0,
  dx = 0,
  dy = 0,
  bend = 0;
let gesture:
  | {
      id: number;
      x: number;
      y: number;
      start: number;
      pull: number;
      back: boolean;
      drag: boolean;
      amount: number;
    }
  | undefined;
let resize: ResizeObserver, intersection: IntersectionObserver;
let sheets: HTMLCanvasElement[] = [];
function paint(p: number) {
  if (draw) draw(p, ink, x, y, lean);
  else {
    const candidates = ink > 0.5 ? marks.slice(5) : marks.slice(0, 5);
    const nearest = candidates.reduce((a, b) => (Math.abs(p - a) < Math.abs(p - b) ? a : b));
    still.value = marks.indexOf(nearest);
  }
}
function schedule() {
  if (live && visible && !document.hidden && !raf) raf = requestAnimationFrame(tick);
}
function settle() {
  if (!live) return;
  from = progress;
  started = performance.now();
  duration =
    props.reduced || props.compare || !visible
      ? 0
      : complete.value
        ? clamp((1 - progress) * 1550, 210, 880)
        : progress > 0.8
          ? 640
          : 400;
  if (!duration) {
    progress = pose.value;
    ink = Number(loaded.value);
    paint(progress);
  }
  schedule();
}
function tick(now: number) {
  raf = 0;
  if (!live || !visible || document.hidden) return;
  const dt = clamp(now - last, 0, 96);
  const active =
    gesture?.drag ||
    Math.abs(progress - pose.value) > 0.0001 ||
    Math.abs(+loaded.value - ink) > 0.001 ||
    Math.abs(dx - x) + Math.abs(dy - y) + Math.abs(bend - lean) > 0.001 ||
    now < beat + 520;
  const idle =
    ambient.value &&
    !props.reduced &&
    !props.compare &&
    progress > 0.1 &&
    progress < 0.57 &&
    !gesture;
  if (!active && idle && dt < 65) {
    schedule();
    return;
  }
  last = now;
  const u = props.reduced ? 1 : 1 - Math.exp(-dt / 135);
  x += (dx - x) * u;
  y += (dy - y) * u;
  lean += (bend - lean) * u;
  const k = props.frame.kind;
  if (props.scrub !== null && complete.value && !props.reduced) {
    progress = 0.532 + 0.468 * clamp(props.scrub * 1.22);
    ink = 1;
  } else if (gesture?.drag && !props.compare) {
    let target = gesture.pull;
    if (!gesture.back) {
      const stop = k === 'ready' ? 0.56 : k === 'fallback' ? 0.497 : 0.465;
      target = complete.value
        ? clamp(target + 0.17, 0.67, 0.995)
        : k === 'failed' || k === 'end'
          ? pose.value
          : held.value
            ? clamp(target, 0.36, stop) + clamp(target - stop, 0, 0.4) * 0.065
            : clamp(target, 0.01, 0.49);
    }
    progress +=
      (target - progress) * (props.reduced ? 1 : 1 - Math.exp(-dt / (complete.value ? 167 : 48)));
  } else {
    const f = duration ? clamp((now - started) / duration) : 1;
    const ease = f * f * (3 - 2 * f);
    progress = from + (pose.value - from) * (complete.value ? 0.72 * ease + 0.28 * f : ease);
  }
  if (loaded.value || progress < 0.535)
    ink += (Number(loaded.value) - ink) * (props.reduced ? 1 : Math.min(1, dt / 87));
  time += dt;
  const lift = idle ? 0.014 * Math.sin(time / 620) + 0.005 * Math.sin(time / 242) : 0;
  const impulse =
    beat && !props.reduced ? 0.034 * Math.sin(Math.PI * clamp((now - beat) / 500)) : 0;
  paint(progress + lift + impulse);
  if ((active && props.scrub === null) || idle) schedule();
}
function measure() {
  const el = turn.value!,
    c = canvas.value!;
  const { width: w, height: h, left } = el.getBoundingClientRect();
  if (!w || !h) return;
  const scale = Math.min(Math.max(devicePixelRatio, 1.4), 2, 1750 / w);
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  edge.value = Math.max(
    -17,
    el.parentElement!.getBoundingClientRect().right -
      left -
      w / 2 -
      Math.min(w * 0.892, h * 1.135) * 0.519 -
      Math.min(52, w * 0.085),
  );
  paint(progress);
  schedule();
}
function setup() {
  if (!live || !sheets.length) return;
  try {
    draw = pressBook(canvas.value!, sheets);
  } catch {
    draw = null;
  }
  real.value = !!draw;
  if (!draw) sheets = [];
  measure();
}
function lost(event: Event) {
  event.preventDefault();
  real.value = false;
  draw = null;
  paint(progress);
}
function down(e: PointerEvent) {
  if (e.button || !e.isPrimary || props.compare) return;
  gesture = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    start: progress,
    back: complete.value,
    pull: progress,
    amount: 0,
    drag: false,
  };
  turn.value!.setPointerCapture(e.pointerId);
}
function move(e: PointerEvent) {
  const r = turn.value!.getBoundingClientRect();
  if (!props.reduced && ambient.value && e.pointerType !== 'touch') {
    dx = (2 * (e.clientX - r.left)) / r.width - 1;
    dy = (2 * (e.clientY - r.top)) / r.height - 1;
    schedule();
  }
  const g = gesture;
  if (!g || e.pointerId !== g.id) return;
  const shift = (g.x - e.clientX) / r.width,
    up = (g.y - e.clientY) / r.height;
  if (!g.drag && Math.abs(shift) < 0.01) return;
  g.drag = true;
  g.amount = g.back ? -shift : shift;
  bend = clamp(-up * 0.72, -0.13, 0.15);
  g.pull = g.back ? clamp(g.start + shift, 0.437, 1) : clamp(g.start + shift * 0.93 + up * 0.15);
  if (!g.back && !held.value && g.amount > 0.04) {
    held.value = true;
    emit('pull');
  }
  schedule();
}
function release(e: PointerEvent, cancel = false) {
  const g = gesture;
  if (!g || g.id !== e.pointerId) return;
  gesture = undefined;
  bend = 0;
  const flip = !cancel && !held.value && (!g.drag || g.amount >= 0.03);
  held.value = false;
  if (flip) emit('turn');
  settle();
}
function leave() {
  dx = dy = 0;
  schedule();
}
watch(
  () => props.frame,
  () => {
    beat = props.frame.kind === 'retry' ? performance.now() : 0;
    settle();
  },
);
watch(
  () => props.scrub,
  (part) => {
    if (part === null) settle();
    else schedule();
  },
);
watch(
  () => props.compare,
  () => {
    gesture = undefined;
    held.value = false;
    settle();
  },
);
watch(
  () => props.reduced,
  (value) => {
    ambient.value = !value;
    settle();
  },
);
watch(ambient, schedule);
onMounted(async () => {
  live = true;
  ambient.value = !props.reduced;
  resize = new ResizeObserver(measure);
  resize.observe(turn.value!);
  intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) schedule();
  });
  intersection.observe(turn.value!);
  document.addEventListener('visibilitychange', schedule);
  settle();
  try {
    sheets = await Promise.all(
      ['above', 'below'].map(async (name, i) => {
        const source = new Image();
        source.src = withBase('/tide/' + name + '.jpg');
        await source.decode();
        return printSpread(source, i, props.en);
      }),
    );
    setup();
  } catch {
    real.value = false;
  }
});
onBeforeUnmount(() => {
  live = false;
  resize.disconnect();
  intersection.disconnect();
  cancelAnimationFrame(raf);
  document.removeEventListener('visibilitychange', schedule);
  if (draw) canvas.value?.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
  draw = null;
  sheets = [];
});
</script>

<template>
  <div
    id="art"
    :class="{ submerged: complete, drifting: ambient && !reduced && !compare }"
    role="group"
    :aria-label="t('《潮汐》翻页实验', 'Tide photo journal')"
  >
    <div class="swell" aria-hidden="true">
      <svg viewBox="0 0 1000 500" fill="none" stroke="currentColor" preserveAspectRatio="none">
        <path
          v-for="n in 18"
          :key="n"
          :d="`M-20 ${245 + n * 11} C 170 ${420 + n * 6} 213 ${68 + n * 12} 459 ${249 + n * 8} S 823 ${367 - n * 13} 1030 ${128 + n * 10}`"
        />
        <path
          v-for="n in 7"
          :key="'wake' + n"
          :d="`M-20 ${391 - n * 13} C 180 ${140 + n * 19} 345 ${439 - n * 7} 615 ${310 - n * 14} S 902 ${327 - n * 8} 1030 ${260 - n * 18}`"
        />
      </svg>
    </div>
    <div id="folio" :data-kind="frame.kind" :data-held="held">
      <button
        id="pageTurn"
        ref="turn"
        :aria-label="
          complete
            ? t('翻回上一页', 'Turn back')
            : t('翻到下一页，查看水下的鲸', 'Turn the page to see the whales underwater')
        "
        @pointerdown="down"
        @pointermove="move"
        @pointerup="release($event)"
        @pointercancel="release($event, true)"
        @lostpointercapture="release($event, true)"
        @pointerleave="leave"
        @click="!$event.detail && emit('turn')"
      >
        <img
          v-show="!real"
          class="flatBook"
          :src="img(still)"
          fetchpriority="high"
          alt=""
          draggable="false"
        />
        <canvas
          ref="canvas"
          id="bookCanvas"
          aria-hidden="true"
          :style="{ opacity: real ? 1 : 0 }"
          @webglcontextlost="lost"
          @webglcontextrestored="setup"
        ></canvas>
      </button>
      <button
        id="inspect"
        :style="{ right: edge + 'px' }"
        :title="t('查看原理', 'Explain frame')"
        @click="emit('explain')"
      >
        <Mark
          :name="
            frame.kind === 'retry' || frame.kind === 'script'
              ? 'loop'
              : loaded
                ? 'check'
                : frame.kind === 'fallback'
                  ? 'right'
                  : 'close'
          "
        /><span :key="tag">{{ tag }}</span>
      </button>
      <div class="folioCaption">
        <button
          id="ambience"
          :aria-label="
            ambient
              ? t('暂停纸页微动', 'Pause page motion')
              : t('开启纸页微动', 'Enable page motion')
          "
          @click="ambient = !ambient"
        >
          <Mark :name="ambient ? 'pause' : 'play'" />
        </button>
        <span id="pageState">TIDE &nbsp; {{ complete ? '03 — 04' : '01 — 02' }}</span>
        <button id="leafHint" @click="emit('turn')">
          <Mark :name="complete ? 'loop' : playing ? 'pause' : 'drag'" />{{ hint }}
        </button>
      </div>
    </div>
  </div>
</template>
