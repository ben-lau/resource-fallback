<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import ArrowIcon from './ArrowIcon.vue';
import { example, type Locale } from './home-copy';
import { data as traces, type Scenario, type TraceFrame } from './request-trace.data';

const props = defineProps<{ locale: Locale; guideLink: string }>();
const scenarios: Scenario[] = ['backup', 'origin', 'none'];
const stepDuration = 650;

const labels = {
  zh: {
    title: '请求演练',
    simulation: '模拟请求',
    play: '播放回退',
    finish: '查看结果',
    nodes: ['主 CDN', '备用 CDN', '源站'],
    states: {
      failed: '重试后失败',
      recovered: '已恢复',
      skipped: '未请求',
      requesting: '请求中',
      retrying: '重试中',
      switching: '切换中',
    },
    selector: '选择故障场景',
    options: { backup: '备用 CDN 可用', origin: '仅源站可用', none: '全部不可用' },
    log: '事件记录',
    payload: '数据详情',
    copyEvents: '复制事件 JSON',
    copied: '已复制',
    copyFailed: '请展开数据后手动复制',
    timing: '页面恢复模拟；播放速度不代表网络耗时。',
    waiting: '等待首个恢复事件。',
    guide: '故障排查',
    request: (node: string) => `正在请求 ${node} 上的资源。`,
    retry: (node: string, attempt: number) => `在 ${node} 上进行第 ${attempt} 次重试。`,
    fallback: (from: string, to: string) => `请求从 ${from} 切换到 ${to}。`,
    success: (node: string, attempts: number) => `第 ${attempts} 次尝试成功，资源来自${node}。`,
    error: (attempts: number) => `${attempts} 次尝试后，候选地址全部耗尽。`,
  },
  en: {
    title: 'Request replay',
    simulation: 'Simulation',
    play: 'Play trace',
    finish: 'Show result',
    nodes: ['Primary CDN', 'Backup CDN', 'Origin'],
    states: {
      failed: 'Retry failed',
      recovered: 'Recovered',
      skipped: 'Not requested',
      requesting: 'Requesting',
      retrying: 'Retrying',
      switching: 'Switching',
    },
    selector: 'Choose a failure scenario',
    options: { backup: 'Backup works', origin: 'Origin only', none: 'All fail' },
    log: 'Event log',
    payload: 'Event detail',
    copyEvents: 'Copy events as JSON',
    copied: 'Copied',
    copyFailed: 'Expand the data to copy it manually',
    timing: 'Page recovery simulation; playback speed is not network timing.',
    waiting: 'Waiting for the first recovery event.',
    guide: 'Troubleshooting',
    request: (node: string) => `Requesting the asset from ${node}.`,
    retry: (node: string, attempt: number) => `${node} failed. Retrying the same URL (${attempt}).`,
    fallback: (from: string, to: string) => `Switching from ${from} to ${to}.`,
    success: (node: string, attempts: number) => `${node} recovered on attempt ${attempts}.`,
    error: (attempts: number) => `All destinations exhausted after ${attempts} attempts.`,
  },
};

const copy = computed(() => labels[props.locale]);
const scenario = ref<Scenario>('backup');
const interactive = ref(false);
const cursor = ref<number | null>(null);
const log = ref<HTMLDetailsElement>();
const copyState = ref<'idle' | 'copied' | 'failed'>('idle');
let timer: ReturnType<typeof setTimeout> | undefined;

const frames = computed(() => traces[scenario.value]);
const playing = computed(() => cursor.value !== null);
const frameIndex = computed(() => cursor.value ?? frames.value.length - 1);
const current = computed(() => frames.value[frameIndex.value]);
const events = computed(() => frames.value.slice(1, frameIndex.value + 1));

function stateAt(index: number) {
  const { node, kind } = current.value;
  if (index > node) return 'skipped';
  if (index < node || kind === 'error') return 'failed';
  if (kind === 'success') return 'recovered';
  if (kind === 'retry') return 'retrying';
  return kind === 'fallback' ? 'switching' : 'requesting';
}

function describe(frame: TraceFrame) {
  const { nodes } = copy.value;
  const node = nodes[frame.node];
  switch (frame.kind) {
    case 'request':
      return copy.value.request(node);
    case 'retry':
      return copy.value.retry(node, frame.attempt);
    case 'fallback':
      return copy.value.fallback(nodes[frame.from], node);
    case 'success':
      return copy.value.success(node, frame.attempts);
    case 'error':
      return copy.value.error(frame.attempts);
  }
}

function showResult() {
  clearTimeout(timer);
  cursor.value = null;
}

function advance() {
  if (cursor.value === null) return;
  const next = cursor.value + 1;
  if (next >= frames.value.length - 1) {
    showResult();
    return;
  }
  cursor.value = next;
  timer = setTimeout(advance, stepDuration);
}

