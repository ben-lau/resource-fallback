<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useJournal } from './useJournal';
import { installCommand } from '../tide/session';
import Mark from '../tide/Mark.vue';

const { t, session, link } = useJournal();
const command = computed(() => installCommand(session));
const state = ref<'ready' | 'ok' | 'manual'>('ready');
watch(command, () => (state.value = 'ready'));
async function copy() {
  const current = command.value;
  try {
    await navigator.clipboard.writeText(current);
    if (current === command.value) state.value = 'ok';
  } catch {
    state.value = 'manual';
  }
}
</script>
<template>
  <section class="install-lab" data-ui :aria-label="t('选择安装命令', 'Choose an install command')">
    <div class="setup-controls">
      <div class="rf-choice">
        <button
          v-for="name in ['Vite', 'Webpack']"
          :key="name"
          :aria-pressed="session.vite === (name === 'Vite')"
          @click="session.vite = name === 'Vite'"
        >
          {{ name }}
        </button>
      </div>
      <div class="managers">
        <button
          v-for="name in ['pnpm', 'npm', 'yarn', 'bun']"
          :key="name"
          :aria-pressed="session.manager === name"
          @click="session.manager = name"
        >
          {{ name }}
        </button>
      </div>
    </div>
    <div class="cli">
      <code :key="command">{{ command }}</code>
      <button :aria-label="t('复制安装命令', 'Copy install command')" @click="copy">
        <Mark :name="state === 'ok' ? 'check' : 'copy'" /><span aria-live="polite">{{
          state === 'ok' ? t('已复制', 'Copied') : t('复制', 'Copy')
        }}</span>
      </button>
    </div>
    <div v-if="state === 'manual'" role="status">
      {{ t('请手动选择并复制安装命令。', 'Select and copy the command manually.') }}
    </div>
    <div class="setup-next">
      <a
        :href="
          session.vite
            ? t('#vite-最小配置', '#minimal-vite-config')
            : t('#webpack-最小配置', '#minimal-webpack-config')
        "
        >{{ session.vite ? 'vite.config.ts' : 'webpack.config.js' }} <Mark name="down"
      /></a>
      <a :href="link('/#setup')"
        >{{ t('带着当前选择去生成配置', 'Generate a config for this bundler') }} <Mark name="out"
      /></a>
    </div>
  </section>
</template>
<style scoped>
.install-lab {
  margin: 16px 0 32px;
}
.setup-controls,
.setup-next,
.setup-next a,
.managers,
.cli,
.cli button {
  display: flex;
  align-items: center;
}
.setup-controls,
.setup-next {
  gap: 10px;
  justify-content: space-between;
  flex-wrap: wrap;
}
.managers {
  gap: 18px;
  font: 13px/1.3 var(--vp-font-family-mono);
}
.managers button {
  padding: 9px 0;
  color: var(--vp-c-text-3);
  border-bottom: 2px solid transparent;
}
.managers button[aria-pressed='true'] {
  color: var(--rf-accent);
  border-bottom-color: currentColor;
}
.managers button:hover {
  color: var(--rf-accent);
}
.cli {
  background: #141b2c;
  color: #f3f6fe;
  border-radius: 12px;
  margin-block: 12px;
  padding: 18px 20px;
  gap: 16px;
  box-shadow: inset 0 0 0 1px #97a2bd44;
}
.cli::before {
  content: '$';
  font: 600 16px var(--vp-font-family-mono);
  color: #72e3be;
}
.VPDoc .vp-doc .cli code {
  min-width: 0;
  overflow-wrap: anywhere;
  font: 14px/1.7 var(--vp-font-family-mono);
  padding: 0;
  background: none;
  color: inherit;
  user-select: all;
}
.cli button {
  gap: 6px;
  flex-shrink: 0;
  margin-left: auto;
  color: #c7d3f8;
  font-size: 13px;
  padding: 4px;
}
.cli button:hover {
  color: white;
}
.VPDoc .vp-doc .setup-next a {
  gap: 6px;
  color: var(--vp-c-text-2);
  font-size: 13px;
  text-decoration: none;
}
.VPDoc .vp-doc .setup-next a:hover {
  color: var(--rf-accent);
}
.setup-next a:first-child {
  font-family: var(--vp-font-family-mono);
}
@media (prefers-reduced-motion: no-preference) {
  .cli code {
    animation: rf-enter 0.32s var(--rf-ease) both;
  }
}
@container (width < 550px) {
  .cli {
    padding: 14px;
    gap: 8px;
    align-items: start;
  }
  .cli::before,
  .cli button span {
    display: none;
  }
  .managers {
    gap: 13px;
  }
}
</style>
