<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, shallowRef } from 'vue';
import { getScrollOffset, onContentUpdated, useData } from 'vitepress';

const { lang, frontmatter, theme } = useData();
const english = computed(() => lang.value === 'en-US');
const headings = shallowRef<{ element: HTMLElement; title: string; nested: boolean }[]>([]);
const active = ref('');
let frame = 0;

onContentUpdated(() => {
  const outline = frontmatter.value.outline ?? theme.value.outline;
  const level = outline?.level ?? outline;
  const [first, last] = Array.isArray(level)
    ? level
    : level === 'deep'
      ? [2, 6]
      : typeof level === 'number'
        ? [level, level]
        : [2, 2];
  headings.value =
    outline === false
      ? []
      : Array.from(
          document.querySelectorAll<HTMLElement>('.VPDoc .vp-doc :is(h1,h2,h3,h4,h5,h6)[id]'),
        ).flatMap((element) => {
          const depth = Number(element.tagName[1]);
          if (depth < first || depth > last) return [];
          const text = element.cloneNode(true) as HTMLElement;
          text
            .querySelectorAll('.header-anchor, .ignore-header, .footnote-ref, .VPBadge')
            .forEach((node) => node.remove());
          return [{ element, title: text.textContent?.trim() ?? '', nested: depth > first }];
        });
  schedule();
});
const percent = ref(0);
let observer: ResizeObserver;
function distance() {
  return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
}
function schedule() {
  if (!frame) frame = requestAnimationFrame(measure);
}
function measure() {
  frame = 0;
  const total = distance();
  percent.value = total
    ? Math.min(100, Math.max(0, Math.round((window.scrollY / total) * 100)))
    : 100;
  const atEnd = window.scrollY >= total - 1;
  const offset = getScrollOffset() + 4;
  let current = '';
  for (const { element } of headings.value) {
    if (!element.offsetParent) continue;
    if (!atEnd && element.getBoundingClientRect().top > offset) break;
    current = element.id;
  }
  active.value = current;
}
function seek(event: Event) {
  const input = event.target as HTMLInputElement;
  window.scrollTo({ top: (distance() * input.valueAsNumber) / 100, behavior: 'instant' });
}
onMounted(() => {
  observer = new ResizeObserver(schedule);
  observer.observe(document.body);
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  schedule();
});
onBeforeUnmount(() => {
  observer?.disconnect();
  cancelAnimationFrame(frame);
  window.removeEventListener('scroll', schedule);
  window.removeEventListener('resize', schedule);
});
</script>

<template>
  <nav class="rf-reading VPDocAsideOutline" :aria-label="english ? 'On this page' : '本页目录'">
    <label>
      {{ english ? 'On this page' : '本页目录' }}
      <span>{{ percent }}%</span>
      <input
        type="range"
        min="0"
        max="100"
        :value="percent"
        :style="{ '--read': percent + '%' }"
        :aria-label="english ? 'Reading progress' : '阅读进度'"
        @input="seek"
      />
    </label>
    <ul>
      <li v-for="{ element, title, nested } in headings" :key="element.id" :class="{ nested }">
        <a
          class="outline-link"
          :href="'#' + element.id"
          :class="{ active: active === element.id }"
          :aria-current="active === element.id ? 'location' : undefined"
          @click="element.focus({ preventScroll: true })"
          >{{ title }}</a
        >
      </li>
    </ul>
  </nav>
</template>

<style scoped>
.rf-reading label {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
  font-size: 14px;
  font-weight: 650;
}
.rf-reading span {
  font: 12px var(--vp-font-family-mono);
  color: var(--rf-accent);
}
.rf-reading input {
  display: block;
  grid-column: span 2;
  width: 100%;
  margin: 4px 0 8px;
  appearance: none;
  cursor: ew-resize;
  height: 22px;
  background: linear-gradient(
      to right,
      var(--rf-accent) var(--read),
      var(--vp-c-divider) var(--read)
    )
    left center/100% 2px no-repeat;
}
.rf-reading input::-webkit-slider-thumb {
  appearance: none;
  border: 0;
  background: var(--rf-signal);
  height: 12px;
  width: 4px;
  border-radius: 1px;
  transform: skew(-14deg);
}
.rf-reading input::-moz-range-thumb {
  border: 0;
  background: var(--rf-signal);
  height: 12px;
  width: 4px;
  border-radius: 1px;
  transform: skew(-14deg);
}
</style>
