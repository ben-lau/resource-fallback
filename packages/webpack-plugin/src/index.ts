import type { AssetInfo, Compiler, Compilation, RuntimeModule as RuntimeModuleType } from 'webpack';

import {
  buildInjectedTags,
  buildServiceWorkerAssets,
  compileRuntimeConfig,
  getBuildAssetWarning,
  getExternalRuntimeAsset,
  getServiceWorkerCode,
  inferResourceFallbackAssetType,
  joinAssetPrefix,
  normalizeServiceWorkerOptions,
  rfError,
  type HtmlTag,
  type PluginOptions,
} from '@resource-fallback/core';
import { generateWebpackRuntimeBridge } from './runtime-bridge';

const PLUGIN = 'ResourceFallbackWebpackPlugin';

export type WebpackPluginOptions = PluginOptions;

export class ResourceFallbackWebpackPlugin {
  private readonly options: WebpackPluginOptions;

  constructor(options: WebpackPluginOptions) {
    if (!options || !Array.isArray(options.rules) || options.rules.length === 0) {
      throw rfError('`rules` must be a non-empty array');
    }
    this.options = options;
  }

  apply(compiler: Compiler): void {
    if (skipForTarget(compiler.options.target)) return;

    const isDev = compiler.options.mode === 'development';
    if (isDev && !this.options.enableDev) return;
    const prepared = compileRuntimeConfig(this.options);

    const webpack =
      compiler.webpack || (compiler as unknown as { webpack: typeof import('webpack') }).webpack;
    if (webpack && typeof webpack.RuntimeModule === 'function') {
      injectRuntimeModule(compiler, webpack);
    }

    const pluginOptions = this.options;
    compiler.hooks.compilation.tap(PLUGIN, (compilation) => {
      const HtmlPlugin = locateHtmlPlugin(compiler);
      if (!HtmlPlugin) {
        if (!warnedNoHtml.has(compiler)) {
          warnedNoHtml.add(compiler);
          compilation.warnings.push(
            rfError(
              'html-webpack-plugin not found; runtime will not be injected automatically. Add html-webpack-plugin or inject via @resource-fallback/core getRuntimeCode().',
            ) as unknown as Error,
          );
        }
        return;
      }
      const ctor = HtmlPlugin as unknown as { getHooks?: (c: unknown) => HtmlPluginHooks };
      const getHooks =
        (HtmlPlugin as { constructor?: { getHooks?: (c: unknown) => HtmlPluginHooks } }).constructor
          ?.getHooks ?? ctor.getHooks;
      if (typeof getHooks !== 'function') {
        compilation.warnings.push(
          rfError('html-webpack-plugin is too old (v4+ required).') as unknown as Error,
        );
        return;
      }
      // 延迟构建标签：此时 webpack 的默认值（uniqueName/chunkLoadingGlobal）
      // 已在 `compilation` 触发时完成了标准化。
      const chunkGlobal = resolveChunkLoadingGlobal(
        (compilation.outputOptions as Compiler['options']['output']) || compiler.options.output,
      );
      const runtimeAsset = getExternalRuntimeAsset(pluginOptions);
      let swAssets: ReturnType<typeof buildServiceWorkerAssets> | undefined;
      const hooks = getHooks(compilation);
      const runtimeUrls = new Map<string, string>();
      if (runtimeAsset) {
        // Cached HTML can skip the tag hooks on rebuild.
        compilation.hooks.processAssets.tap(
          { name: PLUGIN, stage: webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL },
          () => {
            emitTextAsset(compiler, compilation, runtimeAsset.fileName, runtimeAsset.source, {
              minimized: true,
            });
          },
        );
        hooks.beforeAssetTagGeneration.tap(PLUGIN, ({ assets, outputName }) => {
          runtimeUrls.set(
            outputName,
            runtimeAsset.url(assets.publicPath, outputName, compilation.outputOptions.path),
          );
        });
      }
      if (!isDev) {
        const reportedWarnings = new Set<string>();
        hooks.beforeEmit.tap({ name: PLUGIN, stage: Number.MAX_SAFE_INTEGER }, ({ html }) => {
          const warning = getBuildAssetWarning(prepared, html);
          if (warning && !reportedWarnings.has(warning)) {
            reportedWarnings.add(warning);
            compilation.warnings.push(rfError(warning));
          }
        });
      }
      hooks.alterAssetTagGroups.tapAsync(
        PLUGIN,
        (
          data: AlterAssetTagGroupsData,
          cb: (err: Error | null, data: AlterAssetTagGroupsData) => void,
        ) => {
          const order = pluginOptions.htmlInject || 'head-prepend';
          if (swAssets === undefined) {
            swAssets = buildWebpackServiceWorkerAssets(compiler, compilation, pluginOptions);
            if (swAssets) {
              emitTextAsset(compiler, compilation, swAssets.path, swAssets.code);
              emitTextAsset(
                compiler,
                compilation,
                manifestFileName(swAssets.path),
                JSON.stringify(swAssets.manifest),
              );
            }
          }
          const tags = buildInjectedTags({
            ...pluginOptions,
            externalRuntimePath:
              runtimeUrls.get(data.outputName) ?? pluginOptions.externalRuntimePath,
            webpackChunkLoadingGlobals: [chunkGlobal],
            serviceWorkerManifest: swAssets?.manifest,
          } as Parameters<typeof buildInjectedTags>[0]);
          const converted = tags.map(toHtmlPluginTag);
          if (order === 'head-prepend') data.headTags.unshift(...converted);
          else data.headTags.push(...converted);
          cb(null, data);
        },
      );
    });
  }
}

