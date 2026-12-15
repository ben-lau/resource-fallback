import { describe, expect, it, vi } from 'vitest';

import {
  cleanupOldFallbackCaches,
  createFallbackCacheName,
  fetchWithFallback,
  postSwEventToClient,
  resolveSwResponseWithErrorBoundary,
  shouldHandleSwRequest,
} from '../packages/core/src/sw/core';
import type { ResourceFallbackManifest } from '../packages/core/src/types';

const cdn = 'https://cdn.example.com/';
const origin = 'https://origin.example.com/';

const manifest: ResourceFallbackManifest = {
  version: 'rf-test',
  rules: [
    {
      base: cdn,
      urls: [cdn, origin],
      retry: { max: 0, baseDelay: 0, maxDelay: 0, jitter: false },
    },
  ],
  assets: [
    { url: cdn + 'assets/app.js', type: 'script', owner: 'page' },
    { url: cdn + 'assets/app.css', type: 'style', owner: 'page' },
    { url: cdn + 'assets/logo.png', type: 'image', owner: 'sw' },
    { url: cdn + 'assets/font.woff2', type: 'font', owner: 'sw' },
  ],
};

function requestLike(
  url: string,
  destination: RequestDestination,
  referrer = '',
): Request & { destination: RequestDestination; referrer: string } {
  return {
    url,
    method: 'GET',
    destination,
    referrer,
  } as Request & { destination: RequestDestination; referrer: string };
}

function createMemoryCaches(seed?: Response) {
  const store = new Map<string, Response>();
  if (seed) store.set(cdn + 'assets/logo.png', seed);
  return {
    store,
    async open() {
      return {
        match: async (request: Request) => store.get(request.url),
        put: async (request: Request, response: Response) => {
          store.set(request.url, response);
        },
      };
    },
    async keys() {
      return [createFallbackCacheName(manifest)];
    },
    async delete() {
      return true;
    },
    async match(request: Request) {
      return store.get(request.url);
    },
  };
}

