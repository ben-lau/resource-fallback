import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { compileRuntimeConfig } from '../packages/core/src/internal/config';
import {
  createRecoveryCoordinator,
  type CircuitRegistry,
} from '../packages/core/src/internal/coordinator';
import { createOwnershipRegistry } from '../packages/core/src/internal/ownership';
import { createHookBus } from '../packages/core/src/runtime/hooks';
import { createLogger } from '../packages/core/src/runtime/logger';
import { installObserver } from '../packages/core/src/runtime/observer';
import { installWebpackAdapter } from '../packages/core/src/runtime/adapter-webpack';

const cdn1 = 'https://cdn1.example.com/';
const cdn2 = 'https://cdn2.example.com/';

let disposeFns: Array<() => void> = [];

function createCircuit(): CircuitRegistry {
  return {
    isOpen: () => false,
    recordFailure: () => {},
    recordSuccess: () => {},
    dispose: () => {},
  };
}

function setup(globals: string[]) {
  const log = createLogger(false);
  const config = compileRuntimeConfig({
    rules: [
      {
        base: cdn1,
        urls: [cdn1, cdn2],
        retry: { max: 1, baseDelay: 0, maxDelay: 0, jitter: false },
      },
    ],
    defaults: { circuit: { threshold: 100, cooldown: 1000, shareAcrossTabs: false } },
  });
  const bus = createHookBus({}, log);
  const coordinator = createRecoveryCoordinator({ config, bus, circuit: createCircuit() });
  const ctl = installWebpackAdapter({
    coordinator,
    ownership: createOwnershipRegistry(),
    log,
    chunkLoadingGlobals: globals,
  });
  disposeFns.push(() => ctl.dispose());
}

describe('webpack adapter', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    localStorage.clear();
    delete (window as unknown as Record<string, unknown>).webpackChunk_demo;
  });

  afterEach(() => {
    for (const fn of disposeFns) fn();
    disposeFns = [];
    delete (window as unknown as Record<string, unknown>).webpackChunk_demo;
  });

  it('pre-creates the chunk array if missing', () => {
    setup(['webpackChunk_demo']);
    const arr = (window as unknown as Record<string, unknown>).webpackChunk_demo;
    expect(Array.isArray(arr)).toBe(true);
  });

  it('keeps the chunk registry after webpack has installed its native push handler', () => {
    setup(['webpackChunk_demo']);
    const globals = window as unknown as Record<string, unknown[][]>;
    const chunks = globals.webpackChunk_demo;
    chunks.push = () => 0;

    disposeFns.pop()?.();

    expect(globals.webpackChunk_demo).toBe(chunks);
    expect(chunks.push).not.toBe(Array.prototype.push);
  });

  it('wraps chunk[2] runtime function so we can intercept require.l', () => {
    setup(['webpackChunk_demo']);
    const arr = (window as unknown as Record<string, unknown[][]>).webpackChunk_demo;

    let originalCalled = false;
    const fakeRuntime = (req: { l: (...args: unknown[]) => void }) => {
      originalCalled = true;
      req.l = (_url, done: any) => done({ type: 'load' });
    };

    arr.push([['1'], {}, fakeRuntime]);

    const stored = arr[arr.length - 1] as unknown[];
    expect(typeof stored[2]).toBe('function');
    expect(stored[2]).not.toBe(fakeRuntime);

    const fakeReq: { l?: (url: string, done: (e: unknown) => void) => void } = {};
    (stored[2] as (req: typeof fakeReq) => void)(fakeReq);
    expect(originalCalled).toBe(true);
    expect(typeof fakeReq.l).toBe('function');
  });

  it('reserves unmarked scripts for the webpack loader', async () => {
    const log = createLogger(false);
    const config = compileRuntimeConfig({
      rules: [
        {
          base: cdn1,
          urls: [cdn1, cdn2],
          retry: { max: 1, baseDelay: 0, maxDelay: 0, jitter: false },
        },
      ],
      defaults: { circuit: { threshold: 100, cooldown: 1000, shareAcrossTabs: false } },
    });
    let retries = 0;
    let fallbacks = 0;
    const eventLog: string[] = [];
    const bus = createHookBus(
      {
        onRetry: (e) => {
          retries++;
          eventLog.push(`retry ${(e as { url: string }).url}`);
        },
        onFallback: (e) => {
          fallbacks++;
          eventLog.push(
            `fallback ${(e as { from: string; to: string }).from} -> ${(e as { from: string; to: string }).to}`,
          );
        },
      },
      log,
    );
    const coordinator = createRecoveryCoordinator({ config, bus, circuit: createCircuit() });
    const ownership = createOwnershipRegistry();
    const observerCtl = installObserver({ coordinator, ownership, log, sri: 'strip' });
    disposeFns.push(() => observerCtl.dispose());
    const ctl = installWebpackAdapter({
      coordinator,
      ownership,
      log,
      chunkLoadingGlobals: ['webpackChunk_demo'],
    });
    disposeFns.push(() => ctl.dispose());
    const arr = (window as unknown as Record<string, unknown[][]>).webpackChunk_demo;

    const fakeRuntime = (req: { l: (url: string, done: (e: unknown) => void) => void }) => {
      req.l = (url, done) => {
        const s = document.createElement('script');
        s.src = url;
        s.addEventListener(
          'error',
          () => {
            s.remove();
            done({ type: 'error' });
          },
          { once: true },
        );
        document.head.appendChild(s);
        setTimeout(() => s.dispatchEvent(new Event('error')), 0);
      };
    };
    arr.push([['1'], {}, fakeRuntime]);

    const fakeReq: { l?: (url: string, done: (e: unknown) => void) => void } = {};
    (arr[arr.length - 1][2] as (req: typeof fakeReq) => void)(fakeReq);

    const event = await new Promise((done) => {
      (
        fakeReq.l as (url: string, done: (e: unknown) => void, key: string, chunkId: string) => void
      )(cdn1 + 'chunk.js', done, 'webpackChunk_demo:820', '820');
    });

    expect(eventLog).toEqual([
      `retry ${cdn1}chunk.js`,
      `fallback ${cdn1}chunk.js -> ${cdn2}chunk.js`,
      `retry ${cdn2}chunk.js`,
    ]);
    expect(retries).toBe(2);
    expect(fallbacks).toBe(1);
    expect(event).toEqual({ type: 'error' });
  });

  it('passes each candidate URL to the native loader in order', async () => {
    setup(['webpackChunk_demo']);
    const arr = (window as unknown as Record<string, unknown[][]>).webpackChunk_demo;

    const requested: string[] = [];
    const fakeRuntime = (req: { l: (url: string, done: (e: unknown) => void) => void }) => {
      req.l = (url, done) => {
        requested.push(url);
        Promise.resolve().then(() => done({ type: 'error' }));
      };
    };
    arr.push([['1'], {}, fakeRuntime]);

    const fakeReq: { l?: (url: string, done: (e: unknown) => void) => void } = {};
    (arr[arr.length - 1][2] as (req: typeof fakeReq) => void)(fakeReq);

    const event = await new Promise((done) => fakeReq.l!(cdn1 + 'chunk.js', done));
    expect(requested).toEqual([
      cdn1 + 'chunk.js',
      cdn1 + 'chunk.js',
      cdn2 + 'chunk.js',
      cdn2 + 'chunk.js',
    ]);
    expect(event).toEqual({ type: 'error' });
  });
});
