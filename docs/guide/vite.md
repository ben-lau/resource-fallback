---
title: Vite 集成
---

# Vite 集成

`@resource-fallback/vite-plugin` 是 Vite 4+ 插件，为 Vite 构建产物（同步 JS/CSS、异步 chunk）提供运行时重试与多 CDN 回退；对 `modulepreload` 失败则提供受控的错误阻止与规则闸门，不直接替换 preload URL。

## 安装

```bash
pnpm add -D @resource-fallback/vite-plugin
```

## 基本配置

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import resourceFallback from '@resource-fallback/vite-plugin';

export default defineConfig({
  base: 'https://cdn.example.com/',
  plugins: [
    resourceFallback({
      rules: [
        {
          base: 'https://cdn.example.com/',
          urls: [
            'https://cdn-backup.example.com/',
            '/', // 回源
          ],
        },
      ],
    }),
  ],
});
```

::: tip 重要
Vite `base` 应当与 `rules[].base`（rule `base`）保持一致，确保构建产物的 URL 能被规则匹配。
:::

完整配置选项见 [配置参考](./configuration.md)。

## 工作原理

插件在构建时按下面的顺序工作：

### 1. `configResolved`：比较规范化后的 Vite base 与规则 base

插件先在 `configResolved` 阶段读取 Vite 最终解析后的 `base`，再和每条 `rules[].base` 做同样的尾斜杠规范化比较。

- 若规范化后的 Vite `base` 与至少一条 rule `base` 相等，才会继续启用后续的 URL 改写
- 若不匹配，则 `writeBundle` 中的动态 import 改写会直接跳过，避免把非 CDN 构建误写成外域地址

### 2. 在渲染阶段接入动态导入

插件在 \`renderChunk\` 中识别浏览器 ES 构建内指向已输出 chunk 的字面量动态导入。它保留原生 \`import()\`，让 Vite 继续生成预加载依赖，并把改写纳入文件哈希和 sourcemap 的生成流程。

首轮沿用构建器解析出的地址。恢复根据该构建的资源 URL 选规则，多个规则可以共存。关停或缺少运行时时，导入仍由原生加载器执行。SSR 和库构建沿用自己的动态导入。

### 3. 按需生成 Service Worker 资源

开启 \`serviceWorker\` 时，\`generateBundle\` 发出 \`rf-sw.js\` 和 \`manifest.json\`。

### `window.__RF__.url(filename)` 的当前语义

`window.__RF__.url(filename)` 只会把文件名和**第一条已编译规则**的 `base` 拼接成首轮 URL。它不会查看当前熔断状态，也不会在页面运行时先跳过某个 host。

### `window.__RF__.load(filename)` 的恢复语义

`window.__RF__.load(filename)` 会先解析出初始 URL，再把 retry / fallback / deadline / cancellation 交给共享的 `RecoveryCoordinator`。它还会使用规范化后的 sharing key，让同一 owner 对同一逻辑资源的并发加载共享同一个 recovery Promise。

### 4. `transformIndexHtml`：注入运行时与 preconnect 标签

`transformIndexHtml` 会在 `<head>` 注入：

- `<link rel="preconnect">` 标签
- `<script>` 内联运行时 IIFE 和 `install(config)` 调用

### vite:preloadError 处理

运行时监听 Vite 的 `vite:preloadError` 事件。当 modulepreload 失败时：

- 读取 `event.payload`
- 提取出的 URL 若匹配已配置的 rule，就调用 `event.preventDefault()`
- 这里不会直接更新熔断器状态、发出恢复事件，也不会自己选下一个 fallback URL
- CSS `<link>` 失败仍然由 Observer 负责处理；这里的职责只是阻止 Vite 在 managed failure 上继续抛错

## 配置示例

```ts
resourceFallback({
  rules: [
    {
      base: 'https://cdn.example.com/',
      urls: ['https://cdn-backup.example.com/', 'https://static.mysite.com/', '/'],
      retry: { max: 2, baseDelay: 300, maxDelay: 3000, jitter: true },
      circuit: { threshold: 3, cooldown: 30000 },
    },
  ],
  debug: 'auto',
  sri: 'strip',
  nonce: 'my-csp-nonce',
  injectPreconnect: true,
  htmlInject: 'head-prepend',
});
```

## 与 @vitejs/plugin-legacy 配合

若项目使用 `@vitejs/plugin-legacy` 生成 SystemJS 格式的 legacy bundle，运行时会自动安装 SystemJS adapter，通过 hook `System.constructor.prototype.instantiate` 为 legacy 入口和异步 chunk 提供回退能力。

```ts
import legacy from '@vitejs/plugin-legacy';
import resourceFallback from '@resource-fallback/vite-plugin';

export default defineConfig({
  base: 'https://cdn.example.com/',
  plugins: [
    legacy({ targets: ['defaults', 'not IE 11'] }),
    resourceFallback({
      rules: [{ base: 'https://cdn.example.com/', urls: ['/'] }],
    }),
  ],
});
```

## Vite Dev 模式

默认情况下插件在 `dev` 模式不激活（`enableDev: false`）。Vite dev server 使用原生 ESM，动态 import 失败无法拦截。

::: warning 验证方式
请使用 `vite build && vite preview` 验证回退逻辑。设置 `enableDev: true` 会在 dev 模式下也注入运行时，但仅同步 `<script>` / `<link>` 的 error 事件有效。
:::

## 同步/异步覆盖

| 场景                       | Vite (build/preview)                         | Vite (dev) |
| -------------------------- | -------------------------------------------- | ---------- |
| 同步 `<script>` / `<link>` | ✓ Observer                                   | ✓ Observer |
| 异步 chunk（`import()`）   | ✓ `__RF__.load` + `writeBundle` 改写         | ✗          |
| CSS 动态注入               | ✓ Observer                                   | ✓ Observer |
| SystemJS（legacy bundle）  | ✓ `instantiate` hook                         | —          |
| 图片 / 字体 / 媒体资源     | ✓ Hybrid SW（opt-in）                        | ✗          |
| CSS `url()` / `@font-face` | ✓ Hybrid SW（opt-in）                        | ✗          |
| CSS `@import`              | ✓ Hybrid SW（需 CSS referrer 命中 manifest） | ✗          |

## 相关文档

- [快速开始](./quick-start.md)
- [Hybrid Service Worker](./service-worker.md)
- [运行时事件](./runtime-events.md)
