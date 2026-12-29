import { createServer, type Server } from 'node:http';
import { expect, test, type Page } from '@playwright/test';
import {
  buildInjectedTags,
  buildServiceWorkerAssets,
  getServiceWorkerCode,
} from '../../../packages/core/src/index';

const scope = '/app/';
const script = scope + 'rf-sw.js';
const primary = '/primary/logo.svg';
const bindingCachePrefix = 'resource-fallback-clients:';

test('keeps each tab on its release through a worker update', async ({
  browserName,
  context,
  page: previousPage,
}) => {
  const previous = release('previous');
  const current = release('current');
  let deployed = previous;
  let previousOriginResponds = true;
  const server = createServer((req, res) => {
    const path = new URL(req.url!, 'http://localhost').pathname;
    res.setHeader('cache-control', 'no-store');
    if (path === script) {
      res.setHeader('content-type', 'text/javascript');
      res.end(deployed.code);
    } else if (path.startsWith(scope)) {
      res.setHeader('content-type', 'text/html');
      res.end(path === scope + 'previous' ? previous.html : current.html);
    } else if (
      path === '/current/logo.svg' ||
      (path === '/previous/logo.svg' && previousOriginResponds)
    ) {
      const width = path.startsWith('/current/') ? 32 : 16;
      res.setHeader('content-type', 'image/svg+xml');
      res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="16"/>`);
    } else {
      res.statusCode = 404;
      res.end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('server did not bind');
    const site = `http://127.0.0.1:${address.port}${scope}`;
    const previousCache = 'resource-fallback-%2Fapp%2F-' + previous.manifest.version;
    const foreignCache = 'resource-fallback-%2Fother%2F-other-release';

    await previousPage.goto(site + 'previous');
    await previousPage.waitForFunction(() => navigator.serviceWorker.controller);
    await expect.poll(() => imageWidth(previousPage)).toBe(16);
    await expect
      .poll(() =>
        previousPage.evaluate(
          async ({ name, url }) => !!(await (await caches.open(name)).match(url)),
          { name: previousCache, url: primary },
        ),
      )
      .toBe(true);
    await previousPage.evaluate((name) => caches.open(name), foreignCache);

    const currentPage = await context.newPage();
    await currentPage.goto(site + 'current');
    const bypassedPage = await context.newPage();
    await bypassedPage.goto(site + 'current?__rf=off');

    deployed = current;
    await previousPage.evaluate(async () => {
      const changed = new Promise<void>((resolve) =>
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), {
          once: true,
        }),
      );
      const registration = await navigator.serviceWorker.ready;
      await registration.update();
      await changed;
    });

    await currentPage.waitForFunction(() => navigator.serviceWorker.controller);
    await expect.poll(() => imageWidth(currentPage)).toBe(32);

    await expect
      .poll(() =>
        bypassedPage.evaluate(async (prefix) => {
          const cache = await caches.open(prefix + new URL('./', location.href).href);
          return (
            await Promise.all(
              (await cache.keys()).map(async (key) => (await cache.match(key))?.json()),
            )
          ).some((binding) => binding?.type === 'RF_SW_BYPASS');
        }, bindingCachePrefix),
      )
      .toBe(true);

    previousOriginResponds = false;
    const expectTabResources = async () => {
      expect(await imageWidth(previousPage)).toBe(16);
      expect(await imageWidth(currentPage)).toBe(32);
      expect(await imageWidth(bypassedPage)).toBe(0);
    };
    await expectTabResources();

    if (browserName === 'chromium') {
      await test.step('restores client bindings after the worker stops', async () => {
        const cdp = await context.newCDPSession(previousPage);
        try {
          await cdp.send('ServiceWorker.enable');
          await cdp.send('ServiceWorker.stopAllWorkers');
        } finally {
          await cdp.detach();
        }
        await expectTabResources();
      });
    }

    await previousPage.close();
    await currentPage.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow')));
    await expect
      .poll(() => currentPage.evaluate(async () => caches.keys()))
      .not.toContain(previousCache);
    expect(await currentPage.evaluate(() => caches.keys())).toContain(foreignCache);
  } finally {
    await closeServer(server);
  }
});