function toggleReplay() {
  copyState.value = 'idle';
  if (playing.value) {
    showResult();
  } else if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    if (log.value) log.value.open = true;
  } else {
    cursor.value = 0;
    timer = setTimeout(advance, stepDuration);
  }
}

async function copyEvents() {
  try {
    await navigator.clipboard.writeText(
      JSON.stringify(
        events.value.map((event) => ({
          type: 'rf:' + event.kind,
          detail: 'detail' in event ? event.detail : undefined,
        })),
        null,
        2,
      ),
    );
    copyState.value = 'copied';
  } catch {
    copyState.value = 'failed';
  }
}

watch(
  scenario,
  () => {
    showResult();
    copyState.value = 'idle';
  },
  { flush: 'sync' },
);
onMounted(() => {
  interactive.value = true;
});
onUnmounted(() => clearTimeout(timer));
</script>

<template>
  <figure class="rf-trace rf-experiment" data-ui aria-labelledby="rf-trace-title">
    <figcaption class="trace-heading">
      <strong id="rf-trace-title">{{ copy.title }}</strong>
      <p class="trace-request">
        <code>GET {{ example.path }}</code>
        <span>{{ copy.simulation }}</span>
      </p>
      <button v-if="interactive" type="button" class="trace-play" @click="toggleReplay">
        <svg
          class="rf-icon"
          viewBox="0 0 16 16"
          width="16"
          height="16"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M4 3.5v9L11 8z" />
          <path v-if="playing" d="M12 4h1.5v8H12z" />
        </svg>
        <span>{{ playing ? copy.finish : copy.play }}</span>
      </button>
    </figcaption>

    <fieldset v-if="interactive" class="trace-options rf-choice">
      <legend class="visually-hidden">{{ copy.selector }}</legend>
      <label v-for="option in scenarios" :key="option" class="trace-option">
        <input v-model="scenario" type="radio" name="rf-trace-scenario" :value="option" />
        <span>{{ copy.options[option] }}</span>
      </label>
    </fieldset>

    <div class="trace-map">
      <div class="trace-track">
        <ol class="trace-path">
          <li
            v-for="(host, index) in example.hosts"
            :key="host"
            class="trace-node"
            :data-state="stateAt(index)"
            :aria-current="playing && index === current.node ? 'step' : undefined"
          >
            <span
              v-if="index < example.hosts.length - 1"
              class="trace-rail"
              aria-hidden="true"
            ></span>
            <span class="trace-marker" aria-hidden="true">
              <span v-if="stateAt(index) === 'skipped'">0{{ index + 1 }}</span>
              <svg v-else viewBox="0 0 16 16" fill="none">
                <path class="trace-cross" d="m4 4 8 8m0-8-8 8" />
                <path class="trace-check" d="m3 8 3.4 3.4L13 4.8" />
              </svg>
            </span>
            <span class="trace-destination">
              <strong>{{ copy.nodes[index] }}</strong>
              <code>{{ host }}</code>
            </span>
            <span class="trace-state">{{ copy.states[stateAt(index)] }}</span>
          </li>
        </ol>
        <span
          v-if="playing"
          class="trace-signal"
          :style="{ '--trace-node': current.node }"
          aria-hidden="true"
          ><span :key="frameIndex"></span
        ></span>
      </div>
      <p class="trace-result" :data-event="current.kind">
        <code v-if="current.kind !== 'request'">rf:{{ current.kind }}</code>
        <span>{{ describe(current) }}</span>
      </p>
      <span role="status" class="visually-hidden">{{ playing ? '' : describe(current) }}</span>
    </div>
    <div class="trace-footer">
      <details ref="log" class="trace-log">
        <summary>
          <svg
            class="rf-icon trace-chevron"
            viewBox="0 0 16 16"
            width="16"
            height="16"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="m6 4 4 4-4 4"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <span
            >{{ copy.log }} <span class="trace-count">({{ events.length }})</span></span
          >
        </summary>
        <div class="trace-log-actions">
          <p>{{ copy.timing }}</p>
          <button type="button" @click="copyEvents">
            {{ copyState === 'copied' ? copy.copied : copy.copyEvents }}
          </button>
          <span v-if="copyState === 'failed'" role="status">{{ copy.copyFailed }}</span>
        </div>
        <div class="trace-log-entries" tabindex="0" role="region" :aria-label="copy.log">
          <ol v-if="events.length">
            <li v-for="(event, index) in events" :key="index" :data-event="event.kind">
              <code>rf:{{ event.kind }}</code>
              <span>{{ describe(event) }}</span>
              <details v-if="'detail' in event" class="trace-payload">
                <summary>{{ copy.payload }}</summary>
                <pre><code>{{ JSON.stringify(event.detail, null, 2) }}</code></pre>
              </details>
            </li>
          </ol>
          <p v-else>{{ copy.waiting }}</p>
        </div>
      </details>
      <a :href="guideLink">
        <span>{{ copy.guide }}</span>
        <ArrowIcon />
      </a>
    </div>
  </figure>
</template>

<style scoped src="./request-trace.css"></style>
