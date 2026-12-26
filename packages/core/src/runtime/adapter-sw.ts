import type { NormalizedServiceWorkerOptions, RuntimeConfig } from '../types';
import {
  normalizeServiceWorkerOptions,
  SW_CLIENT_CONFIG,
} from '../internal/service-worker-options';
import type { HookBus } from './hooks';
import type { Logger } from './logger';

interface SwAdapterDeps {
  config: RuntimeConfig;
  bus: HookBus;
  log: Logger;
}

export interface SwAdapterControl {
  dispose(): void;
}

const BYPASS = { type: 'RF_SW_BYPASS' };

export function installSwAdapter(deps: SwAdapterDeps): SwAdapterControl {
  const options = normalizeServiceWorkerOptions(deps.config.serviceWorker);
  const target = getWorkerTarget(options);
  if (!options.enabled) {
    if (!target) return noopControl();
    unregisterStaleWorkers(target, deps.log);
    return { dispose: syncController(target, BYPASS) };
  }
  if (!deps.config.serviceWorkerManifest) {
    deps.log.warn('Service Worker enabled but manifest is missing; skip registration');
    return noopControl();
  }

  if (!target) {
    deps.log.warn('Service Worker is not supported in this environment');
    return noopControl();
  }
  if (!isSecureServiceWorkerContext()) {
    deps.log.warn('Service Worker requires HTTPS or localhost');
    return noopControl();
  }

  const { container, script, scope } = target;
  let active = true;
  const messageHandler = (event: MessageEvent) => {
    if (!active || (event.source as ServiceWorker | null)?.scriptURL !== script) return;
    bridgeEvent(event.data, deps.bus);
  };
  container.addEventListener('message', messageHandler);

  const message = {
    // Legacy workers interpret RF_SW_CONFIG as a global replacement.
    type: SW_CLIENT_CONFIG,
    manifest: deps.config.serviceWorkerManifest,
    runtimeConfig: {
      defaults: deps.config.defaults,
      timeouts: deps.config.timeouts,
      sri: deps.config.sri,
    },
    serviceWorker: options,
  };
  const stopSync = syncController(target, message);

  container
    .register(script, {
      scope,
      updateViaCache: 'none' as ServiceWorkerUpdateViaCache,
    })
    .then((registration) => {
      if (!active || registration.scope !== scope) return;
      for (const worker of [registration.active, registration.waiting, registration.installing]) {
        if (worker !== container.controller) postToWorker(worker, script, message);
      }
      return registration.update?.().catch(() => {});
    })
    .catch((err) => {
      deps.log.warn('Service Worker registration failed', err);
    });

  return {
    dispose() {
      if (!active) return;
      active = false;
      stopSync();
      container.removeEventListener?.('message', messageHandler);
      if (window.location.href.startsWith(scope)) {
        postToWorker(container.controller, script, BYPASS);
      }
    },
  };
}

function noopControl(): SwAdapterControl {
  return { dispose() {} };
}

export function installSwBypass(config: RuntimeConfig): SwAdapterControl {
  const target = getWorkerTarget(normalizeServiceWorkerOptions(config.serviceWorker));
  return target ? { dispose: syncController(target, BYPASS) } : noopControl();
}

interface WorkerTarget {
  container: ServiceWorkerContainer;
  script: string;
  scope: string;
}

function getWorkerTarget(options: NormalizedServiceWorkerOptions): WorkerTarget | undefined {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
  try {
    const container = navigator.serviceWorker;
    if (!container) return;
    const documentBase = new URL(document.baseURI);
    const base =
      documentBase.origin === window.location.origin ? documentBase : window.location.href;
    return {
      container,
      script: new URL(options.path, base).href,
      scope: new URL(options.scope, base).href,
    };
  } catch {
    return;
  }
}

function syncController({ container, script, scope }: WorkerTarget, message: unknown): () => void {
  const sync = () => {
    if (window.location.href.startsWith(scope)) postToWorker(container.controller, script, message);
  };
  container.addEventListener('controllerchange', sync);
  window.addEventListener('pageshow', sync);
  sync();
  return () => {
    container.removeEventListener?.('controllerchange', sync);
    window.removeEventListener('pageshow', sync);
  };
}

function postToWorker(worker: ServiceWorker | null, script: string, message: unknown): void {
  if (worker?.scriptURL !== script) return;
  try {
    worker.postMessage(message);
  } catch {
    // The controller can become redundant while a page is synchronizing.
  }
}

function bridgeEvent(data: unknown, bus: HookBus): void {
  const event = data as { type?: string; event?: string; payload?: unknown } | null;
  if (!event || event.type !== 'RF_SW_EVENT') return;
  if (event.event === 'retry') bus.emitRetry(event.payload as Parameters<HookBus['emitRetry']>[0]);
  else if (event.event === 'fallback')
    bus.emitFallback(event.payload as Parameters<HookBus['emitFallback']>[0]);
  else if (event.event === 'success')
    bus.emitSuccess(event.payload as Parameters<HookBus['emitSuccess']>[0]);
  else if (event.event === 'error')
    bus.emitError(event.payload as Parameters<HookBus['emitError']>[0]);
}

function unregisterStaleWorkers({ container, script, scope }: WorkerTarget, log: Logger): void {
  if (!container.getRegistrations) return;
  container
    .getRegistrations()
    .then(async (registrations) => {
      const registration = registrations.find((candidate) => {
        if (candidate.scope !== scope) return false;
        const workers = [candidate.active, candidate.waiting, candidate.installing].filter(Boolean);
        return workers.length > 0 && workers.every((worker) => worker?.scriptURL === script);
      });
      if (await registration?.unregister()) {
        log.info('unregistered previous resource-fallback Service Worker', { scriptURL: script });
      }
    })
    .catch(() => {});
}

function isSecureServiceWorkerContext(): boolean {
  const loc = window.location;
  return loc.protocol === 'https:' || loc.hostname === 'localhost' || loc.hostname === '127.0.0.1';
}
