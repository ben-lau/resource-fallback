import { withBase } from 'vitepress';
import { compileRuntimeConfig } from '../../../../packages/core/src/internal/config';
import { createRecoveryCoordinator } from '../../../../packages/core/src/internal/coordinator';
import { createOwnershipRegistry } from '../../../../packages/core/src/internal/ownership';
import { createMemoryCircuit } from '../../../../packages/core/src/runtime/circuit';
import { createHookBus } from '../../../../packages/core/src/runtime/hooks';
import { createLogger } from '../../../../packages/core/src/runtime/logger';
import { installObserver } from '../../../../packages/core/src/runtime/observer';
import { backoff } from '../../../../packages/core/src/runtime/retry';
import type { TideSession } from './session';

export interface Frame {
  kind: 'script' | 'miss' | 'retry' | 'fallback' | 'ready' | 'end' | 'success' | 'failed';
  site: number;
  attempt: number;
}
export const frame = (kind: Frame['kind'], site = 0, attempt = 0): Frame => ({
  kind,
  site,
  attempt,
});
export type Settings = TideSession['settings'];
export const prefixes = ['https://a.example.com/', 'https://b.example.com/', '/'];
export const clamp = (x: number, low = 0, high = 1) => Math.max(low, Math.min(high, x));
export const pad = (n: number) => String(n).padStart(2, '0');
export const noRecovery = (healthy: boolean) =>
  healthy
    ? [frame('script'), frame('success', 0, 1)]
    : [frame('script'), frame('miss'), frame('failed', 0, 1)];

// Real observer + coordinator, with an isolated URL space per replay. No CDN traffic.
// Failed candidates stay disabled. Working candidates actually load CSS. The player
// stretches time only after collecting the link and hook events in their original order.
let trial = 0;
export async function record(
  availability: boolean[],
  max: number,
  signal: AbortSignal,
): Promise<Frame[]> {
  const host = document.createElement('div');
  host.className = 'rf-tide-probe';
  host.hidden = true;
  // Keep the probe same-origin under style-src 'self'. The query isolates each
  // recording and lets the coordinator swap prefixes without visiting a CDN.
  const probe = new URL(withBase('/tide/leaf.css'), document.baseURI);
  trial++;
  const bases = ['a', 'b', 'origin'].map(
    (key) => probe.href + '?run=' + trial + '&route=' + key + '/',
  );
  const site = (url: string) => bases.findIndex((base) => url.startsWith(base));
  const config = compileRuntimeConfig({
    rules: [
      {
        base: bases[0],
        urls: bases.slice(1),
        retry: { max, baseDelay: 0, maxDelay: 0, jitter: false },
      },
    ],
  });
  const log = createLogger(false);
  const events = [frame('script')];
  const bus = createHookBus(
    {
      onRetry: (e) => events.push(frame('retry', site(e.url), e.attempt)),
      onFallback: (e) => events.push(frame('fallback', site(e.to))),
      onSuccess: (e) => events.push(frame('ready', site(e.url), e.attempts)),
      onError: (e) => events.push(frame('end', site(e.url))),
    },
    log,
  );
  const ownership = createOwnershipRegistry();
  const coordinator = createRecoveryCoordinator({
    config,
    bus,
    circuit: createMemoryCircuit(config.rules[0].circuit),
  });
  const observer = installObserver({
    coordinator,
    ownership,
    log,
    sri: 'keep',
    canRecover: (url) => !availability[0] && url.startsWith(bases[0]),
  });
  const source = document.createElement('link');
  source.rel = 'stylesheet';
  source.disabled = true;
  source.setAttribute('disabled', '');
  source.href = bases[0] + 'assets/lazy-b.css';
  let attempt = 0,
    current = 0;
  function deliver(link: HTMLLinkElement) {
    if (signal.aborted) return;
    current = site(link.href);
    attempt++;
    if (availability[current]) {
      // A blocked local stylesheet is a lab error, never a simulated outage.
      link.addEventListener('error', cancel, { capture: true, once: true });
      link.removeAttribute('disabled');
      link.disabled = false;
    } else link.dispatchEvent(new Event('error'));
  }
  const changes = new MutationObserver((records) => {
    for (const r of records)
      r.addedNodes.forEach((n) => {
        if (n instanceof HTMLLinkElement) deliver(n);
      });
  });
  let timer = 0;
  let cancel: () => void = () => {};
  try {
    host.append(source);
    document.body.append(host);
    changes.observe(host, { childList: true });
    await new Promise<void>((resolve, reject) => {
      cancel = () => reject(new Error('Replay interrupted'));
      if (signal.aborted) return cancel();
      signal.addEventListener('abort', cancel, { once: true });
      timer = window.setTimeout(cancel, 4500);
      source.addEventListener(
        'load',
        () => {
          if (!getComputedStyle(host).getPropertyValue('--rf-print').trim()) return cancel();
          events.push(frame('success', current, attempt));
          resolve();
        },
        { once: true },
      );
      source.addEventListener(
        'error',
        () => {
          if (availability.some(Boolean)) return cancel();
          events.push(frame('failed', current, attempt));
          resolve();
        },
        { once: true },
      );
      if (!availability[0]) events.push(frame('miss'));
      deliver(source);
    });
    return events;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
    changes.disconnect();
    observer.dispose();
    coordinator.dispose();
    ownership.dispose();
    bus.dispose();
    host.remove();
  }
}

export function timings(opts: Settings, row: number, jitter = opts.jitter) {
  let seed = Math.imul(row + 1, 0x45d9f3b) ^ Math.imul(opts.seed, 0x9e3779b1);
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 5; i++) random();
  const times = [0];
  for (let attempt = 1; attempt <= opts.max; attempt++)
    times.push(times[attempt - 1] + backoff(attempt, { ...opts, jitter }, random));
  return times;
}
export function busiestWindow(rows: number[][]) {
  const times = rows.map((row) => row[row.length - 1]).sort((a, b) => a - b);
  let start = 0,
    peak = { from: 0, count: 0 };
  for (let end = 0; end < times.length; end++) {
    while (times[end] - times[start] >= 50) start++;
    const count = end - start + 1;
    if (count > peak.count) {
      // Times are integer milliseconds. Center a half-open 50 ms band on the cluster.
      const from = Math.max(0, Math.floor((times[start] + times[end] - 49) / 2));
      peak = { from, count };
    }
  }
  return peak;
}
