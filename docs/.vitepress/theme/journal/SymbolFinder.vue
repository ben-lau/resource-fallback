<script setup lang="ts">
import { computed, ref } from 'vue';
import { useJournal } from './useJournal';
const { t } = useJournal();
const props = defineProps<{ entries: [string, string][] }>();
const query = ref('');
const matches = computed(() => {
  const needle = query.value.trim().toLowerCase();
  return props.entries.filter(([name]) => name.toLowerCase().includes(needle));
});
const first = ref<HTMLElement>();
function jump() {
  first.value?.querySelector('a')?.click();
}
</script>
<template>
  <div class="symbols" data-ui>
    <label>
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        stroke="currentColor"
        stroke-width="2"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="10" cy="10" r="7" />
        <path d="m15 15 6 6" />
      </svg>
      <input
        type="search"
        v-model="query"
        :aria-label="t('筛选本页 API', 'Filter APIs on this page')"
        :placeholder="t('按名称找 API，按回车跳转', 'Find an API by name, then press Enter')"
        @keydown.enter.prevent="jump"
      />
      <span role="status">{{ matches.length }} / {{ entries.length }}</span>
    </label>
    <div ref="first" class="results">
      <a v-for="[name, id] of matches.slice(0, 6)" :key="id" :href="'#' + id">{{ name }}</a>
      <span v-if="!matches.length">{{
        t(
          '本页没有匹配的名称，试试顶部的全站搜索。',
          'No matching names on this page. Try the site search above.',
        )
      }}</span>
    </div>
  </div>
</template>
<style scoped>
.symbols {
  margin: 24px 0;
}
.symbols label {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 15px;
  border-radius: 10px;
  background: var(--vp-c-bg-elv);
  border: 1px solid var(--vp-c-divider);
  color: var(--vp-c-text-3);
}
.symbols label:focus-within {
  border-color: var(--rf-accent);
}
.symbols input {
  flex: 1;
  min-width: 0;
  font: 14px/1.6 var(--vp-font-family-base);
  color: var(--vp-c-text-1);
  outline: none;
}
.symbols label span {
  font: 12px var(--vp-font-family-mono);
}
.results {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 12px;
  font-size: 14px;
}
.VPDoc .vp-doc .results a {
  font: 13px/1.45 var(--vp-font-family-mono);
  padding: 5px 9px;
  border-radius: 6px;
  text-decoration: none;
  color: var(--vp-c-text-2);
  background: var(--vp-c-bg-soft);
}
.VPDoc .vp-doc .results a:hover {
  color: var(--rf-accent);
  background: var(--vp-c-brand-soft);
}
</style>
