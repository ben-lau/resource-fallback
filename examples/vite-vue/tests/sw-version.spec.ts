import { createServer } from 'node:http';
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

test('keeps each tab on its release through a worker update and restart', async ({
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

    const currentPage = await context.newPage();
    await currentPage.goto(site + 'current');
    await currentPage.waitForFunction(() => navigator.serviceWorker.controller);
    await expect.poll(() => imageWidth(currentPage)).toBe(32);

    const bypassedPage = await context.newPage();
    await bypassedPage.goto(site + 'current?__rf=off');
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
    const cdp = await context.newCDPSession(previousPage);
    await cdp.send('ServiceWorker.enable');
    await cdp.send('ServiceWorker.stopAllWorkers');
    await cdp.detach();

    expect(await imageWidth(previousPage)).toBe(16);
    expect(await imageWidth(currentPage)).toBe(32);
    expect(await imageWidth(bypassedPage)).toBe(0);

    await previousPage.close();
    await currentPage.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow')));
    await expect
      .poll(() => currentPage.evaluate(async () => caches.keys()))
      .not.toContain(previousCache);
    expect(await currentPage.evaluate(() => caches.keys())).toContain(foreignCache);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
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

async function imageWidth(page: Page): Promise<number> {
  return page.evaluate(
    (src) =>
      new Promise<number>((resolve) => {
        const image = new Image();
        image.onload = () => resolve(image.naturalWidth);
        image.onerror = () => resolve(0);
        image.src = src;
      }),
    primary,
  );
}
