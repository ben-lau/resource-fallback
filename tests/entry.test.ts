import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { RecoveryCoordinator } from '../packages/core/src/internal/coordinator';
import { setViteImportModule } from '../packages/core/src/runtime/adapter-vite';
import { install } from '../packages/core/src/runtime/entry';

const cdn1 = 'https://cdn1.example.com/';
const cdn2 = 'https://cdn2.example.com/';

interface RfGlobal {
  install: typeof install;
  url: (filename: string) => string;
  load?: (filename: string) => Promise<unknown>;
  internal?: Pick<RecoveryCoordinator, 'recover' | 'cancelOwner'>;
  dispose: () => void;
  installed: boolean;
  version: string;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function getGlobal(): RfGlobal {
  const w = window as unknown as Record<string, unknown>;
  if (!w.__RF__) {
    w.__RF__ = {
      install,
      url: () => '',
      dispose: () => {
        delete w.__RF__;
      },
      installed: false,
      version: '0.0.0',
    };
  }
  return w.__RF__ as unknown as RfGlobal;
}

describe('entry (install)', () => {
  beforeEach(() => {
    setViteImportModule(null);
    const w = window as unknown as Record<string, unknown>;
    // Reset installed state but keep __RF__ alive (entry.ts ensureGlobal runs at import-time)
    const g = w.__RF__ as RfGlobal | undefined;
    if (g) {
      g.installed = false;
      g.url = () => '';
    }
    delete w.__RF_DISABLE__;
    delete w.__CUSTOM_DISABLE__;
    delete w.System;
    delete w.webpackChunk_test;
    localStorage.clear();
    document.head.innerHTML = '';
    document.cookie = '__rf_disable=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
    history.replaceState(null, '', '/');
  });

  afterEach(() => {
    const w = window as unknown as Record<string, unknown>;
    const g = w.__RF__ as { dispose?: () => void } | undefined;
    if (g?.dispose) g.dispose();
    delete w.__RF__;
    setViteImportModule(null);
    delete w.__RF_DISABLE__;
    delete w.__CUSTOM_DISABLE__;
    delete w.webpackChunk_test;
    document.head.innerHTML = '';
    document.cookie = '__rf_disable=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  });

  it('install sets installed=true without exposing the legacy resolver', () => {
    install({
      rules: [{ base: cdn1, urls: [cdn1] }],
    });

    const g = getGlobal();
    expect(g.installed).toBe(true);
    expect((g as RfGlobal & { resolver?: unknown }).resolver).toBeUndefined();
  });

  it('installs from the JSON referenced by the external script', async () => {
    const config = document.createElement('script');
    config.id = 'page-config';
    config.type = 'application/json';
    config.textContent = JSON.stringify({ rules: [{ base: cdn1, urls: [cdn2] }] });
    document.head.append(config);

    const script = document.createElement('script');
    script.dataset.rfConfig = config.id;
    const currentScript = vi.spyOn(document, 'currentScript', 'get').mockReturnValue(script);
    try {
      vi.resetModules();
      await import('../packages/core/src/runtime/entry');
      expect(getGlobal().installed).toBe(true);
      expect(getGlobal().url('entry.js')).toBe(`${cdn1}entry.js`);
    } finally {
      currentScript.mockRestore();
    }
  });

  it('reports a missing external config and leaves the installer available', async () => {
    const script = document.createElement('script');
    script.dataset.rfConfig = 'missing-config';
    const currentScript = vi.spyOn(document, 'currentScript', 'get').mockReturnValue(script);
    try {
      vi.resetModules();
      await expect(import('../packages/core/src/runtime/entry')).rejects.toThrow(
        'missing external runtime config #missing-config',
      );
      expect(Reflect.get(window, '__RF__')).toMatchObject({
        installed: false,
        install: expect.any(Function),
      });
    } finally {
      currentScript.mockRestore();
    }
  });

  it('identifies malformed external config JSON and supports manual installation afterward', async () => {
    const config = document.createElement('script');
    config.id = 'invalid-config';
    config.type = 'application/json';
    config.textContent = '{"rules":';
    document.head.append(config);

    const script = document.createElement('script');
    script.dataset.rfConfig = config.id;
    const currentScript = vi.spyOn(document, 'currentScript', 'get').mockReturnValue(script);
    try {
      vi.resetModules();
      await expect(import('../packages/core/src/runtime/entry')).rejects.toMatchObject({
        message: '[resource-fallback] invalid JSON in external runtime config #invalid-config',
        cause: expect.any(SyntaxError),
      });
      const runtime = Reflect.get(window, '__RF__') as RfGlobal;
      expect(runtime.installed).toBe(false);
      runtime.install({ rules: [{ base: cdn1, urls: [cdn2] }] });
      expect(runtime.installed).toBe(true);
    } finally {
      currentScript.mockRestore();
    }
  });

  it('exposes a private coordinator bridge for build adapters', async () => {
    install({
      rules: [{ base: cdn1, urls: [cdn1] }],
    });

    const g = getGlobal();
    expect(g.internal).toBeDefined();
    expect(typeof g.internal?.recover).toBe('function');
    expect(typeof g.internal?.cancelOwner).toBe('function');

    const requested: string[] = [];
    const result = await g.internal!.recover({
      owner: 'webpack',
      logicalKey: 'chunk:bridge-test',
      initialUrl: cdn1 + 'lazy.js',
      transport: {
        attempt(input) {
          requested.push(input.url);
          return Promise.resolve({ ok: true as const, value: 'loaded' });
        },
      },
    });

    expect(result).toBe('loaded');
    expect(requested).toEqual([cdn1 + 'lazy.js']);
  });

  it('install is idempotent — second call is a no-op', () => {
    install({
      rules: [{ base: cdn1, urls: [cdn1, 'https://cdn2.example.com/'] }],
    });
    const global1 = getGlobal();

    install({
      rules: [{ base: 'https://other.example.com/', urls: ['https://other.example.com/'] }],
    });
    const global2 = getGlobal();

    expect(global2).toBe(global1);
  });

  it('isolates an explicit rule circuit from rules using the default policy', async () => {
    const last = 'https://last.example.com/';
    install({
      defaults: { retry: { max: 0, baseDelay: 0 }, circuit: { threshold: 5 } },
      rules: [
        { base: cdn1, urls: [cdn1, cdn2, last] },
        {
          base: cdn1 + 'isolated/',
          urls: [cdn1 + 'isolated/', cdn2 + 'isolated/', last + 'isolated/'],
          circuit: { threshold: 1 },
        },
      ],
    });
    const bridge = getGlobal().internal!;
    const requested: string[] = [];
    const recover = (path: string, mirrorHealthy: boolean) =>
      bridge.recover({
        owner: 'vite',
        logicalKey: path,
        initialUrl: cdn1 + path,
        transport: {
          async attempt({ url }) {
            requested.push(url);
            if (url.startsWith(last) || (mirrorHealthy && url.startsWith(cdn2))) {
              return { ok: true, value: url };
            }
            return { ok: false, failure: { kind: 'network' } };
          },
        },
      });

    await expect(recover('isolated/first.js', false)).resolves.toBe(last + 'isolated/first.js');
    await expect(recover('isolated/next.js', true)).resolves.toBe(last + 'isolated/next.js');
    await expect(recover('standard.js', true)).resolves.toBe(cdn2 + 'standard.js');
    expect(requested).not.toContain(cdn2 + 'isolated/next.js');
  });

  it('does not leave a partially installed global after invalid config', () => {
    expect(() =>
      install({
        rules: [{ base: cdn1, urls: [cdn1, cdn1] }],
      }),
    ).toThrow(/duplicate candidate/);

    expect(getGlobal().installed).toBe(false);
  });

  it('dispose removes the global and allows a fresh install', () => {
    install({ rules: [{ base: cdn1, urls: [cdn1] }] });
    const firstGlobal = getGlobal();

    firstGlobal.dispose();

    const w = window as unknown as Record<string, unknown>;
    expect(w.__RF__).toBeUndefined();
    expect(firstGlobal.internal).toBeUndefined();

    install({ rules: [{ base: cdn1, urls: [cdn1] }] });
    expect(getGlobal().installed).toBe(true);
  });

  it('isolates a deferred Vite load from dispose and a fresh installation', async () => {
    const oldImport = deferred<unknown>();
    const newImport = deferred<unknown>();
    const fallbackUrls: string[] = [];
    const importer = vi
      .fn<(url: string) => Promise<unknown>>()
      .mockImplementationOnce(() => oldImport.promise)
      .mockImplementationOnce(() => newImport.promise);
    setViteImportModule(importer);
    const config = {
      rules: [
        {
          base: cdn1,
          urls: [cdn1, cdn2],
          retry: { max: 0, baseDelay: 0, maxDelay: 0, jitter: false },
        },
      ],
      hooks: {
        onFallback: (event) => fallbackUrls.push(event.to),
      },
    };

    install(config);
    const oldGlobal = getGlobal();
    const oldRecovery = oldGlobal.load!('shared.js');
    await Promise.resolve();
    expect(importer).toHaveBeenCalledTimes(1);

    const source = document.createElement('script');
    source.src = cdn1 + 'shared.js#observer';
    document.head.appendChild(source);
    source.dispatchEvent(new Event('error'));
    await Promise.resolve();
    expect(fallbackUrls).toHaveLength(0);
    expect(Array.from(document.head.querySelectorAll('script'))).toEqual([source]);

    oldGlobal.dispose();
    await expect(oldRecovery).rejects.toMatchObject({ kind: 'aborted' });
    expect((window as unknown as Record<string, unknown>).__RF__).toBeUndefined();

    install(config);
    const newGlobal = getGlobal();
    expect(newGlobal).not.toBe(oldGlobal);
    const newRecovery = newGlobal.load!('shared.js');
    let newSettled = false;
    void newRecovery.then(
      () => {
        newSettled = true;
      },
      () => {
        newSettled = true;
      },
    );
    await Promise.resolve();
    expect(importer).toHaveBeenCalledTimes(2);

    oldImport.resolve({ default: 'old' });
    await Promise.resolve();
    await Promise.resolve();
    expect(newSettled).toBe(false);

    source.dispatchEvent(new Event('error'));
    await Promise.resolve();
    expect(fallbackUrls).toHaveLength(0);
    expect(Array.from(document.head.querySelectorAll('script'))).toEqual([source]);

    const newModule = { default: 'new' };
    newImport.resolve(newModule);
    await expect(newRecovery).resolves.toBe(newModule);
  });

  it('__RF__.url returns correct URL after install', () => {
    install({
      rules: [{ base: cdn1, urls: [cdn1] }],
    });

    const g = getGlobal();
    expect(g.url('assets/chunk.js')).toBe(cdn1 + 'assets/chunk.js');
  });

  it('uses the first declared base for bare filenames instead of the longest rule', async () => {
    const imported = vi.fn(async (url: string) => url);
    setViteImportModule(imported);
    const nested = cdn2 + 'independent/assets/';
    install({
      rules: [
        { base: cdn1, urls: [cdn1] },
        { base: nested, urls: [nested] },
      ],
    });

    const runtime = getGlobal();
    expect(runtime.url('assets/chunk.js')).toBe(cdn1 + 'assets/chunk.js');
    await expect(runtime.load!('assets/chunk.js')).resolves.toBe(cdn1 + 'assets/chunk.js');
    await expect(runtime.load!(nested + 'widget.js')).resolves.toBe(nested + 'widget.js');
    expect(imported.mock.calls).toEqual([[cdn1 + 'assets/chunk.js'], [nested + 'widget.js']]);
  });

  it('kill-switch: install with __RF_DISABLE__ skips wiring', () => {
    (window as unknown as Record<string, unknown>).__RF_DISABLE__ = true;

    install({
      rules: [{ base: cdn1, urls: [cdn1] }],
    });

    const g = getGlobal();
    expect(g.installed).toBe(true);
    expect(g.url('test.js')).toBe('test.js');
  });

  it('kill-switch: ?__rf=off disables runtime', () => {
    history.replaceState(null, '', '/?__rf=off');

    install({
      rules: [{ base: cdn1, urls: [cdn1] }],
    });

    const g = getGlobal();
    expect(g.installed).toBe(true);
    expect(g.url('test.js')).toBe('test.js');
  });

  it('kill-switch: cookie __rf_disable=1 disables runtime', () => {
    document.cookie = '__rf_disable=1; path=/';

    install({
      rules: [{ base: cdn1, urls: [cdn1] }],
    });

    const g = getGlobal();
    expect(g.installed).toBe(true);
  });

  it('rejects duplicate rules before wiring adapters', () => {
    expect(() =>
      install({
        rules: [
          { base: cdn1, urls: [cdn1] },
          { base: cdn1, urls: [cdn1, 'https://backup.example.com/'] },
        ],
      }),
    ).toThrow(/duplicates/);
    expect(getGlobal().installed).toBe(false);
  });

  it('accepts unique base prefixes', () => {
    install({
      rules: [
        { base: cdn1, urls: [cdn1] },
        { base: 'https://other.example.com/', urls: ['https://other.example.com/'] },
      ],
    });

    expect(getGlobal().installed).toBe(true);
  });

  it('install with empty rules still completes', () => {
    install({ rules: [] });
    const g = getGlobal();
    expect(g.installed).toBe(true);
    expect(g.url('test.js')).toBe('test.js');
  });

  it('install with webpackChunkLoadingGlobals creates chunk arrays', () => {
    install({
      rules: [{ base: cdn1, urls: [cdn1] }],
      webpackChunkLoadingGlobals: ['webpackChunk_test'],
    });

    const arr = (window as unknown as Record<string, unknown>).webpackChunk_test;
    expect(Array.isArray(arr)).toBe(true);
  });
});
