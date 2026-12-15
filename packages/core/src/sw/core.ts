import type {
  ErrorEvent,
  FallbackEvent,
  ResourceFallbackManifest,
  RetryEvent,
  RuntimeConfig,
  SuccessEvent,
} from '../types';
import {
  compileRuntimeConfig,
  type PreparedRule,
  type PreparedRuntimeConfig,
} from '../internal/config';
import {
  beginAttempt,
  createRecoveryState,
  transitionAfterFailure,
} from '../internal/recovery-engine';
import { createCircuitBreaker, hostOf, type CircuitBreaker } from '../runtime/circuit';

type SwEventType = 'retry' | 'fallback' | 'success' | 'error';
type SwEvent = RetryEvent | FallbackEvent | SuccessEvent | ErrorEvent;

export interface SwRequestLike {
  url: string;
  method?: string;
  destination?: RequestDestination | '';
  referrer?: string;
  signal?: AbortSignal;
}

export interface SwCacheOptions {
  enabled: boolean;
  cacheOpaque: boolean;
}

export interface CacheStorageLike {
  open(name: string): Promise<{
    match(request: SwRequestLike): Promise<Response | undefined>;
    put(request: SwRequestLike, response: Response): Promise<void>;
  }>;
  keys?(): Promise<string[]>;
  delete?(name: string): Promise<boolean>;
}

export interface SwClientLike {
  postMessage(message: unknown): void;
}

export interface SwClientsLike {
  get?(id: string): Promise<SwClientLike | undefined>;
  matchAll?(options?: { type?: string; includeUncontrolled?: boolean }): Promise<SwClientLike[]>;
}

export interface FetchWithFallbackOptions {
  manifest: ResourceFallbackManifest;
  runtimeConfig?: Omit<RuntimeConfig, 'rules'>;
  cache: SwCacheOptions;
  fallbackOnOpaque?: boolean;
  fetcher: (request: SwRequestLike, signal: AbortSignal) => Promise<Response>;
  caches?: CacheStorageLike;
  emit: (type: SwEventType, event: SwEvent) => void;
  policy?: SwRecoveryPolicy;
  cacheScope?: string;
  waitUntil?(work: Promise<unknown>): void;
}

function cachePrefix(scope: string): string {
  return 'resource-fallback-' + encodeURIComponent(new URL(scope, workerUrl()).pathname) + '-';
}

export function createFallbackCacheName(manifest: ResourceFallbackManifest, scope = '/'): string {
  return cachePrefix(scope) + manifest.version;
}

export async function postSwEventToClient(
  clients: SwClientsLike | undefined,
  clientId: string | undefined,
  message: unknown,
): Promise<void> {
  if (!clients) return;
  if (clientId && clients.get) {
    const client = await clients.get(clientId);
    if (client) client.postMessage(message);
    return;
  }
  if (!clientId && clients.matchAll) {
    const windowClients = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windowClients) {
      client.postMessage(message);
    }
  }
}

export async function resolveSwResponseWithErrorBoundary(
  request: SwRequestLike,
  response: Promise<Response>,
  emit: (type: 'error', event: ErrorEvent) => void,
  hasEmittedError: () => boolean,
): Promise<Response> {
  try {
    return await response;
  } catch (err) {
    if (!hasEmittedError()) {
      emit('error', { url: request.url, reason: err });
    }
    return Response.error();
  }
}

export interface ManifestLookupSets {
  swOwnedUrls: Set<string>;
  cssReferrerUrls: Set<string>;
}

export function buildManifestLookupSets(
  manifest: ResourceFallbackManifest,
  baseUrl = workerUrl(),
): ManifestLookupSets {
  const swOwnedUrls = new Set<string>();
  const cssReferrerUrls = new Set<string>();
  for (const asset of manifest.assets) {
    const url = lookupUrl(asset.url, baseUrl);
    if (asset.owner === 'sw') swOwnedUrls.add(url);
    if (asset.type === 'style') cssReferrerUrls.add(url);
  }
  return { swOwnedUrls, cssReferrerUrls };
}

const manifestLookupCache = new WeakMap<
  ResourceFallbackManifest,
  { baseUrl: string; sets: ManifestLookupSets }
>();

function getManifestLookup(
  manifest: ResourceFallbackManifest,
  baseUrl: string,
): ManifestLookupSets {
  const cached = manifestLookupCache.get(manifest);
  if (cached?.baseUrl === baseUrl) return cached.sets;
  const sets = buildManifestLookupSets(manifest, baseUrl);
  manifestLookupCache.set(manifest, { baseUrl, sets });
  return sets;
}

