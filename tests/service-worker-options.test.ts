import { describe, expect, it } from 'vitest';

import {
  buildServiceWorkerAssets,
  buildResourceFallbackManifest,
  normalizeServiceWorkerOptions,
  type RuntimeConfig,
} from '../packages/core/src/index';

describe('service worker options', () => {
  it('normalizes boolean opt-in to the hybrid defaults', () => {
    expect(normalizeServiceWorkerOptions(true)).toEqual({
      enabled: true,
      path: '/rf-sw.js',
      scope: '/',
      includeStyleImports: true,
      fallbackOnOpaque: false,
      cache: {
        enabled: true,
        cacheOpaque: false,
      },
    });
  });

  it('keeps service worker disabled by default', () => {
    expect(normalizeServiceWorkerOptions(undefined).enabled).toBe(false);
    expect(normalizeServiceWorkerOptions(false).enabled).toBe(false);
  });

  it('derives the default service worker path from the configured scope', () => {
    expect(normalizeServiceWorkerOptions({ scope: '/app/' }).path).toBe('/app/rf-sw.js');
    expect(normalizeServiceWorkerOptions({ scope: '/nested' }).path).toBe('/nested/rf-sw.js');
  });

  it('builds a manifest with page-owned scripts and sw-owned subresources', () => {
    const manifest = buildResourceFallbackManifest({
      versionSeed: 'build-1',
      rules: [{ base: 'https://cdn.example.com/', urls: ['https://cdn.example.com/', '/'] }],
      assets: [
        { url: 'https://cdn.example.com/assets/app.js', type: 'script' },
        { url: 'https://cdn.example.com/assets/app.css', type: 'style' },
        { url: 'https://cdn.example.com/assets/logo.png', type: 'image' },
        { url: 'https://cdn.example.com/assets/font.woff2', type: 'font' },
        { url: 'https://cdn.example.com/assets/intro.mp4', type: 'media' },
      ],
    });

    expect(manifest.version).toMatch(/^rf-/);
    expect(manifest.rules).toHaveLength(1);
    expect(manifest.assets).toEqual([
      { url: 'https://cdn.example.com/assets/app.js', type: 'script', owner: 'page' },
      { url: 'https://cdn.example.com/assets/app.css', type: 'style', owner: 'page' },
      { url: 'https://cdn.example.com/assets/logo.png', type: 'image', owner: 'sw' },
      { url: 'https://cdn.example.com/assets/font.woff2', type: 'font', owner: 'sw' },
      { url: 'https://cdn.example.com/assets/intro.mp4', type: 'media', owner: 'sw' },
    ]);
  });

  it('builds service worker assets only when enabled', () => {
    expect(
      buildServiceWorkerAssets(
        {
          rules: [{ base: 'https://cdn.example.com/', urls: ['https://cdn.example.com/', '/'] }],
          serviceWorker: false,
        },
        {
          versionSeed: 'build-1',
          assets: [],
        },
      ),
    ).toBeNull();

    const assets = buildServiceWorkerAssets(
      {
        rules: [{ base: 'https://cdn.example.com/', urls: ['https://cdn.example.com/', '/'] }],
        serviceWorker: true,
      },
      {
        versionSeed: 'build-1',
        assets: [{ url: 'https://cdn.example.com/logo.png', type: 'image' }],
      },
    );

    expect(assets?.path).toBe('/rf-sw.js');
    expect(assets?.scope).toBe('/');
    expect(assets?.code).toContain('RF_SW_CONFIG');
    expect(assets?.code).toContain('__RF_SW_PRELOAD__');
    expect(assets?.code).toContain('https://cdn.example.com/logo.png');
    expect(assets?.manifest.assets[0]).toEqual({
      url: 'https://cdn.example.com/logo.png',
      type: 'image',
      owner: 'sw',
    });
  });

  it('preserves string base rules in the preloaded service worker config', () => {
    const assets = buildServiceWorkerAssets(
      {
        rules: [{ base: 'https://cdn1.example.com/', urls: ['https://cdn1.example.com/', '/'] }],
        serviceWorker: true,
      },
      {
        versionSeed: 'build-1',
        assets: [{ url: 'https://cdn1.example.com/logo.png', type: 'image' }],
      },
    );

    expect(assets?.code).toContain('"base":"https://cdn1.example.com/"');
    expect(assets?.code.startsWith('self.__RF_SW_PRELOAD__=')).toBe(true);
  });

  it('normalizes trailing slash so manifest version stays stable', () => {
    const input = {
      versionSeed: 'same-build',
      assets: [{ url: 'https://cdn.example.com/logo.png', type: 'image' as const }],
    };
    const withSlash = buildServiceWorkerAssets(
      {
        rules: [{ base: 'https://cdn.example.com/', urls: ['https://cdn.example.com/', '/'] }],
        serviceWorker: true,
      },
      input,
    );
    const withoutSlash = buildServiceWorkerAssets(
      {
        rules: [{ base: 'https://cdn.example.com', urls: ['https://cdn.example.com', '/'] }],
        serviceWorker: true,
      },
      input,
    );

    expect(withSlash?.manifest.version).toBe(withoutSlash?.manifest.version);
    expect(withoutSlash?.manifest.rules[0].base).toBe('https://cdn.example.com/');
  });

  it('changes manifest version when rules or sw cache policy changes', () => {
    const input = {
      versionSeed: 'same-build',
      assets: [{ url: 'https://cdn.example.com/logo.png', type: 'image' as const }],
    };
    const first = buildServiceWorkerAssets(
      {
        rules: [{ base: 'https://cdn.example.com/', urls: ['https://cdn.example.com/', '/a/'] }],
        serviceWorker: { cache: { enabled: true } },
      },
      input,
    );
    const changedRule = buildServiceWorkerAssets(
      {
        rules: [{ base: 'https://cdn.example.com/', urls: ['https://cdn.example.com/', '/b/'] }],
        serviceWorker: { cache: { enabled: true } },
      },
      input,
    );
    const changedCache = buildServiceWorkerAssets(
      {
        rules: [{ base: 'https://cdn.example.com/', urls: ['https://cdn.example.com/', '/a/'] }],
        serviceWorker: { cache: { enabled: false } },
      },
      input,
    );

    expect(changedRule?.manifest.version).not.toBe(first?.manifest.version);
    expect(changedCache?.manifest.version).not.toBe(first?.manifest.version);
  });

  it('includes the worker policy and stable asset inventory in the version', () => {
    const config = {
      rules: [{ base: '/', urls: ['/backup/'] }],
      serviceWorker: true,
    };
    const assets = [
      { type: 'image' as const, url: '/logo.svg', source: '<svg width="16"/>' },
      { type: 'style' as const, url: '/style.css', source: 'body { color: blue }' },
    ];
    const release = (options: RuntimeConfig) =>
      buildServiceWorkerAssets(options, { versionSeed: 'same-build', assets })!.manifest.version;
    const baseline = release(config);
    assets.reverse();
    expect(release(config)).toBe(baseline);
    expect(release({ ...config, defaults: { retry: { max: 1 } } })).not.toBe(baseline);
    expect(release({ ...config, timeouts: { attemptMs: 100 } })).not.toBe(baseline);
    expect(
      buildServiceWorkerAssets(
        { ...config, serviceWorker: { includeStyleImports: false } },
        { versionSeed: 'same-build', assets },
      )?.manifest.version,
    ).not.toBe(baseline);
  });
});
