import DefaultTheme from 'vitepress/theme';
import { defineAsyncComponent } from 'vue';
import ChapterPlate from './journal/ChapterPlate.vue';
import DocsLayout from './DocsLayout.vue';
import UrlPrefixPreview from './UrlPrefixPreview.vue';
import './theme.css';
import './docs.css';
import './tools.css';
import './journal/reading.css';
import './journal/experiments.css';

export default {
  extends: DefaultTheme,
  Layout: DocsLayout,
  enhanceApp({ app }) {
    app.component(
      'Mermaid',
      defineAsyncComponent(() => import('./Diagram.vue')),
    );
    app.component('UrlPrefixPreview', UrlPrefixPreview);
    app.component('ChapterPlate', ChapterPlate);
    app.component(
      'InstallLab',
      defineAsyncComponent(() => import('./journal/InstallLab.vue')),
    );
    app.component(
      'StyleWipe',
      defineAsyncComponent(() => import('./journal/StyleWipe.vue')),
    );
    app.component(
      'EventReader',
      defineAsyncComponent(() => import('./journal/EventReader.vue')),
    );
    app.component(
      'RetryBudget',
      defineAsyncComponent(() => import('./journal/RetryBudget.vue')),
    );
    app.component(
      'WorkerLab',
      defineAsyncComponent(() => import('./journal/WorkerLab.vue')),
    );
    app.component(
      'Milestones',
      defineAsyncComponent(() => import('./journal/Milestones.vue')),
    );
    app.component(
      'SymbolFinder',
      defineAsyncComponent(() => import('./journal/SymbolFinder.vue')),
    );
  },
};
