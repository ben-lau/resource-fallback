<script setup lang="ts">
import { inject, computed, ref, toRefs, onBeforeUnmount, watch } from 'vue';
import { withBase } from 'vitepress';
import { sessionKey, type TideSession } from './session';
import Mark from './Mark.vue';
const props = defineProps<{ en: boolean }>();
const t = (zh: string, en: string) => (props.en ? en : zh);
const link = (path: string) => withBase((props.en ? '/en' : '') + path);
const { vite, worker, external, settings } = toRefs(inject<TideSession>(sessionKey)!);
const copied = ref('');
const name = computed(() => (vite.value ? 'vite' : 'webpack'));
const pkg = computed(() => '@resource-fallback/' + name.value + '-plugin');
const install = computed(
  () => 'pnpm add -D ' + pkg.value + (vite.value ? '' : ' html-webpack-plugin'),
);
const code = computed(() => {
  const { max, baseDelay, maxDelay, jitter } = settings.value;
  const options = `{
      rules: [{
        base: 'https://a.example.com/',
        urls: ['https://b.example.com/', '/'],
        retry: { max: ${max}, baseDelay: ${baseDelay}, maxDelay: ${maxDelay}, jitter: ${jitter} },
      }],${external.value ? '\n      externalRuntime: true,' : ''}${worker.value ? '\n      serviceWorker: true,' : ''}
    }`;
  return vite.value
    ? `import { defineConfig } from 'vite'
import resourceFallback from '${pkg.value}'

export default defineConfig({
  base: 'https://a.example.com/',
  plugins: [
    resourceFallback(${options}),
  ],
})`
    : `import HtmlWebpackPlugin from 'html-webpack-plugin'
import ResourceFallbackWebpackPlugin from '${pkg.value}'

export default {
  mode: 'production',
  output: { publicPath: 'https://a.example.com/' },
  plugins: [
    new HtmlWebpackPlugin(),
    new ResourceFallbackWebpackPlugin(${options}),
  ],
}`;
});
// Highlight the fixed templates only. Keep the clipboard and rendered text identical.
const tokens = computed(() =>
  code.value
    .split(/('[^']*'|\b(?:import|from|export|default|new|true|false|\d+)\b|\b\w+(?=:))/g)
    .map((text, i) => ({
      text,
      kind:
        i % 2 === 0
          ? ''
          : text.startsWith("'")
            ? 'literal'
            : /^(true|false|\d+)$/.test(text)
              ? 'value'
              : /^(import|from|export|default|new)$/.test(text)
                ? 'keyword'
                : 'property',
    })),
);
watch(code, () => (copied.value = ''));
let timer: number;
async function copy(mode: string) {
  try {
    await navigator.clipboard.writeText(mode === 'config' ? code.value : install.value);
    copied.value = mode;
  } catch {
    copied.value = 'manual';
  }
  clearTimeout(timer);
  timer = window.setTimeout(() => (copied.value = ''), 2500);
}
onBeforeUnmount(() => clearTimeout(timer));
</script>
<template>
  <section id="setup" class="wide">
    <div class="label-line">
      <span><i class="record"></i>03 &nbsp;/&nbsp; QUICK START</span>
    </div>
    <div class="start-grid">
      <div>
        <h2>
          {{ t('把这段节拍', 'Take these settings') }}<br /><span>{{
            t('带回项目。', 'into your build.')
          }}</span>
        </h2>
        <p>
          {{
            t(
              '上面调过的参数已写进配置。请把示例域名换成实际的资源前缀。',
              'Your retry settings are in the config. Replace the sample domains with your asset prefixes.',
            )
          }}
        </p>
        <div class="bundlers">
          <button :aria-pressed="vite" @click="vite = true">Vite</button
          ><button :aria-pressed="!vite" @click="vite = false">Webpack 5</button>
        </div>
        <label
          ><input v-model="external" type="checkbox" />{{ t('外链运行时', 'External runtime') }}
          <code>externalRuntime</code></label
        >
        <label><input v-model="worker" type="checkbox" />Hybrid Service Worker</label>
        <p v-if="external">
          {{
            t(
              '将运行时文件随产物发布，并在 CSP 中允许脚本来源。',
              'Deploy the runtime asset and allow its script origin in your CSP.',
            )
          }}
          <a :href="link('/guide/csp-sri')">CSP ↗</a>
        </p>
        <p v-if="worker">
          {{
            t(
              '同源部署 Worker，页面受控后才能恢复清单中的图片、字体等资源。',
              'Serve the worker on the app origin. It can recover listed images and fonts once it controls the page.',
            )
          }}
          <a :href="link('/guide/service-worker')">SW ↗</a>
        </p>
        <a class="under" :href="link('/guide/' + name)"
          >{{ t('阅读完整接入指南', 'Integration guide') }}<Mark name="out"
        /></a>
      </div>
      <div class="snippet">
        <div>
          <code>{{ install }}</code
          ><button :aria-label="t('复制安装命令', 'Copy install command')" @click="copy('install')">
            <Mark :name="copied === 'install' ? 'check' : 'copy'" />
          </button>
        </div>
        <div>
          <b>{{ name }}.config.{{ vite ? 'ts' : 'mjs' }}</b
          ><button @click="copy('config')">
            <Mark :name="copied === 'config' ? 'check' : 'copy'" />{{
              copied === 'config' ? t('已复制', 'Copied') : t('复制配置', 'Copy config')
            }}
          </button>
        </div>
        <pre
          tabindex="0"
        ><code><span v-for="(token, i) in tokens" :key="i" :class="token.kind">{{ token.text }}</span></code></pre>
        <p role="status" v-if="copied === 'manual'">
          {{ t('请选中上面的内容手动复制。', 'Select the text above to copy manually.') }}
        </p>
      </div>
    </div>
    <nav class="reading-paths" :aria-label="t('继续阅读', 'Continue reading')">
      <a
        v-for="[path, title, hint] in [
          [
            '/guide/recovery-lab',
            t('复现翻页故障', 'Reproduce the outage'),
            t('从网络面板核对重试与换源', 'Verify retries in the network panel'),
          ],
          [
            '/design/architecture',
            t('架构设计', 'Architecture'),
            t('一次恢复，谁负责哪一步', 'Who owns each step of recovery'),
          ],
          [
            '/reference/',
            t('API 索引', 'API index'),
            t('按任务定位选项和事件', 'Find options and events by task'),
          ],
          [
            '/experience/evolution',
            t('版本演进', 'Evolution'),
            t('从一次卡住的加载说起', 'The fixes behind the page turn'),
          ],
        ]"
        :key="path"
        :href="link(path)"
        ><strong>{{ title }}<Mark name="out" /></strong>{{ hint }}</a
      >
    </nav>
  </section>
</template>
