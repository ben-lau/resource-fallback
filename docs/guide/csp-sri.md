---
title: CSP 与 SRI
---

# CSP 与 SRI

resource-fallback 在设计时考虑了 Content Security Policy（CSP）和 Subresource Integrity（SRI）的兼容性，并提供三重 Kill Switch 用于线上紧急关停。

## CSP 支持

默认模式在 `<head>` 中注入一段运行 runtime 并调用 `install(...)` 的内联脚本。启用 `externalRuntime` 时，外链 runtime 读取 HTML 的 JSON 配置并安装。

::: tip 不需要 `unsafe-eval`
运行时 IIFE 的构建目标为 ES2019，动态加载使用浏览器原生 `import()`。
:::

### 方式一：nonce 支持

通过 `nonce` 选项为注入的 `<script>` 标签附加 CSP nonce。

```ts
resourceFallback({
  nonce: 'XYZ123',
  rules: [...],
});
```

对应的 CSP 策略：

```
script-src 'self' 'nonce-XYZ123' https://cdn1.example.com https://cdn2.example.com;
```

<span id="方式二-externalruntime-外链模式-自动初始化仍需-nonce"></span>

### 方式二：externalRuntime 外链模式 {#external-runtime}

静态站点可以在禁止内联脚本的 CSP 下使用外链模式。插件将配置写入 `<script type="application/json">` 数据块，由外链 runtime 自动读取并安装。Vite 和 Webpack 默认输出 `__rf/runtime.<hash>.js`。

```ts
resourceFallback({
  externalRuntime: true,
  rules: [...],
});
```

`script-src` 需要允许 runtime 和实际使用的脚本来源。同源 runtime 可由 `'self'` 授权，也可通过 `nonce` 授权。路径规则和自托管方式见[生产部署](./deployment.md#external-runtime)。

### externalRuntime 与 hooks

内联和外链模式都将构建配置序列化为数据。`hooks` 里的函数会在序列化时丢弃。

hooks 需要在 runtime 的**首次安装**时直接传入函数对象；插件已自动安装后，重复 `install()` 会被忽略。以下片段仅用于尚未安装的页面，完整启动顺序见[手动集成](./manual-integration.md)：

```ts
window.__RF__.install({
  rules: [...],
  hooks: {
    onError:    (e) => sentry.captureMessage('rf.error', e),
    onFallback: (e) => analytics.send('rf.fallback', e),
  },
});
```

自动注入场景可以使用 DOM `rf:*` 事件。

### 按资源类型配置 CSP

当 CSP 会限制对应资源类型的来源时，请把实际使用的主、备用资源来源加入相应 directive：

| 资源类型               | resource-fallback 路径         | 相关 CSP directive |
| ---------------------- | ------------------------------ | ------------------ |
| JavaScript             | 页面 Observer / 构建器 adapter | `script-src`       |
| 样式表与 CSS `@import` | 页面 Observer / Hybrid SW      | `style-src`        |
| 图片（含 CSS `url()`） | Hybrid SW                      | `img-src`          |
| 字体                   | Hybrid SW                      | `font-src`         |
| 音频与视频             | Hybrid SW                      | `media-src`        |

这张表只覆盖 CSP 来源限制；跨源字体和 Hybrid SW 的网络请求仍需满足 CORS、MIME、SRI 等浏览器安全约束。

配置中的 nonce 是构建期字符串。动态 nonce 需要服务端或边缘层为每次 HTML 响应替换占位值，并在 CSP 响应头使用同一个值。插件不会自动生成每响应 nonce；部署步骤见[生产部署](./deployment.md#nonce)。

## SRI 策略

SRI 校验取决于文件内容。同一份构建产物同步到不同 CDN 时，hash 应保持一致。Observer 创建恢复用的 `<script>` / `<link>` 时，按以下策略处理 `integrity`：

| 策略            | 行为                                                                                |
| --------------- | ----------------------------------------------------------------------------------- |
| `strip`（默认） | 创建恢复标签时不复制 `integrity`，包括同地址重试；恢复请求不再执行该标签的 SRI 校验 |
| `keep`          | 保留属性，浏览器校验不匹配时触发 error，继续下一个回退                              |
| `strict`        | 同 `keep`，语义化更明确                                                             |

```ts
resourceFallback({
  sri: 'strip', // 默认
  rules: [...],
});
```

::: warning 多 CDN SRI 前提
若需在所有 CDN 上保留 SRI，请确保**同一文件在所有 CDN 上的 hash 一致**（推荐：将构建产物同步到多个对象存储桶）。
:::

### SW 与 SRI 的限制

SW 只能返回不同响应，**不能修改**页面中原始标签上的 `integrity`、`nonce`、`crossorigin` 等属性。如果原始标签带有 SRI，而 fallback CDN 的内容 hash 不一致，浏览器仍会拒绝该响应。

## Kill Switch 三重机制

三种方式可在不发版的情况下紧急禁用运行时：

| 方式     | 示例                           | 适用场景                                                   |
| -------- | ------------------------------ | ---------------------------------------------------------- |
| 全局变量 | `window.__RF_DISABLE__ = true` | 在 runtime 前执行的带 nonce 内联脚本或已授权外链 bootstrap |
| 查询参数 | 访问 `?__rf=off`               | 临时排查问题                                               |
| Cookie   | `__rf_disable=1`               | 网关按会话/用户维度禁用                                    |

可通过配置自定义 kill-switch 名称：

```ts
resourceFallback({
  disableGlobals: ['__RF_DISABLE__', '__MY_DISABLE__'],
  disableQueryParam: '__rf',
  disableCookie: '__rf_disable',
  rules: [...],
});
```

::: info 严格匹配
kill-switch 全局变量仅接受 `true` / `1` / `'1'` / `'true'` 四种值触发禁用。cookie 匹配为精确相等，避免 `__rf_disable=10` 等误触。
:::

::: warning 严格 CSP 下的全局 Kill Switch
表中的“内联”设置也受 `script-src` 限制。请使用与 CSP 响应头、`resourceFallback({ nonce })` 相同的每响应 nonce（以下的 `XYZ123` 为占位值），并确保它在 runtime 前执行：

```html
<script nonce="XYZ123">
  window.__RF_DISABLE__ = true;
</script>
<!-- resource-fallback 注入的 runtime 位于其后 -->
```

若策略不允许任何内联 bootstrap，请将相同代码放入已被 `script-src` 授权、且在 runtime 前执行的外链脚本。
:::

## 完整配置示例

```ts
// CSP nonce 模式
resourceFallback({
  nonce: 'XYZ123',
  sri: 'strip',
  rules: [
    {
      base: 'https://cdn.example.com/',
      urls: ['https://cdn-backup.example.com/', '/'],
    },
  ],
});

// 外链 runtime 模式
resourceFallback({
  externalRuntime: true,
  sri: 'keep',
  rules: [...],
});
```

## 相关文档

- [配置参考](./configuration.md)
- [Hybrid Service Worker — SRI 限制](./service-worker.md#注意事项)
- [运行时事件 — hooks](./runtime-events.md#js-函数钩子)