test('keeps legacy tabs on their worker until the first compatible update can activate', async ({
  context,
  page: legacyPage,
}) => {
  const legacyAsset = '/primary/legacy.svg';
  const current = release('current');
  // v0.3.1 accepts RF_SW_CONFIG as a global replacement and cannot transfer it.
  let workerCode = `
    let assets = [${JSON.stringify(legacyAsset)}];
    self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
    self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
    self.addEventListener('message', ({ data, ports }) => {
      if (data?.type === 'RF_SW_CONFIG') {
        assets = data.manifest.assets.map((asset) => new URL(asset.url, location.origin).pathname);
      }
      if (data === 'GET_LEGACY_ASSETS') ports[0].postMessage(assets);
    });
    self.addEventListener('fetch', (event) => {
      if (assets.includes(new URL(event.request.url).pathname)) {
        event.respondWith(fetch(event.request).then((response) =>
          response.ok ? response : fetch('/legacy/logo.svg')));
      }
    });
  `;
  const server = createServer((req, res) => {
    const path = new URL(req.url!, 'http://localhost').pathname;
    res.setHeader('cache-control', 'no-store');
    if (path === script) {
      res.writeHead(200, { 'content-type': 'text/javascript' }).end(workerCode);
    } else if (path === scope + 'legacy') {
      res
        .writeHead(200, { 'content-type': 'text/html' })
        .end(`<!doctype html><script>navigator.serviceWorker.register('${script}')</script>`);
    } else if (path === scope + 'current' || path === '/status') {
      res
        .writeHead(200, { 'content-type': 'text/html' })
        .end(path === '/status' ? '<!doctype html><title>Worker status</title>' : current.html);
    } else if (path === '/legacy/logo.svg' || path === '/current/logo.svg') {
      const width = path.startsWith('/current/') ? 32 : 16;
      res
        .writeHead(200, { 'content-type': 'image/svg+xml' })
        .end(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="16"/>`);
    } else {
      res.writeHead(503).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('server did not bind');
    const site = `http://127.0.0.1:${address.port}`;
    await legacyPage.goto(site + scope + 'legacy');
    await legacyPage.waitForFunction(() => navigator.serviceWorker.controller);
    expect(await imageWidth(legacyPage, legacyAsset)).toBe(16);

    const openingPage = await context.newPage();
    await openingPage.goto(site + scope + 'current');
    const legacyAssets = await openingPage.evaluate(async () => {
      const { active } = await navigator.serviceWorker.ready;
      return new Promise((resolve) => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = ({ data }) => {
          port1.close();
          resolve(data);
        };
        active!.postMessage('GET_LEGACY_ASSETS', [port2]);
      });
    });
    expect(legacyAssets).toEqual([legacyAsset]);

    workerCode = current.code;
    await legacyPage.evaluate(async () => (await navigator.serviceWorker.ready).update());
    await expect
      .poll(() =>
        legacyPage.evaluate(async () => (await navigator.serviceWorker.ready).waiting?.state),
      )
      .toBe('installed');
    expect(await imageWidth(legacyPage, legacyAsset)).toBe(16);

    const statusPage = await context.newPage();
    await statusPage.goto(site + '/status');
    const waiting = await statusPage.evaluateHandle(async (scope) => {
      const registration = await navigator.serviceWorker.getRegistration(scope);
      return registration?.waiting;
    }, scope);
    try {
      await legacyPage.close();
      await openingPage.close();
      await expect.poll(() => waiting.evaluate((worker) => worker?.state)).toBe('activated');
    } finally {
      await waiting.dispose();
    }
  } finally {
    await closeServer(server);
  }
});

function release(version: string) {
  const options = {
    rules: [
      {
        base: '/primary/',
        urls: ['/primary/', `/${version}/`],
        retry: { max: 0, baseDelay: 0 },
      },
    ],
    serviceWorker: { scope, path: script },
    injectPreconnect: false,
  };
  const assets = buildServiceWorkerAssets(options, {
    versionSeed: version,
    assets: [{ url: primary, type: 'image' }],
    code: getServiceWorkerCode(),
  })!;
  const [runtime] = buildInjectedTags({ ...options, serviceWorkerManifest: assets.manifest });
  return {
    ...assets,
    html: `<!doctype html><meta charset="utf-8"><script>${runtime.innerHTML}</script>`,
  };
}

async function imageWidth(page: Page, url = primary): Promise<number> {
  return page.evaluate(
    (src) =>
      new Promise<number>((resolve) => {
        const image = new Image();
        image.onload = () => resolve(image.naturalWidth);
        image.onerror = () => resolve(0);
        image.src = src;
      }),
    url,
  );
}

async function closeServer(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}
