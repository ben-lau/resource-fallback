<script setup lang="ts">
import { inject, computed, onMounted, onBeforeUnmount, ref, toRefs, watch, nextTick } from 'vue';
import { useData, withBase } from 'vitepress';
import TideBook from './tide/TideBook.vue';
import FilmStrip from './tide/FilmStrip.vue';
import RetryLab from './tide/RetryLab.vue';
import StartGuide from './tide/StartGuide.vue';
import Mark from './tide/Mark.vue';
import { siteNames } from './tide/copy';
import { sessionKey, type TideSession } from './tide/session';
import {
  record,
  frame,
  noRecovery,
  timings,
  clamp,
  type Frame,
  type Settings,
} from './tide/recovery';
import './tide/studio.css';
import './tide/lab.css';

const { lang, theme } = useData();
const en = computed(() => lang.value.startsWith('en'));
const t = (zh: string, eng: string) => (en.value ? eng : zh);
const session = inject<TideSession>(sessionKey)!;
const { settings } = session;
const { sites, row } = toRefs(session);
const reduced = ref(false),
  playing = ref(false),
  compare = ref(false);
const ready = ref(false),
  error = ref(false),
  position = ref(1.015),
  scrub = ref<number | null>(null);
const reel = ref<HTMLElement>(),
  lab = ref<InstanceType<typeof RetryLab>>(),
  film = ref<InstanceType<typeof FilmStrip>>();
// A stable first paint before hydration. All playable sequences come from record().
const sequence = ref<Frame[]>([
  frame('script'),
  frame('miss'),
  frame('retry', 0, 1),
  frame('retry', 0, 2),
  frame('fallback', 1),
  frame('ready', 1, 4),
  frame('success', 1, 4),
]);
const raw = computed(() => noRecovery(sites.value[0]));
const frames = computed(() => (compare.value ? raw.value : sequence.value));
const cursor = computed(() => (compare.value ? raw.value.length - 0.985 : position.value));
const index = computed(() => Math.floor(cursor.value));
const current = computed(() => frames.value[index.value]);
const kind = computed(() => current.value.kind);
const end = computed(() => index.value === frames.value.length - 1);
const names = computed(() => siteNames(en.value));
const waits = computed(() => timings(settings, row.value));
const delay = computed(() =>
  kind.value === 'retry'
    ? waits.value[current.value.attempt] - waits.value[current.value.attempt - 1]
    : 0,
);
const heading = computed(() => {
  const ok = kind.value === 'success',
    failed = kind.value === 'failed';
  if (compare.value)
    return [
      t('未接入时，', 'Without it,'),
      sites.value[0] ? t('主站直接加载', 'it loads') : t('翻不过这一页', 'you’re stuck'),
      '.',
    ];
  if (sites.value[0])
    return [t('主 CDN 在线，', 'CDN online,'), t('直接翻到下页', 'one request'), '.'];
  if (sites.value[1])
    return [
      t('主 CDN 失联，', 'CDN down.'),
      ok ? t('照样能翻页', 'Page turned') : t('还能翻页吗', 'Turn the page'),
      ok ? '.' : '?',
    ];
  if (sites.value[2])
    return [
      t('双 CDN 失联，', 'CDNs down.'),
      ok ? t('源站接力成功', 'Via origin') : t('还能翻页吗', 'Turn the page'),
      ok ? '.' : '?',
    ];
  return [
    t('全部站点失联，', 'All offline.'),
    failed ? t('停在这一页', 'Still here') : t('这页怎么办', 'What now'),
    failed ? '.' : '?',
  ];
});
const subline = computed(() => {
  if (compare.value)
    return sites.value[0]
      ? t('主站可用，第一次请求就成功了。', 'The first request succeeded.')
      : t(
          '请求只发了 1 次。出错后，读者停在原页。',
          'One failed request leaves the reader on the first spread.',
        );
  switch (kind.value) {
    case 'script':
      return t(
        '翻页脚本已就绪，正在等下一页的样式。',
        'The script is ready. Waiting for the stylesheet.',
      );
    case 'retry':
      return t(
        names.value[current.value.site] + ' 暂未响应，正在同址重试。',
        'Retrying the same address. No second turn needed.',
      );
    case 'fallback':
      return t(
        '切换到' + names.value[current.value.site] + '，继续加载同一份样式。',
        'Switching hosts while the same page turn waits.',
      );
    case 'ready':
      return t(
        '样式已到，正在通知原来的加载器。',
        'Styles loaded. The original link is still waiting.',
      );
    case 'success':
      return t(
        '主 CDN 首次请求成功，无需重试。',
        'The first CSS request succeeded. No retries needed.',
      );
    case 'failed':
      return t(
        current.value.attempt + ' 次请求都失败了。打开一个站点，再试一次。',
        current.value.attempt + ' failed requests. Turn on a host to try again.',
      );
    default:
      return t(
        '下一页缺了一份样式。向左翻，看它如何恢复。',
        'The next page is missing its CSS. Drag left to recover.',
      );
  }
});
const label = computed(() =>
  playing.value
    ? t('暂停翻页', 'Pause')
    : end.value
      ? kind.value === 'success'
        ? t('再翻一次', 'Replay')
        : t('重试翻页', 'Retry')
      : index.value > 1
        ? t('继续翻页', 'Resume')
        : t('翻到下一页', 'Turn the page'),
);
let controller: AbortController,
  timer = 0,
  stamp = 0,
  quick = false,
  resume = false;
