<script setup lang="ts">
import { computed } from 'vue';
import { useData, withBase } from 'vitepress';
import DefaultTheme from 'vitepress/theme';

const { lang, page, theme } = useData();
const english = computed(() => lang.value === 'en-US');
const prefix = computed(() => (english.value ? '/en' : ''));

const sections = {
  guide: { zh: '指南', en: 'Guide', path: '/guide/introduction' },
  design: { zh: '设计', en: 'Design', path: '/design/sw-comparison' },
  experience: { zh: '开发经验', en: 'Dev experience', path: '/experience/' },
  api: { zh: 'API', en: 'API', path: '/reference/' },
  reference: { zh: 'API', en: 'API', path: '/reference/' },
};

const pagePath = computed(
  () =>
    '/' +
    page.value.relativePath
      .replace(/^en\//, '')
      .replace(/\.md$/, '')
      .replace(/(^|\/)index$/, '$1'),
);

const home = computed(() => page.value.frontmatter.layout === 'home');
const otherLanguage = computed(() => withBase((english.value ? '' : '/en') + pagePath.value));
const nav = computed(() =>
  [
    ['/#reel', '故障分镜', 'Timeline'],
    ['/#pulse', '重试实验', 'Retry lab'],
    ['/design/architecture', '架构', 'Architecture'],
    ['/reference/', 'API', 'API'],
    ['/experience/evolution', '版本演进', 'Evolution'],
  ].map(([path, zh, en]) => ({
    href: withBase(prefix.value + path),
    label: english.value ? en : zh,
  })),
);

const section = computed(() => {
  const key = pagePath.value.split('/')[1];
  const entry = sections[key as keyof typeof sections];
  return entry?.path === pagePath.value ? undefined : entry;
});
</script>

<template>
  <DefaultTheme.Layout>
    <template #nav-bar-title-after>
      <span class="rf-version" v-if="home">v{{ theme.docVersion }}</span>
    </template>
    <template #nav-bar-content-before>
      <nav class="rf-top" v-if="home" :aria-label="english ? 'Main navigation' : '主导航'">
        <a v-for="item in nav" :key="item.href" :href="item.href">{{ item.label }}</a>
      </nav>
    </template>
    <template #nav-bar-content-after>
      <a
        :href="otherLanguage"
        :hreflang="english ? 'zh-CN' : 'en'"
        :aria-label="english ? '切换至中文' : 'Switch to English'"
        class="rf-language"
        >{{ english ? '中' : 'EN' }}</a
      >
      <a v-if="home" :href="withBase(prefix + '/guide/quick-start')" class="rf-start"
        >{{ english ? 'Quick start' : '快速接入' }}<span aria-hidden="true">↗</span></a
      >
    </template>
    <template #nav-screen-content-before>
      <nav class="rf-phone-top" v-if="home">
        <a v-for="item in nav" :key="item.href" :href="item.href">{{ item.label }}</a>
      </nav>
    </template>
    <template #doc-before>
      <nav class="rf-crumbs" :aria-label="english ? 'Breadcrumb' : '面包屑导航'">
        <ol>
          <li>
            <a :href="withBase(prefix + '/')">{{ english ? 'Home' : '首页' }}</a>
          </li>
          <li v-if="section">
            <a :href="withBase(prefix + section.path)">{{ english ? section.en : section.zh }}</a>
          </li>
          <li aria-current="page">{{ page.title }}</li>
        </ol>
      </nav>
      <p class="rf-doc-version">
        <a :href="withBase(prefix + '/guide/migration')"
          >{{ english ? 'Docs for' : '文档版本' }} {{ theme.docVersion }}</a
        >
      </p>
    </template>
  </DefaultTheme.Layout>
</template>
