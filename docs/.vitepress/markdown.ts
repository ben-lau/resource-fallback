import type { MarkdownRenderer } from 'vitepress';
import { localizeApi } from './api-text';
import { localizeChangelog } from './release-text';

const apiPage = /(^|\/)api\//;

// Estimate line length in half-width characters for labels and titles.
const measure = (text: string) => text.replace(/\p{Script=Han}/gu, 'xx').length;
const metadataHeader =
  /^(字段名?|类型|默认值|事件名?|包|接口|Field|Type|Default|Event|Package|Interface|detail(?: fields)?)$/i;

export function configureMarkdown(md: MarkdownRenderer) {
  // VitePress has already expanded the shared Markdown includes at this point.
  md.core.ruler.before('block', 'resource-fallback-localize', (state) => {
    const path = state.env.relativePath ?? '';
    const english = path.startsWith('en/');
    if (apiPage.test(path)) state.src = localizeApi(state.src, english);
    if (/^(en\/)?changelog\.md$/.test(path)) state.src = localizeChangelog(state.src, english);
  });

  md.core.ruler.after('anchor', 'resource-fallback-api-titles', (state) => {
    const path = state.env.relativePath ?? '';
    if (!apiPage.test(path)) return;
    const english = path.startsWith('en/');
    if (!english) {
      // Translate headings after their IDs have been set so TypeDoc links stay valid.
      const labels: Record<string, string> = {
        Modules: '模块',
        Interfaces: '接口',
        Variables: '变量',
        Functions: '函数',
        Properties: '属性',
        Extends: '继承',
        'Inherited from': '继承自',
        'Type Aliases': '类型别名',
        'Type Parameters': '类型参数',
        Parameters: '参数',
        Returns: '返回值',
        Example: '示例',
        References: '引用',
      };
      state.tokens.forEach((token, i) => {
        if (token.type !== 'heading_open') return;
        const inline = state.tokens[i + 1];
        if (!inline || !Object.hasOwn(labels, inline.content)) return;
        const text = inline.children?.find((child) => child.type === 'text');
        inline.content = labels[inline.content];
        if (text) text.content = inline.content;
      });
    }
    const names: Record<string, [string, string]> = {
      index: ['函数与工具', 'Functions and helpers'],
      types: ['类型与接口', 'Types and interfaces'],
      'service-worker': ['Service Worker 工具', 'Service Worker helpers'],
    };
    const key = path.split('/').pop()?.replace('.md', '') ?? '';
    const heading = state.tokens.findIndex(
      (token) => token.type === 'heading_open' && token.tag === 'h1',
    );
    const inline = state.tokens[heading + 1];
    if (heading < 0 || !names[key] || !inline) return;
    const text = inline.children?.find((token) => token.type === 'text');
    if (text) text.content = names[key][english ? 1 : 0];
    inline.content = names[key][english ? 1 : 0];
  });

  // Attach real column labels at build time, so mobile tables work without JavaScript.
  md.core.ruler.after('anchor', 'resource-fallback-option-tables', (state) => {
    const cellText = (index: number) => {
      const inline = state.tokens[index + 1];
      return (
        inline.children
          ?.map((child) => child.content)
          .join('')
          .trim() ?? inline.content
      );
    };
    let headers: string[] = [];
    let table: (typeof state.tokens)[number] | undefined;
    let column = 0;
    for (let index = 0; index < state.tokens.length; index++) {
      const token = state.tokens[index];
      if (token.type === 'table_open') {
        headers = [];
        table = token;
      }
      if (token.type === 'th_open') {
        headers.push(cellText(index));
        token.attrSet('role', 'columnheader');
        token.attrSet('scope', 'col');
      }
      if (token.type === 'tbody_open') {
        table?.attrJoin('class', 'rf-option-table');
        if (/^(字段|Field)$/.test(headers[0])) table?.attrJoin('class', 'rf-config-table');
        table?.attrSet('role', 'table');
        token.attrSet('role', 'rowgroup');
      }
      if (token.type === 'thead_open') token.attrSet('role', 'rowgroup');
      if (token.type === 'tr_open') {
        column = 0;
        token.attrSet('role', 'row');
      }
      if (token.type === 'td_open') {
        const label = headers[column] ?? '';
        // Preserve short row keys, status labels and metadata. Descriptions can
        // still wrap between code spans, even when they occupy the first column.
        if (metadataHeader.test(label) || measure(cellText(index)) <= (column === 0 ? 36 : 16))
          token.attrJoin('class', 'rf-compact');
        token.attrSet('data-label', label);
        column++;
        token.attrSet('role', 'cell');
      }
    }
  });
  md.renderer.rules.table_open = (tokens, index, options, _env, renderer) => {
    return (
      '<div class="rf-table-scroll" tabindex="0">' + renderer.renderToken(tokens, index, options)
    );
  };
  md.renderer.rules.table_close = (tokens, index, options, _env, renderer) =>
    renderer.renderToken(tokens, index, options) + '</div>\n';
  md.renderer.rules.td_open = (tokens, index, options, _env, renderer) =>
    renderer.renderToken(tokens, index, options) + '<div class="rf-cell-value">';
  md.renderer.rules.td_close = (tokens, index, options, _env, renderer) =>
    '</div>' + renderer.renderToken(tokens, index, options);

  md.core.ruler.after('anchor', 'resource-fallback-doc-header', (state) => {
    const { tokens } = state;
    const title = tokens.findIndex(
      (token) => token.type === 'heading_open' && token.tag === 'h1' && token.level === 0,
    );
    if (title === -1) return;

    const longTitle = measure(tokens[title + 1].content) > 40;
    const afterTitle = title + 3;
    const shortLead =
      tokens[afterTitle]?.type === 'paragraph_open' &&
      measure(tokens[afterTitle + 1].content) <= 210;

    // The shared API breadcrumb already links to the module overview.
    const moduleNav =
      apiPage.test(state.env.relativePath ?? '') &&
      title === 3 &&
      tokens[0].type === 'paragraph_open' &&
      tokens[1].content.startsWith('[@resource-fallback/core](README.md) / ');
    const start = moduleNav ? 0 : title;
    const end = shortLead ? afterTitle + 3 : afterTitle;
    const open = new state.Token('html_block', '', 0);
    open.content = `<header class="rf-doc-header${longTitle ? ' rf-doc-header--long' : ''}">\n`;
    const close = new state.Token('html_block', '', 0);
    close.content = '<ChapterPlate />\n</header>\n';
    // Read the final anchor IDs from the same tokens as the TypeDoc headings.
    if (apiPage.test(state.env.relativePath ?? '')) {
      const entries = tokens.flatMap((token, index) => {
        if (token.type !== 'heading_open' || token.tag !== 'h3') return [];
        const id = token.attrGet('id');
        const label = tokens[index + 1].content.replaceAll('\\_', '_');
        return id ? [[label, id]] : [];
      });
      if (entries.length) {
        close.content += `<SymbolFinder :entries="${md.utils.escapeHtml(JSON.stringify(entries))}" />\n`;
      }
    }
    tokens.splice(end, 0, close);
    tokens.splice(start, title - start, open);
  });
  md.core.ruler.after('anchor', 'resource-fallback-api-anchor', (state) => {
    if (!/(^|\/)api\/types\.md$/.test(state.env.relativePath ?? '')) return;

    // TypeDoc links to a suffixed re-export anchor while VitePress uses the heading slug.
    const index = state.tokens.findIndex((token) => token.attrGet('id') === 'htmltagattributes');
    if (index === -1 || state.tokens.some((token) => token.attrGet('id') === 'htmltagattributes-1'))
      return;

    const alias = new state.Token('html_block', '', 0);
    alias.content = '<span id="htmltagattributes-1" aria-hidden="true"></span>\n';
    state.tokens.splice(index, 0, alias);
  });
}