function pause() {
  playing.value = false;
  clearTimeout(timer);
}
function seek(v: number) {
  if (compare.value) return;
  pause();
  position.value = clamp(v, 0.01, frames.value.length - 0.01);
}
function play(rapid = false) {
  if (!ready.value || compare.value) return;
  if (playing.value) {
    pause();
    return;
  }
  if (end.value) position.value = 0.015;
  quick = rapid;
  playing.value = true;
  resetClock();
  // Keep playback independent of the WebGL loop. A long paint can cross several
  // event boundaries. Charge each frame its own duration, carrying time over.
  function step() {
    if (!playing.value) return;
    const now = performance.now();
    let elapsed = now - stamp;
    stamp = now;
    if (!document.hidden && !document.querySelector('.VPLocalSearchBox')) {
      const last = frames.value.length - 1;
      let at = position.value;
      while (at < last && elapsed > 0) {
        const i = Math.floor(at);
        const event = frames.value[i].kind;
        const duration = rapid ? pace[event] : event === 'retry' ? 1350 : 1580;
        const remaining = (i + 1 - at) * duration;
        at = elapsed < remaining ? at + elapsed / duration : i + 1;
        elapsed -= remaining;
      }
      if (at >= last) {
        position.value = last + 0.99;
        pause();
        return;
      }
      position.value = at;
    }
    timer = window.setTimeout(step, 32);
  }
  step();
}
const pace: Record<Frame['kind'], number> = {
  script: 340,
  miss: 480,
  retry: 380,
  fallback: 480,
  ready: 520,
  end: 390,
  success: 0,
  failed: 0,
};
function resetClock() {
  stamp = performance.now();
}
async function refresh(auto = false, resumeAt?: number) {
  pause();
  ready.value = false;
  error.value = false;
  if (auto) position.value = 0.015;
  controller?.abort();
  controller = new AbortController();
  const { signal } = controller;
  try {
    const result = await record(sites.value.slice(), settings.max, signal);
    if (signal.aborted) return;
    sequence.value = result;
    position.value =
      resumeAt === undefined
        ? auto || sites.value[0]
          ? 0.015
          : 1.015
        : clamp(resumeAt, 0.01, result.length - 0.01);
    ready.value = true;
    if (auto) play(true);
  } catch {
    if (!signal.aborted) error.value = true;
  }
}
function toggle(i: number) {
  if (compare.value) return;
  sites.value[i] = !sites.value[i];
  refresh(true);
}
function reset() {
  if (compare.value) return;
  sites.value = [false, true, true];
  refresh();
}
function turn() {
  if (kind.value === 'success') seek(sites.value[0] ? 0.015 : 1.015);
  else play(true);
}
function contrast(value: boolean) {
  if (compare.value === value || !ready.value) return;
  if (value) {
    resume = playing.value;
    pause();
  }
  compare.value = value;
  if (!value && resume && !end.value) play(quick);
}
function release() {
  contrast(false);
}
function keyboard(e: KeyboardEvent) {
  if (
    e.defaultPrevented ||
    e.metaKey ||
    e.ctrlKey ||
    e.altKey ||
    (e.target instanceof Element &&
      e.target.closest('input,textarea,select,[contenteditable],.VPLocalSearchBox')) ||
    !reel.value ||
    reel.value.getBoundingClientRect().bottom < 150
  )
    return;
  if (e.key.toLowerCase() === 'c') {
    e.preventDefault();
    if (!e.repeat) contrast(true);
    return;
  }
  if (e.key === 'Escape') release();
  if (e.target instanceof Element && e.target.closest('a,button,[role=slider]')) return;
  if (e.key === ' ') {
    e.preventDefault();
    play();
  }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
    seek(Math.max(0, index.value + (e.key === 'ArrowLeft' ? -1 : 1)) + 0.015);
  }
}
function keyup(e: KeyboardEvent) {
  if (e.key.toLowerCase() === 'c') release();
}
function fly() {
  pause();
  const book = reel.value?.querySelector<HTMLElement>('#pageTurn');
  if (book) lab.value?.fly(book, kind.value === 'retry' ? current.value.attempt : 1);
}
function update(patch: Partial<Settings>) {
  Object.assign(settings, patch);
  if (patch.max) refresh();
}
async function inspect(n: number) {
  if (compare.value) return;
  pause();
  if (sites.value[0]) {
    sites.value = [false, true, true];
    await refresh();
  }
  if (!ready.value) return;
  const i = sequence.value.findIndex((x) => x.kind === 'retry' && x.site === 0 && x.attempt === n);
  if (i < 0) return;
  seek(i + 0.015);
  await nextTick();
  history.replaceState(history.state, '', '#reel');
  window.scrollTo({ top: 0, behavior: reduced.value ? 'instant' : 'smooth' });
  reel.value?.querySelector<HTMLElement>('#timeline')?.focus({ preventScroll: true });
}
let motion: MediaQueryList;
function sync() {
  reduced.value = motion.matches;
}
onMounted(() => {
  motion = matchMedia('(prefers-reduced-motion: reduce)');
  sync();
  motion.addEventListener('change', sync);
  document.addEventListener('visibilitychange', resetClock);
  window.addEventListener('keydown', keyboard);
  window.addEventListener('keyup', keyup);
  window.addEventListener('blur', release);
  refresh(false, session.position);
});
onBeforeUnmount(() => {
  session.position = ready.value ? position.value : sites.value[0] ? 0.015 : 1.015;
  controller?.abort();
  pause();
  motion.removeEventListener('change', sync);
  document.removeEventListener('visibilitychange', resetClock);
  window.removeEventListener('keydown', keyboard);
  window.removeEventListener('keyup', keyup);
  window.removeEventListener('blur', release);
});
watch(en, pause);
</script>
<template>
  <div class="tide" :class="{ english: en }">
    <section
      id="reel"
      ref="reel"
      :class="{ unprotected: compare }"
      :data-step="kind"
      :aria-label="t('故障分镜', 'Failure timeline')"
    >
      <div class="land wide">
        <div class="lead">
          <div class="kicker">
            <i class="record"></i>{{ compare ? t('对照', 'COMPARE') : t('实验 01', 'LAB 01')
            }}<span>/</span
            >{{ compare ? t('未接入 RESOURCE FALLBACK', 'WITHOUT RESOURCE FALLBACK') : 'WEBPACK'
            }}<template v-if="!compare"><span>·</span>{{ t('异步样式', 'ASYNC CSS') }}</template>
          </div>
          <h1 :key="heading.join('')">
            {{ heading[0] }}<br />{{ heading[1]
            }}<span>{{ en ? heading[2] : heading[2] === '.' ? '。' : '？' }}</span>
          </h1>
          <p>
            {{
              t(
                '为 Vite 和 Webpack 提供资源重试与多 CDN 回退。',
                'Resource retries and CDN fallback for Vite and Webpack.',
              )
            }}<br />
            <span v-if="kind === 'success' && current.site && !compare" id="lineTide">
              <template v-if="en"
                >One turn, <b>{{ current.attempt }}</b> CSS requests. Served by the
                {{ current.site === 1 ? 'backup CDN' : 'origin' }}.</template
              >
              <template v-else
                >第 <b>{{ current.attempt }}</b> 次请求命中{{
                  names[current.site]
                }}。你只翻了一次页。</template
              >
            </span>
            <span v-else>{{ subline }}</span>
          </p>
          <div
            id="sources"
            role="group"
            :aria-label="t('模拟站点可用性', 'Simulated availability')"
          >
            <button
              v-for="(name, i) in names"
              :key="i"
              role="switch"
              :aria-checked="sites[i]"
              :aria-label="name + t(' 可用', ' available')"
              :title="
                name +
                (sites[i]
                  ? t(' 在线，点击模拟故障', ' is online. Click to simulate an outage.')
                  : t(' 离线，点击恢复', ' is offline. Click to restore.'))
              "
              :class="{
                checking: playing && current.site === i,
                served: kind === 'success' && current.site === i,
                passed: current.site >= i,
              }"
              @click="toggle(i)"
            >
              <i><Mark :name="sites[i] ? 'check' : 'close'" /></i>{{ name }}
            </button>
          </div>
          <div class="levers">
            <button
              class="gold"
              id="replay"
              :disabled="!ready && !error"
              @click="error ? refresh(true) : play(true)"
            >
              <Mark :name="playing ? 'pause' : end || error ? 'loop' : 'right'" />{{
                error ? t('重启实验', 'Restart lab') : label
              }}
            </button>
            <a href="#pulse" id="explode" class="text-link" @click="fly"
              ><span class="dotted"></span>{{ t('32 人同时翻页', '32 readers at once')
              }}<Mark name="diag"
            /></a>
          </div>
          <small v-if="error" role="alert">{{
            t(
              '浏览器未能加载本地演示样式，请检查内容策略。',
              'Local demo styles were blocked. Check the content policy.',
            )
          }}</small>
        </div>
        <TideBook
          :frame="current"
          :en="en"
          :max="settings.max"
          :reduced="reduced"
          :playing="playing"
          :compare="compare"
          :scrub="scrub"
          @turn="turn"
          @pull="!playing && play(true)"
          @explain="film?.explain(true)"
        />
      </div>
      <FilmStrip
        ref="film"
        :en="en"
        :frames="frames"
        :cursor="cursor"
        :compare="compare"
        :playing="playing"
        :row="row"
        :wait="delay"
        @play="play()"
        @seek="seek"
        @scrub="scrub = $event"
        @compare="contrast"
        @reset="reset"
      />
    </section>
    <RetryLab
      ref="lab"
      :en="en"
      :settings="settings"
      :row="row"
      :reduced="reduced"
      @update="update"
      @inspect="inspect"
      @select="row = $event"
    />
    <StartGuide :en="en" />
    <footer class="wide">
      <a href="#reel">Resource Fallback</a><span>v{{ theme.docVersion }}</span
      ><a :href="withBase((en ? '/en' : '') + '/experience/evolution')"
        >{{ t('版本演进', 'Evolution') }} <Mark name="right"
      /></a>
    </footer>
  </div>
</template>
