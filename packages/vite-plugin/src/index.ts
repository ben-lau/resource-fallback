import type { HtmlTagDescriptor, Plugin } from 'vite';
import { posix } from 'node:path';
import { init, parse } from 'es-module-lexer';
import MagicString from 'magic-string';

import {
  buildInjectedTags,
  buildServiceWorkerAssets,
  ensureTrailingSlash,
  getServiceWorkerCode,
  inferResourceFallbackAssetType,
  joinAssetPrefix,
  normalizeServiceWorkerOptions,
  rfError,
  type HtmlTag,
  type PluginOptions,
  type ResourceFallbackManifest,
} from '@resource-fallback/core';

export type ViteResourceFallbackOptions = PluginOptions;

const PLUGIN_NAME = 'resource-fallback';

type OutputBundleLike = Record<string, { fileName: string; type: 'chunk' | 'asset' }>;

export default function resourceFallback(options: ViteResourceFallbackOptions): Plugin {
  if (!options || !Array.isArray(options.rules) || options.rules.length === 0) {
    throw rfError('`rules` must be a non-empty array');
  }

  let shouldRewriteUrls = false;
  let base = '/';
  let serviceWorkerManifest: ResourceFallbackManifest | undefined;
  const lexerReady = init;
  const injectTo: HtmlTagDescriptor['injectTo'] =
    options.htmlInject === 'head-append' ? 'head' : 'head-prepend';

  return {
    name: PLUGIN_NAME,

    apply(userConfig, env) {
      if (env.command === 'serve') return options.enableDev === true;
      return !userConfig.build?.ssr && !userConfig.build?.lib;
    },

    configResolved(resolvedConfig) {
      base = resolvedConfig.base;
      shouldRewriteUrls =
        !resolvedConfig.build.ssr &&
        options.rules.some((r) => ensureTrailingSlash(base) === ensureTrailingSlash(r.base));
    },

    generateBundle(_outputOptions, bundle) {
      const serviceWorker = normalizeServiceWorkerOptions(options.serviceWorker);
      if (!serviceWorker.enabled) return;
      const swAssets = buildServiceWorkerAssets(options, {
        versionSeed: createVersionSeed(bundle),
        assets: collectBundleAssets(bundle, base),
        code: getServiceWorkerCode(),
      });
      if (!swAssets) return;
      serviceWorkerManifest = swAssets.manifest;
      this.emitFile({
        type: 'asset',
        fileName: stripLeadingSlash(serviceWorker.path),
        source: swAssets.code,
      });
      this.emitFile({
        type: 'asset',
        fileName: manifestFileName(serviceWorker.path),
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

          // Keep the import visible to Vite's preload analysis and callable without RF.
          const specifier = JSON.stringify(imp.n);
          const builtUrl = JSON.stringify(joinAssetPrefix(base, fileName));
          source.appendLeft(
            imp.ss,
            `((load) => globalThis.__RF__?.loadImport?.(new URL(${specifier}, import.meta.url).href, load, ${builtUrl}) ?? load())(() => `,
          );
          source.appendLeft(imp.se, ')');
        }
        if (!source.hasChanged()) return;
        return { code: source.toString(), map: source.generateMap({ hires: true }) };
      },
    },

    transformIndexHtml: {
      order: 'post',
      handler(html: string, ctx) {
        const manifest = serviceWorkerManifest || buildInlineManifest(ctx.bundle, base, options);
        const tags = buildInjectedTags({
          ...options,
          serviceWorkerManifest: manifest,
        });
        return {
          html,
          tags: tags.map((t) => toViteTag(t, injectTo)),
        };
      },
    },
  };
}

function buildInlineManifest(
  bundle: OutputBundleLike | undefined,
  base: string,
  options: ViteResourceFallbackOptions,
): ResourceFallbackManifest | undefined {
  const serviceWorker = normalizeServiceWorkerOptions(options.serviceWorker);
  if (!serviceWorker.enabled) return undefined;
  const swAssets = buildServiceWorkerAssets(options, {
    versionSeed: bundle ? createVersionSeed(bundle) : 'vite-html',
    assets: bundle ? collectBundleAssets(bundle, base) : [],
    code: getServiceWorkerCode(),
  });
  return swAssets?.manifest;
}

function collectBundleAssets(bundle: OutputBundleLike, base: string) {
  return Object.values(bundle).map((item) => {
    const fileName = item.fileName;
    return {
      url: joinAssetPrefix(base, fileName),
      type: item.type === 'chunk' ? ('script' as const) : inferResourceFallbackAssetType(fileName),
    };
  });
}

function createVersionSeed(bundle: OutputBundleLike): string {
  return (
    Object.values(bundle)
      .map((item) => item.fileName)
      .sort()
      .join('|') || 'vite'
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