export function shouldHandleSwRequest(
  request: SwRequestLike,
  manifest: ResourceFallbackManifest,
  options: { includeStyleImports: boolean; baseUrl?: string },
): boolean {
  if ((request.method || 'GET').toUpperCase() !== 'GET') return false;
  const destination = request.destination || '';
  if (destination === 'script' || destination === 'worker' || destination === 'sharedworker') {
    return false;
  }
  const baseUrl = options.baseUrl ?? workerUrl();
  const lookup = getManifestLookup(manifest, baseUrl);
  if (
    destination === 'image' ||
    destination === 'font' ||
    destination === 'video' ||
    destination === 'audio' ||
    destination === 'track'
  ) {
    return lookup.swOwnedUrls.has(lookupUrl(request.url, baseUrl));
  }
  if (destination === 'style') {
    const referrer = request.referrer || '';
    return (
      !!options.includeStyleImports &&
      !!referrer &&
      lookup.cssReferrerUrls.has(lookupUrl(referrer, baseUrl))
    );
  }
  return false;
}

export interface SwRecoveryPolicy {
  readonly config: PreparedRuntimeConfig;
  circuitFor(rule: PreparedRule): CircuitBreaker;
}

export function createSwRecoveryPolicy(
  manifest: ResourceFallbackManifest,
  runtimeConfig?: Omit<RuntimeConfig, 'rules'>,
  baseUrl = workerUrl(),
): SwRecoveryPolicy {
  const config = compileRuntimeConfig({
    ...runtimeConfig,
    rules: manifest.rules.map((rule) => ({
      ...rule,
      base: new URL(rule.base, baseUrl).href,
      urls: rule.urls.map((url) => new URL(url, baseUrl).href),
    })),
  });
  const circuits = new Map<string, CircuitBreaker>();
  return {
    config,
    circuitFor(rule) {
      let circuit = circuits.get(rule.id);
      if (!circuit) {
        circuit = createCircuitBreaker({ ...rule.circuit, shareAcrossTabs: false });
        circuits.set(rule.id, circuit);
      }
      return circuit;
    },
  };
}

export async function fetchWithFallback(
  request: SwRequestLike,
  options: FetchWithFallbackOptions,
): Promise<Response> {
  const policy = options.policy ?? createSwRecoveryPolicy(options.manifest, options.runtimeConfig);
  const { rules, deadlines } = policy.config;
  const rule = rules.find((candidate) => request.url.startsWith(candidate.base));
  const circuit = rule && policy.circuitFor(rule);
  let state = rule && createRecoveryState(rule, request.url);
  let lastError: unknown;
  let lastResponse: Response | undefined;
  let terminalReason = rule ? 'rules-exhausted' : 'no-match';
  let url = request.url;
  const deadline = Date.now() + deadlines.sessionMs;

  for (;;) {
    if (request.signal?.aborted) throw request.signal.reason;
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      terminalReason = 'timeout';
      break;
    }
    if (state) state = beginAttempt(state);
    url = state?.currentUrl ?? request.url;
    const currentRequest = url === request.url ? request : cloneRequestWithUrl(request, url);
    let failureKind: 'http' | 'network' | 'timeout';
    try {
      const response = await fetchWithin(
        currentRequest,
        options.fetcher,
        Math.min(deadlines.attemptMs, remaining),
        request.signal,
      );
      if (isUsableNetworkResponse(response, url, options.fallbackOnOpaque === true)) {
        circuit?.recordSuccess(hostOf(url));
        if (state?.recovered) {
          options.emit('success', { url, attempts: state.totalAttempts });
          if (url !== request.url) {
            const write = putFallbackCache(request, response, options);
            if (options.waitUntil) options.waitUntil(write);
            else await write;
          }
        }
        return response;
      }
      lastResponse = response;
      lastError = new Error('HTTP ' + response.status);
      failureKind = 'http';
    } catch (error) {
      if (request.signal?.aborted) throw error;
      lastError = error;
      failureKind = error instanceof FetchTimeout ? 'timeout' : 'network';
    }

    if (failureKind === 'timeout') terminalReason = 'timeout';
    else terminalReason = rule ? 'rules-exhausted' : 'no-match';
    if (!rule || !state || !circuit) break;
    if (state.attemptOnUrl >= rule.retry.max) circuit.recordFailure(hostOf(url));

    const open = new Set(
      rule.urls.map((candidate) => hostOf(candidate)).filter((host) => circuit.isOpen(host)),
    );
    const next = transitionAfterFailure(
      state,
      { kind: failureKind, error: lastError },
      open,
      rule,
      Math.random,
    );
    const action = next.action;
    if (action.kind !== 'retry' && action.kind !== 'fallback') break;
    if (Date.now() + action.delay >= deadline) {
      terminalReason = 'timeout';
      break;
    }
    state = next.state;
    if (action.kind === 'retry') {
      options.emit('retry', { url: action.url, attempt: action.attempt });
    } else {
      options.emit('fallback', {
        from: action.from,
        to: action.url,
        reason: 'retry-budget-exhausted',
      });
    }
    if (action.delay > 0) await new Promise((resolve) => setTimeout(resolve, action.delay));
  }

  const cached = await readFallbackCache(request, options);
  if (cached) {
    options.emit('success', {
      url: request.url,
      attempts: state?.totalAttempts ?? 1,
      source: 'cache',
    });
    return cached;
  }
  options.emit('error', { url, reason: terminalReason });
  if (lastResponse) return lastResponse;
  throw lastError ?? new Error(terminalReason);
}