function buildWebpackServiceWorkerAssets(
  compiler: Compiler,
  compilation: Compilation,
  options: WebpackPluginOptions,
) {
  const serviceWorker = normalizeServiceWorkerOptions(options.serviceWorker);
  if (!serviceWorker.enabled) return null;
  const publicPath = resolvePublicPath(compilation, compiler);
  const assets = [];
  for (const { name, source } of compilation.getAssets()) {
    const type = inferResourceFallbackAssetType(name);
    if (type === 'script' || type === 'asset') continue;
    assets.push({ url: joinAssetPrefix(publicPath, name), type, source: source.source() });
  }
  return buildServiceWorkerAssets(options, {
    versionSeed: 'webpack',
    assets,
    code: getServiceWorkerCode(),
  });
}

function emitTextAsset(
  compiler: Compiler,
  compilation: Compilation,
  path: string,
  source: string,
  info?: AssetInfo,
): void {
  const fileName = stripLeadingSlash(path);
  const RawSource = (
    compiler.webpack || (compiler as unknown as { webpack: typeof import('webpack') }).webpack
  ).sources.RawSource;
  compilation.emitAsset(fileName, new RawSource(source), info);
}

function manifestFileName(swPath: string): string {
  const parts = stripLeadingSlash(swPath).split('/');
  parts[parts.length - 1] = 'manifest.json';
  return parts.join('/');
}

function stripLeadingSlash(path: string): string {
  return path.replace(/^\/+/, '');
}

function resolvePublicPath(compilation: Compilation, compiler: Compiler): string {
  const output =
    (compilation.outputOptions as Compiler['options']['output']) || compiler.options.output;
  const publicPath = output?.publicPath;
  return typeof publicPath === 'string' && publicPath !== 'auto' ? publicPath : '/';
}

const warnedNoHtml = new WeakSet<Compiler>();

interface HtmlPluginTag {
  tagName: string;
  voidTag: boolean;
  attributes: Record<string, string | boolean>;
  innerHTML?: string;
  meta?: { plugin?: string };
}

interface AlterAssetTagGroupsData {
  headTags: HtmlPluginTag[];
  bodyTags: HtmlPluginTag[];
  outputName: string;
}

interface HtmlPluginHooks {
  beforeEmit: {
    tap(options: { name: string; stage: number }, handler: (data: { html: string }) => void): void;
  };
  beforeAssetTagGeneration: {
    tap(
      name: string,
      handler: (data: { assets: { publicPath: string }; outputName: string }) => void,
    ): void;
  };
  alterAssetTagGroups: {
    tapAsync(
      name: string,
      handler: (
        data: AlterAssetTagGroupsData,
        cb: (err: Error | null, data: AlterAssetTagGroupsData) => void,
      ) => void,
    ): void;
  };
}