describe('sw core', () => {
  it('handles only sw-owned subresources and controlled css imports', () => {
    expect(
      shouldHandleSwRequest(requestLike(cdn + 'assets/logo.png', 'image'), manifest, {
        includeStyleImports: true,
      }),
    ).toBe(true);
    expect(
      shouldHandleSwRequest(requestLike(cdn + 'assets/font.woff2', 'font'), manifest, {
        includeStyleImports: true,
      }),
    ).toBe(true);
    expect(
      shouldHandleSwRequest(requestLike(cdn + 'assets/app.js', 'script'), manifest, {
        includeStyleImports: true,
      }),
    ).toBe(false);
    expect(
      shouldHandleSwRequest(
        requestLike(cdn + 'assets/import.css', 'style', cdn + 'assets/app.css'),
        manifest,
        {
          includeStyleImports: true,
        },
      ),
    ).toBe(true);
    expect(
      shouldHandleSwRequest(requestLike(cdn + 'assets/import.css', 'style'), manifest, {
        includeStyleImports: true,
      }),
    ).toBe(false);
  });

  it('handles absolute requests for root-relative manifest entries and rules', async () => {
    const asset = '/app/assets/logo.png';
    const browserUrl = new URL(asset, location.href).href;
    const build: ResourceFallbackManifest = {
      ...manifest,
      rules: [{ base: '/app/', urls: [origin], retry: { max: 0, baseDelay: 0 } }],
      assets: [{ url: asset, type: 'image', owner: 'sw' }],
    };
    const request = requestLike(browserUrl, 'image');
    expect(shouldHandleSwRequest(request, build, { includeStyleImports: true })).toBe(true);
    const fetcher = vi.fn(
      async (input: Request) =>
        new Response(input.url, { status: input.url === browserUrl ? 503 : 200 }),
    );
    const response = await fetchWithFallback(request, {
      manifest: build,
      cache: { enabled: false, cacheOpaque: false },
      fetcher,
      emit() {},
    });
    expect(await response.text()).toBe(origin + 'assets/logo.png');
  });

  it.each([200, 206])(
    'serves a fallback HTTP %s response even if cache storage refuses it',
    async (status) => {
      const put = vi.fn().mockRejectedValue(new Error('Cache quota exceeded'));
      const fetcher = vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 503 }))
        .mockResolvedValueOnce(new Response('fallback', { status }));
      const events: string[] = [];
      const response = await fetchWithFallback(requestLike(cdn + 'assets/logo.png', 'image'), {
        manifest,
        cache: { enabled: true, cacheOpaque: false },
        caches: { open: async () => ({ put, match: async () => undefined }) },
        fetcher,
        emit: (type) => events.push(type),
      });
      expect(response.status).toBe(status);
      expect(await response.text()).toBe('fallback');
      expect(put).toHaveBeenCalledTimes(status === 206 ? 0 : 1);
      expect(events).toEqual(['fallback', 'success']);
    },
  );

  it('continues from the selected rule across overlapping candidate prefixes', async () => {
    const seen: string[] = [];
    const response = await fetchWithFallback(requestLike(cdn + 'assets/logo.png', 'image'), {
      manifest: {
        ...manifest,
        rules: [{ base: cdn, urls: [origin, origin + 'mirror/'], retry: { max: 0, baseDelay: 0 } }],
      },
      cache: { enabled: false, cacheOpaque: false },
      fetcher: async (request) => {
        seen.push(request.url);
        if (seen.length > 3) throw new Error('candidate was revisited');
        return new Response(null, { status: 503 });
      },
      emit() {},
    });
    expect(response.status).toBe(503);
    expect(seen).toEqual([
      cdn + 'assets/logo.png',
      origin + 'assets/logo.png',
      origin + 'mirror/assets/logo.png',
    ]);
  });

  it('cancels a stalled fetch before trying the next address within the session budget', async () => {
    vi.useFakeTimers();
    try {
      const signals: AbortSignal[] = [];
      const response = fetchWithFallback(requestLike(cdn + 'assets/logo.png', 'image'), {
        manifest,
        runtimeConfig: { timeouts: { attemptMs: 20, sessionMs: 50 } },
        cache: { enabled: false, cacheOpaque: false },
        fetcher: async (_request, signal) => {
          signals.push(signal);
          if (signals.length === 1) return new Promise(() => {});
          return new Response('fallback');
        },
        emit() {},
      });
      await vi.advanceTimersByTimeAsync(20);
      expect(await (await response).text()).toBe('fallback');
      expect(signals.map((signal) => signal.aborted)).toEqual([true, false]);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ['assets/logo.png', 'image'],
    ['assets/font.woff2', 'font'],
  ] as const)(
    'does not emit recovery events for an initial %s success',
    async (path, destination) => {
      const events: string[] = [];

      const response = await fetchWithFallback(requestLike(cdn + path, destination), {
        manifest,
        cache: { enabled: false, cacheOpaque: false },
        fetcher: async () => new Response('initial-success', { status: 200 }),
        emit: (type) => events.push(type),
      });

      expect(await response.text()).toBe('initial-success');
      expect(events).toEqual([]);
    },
  );

  it('emits one recovery success after a same-URL retry without caching the response', async () => {
    const retryManifest: ResourceFallbackManifest = {
      ...manifest,
      rules: manifest.rules.map((rule) => ({ ...rule, retry: { ...rule.retry, max: 1 } })),
    };
    const requests: string[] = [];
    const events: Array<{ type: string; event: unknown }> = [];
    const caches = createMemoryCaches();

    const response = await fetchWithFallback(requestLike(cdn + 'assets/logo.png', 'image'), {
      manifest: retryManifest,
      cache: { enabled: true, cacheOpaque: false },
      caches,
      fetcher: async (request) => {
        requests.push(request.url);
        if (requests.length === 1) throw new TypeError('network failed');
        return new Response('retry-success', { status: 200 });
      },
      emit: (type, event) => events.push({ type, event }),
    });

    expect(await response.text()).toBe('retry-success');
    expect(requests).toEqual([cdn + 'assets/logo.png', cdn + 'assets/logo.png']);
    expect(events).toEqual([
      { type: 'retry', event: { url: cdn + 'assets/logo.png', attempt: 1 } },
      { type: 'success', event: { url: cdn + 'assets/logo.png', attempts: 2 } },
    ]);
    expect(caches.store.size).toBe(0);
  });

  it('falls back over the network and caches only the fallback success response', async () => {
    const fetcher = vi.fn(async (request: Request) => {
      if (request.url.startsWith(origin)) return new Response('fallback', { status: 200 });
      throw new TypeError('network failed');
    });
    const caches = createMemoryCaches();
    const events: Array<{ type: string; event: unknown }> = [];

    const response = await fetchWithFallback(requestLike(cdn + 'assets/logo.png', 'image'), {
      manifest,
      cache: { enabled: true, cacheOpaque: false },
      fetcher,
      caches,
      emit: (type, event) => events.push({ type, event }),
    });

    expect(await response.text()).toBe('fallback');
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(events).toEqual([
      {
        type: 'fallback',
        event: expect.objectContaining({
          from: cdn + 'assets/logo.png',
          to: origin + 'assets/logo.png',
        }),
      },
      { type: 'success', event: { url: origin + 'assets/logo.png', attempts: 2 } },
    ]);
    expect(await caches.store.get(cdn + 'assets/logo.png')?.text()).toBe('fallback');
  });

  it('reads the current manifest cache only after the network chain is exhausted', async () => {
    const cached = new Response('cached-fallback', { status: 200 });
    const caches = createMemoryCaches(cached);
    const fetcher = vi.fn(async () => {
      throw new TypeError('offline');
    });
    const events: string[] = [];

    const response = await fetchWithFallback(requestLike(cdn + 'assets/logo.png', 'image'), {
      manifest,
      cache: { enabled: true, cacheOpaque: false },
      fetcher,
      caches,
      emit: (type) => events.push(type),
    });

    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(await response.text()).toBe('cached-fallback');
    expect(events).toEqual(['fallback', 'success']);
  });

  it('keeps Request instances when cloning to fallback URLs', async () => {
    const seen: string[] = [];
    const fetcher = vi.fn(async (request: Request) => {
      expect(request).toBeInstanceOf(Request);
      seen.push(request.url);
      if (request.url.startsWith(origin)) return new Response('fallback', { status: 200 });
      throw new TypeError('network failed');
    });

    await fetchWithFallback(new Request(cdn + 'assets/logo.png'), {
      manifest,
      cache: { enabled: false, cacheOpaque: false },
      fetcher,
      emit: () => {},
    });

    expect(seen).toEqual([cdn + 'assets/logo.png', origin + 'assets/logo.png']);
  });

  it('can treat cross-origin opaque responses as fallback failures', async () => {
    const opaque = new Response('', { status: 200 });
    Object.defineProperty(opaque, 'type', { value: 'opaque' });
    const fetcher = vi.fn(async (request: Request) => {
      if (request.url.startsWith(origin)) return new Response('origin-image', { status: 200 });
      return opaque;
    });

    const response = await fetchWithFallback(new Request(cdn + 'assets/logo.png'), {
      manifest,
      cache: { enabled: false, cacheOpaque: false },
      fallbackOnOpaque: true,
      fetcher,
      emit: () => {},
    });

    expect(await response.text()).toBe('origin-image');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('posts sw events only to the fetch client when clientId is available', async () => {
    const target = { postMessage: vi.fn() };
    const other = { postMessage: vi.fn() };
    const clients = {
      get: vi.fn(async (id: string) => (id === 'target-client' ? target : undefined)),
      matchAll: vi.fn(async () => [target, other]),
    };

    await postSwEventToClient(clients, 'target-client', { type: 'RF_SW_EVENT' });

    expect(target.postMessage).toHaveBeenCalledWith({ type: 'RF_SW_EVENT' });
    expect(other.postMessage).not.toHaveBeenCalled();
    expect(clients.matchAll).not.toHaveBeenCalled();
  });

  it('falls back to broadcasting sw events only when no clientId is available', async () => {
    const first = { postMessage: vi.fn() };
    const second = { postMessage: vi.fn() };
    const clients = {
      matchAll: vi.fn(async () => [first, second]),
    };

    await postSwEventToClient(clients, '', { type: 'RF_SW_EVENT' });

    expect(first.postMessage).toHaveBeenCalledWith({ type: 'RF_SW_EVENT' });
    expect(second.postMessage).toHaveBeenCalledWith({ type: 'RF_SW_EVENT' });
  });

  it('turns final sw fetch rejections into Response.error and emits one error event', async () => {
    const events: Array<{ type: string; url: string; reason: unknown }> = [];

    const response = await resolveSwResponseWithErrorBoundary(
      requestLike(cdn + 'assets/logo.png', 'image'),
      Promise.reject(new TypeError('boom')),
      (type, event) => events.push({ type, url: event.url, reason: event.reason }),
      () => false,
    );

    expect(response.type).toBe('error');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'error', url: cdn + 'assets/logo.png' });
    expect(events[0].reason).toBeInstanceOf(TypeError);
  });

  it('does not duplicate error events already emitted by fetchWithFallback', async () => {
    const events: string[] = [];

    await resolveSwResponseWithErrorBoundary(
      requestLike(cdn + 'assets/logo.png', 'image'),
      Promise.reject(new TypeError('boom')),
      (type) => events.push(type),
      () => true,
    );

    expect(events).toEqual([]);
  });

  it('cleans only obsolete caches belonging to the same scope', async () => {
    const deleted: string[] = [];
    const current = createFallbackCacheName(manifest);
    const old = createFallbackCacheName({ ...manifest, version: 'rf-old' });
    const retained = createFallbackCacheName({ ...manifest, version: 'rf-older' });
    const otherScope = createFallbackCacheName(manifest, '/other/');

    await cleanupOldFallbackCaches(
      {
        async open() {
          throw new Error('not used');
        },
        async keys() {
          return [current, old, retained, otherScope, 'other-cache'];
        },
        async delete(name: string) {
          deleted.push(name);
          return true;
        },
      },
      manifest,
      '/',
      new Set(['rf-older']),
    );

    expect(deleted).toEqual([old]);
  });

  /**
   * Simulates the entry.ts cors-upgrade fetcher pattern:
   * try cors fetch → if CORS error, fall back to no-cors fetch.
   */
  function createCorsUpgradeFetcher(
    onCors: (url: string) => Promise<Response>,
    onNoCors: (url: string) => Promise<Response>,
  ) {
    return async (request: { url: string }) => {
      try {
        return await onCors(request.url);
      } catch {
        return onNoCors(request.url);
      }
    };
  }

  it('cors upgrade: uses cors 200 directly when CDN supports CORS', async () => {
    const fetcher = createCorsUpgradeFetcher(
      async () => new Response('cdn-image', { status: 200 }),
      async () => {
        throw new Error('should not reach no-cors');
      },
    );

    const response = await fetchWithFallback(requestLike(cdn + 'assets/logo.png', 'image'), {
      manifest,
      cache: { enabled: false, cacheOpaque: false },
      fallbackOnOpaque: false,
      fetcher,
      emit: () => {},
    });

    expect(await response.text()).toBe('cdn-image');
  });

  it('cors upgrade: detects HTTP 502 via cors and triggers fallback', async () => {
    const events: string[] = [];
    const fetcher = createCorsUpgradeFetcher(
      async (url) => {
        if (url.startsWith(origin)) return new Response('fallback-image', { status: 200 });
        return new Response('Bad Gateway', { status: 502 });
      },
      async () => {
        throw new Error('should not reach no-cors');
      },
    );

    const response = await fetchWithFallback(requestLike(cdn + 'assets/logo.png', 'image'), {
      manifest,
      cache: { enabled: false, cacheOpaque: false },
      fallbackOnOpaque: false,
      fetcher,
      emit: (type) => events.push(type),
    });

    expect(await response.text()).toBe('fallback-image');
    expect(events).toContain('fallback');
  });

  it('cors upgrade: accepts opaque when CORS unavailable but server reachable', async () => {
    const opaque = new Response(null, { status: 200 });
    Object.defineProperty(opaque, 'type', { value: 'opaque' });
    const events: string[] = [];

    const fetcher = createCorsUpgradeFetcher(
      async () => {
        throw new TypeError('CORS error');
      },
      async () => opaque,
    );

    const response = await fetchWithFallback(requestLike(cdn + 'assets/logo.png', 'image'), {
      manifest,
      cache: { enabled: false, cacheOpaque: false },
      fallbackOnOpaque: false,
      fetcher,
      emit: (type) => events.push(type),
    });

    expect(response.type).toBe('opaque');
    expect(events).toEqual([]);
  });

  it('cors upgrade: falls back when both cors and no-cors fail (server unreachable)', async () => {
    const events: string[] = [];
    const fetcher = createCorsUpgradeFetcher(
      async (url) => {
        if (url.startsWith(origin)) return new Response('fallback-image', { status: 200 });
        throw new TypeError('network error');
      },
      async () => {
        throw new TypeError('network error');
      },
    );

    const response = await fetchWithFallback(requestLike(cdn + 'assets/logo.png', 'image'), {
      manifest,
      cache: { enabled: false, cacheOpaque: false },
      fallbackOnOpaque: false,
      fetcher,
      emit: (type) => events.push(type),
    });

    expect(await response.text()).toBe('fallback-image');
    expect(events).toContain('fallback');
  });

  it('keeps sw circuit breaker in memory even when page defaults share across tabs', async () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem');
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem');

    await expect(
      fetchWithFallback(requestLike(cdn + 'assets/logo.png', 'image'), {
        manifest,
        runtimeConfig: {
          defaults: {
            circuit: {
              threshold: 1,
              shareAcrossTabs: true,
            },
          },
        },
        cache: { enabled: false, cacheOpaque: false },
        fetcher: vi.fn(async () => {
          throw new TypeError('offline');
        }),
        emit: () => {},
      }),
    ).rejects.toThrow('offline');

    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(removeItem).not.toHaveBeenCalled();
  });
});
