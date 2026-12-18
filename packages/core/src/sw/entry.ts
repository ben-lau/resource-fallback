import type {
  NormalizedServiceWorkerOptions,
  ResourceFallbackManifest,
  RuntimeConfig,
} from '../types';
import { normalizeServiceWorkerOptions } from '../internal/service-worker-options';
import {
  cleanupOldFallbackCaches,
  type CacheStorageLike,
  createSwRecoveryPolicy,
  type SwRecoveryPolicy,
  fetchWithFallback,
  isSwResourceRequest,
  postSwEventToClient,
  resolveSwResponseWithErrorBoundary,
  shouldHandleSwRequest,
} from './core';

interface SwConfigMessage {
  type: 'RF_SW_CONFIG';
  manifest: ResourceFallbackManifest;
  runtimeConfig: Omit<RuntimeConfig, 'rules'>;
  serviceWorker: NormalizedServiceWorkerOptions;
}

type SwMessage = SwConfigMessage | { type: 'RF_SW_BYPASS' };

interface ClientLike {
  id: string;
  url: string;
  postMessage(message: unknown): void;
}

interface ServiceWorkerLike {
  addEventListener(type: string, listener: (event: unknown) => void): void;
  skipWaiting(): Promise<void>;
  clients: {
    claim(): Promise<void>;
    get(id: string): Promise<ClientLike | undefined>;
    matchAll(options: { type: 'window'; includeUncontrolled: boolean }): Promise<ClientLike[]>;
  };
  registration: { scope: string };
  __RF_SW_PRELOAD__?: SwConfigMessage;
}

interface ExtendableEventLike {
  waitUntil(promise: Promise<unknown>): void;
}

interface MessageEventLike extends ExtendableEventLike {
  data?: SwMessage;
  source?: ClientLike;
}

interface FetchEventLike extends ExtendableEventLike {
  request: Request;
  clientId: string;
  respondWith(response: Promise<Response>): void;
}

interface ConfiguredClient {
  manifest: ResourceFallbackManifest;
  options: NormalizedServiceWorkerOptions;
  policy: SwRecoveryPolicy;
}

type ClientConfig = ConfiguredClient | null | undefined;

const sw = self as unknown as ServiceWorkerLike;
const scope = sw.registration.scope;
const deployed = compile(sw.__RF_SW_PRELOAD__);
const bindings = new Map<string, ClientConfig>();
const restoring = new Map<string, Promise<ClientConfig>>();
const clientCache = 'resource-fallback-clients:' + scope;
let maintenance = Promise.resolve();

function compile(data: SwConfigMessage | undefined): ConfiguredClient | undefined {
  if (!data?.manifest?.version || !data.runtimeConfig) return;
  try {
    return {
      manifest: data.manifest,
      options: data.serviceWorker || normalizeServiceWorkerOptions(true),
      policy: createSwRecoveryPolicy(data.manifest, data.runtimeConfig, scope),
    };
  } catch {
    // A malformed page message must not replace a working configuration.
    return undefined;
  }
}

function getConfig(data: SwMessage | undefined): ClientConfig {
  if (data?.type === 'RF_SW_BYPASS') return null;
  if (data?.type !== 'RF_SW_CONFIG') return undefined;
  const version = data.manifest?.version;
  if (deployed && version === deployed.manifest.version) return deployed;
  for (const config of bindings.values()) {
    if (config?.manifest.version === version) return config;
  }
  return compile(data);
}

function bindingUrl(id: string): string {
  return scope + '?__rf_client=' + encodeURIComponent(id);
}

function restore(id: string): Promise<ClientConfig> {
  let pending = restoring.get(id);
  if (!pending) {
    pending = (async () => {
      let config: ClientConfig;
      try {
        const cached = await caches.match(bindingUrl(id), { cacheName: clientCache });
        if (cached) config = getConfig(await cached.json());
      } catch {
        // When storage is unavailable the preload still serves unbound clients.
      }
      if (!bindings.has(id)) bindings.set(id, config);
      restoring.delete(id);
      return bindings.get(id);
    })();
    restoring.set(id, pending);
  }
  return pending;
}

