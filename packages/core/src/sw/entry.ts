import type {
  NormalizedServiceWorkerOptions,
  ResourceFallbackManifest,
  RuntimeConfig,
} from '../types';
import {
  normalizeWorkerRecoveryOptions,
  SW_CLIENT_CONFIG,
} from '../internal/service-worker-options';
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

interface SwConfig {
  manifest: ResourceFallbackManifest;
  runtimeConfig: Omit<RuntimeConfig, 'rules'>;
  serviceWorker?: NormalizedServiceWorkerOptions;
}

type SwMessage =
  | (SwConfig & { type: typeof SW_CLIENT_CONFIG | 'RF_SW_CONFIG' })
  | { type: 'RF_SW_BYPASS' };

const UPGRADE = 'RF_SW_UPGRADE';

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
  registration: Pick<ServiceWorkerRegistration, 'scope' | 'active' | 'installing' | 'waiting'>;
  __RF_SW_PRELOAD__?: SwConfig;
}

interface ExtendableEventLike {
  waitUntil(promise: Promise<unknown>): void;
}

interface MessageEventLike extends ExtendableEventLike {
  data?: SwMessage | typeof UPGRADE;
  source?: ClientLike | ServiceWorker | null;
  ports: readonly MessagePort[];
}

interface FetchEventLike extends ExtendableEventLike {
  request: Request;
  clientId: string;
  respondWith(response: Promise<Response>): void;
}

interface ConfiguredClient {
  manifest: ResourceFallbackManifest;
  options: ReturnType<typeof normalizeWorkerRecoveryOptions>;
  policy: SwRecoveryPolicy;
}

type ClientConfig = ConfiguredClient | null | undefined;

const sw = self as unknown as ServiceWorkerLike;
const registration = sw.registration;
const scope = registration.scope;
const deployed = compile(sw.__RF_SW_PRELOAD__);
const bindings = new Map<string, ClientConfig>();
const restoring = new Map<string, Promise<ClientConfig>>();
const clientCache = 'resource-fallback-clients:' + scope;
let maintenance = Promise.resolve();

function compile(data: SwConfig | undefined): ConfiguredClient | undefined {
  if (!data?.manifest?.version || !data.runtimeConfig) return;
  try {
    return {
      manifest: data.manifest,
      options: normalizeWorkerRecoveryOptions(data.serviceWorker),
      policy: createSwRecoveryPolicy(data.manifest, data.runtimeConfig, scope),
    };
  } catch {
    // A malformed page message must not replace a working configuration.
    return undefined;
  }
}

function getConfig(data: SwMessage | undefined): ClientConfig {
  if (data?.type === 'RF_SW_BYPASS') return null;
  if (data?.type !== SW_CLIENT_CONFIG && data?.type !== 'RF_SW_CONFIG') return undefined;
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

function postUpgrade(worker: ServiceWorker, port?: MessagePort): boolean {
  try {
    worker.postMessage(UPGRADE, port ? [port] : []);
    return true;
  } catch {
    return false;
  }
}

sw.addEventListener('install', (event) => {
  // Leave existing clients with a legacy worker until normal activation.
  const active = registration.active;
  if (!active) return;
  const { port1, port2 } = new MessageChannel();
  (event as ExtendableEventLike).waitUntil(
    new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        port1.close();
        resolve();
      };
      const timer = setTimeout(finish, 1000);
      port1.onmessage = ({ data }) => {
        if (data === UPGRADE) sw.skipWaiting().then(finish, finish);
      };
      if (!postUpgrade(active, port2)) {
        port2.close();
        finish();
      }
    }),
  );
});

sw.addEventListener('activate', (event) => {
  (event as ExtendableEventLike).waitUntil(sw.clients.claim());
});

sw.addEventListener('message', (event) => {
  const ev = event as MessageEventLike;
  const client = ev.source;
  const data = ev.data;
  if (data === UPGRADE) {
    const port = ev.ports[0];
    if (port) {
      port.postMessage(UPGRADE);
      port.close();
    } else if (client) {
      // Keep the string-only handshake used by v0.3.2.
      const { active, installing, waiting } = registration;
      if (client === active) ev.waitUntil(sw.skipWaiting());
      else if (client === installing || client === waiting) postUpgrade(client);
    }
    return;
  }
  if (!client || !data || !('id' in client) || !client.id || !client.url?.startsWith(scope)) return;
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