export async function cleanupOldFallbackCaches(
  caches: CacheStorageLike,
  manifest: ResourceFallbackManifest,
  scope = '/',
  retainedVersions: ReadonlySet<string> = new Set(),
): Promise<void> {
  if (!caches.keys || !caches.delete) return;
  const prefix = cachePrefix(scope);
  const keys = await caches.keys();
  await Promise.all(
    keys
      .filter((key) => {
        const version = key.slice(prefix.length);
        return (
          key.startsWith(prefix) && version !== manifest.version && !retainedVersions.has(version)
        );
      })
      .map((key) => caches.delete!(key)),
  );
}

class FetchTimeout extends Error {}

function fetchWithin(
  request: SwRequestLike,
  fetcher: FetchWithFallbackOptions['fetcher'],
  timeout: number,
  parent?: AbortSignal,
): Promise<Response> {
  const controller = new AbortController();
  let stop!: (reason: unknown) => void;
  const aborted = new Promise<never>((_resolve, reject) => {
    stop = reject;
  });
  const onAbort = () => {
    stop(parent?.reason);
    controller.abort();
  };
  const timer = setTimeout(() => {
    stop(new FetchTimeout('resource fetch timed out'));
    controller.abort();
  }, timeout);
  parent?.addEventListener('abort', onAbort, { once: true });
  const result = Promise.resolve().then(() => fetcher(request, controller.signal));
  return Promise.race([result, aborted]).finally(() => {
    clearTimeout(timer);
    parent?.removeEventListener('abort', onAbort);
  });
}

function workerUrl(): string {
  return typeof location !== 'undefined' ? location.href : 'http://localhost/';
}

function lookupUrl(url: string, baseUrl: string): string {
  try {
    return new URL(url, baseUrl).href.split('#', 1)[0];
  } catch {
    return url;
  }
}

function isUsableNetworkResponse(
  response: Response,
  url: string,
  fallbackOnOpaque: boolean,
): boolean {
  if (response.type === 'opaque') return !(fallbackOnOpaque && !isSameOriginUrl(url));
  return response.ok;
}

function isSameOriginUrl(url: string): boolean {
  try {
    const base = typeof location !== 'undefined' ? location.href : 'http://localhost/';
    return new URL(url, base).origin === new URL(base).origin;
  } catch {
    return false;
  }
}

async function putFallbackCache(
  originalRequest: SwRequestLike,
  response: Response,
  options: FetchWithFallbackOptions,
): Promise<void> {
  if (!options.cache.enabled || !options.caches) return;
  if (response.type === 'opaque' && !options.cache.cacheOpaque) return;
  if (
    response.status === 206 ||
    response.headers
      .get('vary')
      ?.split(',')
      .some((field) => field.trim() === '*')
  )
    return;
  try {
    const cache = await options.caches.open(
      createFallbackCacheName(options.manifest, options.cacheScope),
    );
    await cache.put(originalRequest, response.clone());
  } catch {
    // Cache storage can be unavailable independently of a usable response.
  }
}

async function readFallbackCache(
  originalRequest: SwRequestLike,
  options: FetchWithFallbackOptions,
): Promise<Response | undefined> {
  if (!options.cache.enabled || !options.caches) return undefined;
  try {
    const cache = await options.caches.open(
      createFallbackCacheName(options.manifest, options.cacheScope),
    );
    return await cache.match(originalRequest);
  } catch {
    return undefined;
  }
}

function cloneRequestWithUrl(original: SwRequestLike, url: string): SwRequestLike {
  if (typeof Request !== 'undefined' && original instanceof Request) {
    return new Request(url, original);
  }
  return {
    ...original,
    url,
  };
}
