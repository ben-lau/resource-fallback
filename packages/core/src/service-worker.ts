import { createHash } from 'node:crypto';
import type {
  FallbackRule,
  NormalizedServiceWorkerOptions,
  ResourceFallbackAssetOwner,
  ResourceFallbackAssetType,
  ResourceFallbackManifest,
  RuntimeConfig,
} from './types';
import { normalizeServiceWorkerOptions } from './internal/service-worker-options';
import { normalizeFallbackRules } from './runtime/utils';

export { normalizeServiceWorkerOptions };

export interface ManifestInputAsset {
  url: string;
  type: ResourceFallbackAssetType;
}

export interface ManifestInput {
  versionSeed: string;
  rules: FallbackRule[];
  assets: ManifestInputAsset[];
  versionSalt?: unknown;
}

export interface ServiceWorkerAssets {
  path: string;
  scope: string;
  code: string;
  manifest: ResourceFallbackManifest;
}

export interface ServiceWorkerAssetInput {
  versionSeed: string;
  assets: Array<ManifestInputAsset & { source?: string | Uint8Array }>;
  code?: string;
}

export function buildResourceFallbackManifest(input: ManifestInput): ResourceFallbackManifest {
  const rules = normalizeFallbackRules(input.rules);
  const assets = input.assets.map((asset) => ({
    ...asset,
    owner: defaultOwnerForType(asset.type),
  }));
  return {
    version:
      'rf-' +
      digest(
        stableStringify({
          seed: input.versionSeed,
          rules,
          assets,
          versionSalt: input.versionSalt,
        }),
      ),
    rules,
    assets,
  };
}

export function buildServiceWorkerAssets(
  options: RuntimeConfig,
  input: ServiceWorkerAssetInput,
): ServiceWorkerAssets | null {
  const serviceWorker = normalizeServiceWorkerOptions(options.serviceWorker);
  if (!serviceWorker.enabled) return null;
  const assets = input.assets
    .filter(({ type }) => defaultOwnerForType(type) === 'sw' || type === 'style')
    .sort((a, b) => (a.url < b.url ? -1 : a.url === b.url ? 0 : 1));
  const runtimeConfig = {
    defaults: options.defaults,
    timeouts: options.timeouts,
    sri: options.sri,
  };
  const manifest = buildResourceFallbackManifest({
    versionSeed: input.versionSeed,
    rules: options.rules,
    assets: assets.map(({ url, type }) => ({ url, type })),
    versionSalt: {
      serviceWorker,
      runtimeConfig,
      contents: assets.map(({ source }) => (source === undefined ? null : digest(source))),
    },
  });
  return {
    path: serviceWorker.path,
    scope: serviceWorker.scope,
    code: withPreloadedConfig(
      input.code || '/* resource-fallback service worker: RF_SW_CONFIG */',
      {
        manifest,
        runtimeConfig,
        serviceWorker,
      },
    ),
    manifest,
  };
}

export function inferResourceFallbackAssetType(fileName: string): ResourceFallbackAssetType {
  const clean = fileName.split(/[?#]/)[0].toLowerCase();
  if (/\.(m?js|cjs)$/.test(clean)) return 'script';
  if (/\.css$/.test(clean)) return 'style';
  if (/\.(png|jpe?g|gif|webp|avif|svg|ico)$/.test(clean)) return 'image';
  if (/\.(woff2?|ttf|otf|eot)$/.test(clean)) return 'font';
  if (/\.(mp4|webm|ogg|mp3|wav|flac|aac|m4a)$/.test(clean)) return 'media';
  return 'asset';
}

function withPreloadedConfig(
  code: string,
  preload: {
    manifest: ResourceFallbackManifest;
    runtimeConfig: Omit<RuntimeConfig, 'rules'>;
    serviceWorker: NormalizedServiceWorkerOptions;
  },
): string {
  // rules 仅为 string 前缀，整份 preload 可用 JSON；无需 RegExp 字面量特判。
  return `self.__RF_SW_PRELOAD__=${JSON.stringify(preload)};\n${code}`;
}

function defaultOwnerForType(type: ResourceFallbackAssetType): ResourceFallbackAssetOwner {
  if (type === 'image' || type === 'font' || type === 'media') return 'sw';
  return 'page';
}

function digest(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 24);
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const parts: string[] = [];
    for (const key of Object.keys(obj).sort()) {
      const item = obj[key];
      if (item === undefined || typeof item === 'function') continue;
      parts.push(JSON.stringify(key) + ':' + stableStringify(item));
    }
    return '{' + parts.join(',') + '}';
  }
  return JSON.stringify(value);
}
