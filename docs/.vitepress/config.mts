import { fileURLToPath } from 'node:url';
import { defineConfigWithTheme, type DefaultTheme } from 'vitepress';
import { MermaidMarkdown } from 'vitepress-plugin-mermaid';
import metadata from '../../package.json';
import { configureMarkdown } from './markdown';
import { boostSearchDocument, tokenizeSearch } from './search';

const apiPage = /(^|\/)api\//;

export default defineConfigWithTheme<DefaultTheme.Config & { docVersion?: string }>({
  base: '/resource-fallback/',
  title: 'Resource Fallback',
  description: '为 Vite 和 Webpack 构建产物提供运行时重试、多 CDN 回退和回源。',

  head: [['link', { rel: 'icon', href: '/resource-fallback/logo.svg' }]],

  lastUpdated: true,
  cleanUrls: true,

  transformPageData(page) {
    const { relativePath, frontmatter } = page;
    if (apiPage.test(relativePath)) {
      frontmatter.outline ??= [2, 3];
      frontmatter.pageClass = 'rf-api-page';
      const english = relativePath.startsWith('en/');
      const names = {
        index: ['函数与工具', 'Functions and helpers'],
        types: ['类型与接口', 'Types and interfaces'],
        'service-worker': ['Service Worker 工具', 'Service Worker helpers'],
      };
      const key = relativePath.split('/').pop()?.replace('.md', '') as keyof typeof names;
      if (names[key]) page.title = frontmatter.title = names[key][english ? 1 : 0];
    }
    if (/(^|\/)reference\//.test(relativePath)) frontmatter.pageClass = 'rf-api-page';
  },

  srcExclude: [
    'superpowers/**',
    'experience-report.zh-CN.md',
    'sw-resource-fallback-comparison.zh-CN.md',
  ],

  markdown: {
    lineNumbers: true,
    theme: { light: 'github-light', dark: 'github-dark-default' },
    config(md) {
      MermaidMarkdown(md, {});
      configureMarkdown(md);
    },
  },

  themeConfig: {
    docVersion: metadata.version,
    logo: '/logo.svg',
    socialLinks: [
      {
        icon: {
          svg: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .8a11.45 11.45 0 0 0-3.62 22.31c.57.11.78-.24.78-.55v-2.14c-3.2.7-3.87-1.36-3.87-1.36-.52-1.32-1.27-1.67-1.27-1.67-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.75 2.69 1.25 3.34.96.11-.74.4-1.25.73-1.54-2.55-.29-5.23-1.27-5.23-5.66 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .96-.31 3.15 1.17a10.8 10.8 0 0 1 5.74 0c2.2-1.48 3.16-1.17 3.16-1.17.62 1.58.23 2.75.1 3.04.74.8 1.18 1.83 1.18 3.08 0 4.4-2.68 5.37-5.24 5.66.41.36.78 1.06.78 2.14v3.13c0 .31.2.66.79.55A11.45 11.45 0 0 0 12 .8Z"/></svg>',
        },
        ariaLabel: 'GitHub',
        link: 'https://github.com/ben-lau/resource-fallback',
      },
    ],
    search: {
      provider: 'local',
      options: {
        miniSearch: {
          options: { tokenize: tokenizeSearch },
          searchOptions: {
            fuzzy: false,
            prefix: true,
            combineWith: 'AND',
            boostDocument: boostSearchDocument,
          },
        },
        locales: {
          root: {
            translations: {
              button: { buttonText: '搜索文档', buttonAriaLabel: '搜索文档' },
              modal: {
                displayDetails: '显示详情',
                resetButtonTitle: '清除搜索',
                backButtonTitle: '返回',
                noResultsText: '没有找到结果',
                footer: {
                  selectText: '打开',
                  selectKeyAriaLabel: '回车键',
                  navigateText: '切换结果',
                  navigateUpKeyAriaLabel: '向上键',
                  navigateDownKeyAriaLabel: '向下键',
                  closeText: '关闭',
                  closeKeyAriaLabel: 'Esc 键',
                },
              },
            },
          },
        },
      },
    },
    editLink: {
      pattern: sourceEditLink,
    },
  },

  locales: {
    root: {
      label: '简体中文',
      lang: 'zh-CN',
      themeConfig: {
        nav: zhNav(),
        sidebar: chapters('zh'),
        outline: { label: '本页目录' },
        lastUpdated: { text: '最后更新' },
        editLink: {
          text: '在 GitHub 上编辑此页',
          pattern: sourceEditLink,
        },
        docFooter: { prev: '上一篇', next: '下一篇' },
        returnToTopLabel: '返回顶部',
        sidebarMenuLabel: '文档目录',
        darkModeSwitchLabel: '外观',
        darkModeSwitchTitle: '切换到夜间模式',
        lightModeSwitchTitle: '切换到日间模式',
        langMenuLabel: '切换语言',
      },
    },
    en: {
      label: 'English',
      lang: 'en-US',
      description:
        'Runtime retries, CDN fallback, and origin recovery for Vite and Webpack builds.',
      themeConfig: {
        nav: enNav(),
        sidebar: chapters('en'),
        editLink: {
          text: 'Edit this page on GitHub',
          pattern: sourceEditLink,
        },
      },
    },
  },

  vite: {
    // The default outline's trailing scroll callback can run after the article unmounts.
    // Keep progress and active headings in one component with a shared lifetime.
    resolve: {
      alias: [
        {
          find: /^\.\/VPDocAsideOutline\.vue$/,
          replacement: fileURLToPath(
            new URL('./theme/journal/ReadingProgress.vue', import.meta.url),
          ),
        },
      ],
    },
    optimizeDeps: {
      include: ['mermaid'],
    },
  },
});

function zhNav(): DefaultTheme.NavItem[] {
  return [
    { text: '指南', link: '/guide/', activeMatch: '/guide/' },
    {
      text: '深入',
      items: [
        { text: '开发经验', link: '/experience/' },
        { text: '版本演进', link: '/experience/evolution' },
        { text: '工作原理', link: '/design/architecture' },
        { text: 'SW 设计对比', link: '/design/sw-comparison' },
      ],
    },
    { text: 'API', link: '/reference/', activeMatch: '/(api|reference)/' },
    { text: '更新日志', link: '/changelog' },
  ];
}

function enNav(): DefaultTheme.NavItem[] {
  return [
    { text: 'Guide', link: '/en/guide/', activeMatch: '/en/guide/' },
    {
      text: 'Deep Dive',
      items: [
        { text: 'Dev Experience', link: '/en/experience/' },
        { text: 'Evolution', link: '/en/experience/evolution' },
        { text: 'How it works', link: '/en/design/architecture' },
        { text: 'SW Design', link: '/en/design/sw-comparison' },
      ],
    },
    { text: 'API', link: '/en/reference/', activeMatch: '/en/(api|reference)/' },
    { text: 'Changelog', link: '/en/changelog' },
  ];
}

function chapters(locale: 'zh' | 'en'): DefaultTheme.SidebarItem[] {
  const english = locale === 'en';
  const root = english ? '/en/' : '/';
  function group(
    zh: string,
    en: string,
    items: Array<[string, string, string]>,
    section = 'guide',
  ) {
    return {
      text: english ? en : zh,
      collapsed: true,
      items: items.map(([path, chinese, translated]) => ({
        text: english ? translated : chinese,
        link: root + (section ? section + '/' : '') + path,
      })),
    };
  }
  return [
    group('开始使用', 'Getting started', [
      ['', '指南导览', 'Guide overview'],
      ['introduction', '简介', 'Introduction'],
      ['coverage', '覆盖范围与限制', 'Coverage and limits'],
      ['compatibility', '兼容性', 'Compatibility'],
      ['quick-start', '快速开始', 'Quick start'],
      ['recovery-lab', '翻页故障实验', 'Page turn lab'],
    ]),
    group('构建工具集成', 'Build integrations', [
      ['vite', 'Vite', 'Vite'],
      ['webpack', 'Webpack', 'Webpack'],
      ['manual-integration', '手动集成', 'Manual integration'],
    ]),
    group('上线与运维', 'Production', [
      ['configuration', '配置参考', 'Configuration'],
      ['deployment', '生产部署', 'Deployment'],
      ['service-worker', 'Hybrid Service Worker', 'Hybrid Service Worker'],
      ['sw-operations', 'SW 运维', 'SW operations'],
      ['runtime-events', '运行时事件', 'Runtime events'],
      ['csp-sri', 'CSP 与 SRI', 'CSP and SRI'],
      ['migration', '升级与迁移', 'Upgrading'],
    ]),
    group('排查与验证', 'Diagnose and verify', [
      ['troubleshooting', '故障排查', 'Troubleshooting'],
      ['url-preview', 'URL 前缀预览', 'URL prefix preview'],
      ['best-practices', '最佳实践', 'Best practices'],
    ]),
    group(
      '架构设计',
      'Architecture',
      [
        ['', '设计导览', 'Design overview'],
        ['architecture', '工作原理', 'How it works'],
        ['sw-comparison', 'SW 资源回退对比', 'SW fallback comparison'],
      ],
      'design',
    ),
    group(
      '开发经验',
      'Engineering',
      [
        ['', '概述', 'Overview'],
        ['evolution', '版本演进', 'Evolution'],
        ['highlights', '工程亮点', 'Highlights'],
        ['challenges', '技术难点', 'Challenges'],
        ['comparison', '开源方案对比', 'OSS comparison'],
        ['case-studies', '问题案例', 'Case studies'],
        ['principles', '可复用原则', 'Principles'],
      ],
      'experience',
    ),
    group(
      'API 使用指南',
      'API guides',
      [
        ['', '按任务查找', 'Choose an API'],
        ['runtime', '浏览器运行时', 'Browser runtime'],
      ],
      'reference',
    ),
    group(
      '完整类型参考',
      'Type reference',
      [
        ['README', '模块概览', 'Modules'],
        ['', '函数与工具', 'Functions and helpers'],
        ['types', '类型与接口', 'Types and interfaces'],
        ['service-worker', 'Service Worker 工具', 'Service Worker helpers'],
      ],
      'api',
    ),
  ];
}

function sourceEditLink({ relativePath }: { relativePath: string }) {
  const match = relativePath.match(/^(?:en\/)?api\/(README|index|types|service-worker)\.md$/);
  const path = match
    ? 'packages/core/src/' + (match[1] === 'README' ? 'index' : match[1]) + '.ts'
    : 'docs/' + relativePath;
  return 'https://github.com/ben-lau/resource-fallback/edit/main/' + path;
}
