import type { HtmlTagDescriptor, Plugin } from 'vite';
import { posix } from 'node:path';
import { init, parse } from 'es-module-lexer';
import MagicString from 'magic-string';

import {
  buildInjectedTags,
  buildServiceWorkerAssets,
  ensureTrailingSlash,
  getExternalRuntimeAsset,
  getServiceWorkerCode,
  inferResourceFallbackAssetType,
  joinAssetPrefix,
  normalizeServiceWorkerOptions,
  rfError,
  type HtmlTag,
  type PluginOptions,
} from '@resource-fallback/core';

export type ViteResourceFallbackOptions = PluginOptions;

const PLUGIN_NAME = 'resource-fallback';

type OutputBundleLike = Record<
  string,
  | { fileName: string; type: 'chunk' }
  | { fileName: string; type: 'asset'; source: string | Uint8Array }
>;

export default function resourceFallback(options: ViteResourceFallbackOptions): Plugin {
  if (!options || !Array.isArray(options.rules) || options.rules.length === 0) {
    throw rfError('`rules` must be a non-empty array');
  }

  let shouldRewriteUrls = false;
  let base = '/';
  let runtimeAsset: ReturnType<typeof getExternalRuntimeAsset>;
  const serviceWorkers = new WeakMap<
    OutputBundleLike,
    NonNullable<ReturnType<typeof buildServiceWorkerAssets>>
  >();
  const lexerReady = init;
  const injectTo: HtmlTagDescriptor['injectTo'] =
    options.htmlInject === 'head-append' ? 'head' : 'head-prepend';

  function serviceWorkerAssets(bundle: OutputBundleLike | undefined) {
    if (!normalizeServiceWorkerOptions(options.serviceWorker).enabled) return;
    const cached = bundle && serviceWorkers.get(bundle);
    if (cached) return cached;
    const assets = buildServiceWorkerAssets(options, {
      versionSeed: 'vite',
      assets: bundle ? collectBundleAssets(bundle, base) : [],
      code: getServiceWorkerCode(),
    });
    if (bundle && assets) serviceWorkers.set(bundle, assets);
    return assets;
  }

  return {
    name: PLUGIN_NAME,

    apply(userConfig, env) {
      if (env.command === 'serve') return options.enableDev === true;
      return !userConfig.build?.ssr && !userConfig.build?.lib;
    },

    configResolved(resolvedConfig) {
      base = resolvedConfig.base;
      runtimeAsset =
        resolvedConfig.command === 'build' ? getExternalRuntimeAsset(options) : undefined;
      shouldRewriteUrls =
        !resolvedConfig.build.ssr &&
        options.rules.some((r) => ensureTrailingSlash(base) === ensureTrailingSlash(r.base));
    },

    generateBundle(_outputOptions, bundle) {
      if (runtimeAsset && (!this.environment || this.environment.config.consumer === 'client')) {
        this.emitFile({
          type: 'asset',
          fileName: runtimeAsset.fileName,
          source: runtimeAsset.source,
        });
      }
      const swAssets = serviceWorkerAssets(bundle);
      if (!swAssets) return;
      this.emitFile({
        type: 'asset',
        fileName: stripLeadingSlash(swAssets.path),
        source: swAssets.code,
      });
      this.emitFile({
        type: 'asset',
        fileName: manifestFileName(swAssets.path),
        source: JSON.stringify(swAssets.manifest),
      });
    },

    renderChunk: {
      order: 'post',
      async handler(code, chunk, output) {
        if (!shouldRewriteUrls || output.format !== 'es' || !chunk.dynamicImports.length) return;
        if (this.environment && this.environment.config.consumer !== 'client') return;

        await lexerReady;
        const dynamicChunks = new Set(chunk.dynamicImports);
        const chunkDir = posix.dirname(chunk.fileName);
        const [imports] = parse(code);
        const source = new MagicString(code);
        for (const imp of imports) {
          if (imp.d < 0 || !imp.n || !/^\.\.?\//.test(imp.n)) continue;
          const fileName = posix.normalize(posix.join(chunkDir, imp.n));
          if (!dynamicChunks.has(fileName)) continue;

          // This hook can run after target lowering. Keep the wrapper compatible
          // with older ESM targets and the native import visible to Vite.
          const specifier = JSON.stringify(imp.n);
          const builtUrl = JSON.stringify(joinAssetPrefix(base, fileName));
          source.appendLeft(
            imp.ss,
            `(function(load){var rf=typeof window!=="undefined"&&window.__RF__;return rf&&typeof rf.loadImport==="function"?rf.loadImport(new URL(${specifier},import.meta.url).href,load,${builtUrl}):load()})(function(){return `,
          );
          source.appendLeft(imp.se, '})');
        }
        if (!source.hasChanged()) return;
        return { code: source.toString(), map: source.generateMap({ hires: true }) };
      },
    },

    transformIndexHtml: {
      order: 'post',
      handler(html: string, ctx) {
        const tags = buildInjectedTags({
          ...options,
          externalRuntimePath:
            ctx.bundle && runtimeAsset
              ? runtimeAsset.url(base, ctx.path)
              : options.externalRuntimePath,
          serviceWorkerManifest: serviceWorkerAssets(ctx.bundle)?.manifest,
        });
        return {
          html,
          tags: tags.map((t) => toViteTag(t, injectTo)),
        };
      },
    },
  };
}

function collectBundleAssets(bundle: OutputBundleLike, base: string) {
  return Object.values(bundle).flatMap((item) =>
    item.type === 'asset'
      ? [
          {
            url: joinAssetPrefix(base, item.fileName),
            type: inferResourceFallbackAssetType(item.fileName),
            source: item.source,
          },
        ]
      : [],
  );
}

function stripLeadingSlash(path: string): string {
  return path.replace(/^\/+/, '');
}

function manifestFileName(swPath: string): string {
  const parts = stripLeadingSlash(swPath).split('/');
  parts[parts.length - 1] = 'manifest.json';
  return parts.join('/');
}

function toViteTag(tag: HtmlTag, injectTo: HtmlTagDescriptor['injectTo']): HtmlTagDescriptor {
  const attrs: Record<string, string | true> = {};
  for (const k of Object.keys(tag.attributes)) {
    const v = tag.attributes[k];
    if (v === undefined) continue;
    if (typeof v === 'boolean') attrs[k] = v ? true : '';
    else attrs[k] = v;
  }
  return {
    tag: tag.tagName,
    attrs,
    children: tag.innerHTML,
    injectTo,
  };
}

export { resourceFallback };
