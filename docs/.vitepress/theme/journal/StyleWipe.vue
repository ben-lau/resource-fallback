<script setup lang="ts">
import { computed } from 'vue';
import { withBase } from 'vitepress';
import { useJournal } from './useJournal';
import Mark from '../tide/Mark.vue';

const { t, session, link } = useJournal();
const photo = withBase('/tide/above.jpg');
const value = computed(() =>
  t('样式恢复区域 ' + session.reveal + '%', session.reveal + '% styled'),
);
</script>
<template>
  <section class="rf-wipe" data-ui :aria-label="t('样式加载对比', 'Stylesheet comparison')">
    <div class="paper" :style="{ '--split': 100 - session.reveal + '%' }">
      <div class="bare" aria-hidden="true">
        <b>Tide.</b>
        <span>{{ t('潮汐 · 鲸跃', 'The breach') }}</span>
        <img :src="photo" alt="" />
      </div>
      <div class="styled" aria-hidden="true">
        <img :src="photo" alt="" />
        <div class="mast">Tide<i>.</i></div>
        <span>OCEAN JOURNAL &nbsp; / &nbsp; N° 01</span>
        <div class="credit">{{ t('潮 汐　/　鲸 跃', 'The breach') }}</div>
      </div>
      <div class="cursor" aria-hidden="true">
        <span><Mark name="drag" /></span>
      </div>
      <input
        type="range"
        min="0"
        max="100"
        dir="rtl"
        v-model.number="session.reveal"
        :aria-label="t('拖动对比样式恢复前后', 'Compare CSS before and after recovery')"
        :aria-valuetext="value"
      />
    </div>
    <div class="compare">
      <button :aria-pressed="session.reveal === 0" @click="session.reveal = 0">
        <i></i>{{ t('样式丢失', 'Missing CSS') }}
      </button>
      <button class="split" @click="session.reveal = 50">
        <Mark name="compare" />{{ t('拖动对比', 'Drag to compare') }}
      </button>
      <button :aria-pressed="session.reveal === 100" @click="session.reveal = 100">
        <i></i>{{ t('样式恢复', 'CSS restored') }}
      </button>
    </div>
    <div class="caption">
      {{
        t(
          '两边是同一张照片。拖动分界线，看看样式文件如何改变排版。',
          'The same photo on both sides. Drag the divider to see what the stylesheet changes.',
        )
      }}
      <a :href="link('/guide/recovery-lab#loader')"
        >{{ t('追踪加载事件', 'Follow the loader') }} ↗</a
      >
    </div>
  </section>
</template>
<style scoped>
.rf-wipe {
  margin: 26px 0 32px;
}
.paper {
  position: relative;
  overflow: hidden;
  isolation: isolate;
  height: clamp(214px, 34cqi, 334px);
  border-radius: 14px;
  background: #fff;
  color: #111;
  box-shadow:
    0 1px 0 var(--rf-quiet),
    0 9px 26px #1623590a;
}
.paper > * {
  position: absolute;
  inset: 0;
  user-select: none;
}
.bare {
  display: flex;
  align-items: start;
  flex-direction: column;
  font:
    17px/1.4 'Times New Roman',
    serif;
  padding: 22px;
  box-shadow: inset 0 0 0 1px #1a24591c;
  border-radius: inherit;
}
.bare b {
  font-size: 30px;
  margin-bottom: 9px;
}
.bare img {
  width: clamp(126px, 19cqi, 175px);
  margin-top: 12px;
}
.styled {
  background: #b4d6f7;
  clip-path: inset(0 0 0 var(--split));
  color: #0d2545;
}
.styled img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 12%;
}
.styled .mast {
  position: absolute;
  top: 17%;
  left: 5%;
  font:
    bold clamp(80px, 17cqi, 156px)/0.95 'Times New Roman',
    serif;
  letter-spacing: -0.095em;
}
.mast i {
  font-style: normal;
  color: #ff562e;
}
.styled span,
.credit {
  position: absolute;
  top: 9%;
  left: 6%;
  font:
    600 clamp(9px, 1.35cqi, 13px)/1.4 Arial,
    sans-serif;
  letter-spacing: 0.18em;
}
.styled .credit {
  top: auto;
  bottom: 11%;
  font-size: clamp(11px, 1.8cqi, 16px);
}
.paper .cursor {
  left: var(--split);
  right: auto;
  width: 2px;
  background: white;
  box-shadow: 0 0 7px #12163447;
}
.cursor span {
  background: white;
  position: absolute;
  top: 50%;
  left: 50%;
  margin: -20px;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  box-shadow: 0 4px 15px #07162b3b;
}
.paper input {
  margin: 0;
  width: 100%;
  height: 100%;
  cursor: ew-resize;
  opacity: 0;
  touch-action: pan-y;
}
.paper:focus-within {
  outline: 2px solid var(--rf-accent);
  outline-offset: 3px;
}
.compare {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 7px;
}
.compare button {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 14px;
  font-weight: 560;
  padding: 7px 0;
}
.compare i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--rf-signal);
}
.compare button:last-child i {
  background: var(--rf-positive);
}
.compare .split {
  color: var(--vp-c-text-3);
  font-size: 13px;
  font-weight: 450;
}
.compare button:is(:hover, [aria-pressed='true']) {
  color: var(--rf-accent);
}
.caption {
  font-size: 14px;
  color: var(--vp-c-text-2);
  margin-top: 8px;
}
.caption a {
  margin-left: 6px;
  display: inline-block;
}
@container (width < 520px) {
  .compare button,
  .compare .split {
    font-size: 12px;
    gap: 4px;
  }
  .compare svg {
    display: none;
  }
  .bare {
    padding: 14px;
  }
  .styled img {
    object-position: 65% center;
  }
  .styled span {
    font-size: 8px;
    letter-spacing: 0.07em;
  }
  .styled .mast {
    font-size: 19cqi;
  }
  .credit {
    bottom: 22%;
  }
}
</style>