function toHtmlPluginTag(tag: HtmlTag): HtmlPluginTag {
  const attrs: Record<string, string | boolean> = {};
  for (const k of Object.keys(tag.attributes)) {
    const v = tag.attributes[k];
    if (v === undefined) continue;
    attrs[k] = v as string | boolean;
  }
  return {
    tagName: tag.tagName,
    voidTag: !!tag.voidTag,
    attributes: attrs,
    innerHTML: tag.innerHTML,
    meta: { plugin: PLUGIN },
  };
}

function locateHtmlPlugin(compiler: Compiler): unknown | undefined {
  for (const p of compiler.options.plugins || []) {
    if (!p) continue;
    const ctor = (p as { constructor?: { name?: string; getHooks?: unknown } }).constructor;
    if (ctor?.name === 'HtmlWebpackPlugin') return p;
    if (typeof ctor?.getHooks === 'function') return p;
  }
  return undefined;
}

function skipForTarget(target: Compiler['options']['target']): boolean {
  if (!target) return false;
  if (target === 'node' || target === 'webworker' || target === 'electron-main') return true;
  if (Array.isArray(target)) {
    for (const t of target) {
      const s = String(t);
      if (s.indexOf('node') === 0) return true;
      if (s === 'webworker') return true;
    }
  }
  return false;
}

/**
 * 复现 webpack 的 `Template.toIdentifier('webpackChunk' + uniqueName)` 逻辑。
 * 无法安全地导入 webpack 的运行时辅助函数（peer dep + 版本差异），
 * 所以这里复刻其使用的正则。
 */
function resolveChunkLoadingGlobal(output: Compiler['options']['output'] | undefined): string {
  const explicit = output?.chunkLoadingGlobal;
  if (typeof explicit === 'string' && explicit.length > 0) return explicit;
  const uniqueName = output?.uniqueName || '';
  return ('webpackChunk' + uniqueName).replace(/[^a-zA-Z0-9$]+/g, '_');
}

/**
 * 注入一个 Webpack `RuntimeModule`，在 webpack 自身的 bootstrap 内部
 * patch `__webpack_require__.l`——在其定义之后、首次 chunk 加载触发之前。
 * 这比从外部 monkey-patch chunk 数组的 `push()` 可靠得多。
 */
function injectRuntimeModule(compiler: Compiler, webpack: typeof import('webpack')): void {
  const RuntimeModuleCtor = webpack.RuntimeModule as unknown as {
    new (name: string, stage?: number): RuntimeModuleType;
  };
  // STAGE_TRIGGER (20) > STAGE_ATTACH (10) > STAGE_BASIC (5) > STAGE_NORMAL (0)。
  // LoadScriptRuntimeModule 注册在默认阶段 (NORMAL)，任何严格更高的值即可；
  // 选择最高的文档化阶段以防未来 webpack 版本移动 LoadScript。
  const stage =
    (webpack.RuntimeModule as unknown as { STAGE_TRIGGER?: number }).STAGE_TRIGGER ?? 20;

  const runtimeSource = generateWebpackRuntimeBridge();

  compiler.hooks.thisCompilation.tap(PLUGIN, (compilation: Compilation) => {
    compilation.hooks.runtimeRequirementInTree.for('__webpack_require__.l').tap(PLUGIN, (chunk) => {
      class RfRuntimeModule extends RuntimeModuleCtor {
        constructor() {
          // 更高的 stage = 在运行时模板中更*晚*生成，这样到我们的包装执行时，
          // webpack 的 LoadScriptRuntimeModule 已经安装了 `__webpack_require__.l`。
          // STAGE_TRIGGER 是定义的最高阶段，RuntimePlugin 用它来注册
          // 依赖模块——在此使用是安全的。
          super('resource-fallback hook', stage);
        }
        override generate(): string {
          return runtimeSource;
        }
      }
      compilation.addRuntimeModule(chunk, new RfRuntimeModule());
      // 重要：不要返回 `true`。`runtimeRequirementInTree` 是 SyncBailHook——
      // 返回真值会短路整个链，阻止 webpack 自身的 `RuntimePlugin` 注册
      // `LoadScriptRuntimeModule`（也就是定义 `__webpack_require__.l` 的模块）。
      // 没有它我们的包装找不到 `.l`，页面在请求异步 chunk 时会抛出
      // "t.l is not a function"。
      return undefined;
    });
  });
}

export default ResourceFallbackWebpackPlugin;
