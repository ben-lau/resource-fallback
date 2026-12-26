import { afterEach, describe, expect, it, vi } from 'vitest';

import { installSwAdapter, installSwBypass } from '../packages/core/src/runtime/adapter-sw';
import { createHookBus } from '../packages/core/src/runtime/hooks';
import { createLogger } from '../packages/core/src/runtime/logger';
import type { ResourceFallbackManifest } from '../packages/core/src/types';

const manifest: ResourceFallbackManifest = {
  version: 'rf-test',
  rules: [{ base: 'https://cdn.example.com/', urls: ['https://cdn.example.com/', '/'] }],
  assets: [{ url: 'https://cdn.example.com/logo.png', type: 'image', owner: 'sw' }],
};
const scope = new URL('/', location.href).href;
const scriptURL = new URL('/rf-sw.js', scope).href;

describe('sw adapter', () => {
  const originalNavigator = window.navigator;

  afterEach(() => {
    Object.defineProperty(window, 'navigator', {
      value: originalNavigator,
      configurable: true,
    });
  });

  it('does not register when serviceWorker is not enabled', () => {
    const register = vi.fn();
    mockServiceWorkerNavigator(register);

    installSwAdapter({
      config: {
        rules: manifest.rules,
        serviceWorker: false,
        serviceWorkerManifest: manifest,
      },
      bus: createHookBus({}, createLogger(false)),
      log: createLogger(false),
    });

    expect(register).not.toHaveBeenCalled();
  });

  it('unregisters stale SW when serviceWorker is disabled', async () => {
    const unregister = vi.fn(async () => true);
    const unregisterOtherScope = vi.fn();
    const unregisterPwa = vi.fn();
    const getRegistrations = vi.fn(async () => [
      { scope, waiting: { scriptURL }, unregister },
      {
        scope: scope + 'other-app/',
        active: { scriptURL },
        unregister: unregisterOtherScope,
      },
      {
        scope,
        active: { scriptURL: scope + 'other-worker.js' },
        installing: { scriptURL },
        unregister: unregisterPwa,
      },
    ]);
    Object.defineProperty(window, 'navigator', {
      value: {
        serviceWorker: {
          register: vi.fn(),
          getRegistrations,
          addEventListener: () => {},
        },
      },
      configurable: true,
    });

    installSwAdapter({
      config: {
        rules: manifest.rules,
        serviceWorker: false,
        serviceWorkerManifest: manifest,
      },
      bus: createHookBus({}, createLogger(false)),
      log: createLogger(false),
    });

    await Promise.resolve();
    await Promise.resolve();

    expect(getRegistrations).toHaveBeenCalled();
    expect(unregister).toHaveBeenCalledTimes(1);
    expect(unregisterOtherScope).not.toHaveBeenCalled();
    expect(unregisterPwa).not.toHaveBeenCalled();
  });

  it('registers with normalized path/scope and posts manifest config', async () => {
    const postMessage = vi.fn();
    const register = vi.fn(async () => ({ scope, active: { scriptURL, postMessage } }));
    mockServiceWorkerNavigator(register);

    installSwAdapter({
      config: {
        rules: manifest.rules,
        serviceWorker: true,
        serviceWorkerManifest: manifest,
      },
      bus: createHookBus({}, createLogger(false)),
      log: createLogger(false),
    });
    await Promise.resolve();
    await Promise.resolve();

    expect(register).toHaveBeenCalledWith(scriptURL, { scope, updateViaCache: 'none' });
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'RF_SW_CLIENT_CONFIG',
        manifest,
        serviceWorker: expect.objectContaining({ enabled: true, path: '/rf-sw.js' }),
      }),
    );
  });

  it('registers the worker on the page origin when HTML declares a CDN base', () => {
    const base = document.createElement('base');
    base.href = 'https://cdn.example.com/assets/';
    document.head.append(base);
    const register = vi.fn(async () => ({ scope }));
    mockServiceWorkerNavigator(register);

    try {
      const control = installSwAdapter({
        config: {
          rules: manifest.rules,
          serviceWorker: true,
          serviceWorkerManifest: manifest,
        },
        bus: createHookBus({}, createLogger(false)),
        log: createLogger(false),
      });
      expect(register).toHaveBeenCalledWith(scriptURL, { scope, updateViaCache: 'none' });
      control.dispose();
    } finally {
      base.remove();
    }
  });

  it('bridges service worker messages to the existing hook bus', () => {
    let messageHandler: ((event: MessageEvent) => void) | undefined;
    mockServiceWorkerNavigator(
      vi.fn(async () => ({ active: null })),
      (type, handler) => {
        if (type === 'message') messageHandler = handler as (event: MessageEvent) => void;
      },
    );
    const fallbacks: string[] = [];

    installSwAdapter({
      config: {
        rules: manifest.rules,
        serviceWorker: true,
        serviceWorkerManifest: manifest,
      },
      bus: createHookBus(
        { onFallback: (event) => fallbacks.push(String(event.to)) },
        createLogger(false),
      ),
      log: createLogger(false),
    });

    messageHandler?.({
      source: { scriptURL },
      data: {
        type: 'RF_SW_EVENT',
        event: 'fallback',
        payload: { from: 'https://cdn.example.com/logo.png', to: '/logo.png' },
      },
    } as MessageEvent);

    expect(fallbacks).toEqual(['/logo.png']);
  });

  it('returns a controller that removes the exact message listener', () => {
    let messageHandler: ((event: MessageEvent) => void) | undefined;
    const removeEventListener = vi.fn();
    mockServiceWorkerNavigator(
      vi.fn(async () => ({ active: null })),
      (type, handler) => {
        if (type === 'message') messageHandler = handler as (event: MessageEvent) => void;
      },
      removeEventListener,
    );

    const control = installSwAdapter({
      config: {
        rules: manifest.rules,
        serviceWorker: true,
        serviceWorkerManifest: manifest,
      },
      bus: createHookBus({}, createLogger(false)),
      log: createLogger(false),
    });

    control.dispose();

    expect(removeEventListener).toHaveBeenCalledWith('message', messageHandler);
  });

  it('sends live config on controller changes with a cloneable payload', () => {
    const container = new EventTarget();
    const first = { scriptURL, postMessage: vi.fn() };
    const second = { scriptURL, postMessage: vi.fn() };
    const sw = Object.assign(container, {
      controller: first,
      register: vi.fn(async () => ({ scope })),
    });
    mockContainer(sw);
    const control = installSwAdapter({
      config: {
        rules: manifest.rules,
        hooks: { onSuccess: () => {} },
        serviceWorker: true,
        serviceWorkerManifest: manifest,
      },
      bus: createHookBus({}, createLogger(false)),
      log: createLogger(false),
    });

    sw.controller = second;
    sw.dispatchEvent(new Event('controllerchange'));
    expect(first.postMessage).toHaveBeenCalledWith(expect.objectContaining({ manifest }));
    expect(second.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'RF_SW_CLIENT_CONFIG',
        runtimeConfig: expect.not.objectContaining({ hooks: expect.anything() }),
      }),
    );
    control.dispose();
    expect(second.postMessage).toHaveBeenLastCalledWith({ type: 'RF_SW_BYPASS' });
  });

  it('bypasses only the matching controller without registering or unregistering it', () => {
    const container = Object.assign(new EventTarget(), {
      controller: { scriptURL: scope + 'other-sw.js', postMessage: vi.fn() },
      register: vi.fn(),
      getRegistrations: vi.fn(),
    });
    mockContainer(container);
    const control = installSwBypass({ rules: manifest.rules, serviceWorker: true });
    expect(container.controller.postMessage).not.toHaveBeenCalled();
    const controlled = { scriptURL, postMessage: vi.fn() };
    container.controller = controlled;
    container.dispatchEvent(new Event('controllerchange'));
    expect(controlled.postMessage).toHaveBeenCalledWith({ type: 'RF_SW_BYPASS' });
    expect(container.register).not.toHaveBeenCalled();
    expect(container.getRegistrations).not.toHaveBeenCalled();
    control.dispose();
    container.dispatchEvent(new Event('controllerchange'));
    expect(controlled.postMessage).toHaveBeenCalledTimes(1);
  });
});

function mockContainer(serviceWorker: object) {
  Object.defineProperty(window, 'navigator', {
    value: { serviceWorker },
    configurable: true,
  });
}

function mockServiceWorkerNavigator(
  register: ReturnType<typeof vi.fn>,
  addEventListener: (type: string, handler: EventListenerOrEventListenerObject) => void = () => {},
  removeEventListener: ReturnType<typeof vi.fn> = vi.fn(),
) {
  Object.defineProperty(window, 'navigator', {
    value: {
      serviceWorker: {
        register,
        addEventListener,
        removeEventListener,
        ready: Promise.resolve({ active: undefined }),
      },
    },
    configurable: true,
  });
}
