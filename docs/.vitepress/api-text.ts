// TypeDoc owns the signatures, links and identifiers. Only match full comment
// paragraphs so a changed upstream comment never silently keeps an old translation.
const en: Record<string, string> = {
  '日志与抛错统一使用的产品前缀。': 'Shared prefix used in log messages and errors.',
  '构建所有需要注入到 HTML 中的 `<script>` / `<link>` 标签描述。\nwebpack 和 vite 插件都调用此函数以确保输出一致的标记。':
    'Builds the `<script>` and `<link>` descriptors to inject into HTML. The Webpack and Vite plugins use this helper to produce the same markup.',
  '运行时配置会被序列化并内联；`rules` 在序列化前会规范化 `base`/`urls` 尾斜杠。':
    'The runtime configuration is serialized and inlined. The helper normalizes trailing slashes in each rule’s `base` and `urls` before serialization.',
  '恒等辅助函数——让用户在编写配置时获得类型检查和 IDE 悬浮提示。':
    'Returns the supplied configuration unchanged so your editor can check its types and show inline documentation.',
  '规范化 URL / 路径前缀的尾斜杠。\n空字符串与纯 `/` 保持原样；其余缺尾 `/` 或 `\\` 则补上 `/`。\n供 runtime、Vite 改写闸门与构建期序列化共用。':
    'Normalizes the trailing slash of a URL or path prefix. Empty strings and `/` stay unchanged. Other prefixes receive a final `/` unless they already end in `/` or `\\`. The runtime, Vite rewrite checks and build serializer share this helper.',
  '读取 IIFE 运行时文件内容。首次调用后缓存。':
    'Reads the browser IIFE and caches the result on the first call.',
  '返回 IIFE 运行时文件的绝对路径。': 'Returns the absolute path to the browser IIFE.',
  '读取 Service Worker 运行时代码。源码测试环境未构建时返回占位代码。':
    'Reads the worker runtime. Source tests receive placeholder code if the worker has yet to be built.',
  '返回 Service Worker 运行时文件的绝对路径。': 'Returns the absolute path to the worker runtime.',
  '拼接 asset 前缀与文件名。': 'Joins an asset prefix and filename.',
  '- 绝对 URL（`https?://` 或 `/` 开头）直接返回 filename\n - 空 filename 返回 prefix（标准化尾部斜杠）\n - 去掉 filename 的前导 `/`，确保 prefix 与 filename 之间恰好一个 `/`':
    '- Returns filenames starting with `http://`, `https://` or `/` unchanged.\n- Returns the normalized prefix for an empty filename.\n- Otherwise joins the two parts with exactly one slash.',
  '校验并规范化单条规则的 `base` / `urls` 尾斜杠。':
    'Validates a rule and normalizes the trailing slashes of its `base` and `urls`.',
  '构造带统一前缀的 Error，便于控制台检索与文档对齐。':
    'Creates an error with the shared prefix so it is easy to find in the console.',
  '将运行时配置序列化为可安全嵌入 `<script>` 的 JSON。\n序列化前会规范化 `rules[].base` / `urls` 的尾斜杠。':
    'Serializes the runtime configuration into JSON for embedding in a `<script>` tag. It first normalizes trailing slashes in `rules[].base` and `urls`.',
  "- `true` 始终打印日志\n- `false` 永不打印\n- 省略时采用 `auto`；omitting this option uses `auto`\n- `'auto'` 当 `localStorage.__RF_DEBUG__` 为真值时打印":
    "- `true` always logs.\n- `false` disables logging.\n- Omitting this option selects `'auto'`.\n- `'auto'` logs when `localStorage.__RF_DEBUG__` is truthy.",
  '值为 `1` 时禁用运行时的 cookie 名。默认 `__rf_disable`。':
    'Name of the cookie that disables the runtime when set to `1`. Defaults to `__rf_disable`.',
  '除 `__RF_DISABLE__` 外额外检查的全局 kill-switch 变量名。':
    'Additional global kill switches to check alongside `__RF_DISABLE__`.',
  '设为 `off` 时禁用运行时的 URL 查询参数名。默认 `__rf`。':
    'Name of the URL query parameter that disables the runtime when set to `off`. Defaults to `__rf`.',
  '在 dev/serve 模式下也注入运行时。默认 false。':
    'Also inject the runtime during development. Defaults to `false`.',
  '使用外链 runtime 读取 HTML 中的 JSON 配置并自动安装。\nVite 和 Webpack 构建默认输出 `__rf/runtime.<hash>.js`。默认 false。':
    'Load an external runtime that reads JSON from HTML and installs itself. Vite and Webpack emit `__rf/runtime.<hash>.js` by default when enabled. Off by default.',
  '[externalRuntime](#externalruntime-1) 的自托管 URL。指定后请自行部署同版本的 `getRuntimeCode()`。':
    'Self-hosted URL for [externalRuntime](#externalruntime-1). Deploy the output of `getRuntimeCode()` from the same package version.',
  '注入到 `<head>` 中的位置。默认 `head-prepend`（最前面）。':
    'Insertion point inside `<head>`. Defaults to `head-prepend`, before the other children.',
  '为每个 fallback host 注入 `<link rel=preconnect>`。默认 true。':
    'Inject `<link rel=preconnect>` for each fallback host. Defaults to `true`.',
  '附加到每个注入 `<script>` 的 CSP nonce。': 'CSP nonce applied to each injected `<script>`.',
  'Service Worker hybrid 资源回退配置。默认关闭。':
    'Hybrid Service Worker recovery settings. Disabled by default.',
  '构建期生成的资源 manifest，仅在 Service Worker 模式下使用。':
    'Asset manifest generated at build time. Only used in Service Worker mode.',
  "SRI 处理策略。默认 `'strip'`。": "Subresource integrity policy. Defaults to `'strip'`.",
  '熔断后的冷却时长（ms），到期后重新尝试该 host。默认 30000。':
    'Milliseconds to wait before trying a host again after its circuit opens. Defaults to `30000`.',
  '将熔断状态持久化到 `localStorage`，让同源下多个标签页共享已挂掉的 host 信息。\n其他页面在判断熔断和更新 host 状态时读取最新记录。\n设为 false 则仅在当前页面内存中保持熔断状态，tab 间互不影响。\n默认 true。存储不可用时优雅降级。':
    'Save circuit state in `localStorage` to share host failures across tabs on the same origin. Tabs read the latest entry when checking or updating a host. Set to `false` to keep each tab independent. Defaults to `true` and falls back to in-memory state if storage is unavailable.',
  'localStorage 中熔断条目的存活时长（ms）。超过此时间的条目在读取时自动丢弃，\n避免过期数据残留导致用户长时间无法正常加载。默认 120000（2 分钟）。':
    'Lifetime of a circuit entry in `localStorage`. Reads discard expired records so stale failures cannot block loading indefinitely. Defaults to `120000` ms (two minutes).',
  '同一 host 连续失败多少次后触发熔断。默认 5。':
    'Consecutive failures on one host required to open its circuit. Defaults to `5`.',
  '资源 URL 前缀（区分大小写）。用于：\n- 判断失败 URL 是否受本规则管辖（前缀匹配）\n- 剥路径后拼接到下一个候选\n- Vite 裸文件名拼出首轮 CDN URL':
    'Case-sensitive asset URL prefix. The library uses it to match failed URLs, move the remaining path to a candidate host and build the first CDN URL from a bare Vite filename.',
  '例如 `https://cdn.example.com/`。可与 `urls` 分离：`base` 是首轮前缀，`urls` 是回退链。':
    'For example, `https://cdn.example.com/`. The initial prefix goes in `base` and the fallback chain in `urls`.',
  '有序的候选 base URL 列表。当某 URL 的重试预算耗尽后，运行时会用下一个候选\n替换匹配的前缀。最后一个通常指向自建源站。':
    'Ordered list of candidate prefixes. When an address runs out of retries, the runtime replaces the matched prefix with the next candidate. The last entry usually points to your origin.',
  '每项应为 base URL 前缀，例如 `https://cdn.example.com/`。':
    'Use a base URL prefix for each entry, such as `https://cdn.example.com/`.',
  '插件构建时的配置选项。不在 [RuntimeConfig](#runtimeconfig) 中的字段仅供\nwebpack/vite 插件消费，序列化到浏览器前会被剥离。':
    'Build-time plugin options. Fields outside [RuntimeConfig](#runtimeconfig) are specific to Vite and Webpack. The plugins remove them before sending the configuration to the browser.',
  '首次重试前的初始延迟（ms）。默认 300。':
    'Milliseconds to wait before the first retry. Defaults to `300`.',
  '为每次延迟添加最多 25% 的随机抖动，分散重试风暴。默认 true。':
    'Vary each delay independently by up to ±25% to spread out simultaneous retries. Defaults to `true`.',
  '同一 URL 的重试预算。超过此次数后切换到下一个 URL。默认 2。':
    'Retries per URL before switching to the next address. Defaults to `2`.',
  '指数退避的延迟上限（ms）。默认 3000。':
    'Cap on the exponential delay before jitter, in milliseconds. Defaults to `3000`.',
  'Plugin injection serializes this object and drops functions. Live hooks only work\nwhen passed to the first manual install in the browser.\n[FallbackRule.base](#base) 必须为 string URL 前缀。':
    'The plugins serialize this object and drop functions. Live hooks only work on the first manual browser installation. [FallbackRule.base](#base) must be a URL prefix string.',
  '页面或 SW 恢复终止且没有可用资源时触发。\nFired when page or SW recovery ends without a usable resource.\n不会自动执行 `location.reload()` ——由业务决定如何兜底。':
    'Fires when page or worker recovery ends without a usable resource. The app chooses how to handle the failure. The library never calls `location.reload()` automatically.',
  'Cache API 策略。默认仅缓存 fallback 成功的非 opaque 2xx 响应。':
    'Cache API policy. By default, only non-opaque 2xx responses from successful fallback requests enter the cache.',
  '启用 CORS 探测以检测跨源 HTTP 错误（如 502/503）。默认 false。':
    'Probe with CORS to detect cross-origin HTTP errors such as 502 or 503. Defaults to `false`.',
  '开启后，SW 对 `no-cors` 请求先尝试 `cors` 模式（credentials: omit），\n如果 CDN 返回了 `Access-Control-Allow-Origin` 头，就能拿到真实状态码，\n非 2xx 响应会触发 retry/fallback。':
    'When enabled, the worker first tries `no-cors` requests in `cors` mode with `credentials: "omit"`. If the CDN sends a suitable `Access-Control-Allow-Origin` header, the worker can read the status and trigger recovery for non-2xx responses.',
  '如果 CDN 不支持 CORS，会自动降级回 `no-cors`（opaque 响应被接受）；\n此时仅网络级故障（DNS/连接失败）能触发 fallback，HTTP 错误无法检测。':
    'If the CDN lacks CORS support, the worker returns to `no-cors` and accepts opaque responses. Only network failures such as DNS or connection errors can trigger fallback because HTTP status is hidden.',
  '建议在 CDN 配置了 `Access-Control-Allow-Origin` 头时开启。':
    'Enable this option when your CDN sends a suitable `Access-Control-Allow-Origin` header.',
  '是否允许通过 CSS referrer 接管受控 `@import`。默认 true。':
    'Allow a CSS referrer to identify managed `@import` requests. Defaults to `true`.',
  'Service Worker 文件 URL。默认跟随 scope：`/` → `/rf-sw.js`，`/app/` → `/app/rf-sw.js`。':
    'Worker script URL. The default follows the scope, using `/rf-sw.js` for `/` and `/app/rf-sw.js` for `/app/`.',
  'Service Worker scope。默认 `/`。': 'Service Worker scope. Defaults to `/`.',
};
const zh: Record<string, string> = {
  'Options accepted by `buildInjectedTags()`. The Webpack plugin may add\n`webpackChunkLoadingGlobals`; application code normally only provides\n[PluginOptions](#pluginoptions) fields.':
    '`buildInjectedTags()` 接收的配置。Webpack 插件还可传入 `webpackChunkLoadingGlobals`，应用通常只需提供 [PluginOptions](#pluginoptions) 中的字段。',
  'Live callbacks for the first manual install; plugin serialization drops functions.':
    '首次手动安装时传入的回调函数。插件序列化配置时会移除函数。',
  'Maximum wait for an individual attempt and the whole recovery, in milliseconds.':
    '单次尝试和整次恢复的最长等待时间，单位为毫秒。',
  'Forwarded by the Webpack plugin to the page runtime.': '由 Webpack 插件传递给页面运行时。',
  'Browser runtime configuration.': '浏览器运行时配置。',
  'Enable Hybrid SW. Omitted/false disables it; an options object defaults enabled to true.':
    '启用 Hybrid SW。省略此项或传入 `false` 时关闭，传入配置对象时 `enabled` 默认为 `true`。',
  'Compatibility type from the retired resolver. Observe recovery through RuntimeHooks.':
    '旧版解析器的兼容类型。请使用 `RuntimeHooks` 观察恢复过程。',
  'Total attempts in the recovery session, including the initial request.':
    '本次恢复会话的总尝试次数，包含最初的请求。',
  "- `true` 始终打印日志\n- `false` 永不打印\n- 省略时采用 `auto`；omitting this option uses `auto`\n- `'auto'` 当 `localStorage.__RF_DEBUG__` 为真值时打印":
    "- `true` 始终打印日志\n- `false` 永不打印\n- 省略时采用 `auto`\n- `'auto'` 当 `localStorage.__RF_DEBUG__` 为真值时打印",
  'Plugin injection serializes this object and drops functions. Live hooks only work\nwhen passed to the first manual install in the browser.\n[FallbackRule.base](#base) 必须为 string URL 前缀。':
    '插件会序列化对象并移除函数。回调只在浏览器首次手动安装时生效。[FallbackRule.base](#base) 必须是字符串形式的 URL 前缀。',
  '页面或 SW 恢复终止且没有可用资源时触发。\nFired when page or SW recovery ends without a usable resource.\n不会自动执行 `location.reload()` ——由业务决定如何兜底。':
    '页面或 Service Worker 尝试恢复后仍无可用资源时触发。库不会自动调用 `location.reload()`，由应用决定如何处理。',
};

export function localizeApi(source: string, english: boolean) {
  const comments = english ? en : zh;
  return source
    .split(/(\n{2,})/)
    .map((block) => {
      const key = block.trim();
      if (Object.hasOwn(comments, key)) return comments[key];
      if (english) return block;
      return block.replace(/^Defined in: /gm, '定义于 ').replace(/^Re-exports /gm, '重新导出 ');
    })
    .join('');
}
