---
title: 生产部署
description: 对齐 CDN 与源站路径，发布同一份构建产物，部署外链 runtime，并验证回退与回滚。
outline: [2, 3]
---

# 生产部署

先把同一份构建产物放到每个候选的正确路径，再发布引用它们的 HTML。以下示例以 `/app/` 子目录为例。

## 对齐发布路径 {#paths}

| 项目                                      | 示例值                                           |
| ----------------------------------------- | ------------------------------------------------ |
| 页面地址                                  | `https://app.example.com/app/`                   |
| Vite `base` / Webpack `output.publicPath` | `https://cdn1.example.com/app/`                  |
| 规则 `base`                               | `https://cdn1.example.com/app/`                  |
| 回退前缀                                  | `https://cdn2.example.com/app/`、`/app/`         |
| 构建文件                                  | `assets/app-HASH.js`                             |
| 源站必须提供                              | `https://app.example.com/app/assets/app-HASH.js` |

```ts
resourceFallback({
  rules: [
    {
      base: 'https://cdn1.example.com/app/',
      urls: ['https://cdn2.example.com/app/', '/app/'],
      retry: { max: 1 },
    },
  ],
});
```

回退替换整个 `base`，保留 `assets/app-HASH.js`。`'/'` 指页面源站根目录；部署在 `/app/` 时应使用 `'/app/'`。可用 [URL 前缀预览器](./url-preview.md)核对。

## 发布与保留旧文件 {#release}

1. 只构建一次，把同一批带 hash 的 JS、CSS 和子资源同步到所有 CDN 与源站。使用 SRI 时，各端文件内容必须一致。
2. 逐一检查候选地址能返回真实资源、正确的 `Content-Type`，并满足实际需要的 CORS 与 CSP。
3. 候选就绪后再发布 HTML。保留旧版本 hash 文件，覆盖仍可能持有旧 HTML 或打开旧页面的客户端；保留时长由业务缓存与会话周期决定。
4. 用旧页面触发一次尚未加载的路由，验证旧 chunk 仍可下载。回滚时先确认旧资源仍在，再恢复对应 HTML 与配置。

源站的回退路径必须直接提供文件，不能再次转发到同一个故障 CDN。静态目录缺文件时返回真实 404，避免 SPA 路由兜底返回 HTML 200。

## 部署外链 runtime {#external-runtime}

设置 `externalRuntime: true` 后，Vite 和 Webpack 会在构建目录生成 `__rf/runtime.<hash>.js`。将这个文件与 HTML 一起发布到页面所在站点。文件名随内容变化，HTML 可以引用与本次构建匹配的 runtime。

自动安装依赖生成的经典 `<script>` 和它的 `data-rf-config` 引用。若自行以模块方式加载 runtime，请在应用入口运行前显式调用 `window.__RF__.install(config)`。

应用资源使用 `/app/` 等同源绝对前缀时，外链 runtime 的 URL 也会以该前缀开头。应用资源使用 CDN 或相对前缀时，runtime URL 按生成的 HTML 文件位置计算。若 SPA 将同一个 HTML 用于不同层级的路由，可以使用同源绝对前缀，或显式指定 runtime URL。若 `<base href>` 改变了生成地址的解析结果，可用 `externalRuntimePath` 指定完整的自托管 URL。

默认的 `head-prepend` 会把 runtime 放在 `<head>` 的前部。选择 `head-append` 时，请确保应用入口在 runtime 完成安装后执行。

### 自托管 runtime

`externalRuntimePath` 指定由你部署的 URL。使用与插件版本一致的 `@resource-fallback/core`，通过 `getRuntimeCode()` 导出 runtime 文件。启用 `enableDev` 的 Vite 开发服务也可以通过 `public/` 提供这个文件。

```bash
pnpm add -D @resource-fallback/core
```

```js
// scripts/copy-rf-runtime.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { getRuntimeCode } from '@resource-fallback/core';

await mkdir('public/__rf', { recursive: true });
await writeFile('public/__rf/runtime.js', getRuntimeCode());
```

```ts
resourceFallback({
  externalRuntime: true,
  externalRuntimePath: '/app/__rf/runtime.js',
  rules: [
    {
      base: 'https://cdn1.example.com/app/',
      urls: ['https://cdn2.example.com/app/', '/app/'],
    },
  ],
});
```

Vite 会把 `public/` 文件复制到输出目录。Webpack 项目可在发布步骤把文件部署到对应 URL。升级时应同步更新自托管文件，避免新 HTML 引用仍在缓存中的旧 runtime。检查外链 runtime 能先于应用入口完成安装，且实际的 `script-src` 允许该文件和脚本资源来源。

## 每响应 nonce {#nonce}

`nonce` 是字符串配置，插件不会自动生成动态值。需要每响应 nonce 时：

1. 构建配置使用专用占位值，例如 `nonce: '__RF_NONCE__'`。
2. 服务端或边缘层为每次 HTML 响应生成新的安全随机值，把注入标签的占位值替换为该值。
3. 同一响应的 CSP `script-src` 使用相同的 `'nonce-值'`，并允许实际使用的资源来源。
4. 确认 HTML 缓存层不会把旧 nonce 的 HTML 与新 CSP 响应头混用。

对于没有响应转换的静态托管，可以使用[外链 runtime](./csp-sri.md#external-runtime) 或 CSP hash 授权。

## 发布验收 {#verification}

| 场景             | 必须确认                                     |
| ---------------- | -------------------------------------------- |
| 主 CDN 正常      | 资源首次成功，无恢复事件                     |
| 主 CDN 屏蔽      | 备用 CDN 实际成功；事件与 Network 对应       |
| CDN 都屏蔽       | 源站路径、正文、MIME 正确                    |
| 全部候选失败     | 入口降级或路由错误边界可见，无无限刷新       |
| 旧页面加载新路由 | 旧 hash 文件仍可下载                         |
| Hybrid SW        | 首次访问与受控页面、冷缓存与已有缓存分别验证 |

故障验证步骤见[快速开始](./quick-start.md#验证)；SW 更新和停用见 [SW 运维](./sw-operations.md)。
