import { afterEach, describe, expect, it, vi } from 'vitest';

import { compileRuntimeConfig } from '../packages/core/src/internal/config';
import {
  createRecoveryCoordinator,
  type CircuitRegistry,
  type RecoveryCoordinator,
} from '../packages/core/src/internal/coordinator';
import {
  createOwnershipRegistry,
  type OwnershipRegistry,
} from '../packages/core/src/internal/ownership';
import { urlResourceKey } from '../packages/core/src/internal/resource-identity';
import {
  createWebpackRecovery,
  installWebpackAdapter,
  type WebpackRequireLike,
} from '../packages/core/src/runtime/adapter-webpack';
import { createHookBus } from '../packages/core/src/runtime/hooks';
import { createLogger } from '../packages/core/src/runtime/logger';

const cdn1 = 'https://cdn1.example.com/';
const cdn2 = 'https://cdn2.example.com/';

function createCircuit(): CircuitRegistry {
  return {
    isOpen: () => false,
    recordFailure: vi.fn(),
    recordSuccess: vi.fn(),
    dispose: vi.fn(),
  };
}

function installRuntime(
  nativeLoad: NonNullable<WebpackRequireLike['l']>,
  overrides: Partial<{
    coordinator: RecoveryCoordinator;
    ownership: OwnershipRegistry;
  }> = {},
) {
  const config = compileRuntimeConfig({
    rules: [
      {
        base: cdn1,
        urls: [cdn1, cdn2],
        retry: { max: 1, baseDelay: 0, maxDelay: 0, jitter: false },
      },
    ],
  });
  const coordinator =
    overrides.coordinator ||
    createRecoveryCoordinator({
      config,
      bus: createHookBus({}, createLogger(false)),
      circuit: createCircuit(),
    });
  const control = installWebpackAdapter({
    coordinator,
    ownership: overrides.ownership || createOwnershipRegistry(),
    log: createLogger(false),
    chunkLoadingGlobals: ['webpackChunk_contract'],
  });
  const chunks = (window as unknown as Record<string, unknown>)
    .webpackChunk_contract as Array<unknown>;
  const runtime = (req: WebpackRequireLike) => {
    req.l = nativeLoad;
  };
  chunks.push([['1'], {}, runtime]);
  const stored = chunks[chunks.length - 1] as [unknown, unknown, (req: WebpackRequireLike) => void];
  const req: WebpackRequireLike = {};
  stored[2](req);
  return { control, req };
}

