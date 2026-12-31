import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';
import { getServiceWorkerCode } from '../packages/core/src/index';

it('finishes the install handshake when sending the upgrade request throws', async () => {
  const listeners = new Map<string, (event: { waitUntil(promise: Promise<void>): void }) => void>();
  const port1 = { close: vi.fn() };
  const port2 = { close: vi.fn() };
  const timer = Symbol();
  const clearTimeout = vi.fn();
  const skipWaiting = vi.fn();

  runInNewContext(getServiceWorkerCode(), {
    self: {
      registration: {
        scope: 'https://fallback.test/',
        active: {
          postMessage() {
            throw new DOMException('Cannot transfer the port', 'DataCloneError');
          },
        },
      },
      addEventListener: listeners.set.bind(listeners),
      skipWaiting,
    },
    MessageChannel: class {
      port1 = port1;
      port2 = port2;
    },
    setTimeout: () => timer,
    clearTimeout,
  });

  const waitUntil = vi.fn();
  listeners.get('install')!({ waitUntil });

  expect(clearTimeout).toHaveBeenCalledWith(timer);
  expect(port1.close).toHaveBeenCalledOnce();
  expect(port2.close).toHaveBeenCalledOnce();
  expect(skipWaiting).not.toHaveBeenCalled();
  await expect(waitUntil.mock.calls[0][0]).resolves.toBeUndefined();
});
