// Keep the release-please file as the source of truth for scope, order, version
// dates and links. A new entry appears in its original language until translated.
const zh: Record<string, string> = {
  '# Changelog': '# 更新日志',
  'All notable changes to this project will be documented in this file.':
    '这里记录每次发布中的重要变更。',
  'Packages (`@resource-fallback/core`, `@resource-fallback/vite-plugin`, `@resource-fallback/webpack-plugin`) are released with the same version number.':
    '核心库和两种构建插件（`@resource-fallback/core`、`@resource-fallback/vite-plugin`、`@resource-fallback/webpack-plugin`）使用相同版本号。',
  '### Features': '### 新功能',
  'diagnose fallback configuration during builds': '构建时诊断回退配置',
  'support automatic external runtime under CSP': '支持在 CSP 下自动加载外链运行时',
  '### Bug Fixes': '### 问题修复',
  'identify invalid external runtime JSON': '识别无效的外链运行时 JSON 配置',
  'finish failed upgrade handshakes promptly': '及时结束失败的升级握手',
  'negotiate upgrades over a message port': '通过消息端口协商升级',
  'fingerprint hybrid manifests from managed assets': '根据受管资源计算 Hybrid 清单指纹',
  'pin Playwright jobs to Ubuntu 24.04': '将 Playwright 任务固定在 Ubuntu 24.04 上',
  'retain sharing after malformed storage': '存储记录损坏后仍可共享熔断状态',
  'avoid replaying script execution after timeouts': '避免脚本超时后重复执行',
  'isolate rule circuits and release recovery sessions': '隔离各规则的熔断状态并释放恢复会话',
  'skip occupied candidates during recovery': '恢复时跳过已被占用的候选地址',
  'settle native stylesheet loaders after recovery': '恢复后向原生样式加载器传递最终结果',
  'honor declared asset and worker URL defaults': '按声明的默认值处理资源和 Worker 地址',
  'preserve native webpack loading outside recovery': '让不参与恢复的资源沿用 Webpack 原生加载流程',
  'bound recovery and return usable fallback responses': '限制恢复时长并返回可用的回退响应',
  'keep release and bypass state per client': '按客户端保存发布版本和绕过状态',
  'preserve legacy tabs during the first compatible update': '首次兼容升级时保留旧标签页的行为',
  'preserve native imports and hash rewritten chunks': '保留原生导入语义，为改写后的分块计算哈希',
  'support older esm targets and module mime failures':
    '兼容较早的 ESM 目标环境和模块 MIME 类型错误',
  'retain native loader options and chunk registration': '保留原生加载器选项和分块注册流程',
  '### Code Refactoring': '### 代码重构',
  'extract markdown rendering extensions': '提取 Markdown 渲染扩展',
  'add canonical resource identity': '统一资源标识',
  'add pure recovery state machine': '引入纯函数实现的恢复状态机',
  'add runtime ownership leases': '引入运行时资源所有权租约',
  'coordinate recovery sessions': '协调恢复会话',
  'seed coordinator from external failures': '将外部失败作为协调器的初始状态',
  'share same-entrance recovery sessions': '允许来自同一入口的调用共享恢复会话',
  'delegate runtime recovery to core coordinator': '将运行时恢复委托给核心协调器',
  'close recovery session reentrancy gaps': '补齐恢复会话的重入保护',
  'cover resource identity edge cases': '覆盖资源标识的边界情况',
  'expose injected tag options type': '导出标签注入选项类型',
  'harden recovery publication cleanup': '加强恢复结果发布后的清理',
  'settle mapped recovery failures': '向调用方传递映射后的恢复失败',
  'centralize runtime services': '集中管理运行时服务',
  'compile immutable runtime config': '将运行时配置编译为不可变对象',
  'join shared recovery admissions': '合并可共享的恢复请求',
  'connect adapters to shared lifecycle': '将各适配器接入统一生命周期',
  'delegate observer recovery to coordinator': '将观察器的恢复流程交给协调器',
  'make systemjs adapter disposable': '支持释放 SystemJS 适配器',
  'preserve webpack loading through coordinator': '在协调器中保留 Webpack 加载行为',
  'route vite imports through coordinator': '通过协调器处理 Vite 导入',
  'enforce stable chunk admission': '确保分块请求稳定进入恢复流程',
};
const en: Record<string, string> = {
  '修复 sw 在第一次也派发 success 事件的问题':
    'Stop the worker from emitting a success event on the first successful request',
  '修改 release-please 配置': 'Update the release-please configuration',
  '将 publish 和 docs 部署合并进 release-please workflow':
    'Move publishing and docs deployment into the release-please workflow',
  '规则收口为 string base，runtime 改用原生 import':
    'Require string prefixes in `base` and use native imports in the runtime',
  '`installWebpackAdapter` 返回 `{ dispose() }` 支持清理内部轮询定时器，修复测试环境定时器泄漏':
    'Return `{ dispose() }` from `installWebpackAdapter` to clear polling timers that used to leak in tests',
  '加固 `html-webpack-plugin` 检测逻辑（fallback to `getHooks`）':
    'Improve `html-webpack-plugin` detection by falling back to `getHooks`',
  '熔断器从全局单例改为每条规则独立持有——不同规则可配置不同的 `threshold` / `cooldown`，规则 A 的失败不会影响规则 B 的熔断状态':
    'Give each rule an independent circuit with its own `threshold` and `cooldown` so a failure under one rule leaves others untouched',
  '修复 `match` 与 `urls` 不一致时 fallback 路径解析错误：当 URL 通过 `match` 命中但不在 `urls` 列表中时，`urlIndex` 从 `-1` 开始而非 `0`':
    'Start `urlIndex` at `-1` when a URL matches `match` but is absent from `urls`, fixing candidate path resolution',
  '`resolve()` / `resolveBuiltUrl()` 内部使用 per-rule breaker 的 `isOpen` 跳过已熔断 host':
    'Skip open hosts using the rule’s `isOpen` check in `resolve()` and `resolveBuiltUrl()`',
  '`recordFailure` / `recordSuccess` 通过 `findPrepared` 查找匹配规则后再操作对应 breaker':
    'Have `recordFailure` and `recordSuccess` use `findPrepared` to update the matching rule’s circuit',
  '运行时增加 `dispose()` 方法，支持卸载所有页面监听器并清理 `window.__RF__` 全局状态':
    'Add runtime `dispose()` to remove page listeners and clear `window.__RF__`',
  '`installViteAdapter` 返回 `{ dispose() }`，移除 `vite:preloadError` 事件监听':
    'Return `{ dispose() }` from `installViteAdapter` to remove the `vite:preloadError` listener',
  '`installObserver` 返回 `{ dispose() }`，移除 `error` / `load` 事件监听（capture 阶段）':
    'Return `{ dispose() }` from `installObserver` to remove capture-phase `error` and `load` listeners',
  '`ensureGlobal()` 在非浏览器环境（SSR / Worker）返回 `null` 而非抛出异常':
    'Return `null` from `ensureGlobal()` in workers and SSR',
  'JSON 序列化时将 `<` 转义为 `\\x3c`，防止注入的 `</script>` 提前闭合 script 标签':
    'Escape `<` as `\\x3c` in JSON so an embedded `</script>` cannot close the script tag early',
  '`joinAssetPrefix` 从 vite-plugin / webpack-plugin 提升为 core 包导出函数，统一处理 prefix 与 filename 的斜杠拼接':
    'Move `joinAssetPrefix` from the plugins to core to keep slash handling consistent',
  "kill-switch 全局变量严格化：仅接受 `true` / `1` / `'1'` / `'true'` 四种值触发禁用":
    "Limit the global kill switch to `true`, `1`, `'1'` and `'true'`",
  'kill-switch cookie 匹配从 `indexOf` 前缀匹配改为精确相等':
    'Require an exact cookie match for the kill switch',
  "移除 `circuit-open` giveup reason——`ResolveResult` 类型简化为 `'rules-exhausted' | 'no-match'`":
    "Remove the `circuit-open` reason, leaving `'rules-exhausted' | 'no-match'` in `ResolveResult`",
  '改用 async `readFile` / `writeFile` 替换同步文件操作':
    'Use asynchronous `readFile` and `writeFile`',
  '`base` 从 `config` 钩子改为 `configResolved` 获取': 'Read `base` in `configResolved`',
  '`joinAssetPrefix` 改为从 `@resource-fallback/core` 导入':
    'Import `joinAssetPrefix` from `@resource-fallback/core`',
  '`es-module-lexer` 的 `init` 提取为模块级 `lexerReady` 变量':
    'Move `es-module-lexer` initialization to a module-level `lexerReady`',
  '`writeBundle` 增加 `outDir` 空值守卫': 'Guard against a missing `outDir` in `writeBundle`',
  'SW resolver 与页面侧 resolver 共享同一套 `createResolver` 实现':
    'Use the same `createResolver` implementation in pages and workers',
  'SW manifest 中的 asset 查找从 `Array.some()` 改为 `Set` 查找（`buildManifestLookupSets`）+ `WeakMap` 缓存':
    'Use `Set` lookups with `buildManifestLookupSets` and a `WeakMap` cache for worker manifests',
  '`fetchWithFallback` 支持外部传入 `resolver`，SW entry 复用共享实例':
    'Let `fetchWithFallback` accept a shared `resolver` from the worker entry',
  'SW 默认文件名从 `sw.js` 重命名为 `rf-sw.js`':
    'Rename the default worker file from `sw.js` to `rf-sw.js`',
  "SW manifest 精简：仅保留 `owner === 'sw'` 和 `type === 'style'` 的 asset":
    'Keep worker-owned assets and stylesheets in the worker manifest',
  '`createSwResolver` 从 `fetchWithFallback` 中提取为独立函数':
    'Extract `createSwResolver` from `fetchWithFallback`',
  'SW adapter 增加 `unregisterStaleWorkers`': 'Add `unregisterStaleWorkers` to the worker adapter',
  "SW adapter 注册时设置 `updateViaCache: 'none'` 并主动调用 `registration.update()`":
    "Register with `updateViaCache: 'none'` and call `registration.update()`",
  "修复 CORS 探测请求的 credentials 问题——显式 `credentials: 'omit'`":
    "Explicitly set `credentials: 'omit'` for CORS probes",
  '引入 `corsVerifiedHosts`（原 `noCorsHosts` 语义反转）':
    'Replace `noCorsHosts` with `corsVerifiedHosts` to track hosts with verified CORS support',
  '`fallbackOnOpaque` 选项 JSDoc 补充完整说明': 'Expand the `fallbackOnOpaque` documentation',
  '修复 `fallbackOnOpaque` 对 fallback CDN 的误判——仅在主 CDN 上启用 opaque 检查':
    'Apply the opaque response check only to the primary CDN',
  'opaque 响应不再重试——直接将 `attempt` 置为 `Infinity` 进入 fallback':
    'Set `attempt` to `Infinity` on an opaque response to skip retries and proceed to fallback',
  'CORS 探测新增 host 级缓存（`swNoCorsHosts`）':
    'Cache CORS probe results by host in `swNoCorsHosts`',
  '`fallbackOnOpaque` fetcher 先尝试 `cors` 模式获取可检查状态码，失败时降级为 `no-cors`':
    'Probe with `cors` to check status codes in `fallbackOnOpaque` and use `no-cors` if the probe fails',
  '新增 Hybrid Service Worker 资源回退能力——manifest 驱动 SW 拦截非脚本资源':
    'Add manifest-driven Hybrid Service Worker recovery for non-script resources',
  '`generateBundle` 生成 `rf-sw.js` 资产文件和 manifest':
    'Emit `rf-sw.js` and the manifest in `generateBundle`',
  '`renderBuiltUrl` 回调重写 matched URLs 为 `__RF__.url()`':
    'Rewrite matched URLs to `__RF__.url()` in `renderBuiltUrl`',
  '`processAssets` 生成 `rf-sw.js` + manifest':
    'Emit `rf-sw.js` and the manifest in `processAssets`',
  '`RuntimeModule` 注入 SW 预加载脚本': 'Inject worker preloading through `RuntimeModule`',
  '修复异步模块中包含 CSS 时丢失依赖关系的问题':
    'Preserve dependencies for async modules that include CSS',
  '`writeBundle` 钩子改用 `es-module-lexer` 解析动态 import':
    'Parse dynamic imports with `es-module-lexer` in `writeBundle`',
  '修复资源路径拼接问题——`swap()` 改为使用 `joinAssetPrefix`':
    'Fix resource path assembly by calling `joinAssetPrefix` in `swap()`',
  '修复加载异步模块时强制添加 match 内 URL 的问题':
    'Stop forcibly prefixing async modules with the URL from `match`',
  'ES5 IIFE 运行时：resolver、retry、circuit-breaker、observer、kill-switch':
    'Ship an ES5 IIFE runtime with resolution, retries, circuit breaking, observation and a kill switch',
  '`defineConfig` 类型安全配置 + `getRuntimeCode` IIFE 生成 + `buildInjectedTags`':
    'Introduce typed `defineConfig`, IIFE generation with `getRuntimeCode` and `buildInjectedTags`',
  'Vite 4+ 插件——`experimental.renderBuiltUrl` 接入 `__RF__.url()`':
    'Integrate `__RF__.url()` with `experimental.renderBuiltUrl` for Vite 4+',
  'Webpack 5+ 插件——`RuntimeModule` 注入 patch `__webpack_require__.l`':
    'Patch `__webpack_require__.l` from a `RuntimeModule` in Webpack 5+',
};

export function localizeChangelog(source: string, english: boolean) {
  const entries = english ? en : zh;
  return source
    .split('\n')
    .map((line) => {
      const prefix = line.match(/^\* (?:\*\*[^*]+\*\* )?/)?.[0] ?? '';
      const commit = line.match(/\(\[[a-f\d]{7}\]\(https:\/\/.*\)\)$/)?.[0] ?? '';
      const text = line.slice(prefix.length, line.length - commit.length).trimEnd();
      if (!Object.hasOwn(entries, text)) return line;
      return prefix + entries[text] + (commit ? ' ' + commit : '');
    })
    .join('\n');
}
