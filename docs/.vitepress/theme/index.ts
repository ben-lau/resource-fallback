import DefaultTheme from 'vitepress/theme';
import { defineAsyncComponent } from 'vue';
import DocsLayout from './DocsLayout.vue';
import UrlPrefixPreview from './UrlPrefixPreview.vue';
import './theme.css';
import './docs.css';
import './tools.css';

export default {
  extends: DefaultTheme,
  Layout: DocsLayout,
  enhanceApp({ app }) {
    app.component(
      'Mermaid',
      defineAsyncComponent(() => import('./Diagram.vue')),
    );
    app.component('UrlPrefixPreview', UrlPrefixPreview);
  },
};