describe('webpack coordinator transport', () => {
  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).webpackChunk_contract;
    document.head.innerHTML = '';
  });

  it('uses the native webpack loader for the first attempt', async () => {
    const nativeLoad = vi.fn((_url: string, done: (event?: { type: string }) => void) => {
      done({ type: 'load' });
    });
    const done = vi.fn();
    const { control, req } = installRuntime(nativeLoad);

    req.l!('https://cdn1.example.com/a.js', done, 'app:42', 42);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(nativeLoad).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledTimes(1);
    control.dispose();
  });

  it('shares concurrent callbacks for one chunk key', async () => {
    let complete!: (event?: { type: string }) => void;
    const nativeLoad = vi.fn((_url: string, done: (event?: { type: string }) => void) => {
      complete = done;
    });
    const firstDone = vi.fn();
    const secondDone = vi.fn();
    const { control, req } = installRuntime(nativeLoad);

    req.l!('https://cdn1.example.com/a.js', firstDone, 'app:42', 42);
    req.l!('https://cdn1.example.com/a.js', secondDone, 'app:42', 42);
    expect(nativeLoad).toHaveBeenCalledTimes(1);

    complete({ type: 'load' });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(firstDone).toHaveBeenCalledTimes(1);
    expect(secondDone).toHaveBeenCalledTimes(1);
    control.dispose();
  });

  it('falls back to native webpack loader once when chunk ownership is denied', async () => {
    const nativeLoad = vi.fn(
      (
        _url: string,
        done: (event?: { type: string }) => void,
        _key?: string,
        _chunkId?: string | number,
      ) => {
        done({ type: 'load' });
      },
    );
    const done = vi.fn();
    const coordinator: RecoveryCoordinator = {
      recover: vi.fn(),
      cancelOwner: vi.fn(),
      dispose: vi.fn(),
    };
    const ownership: OwnershipRegistry = {
      admit: vi.fn(() => ({ kind: 'denied' })),
      isClaimed: vi.fn(() => true),
      dispose: vi.fn(),
    };
    const { control, req } = installRuntime(nativeLoad, { coordinator, ownership });

    req.l!('https://cdn1.example.com/a.js', done, 'app:42', 42);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(ownership.admit).toHaveBeenCalledWith('webpack', 'url:https://cdn1.example.com/a.js');
    expect(nativeLoad).toHaveBeenCalledTimes(1);
    expect(nativeLoad).toHaveBeenCalledWith(
      'https://cdn1.example.com/a.js',
      expect.any(Function),
      'app:42',
      42,
      undefined,
    );
    expect(coordinator.recover).not.toHaveBeenCalled();
    expect(done).toHaveBeenCalledWith({ type: 'load' });
    control.dispose();
  });

  it('passes the original options to the native loader on retries and mirrors', async () => {
    const nativeLoad = vi
      .fn()
      .mockImplementationOnce((_url, done) => done({ type: 'error' }))
      .mockImplementationOnce((_url, done) => done({ type: 'error' }))
      .mockImplementationOnce((_url, done) => done({ type: 'load' }));
    const { control, req } = installRuntime(nativeLoad);
    const event = await new Promise((resolve) =>
      req.l!(cdn1 + 'a.js', resolve, 'app:42', 42, 'high'),
    );

    expect(event).toEqual({ type: 'load' });
    expect(nativeLoad.mock.calls.map(([url]) => url)).toEqual([
      cdn1 + 'a.js',
      cdn1 + 'a.js',
      cdn2 + 'a.js',
    ]);
    for (const [_url, callback, key, chunkId, fetchPriority] of nativeLoad.mock.calls) {
      expect(typeof callback).toBe('function');
      expect([key, chunkId, fetchPriority]).toEqual(['app:42', 42, 'high']);
    }
    control.dispose();
  });

  it('continues to the next mirror when another loader owns a candidate', async () => {
    const origin = 'https://origin.example.com/';
    const config = compileRuntimeConfig({
      rules: [
        {
          base: cdn1,
          urls: [cdn1, cdn2, origin],
          retry: { max: 1, baseDelay: 0 },
        },
      ],
    });
    const circuit = createCircuit();
    const onSuccess = vi.fn();
    const onRetry = vi.fn();
    const coordinator = createRecoveryCoordinator({
      config,
      circuit,
      bus: createHookBus({ onSuccess, onRetry }, createLogger(false)),
    });
    const ownership = createOwnershipRegistry();
    ownership.admit('observer', urlResourceKey(cdn2 + 'a.js'));
    const recover = createWebpackRecovery({ coordinator, ownership });
    const nativeLoad = vi.fn<NonNullable<WebpackRequireLike['l']>>((url, done) => {
      done({ type: url.startsWith(origin) ? 'load' : 'error', target: { src: url } });
    });
    const event = await new Promise((done) => {
      recover({ runtime: {}, url: cdn1 + 'a.js', done, load: nativeLoad });
    });

    expect(event).toMatchObject({ type: 'load' });
    expect(nativeLoad.mock.calls.map(([url]) => url)).toEqual([
      cdn1 + 'a.js',
      cdn1 + 'a.js',
      origin + 'a.js',
    ]);
    expect(onRetry).toHaveBeenCalledExactlyOnceWith({ url: cdn1 + 'a.js', attempt: 1 });
    expect(circuit.recordFailure).toHaveBeenCalledExactlyOnceWith('cdn1.example.com');
    expect(onSuccess).toHaveBeenCalledWith({ url: origin + 'a.js', attempts: 3 });
  });

  it('loads the same chunk key independently for two webpack runtimes', async () => {
    const config = compileRuntimeConfig({
      rules: [cdn1, cdn2].map((base) => ({ base, urls: [base] })),
    });
    const coordinator = createRecoveryCoordinator({ config });
    const recover = createWebpackRecovery({ coordinator, ownership: createOwnershipRegistry() });
    const seen: string[] = [];
    const results = [cdn1 + 'a.js', cdn2 + 'a.js'].map(
      (url) =>
        new Promise((done) => {
          recover({
            runtime: {},
            url,
            key: 'chunk-12',
            done,
            load(candidate, complete) {
              seen.push(candidate);
              complete({ type: 'load', target: { src: candidate } });
            },
          });
        }),
    );
    expect(await Promise.all(results)).toEqual(
      seen.map((src) => ({ type: 'load', target: { src } })),
    );
    expect(seen).toEqual([cdn1 + 'a.js', cdn2 + 'a.js']);
  });
});