async function persist(clientId: string, data: SwMessage): Promise<void> {
  const cache = await caches.open(clientCache);
  await cache.put(bindingUrl(clientId), new Response(JSON.stringify(data)));

  const known = [...bindings.keys()];
  const clients = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const live = new Set(
    clients.filter((client) => client.url.startsWith(scope)).map(({ id }) => id),
  );
  for (const id of known) if (!live.has(id)) bindings.delete(id);
  const liveKeys = new Set([...live].map(bindingUrl));
  await Promise.all(
    (await cache.keys())
      .filter((request) => !liveKeys.has(request.url))
      .map((key) => cache.delete(key)),
  );

  // An unbound old tab may still need a cache from before this worker took over.
  if (!deployed || [...live].some((id) => bindings.get(id) === undefined)) return;
  const versions = new Set<string>();
  for (const id of live) {
    const config = bindings.get(id);
    if (config) versions.add(config.manifest.version);
  }
  await cleanupOldFallbackCaches(caches, deployed.manifest, scope, versions);
}

sw.addEventListener('install', (event) => {
  (event as ExtendableEventLike).waitUntil(sw.skipWaiting());
});

sw.addEventListener('activate', (event) => {
  (event as ExtendableEventLike).waitUntil(sw.clients.claim());
});

sw.addEventListener('message', (event) => {
  const ev = event as MessageEventLike;
  const client = ev.source;
  const data = ev.data;
  if (!client?.id || !client.url?.startsWith(scope) || !data) return;
  const config = getConfig(data);
  if (config === undefined) return;
  const id = client.id;
  bindings.set(id, config);
  // Keep message order across async writes and across worker restarts.
  maintenance = maintenance.then(() => persist(id, data)).catch(() => {});
  ev.waitUntil(maintenance);
});

sw.addEventListener('fetch', (event) => {
  const ev = event as FetchEventLike;
  const { clientId, request } = ev;
  if (!isSwResourceRequest(request)) return;
  const configured = bindings.get(clientId);
  if (!clientId || bindings.has(clientId)) {
    const config = configured === undefined ? deployed : configured;
    if (handles(config, request)) ev.respondWith(recover(ev, config));
    return;
  }
  ev.respondWith(
    restore(clientId).then((saved) => {
      const config = saved === undefined ? deployed : saved;
      return handles(config, request) ? recover(ev, config) : fetch(request);
    }),
  );
});

function handles(config: ClientConfig, request: Request): config is ConfiguredClient {
  return (
    !!config?.options.enabled &&
    shouldHandleSwRequest(request, config.manifest, {
      includeStyleImports: config.options.includeStyleImports,
      baseUrl: scope,
    })
  );
}

function recover(
  ev: FetchEventLike,
  { manifest, policy, options }: ConfiguredClient,
): Promise<Response> {
  let emittedError = false;
  const emitEvent = (type: 'retry' | 'fallback' | 'success' | 'error', payload: unknown) => {
    if (type === 'error') emittedError = true;
    ev.waitUntil(
      postSwEventToClient(sw.clients, ev.clientId, {
        type: 'RF_SW_EVENT',
        event: type,
        payload,
      }).catch(() => {}),
    );
  };
  const response = fetchWithFallback(ev.request, {
    manifest,
    policy,
    cacheScope: scope,
    waitUntil: (work) => ev.waitUntil(work),
    cache: options.cache,
    // The native worker always supplies a Request to the recovery path.
    caches: caches as unknown as CacheStorageLike,
    fetcher: async (request, signal) => {
      const req = request as Request;
      // Probe for inspectable status where CORS is allowed.
      if (
        options.fallbackOnOpaque &&
        req.mode === 'no-cors' &&
        new URL(req.url).origin !== location.origin
      ) {
        try {
          return await fetch(new Request(req, { mode: 'cors', credentials: 'omit' }), { signal });
        } catch (error) {
          if (signal.aborted) throw error;
        }
      }
      return fetch(req, { signal });
    },
    emit: emitEvent,
  });
  return resolveSwResponseWithErrorBoundary(ev.request, response, emitEvent, () => emittedError);
}
