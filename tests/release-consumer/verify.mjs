import assert from 'node:assert/strict';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { chromium } from 'playwright';
import * as core from '@resource-fallback/core';

const bundler = process.argv[2];
assert.ok(bundler === 'vite' || bundler === 'webpack', 'Pass vite or webpack');

const require = createRequire(import.meta.url);
const pluginName = `@resource-fallback/${bundler}-plugin`;
const pluginRequire = createRequire(require.resolve(pluginName));
assert.equal(
  pluginRequire.resolve('@resource-fallback/core'),
  require.resolve('@resource-fallback/core'),
);
for (const entry of [core, require('@resource-fallback/core')]) {
  assert.ok(entry.getRuntimeCode().includes('__RF__'));
  assert.ok(entry.getServiceWorkerCode().length > 0);
}
const runtime = await readFile(require.resolve('@resource-fallback/core/runtime'), 'utf8');
assert.ok(runtime.includes('__RF__'));

const base = 'http://primary.example.invalid/';
const appPath = '/app/';
const appUrl = `http://consumer.example.test${appPath}`;
const csp = `script-src 'self' ${new URL(base).origin}; object-src 'none'; base-uri 'none'`;
const options = {
  externalRuntime: true,
  serviceWorker: true,
  rules: [
    { base, urls: [appPath], retry: { max: 0 } },
    { base: 'http://independent-assets.example.invalid/widgets/', urls: ['/widgets/'] },
  ],
};
const html = `<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Release consumer</title></head>
  <body><button id="load">Load chunk</button><output id="status"></output></body>
</html>`;

if (bundler === 'vite') {
  const { build, version } = await import('vite');
  const { default: resourceFallback } = await import(pluginName);
  assert.equal(typeof require(pluginName).default, 'function');
  await writeFile(
    'index.html',
    html.replace('</body>', '<script type="module" src="/entry.js"></script></body>'),
  );
  console.log(`Building with Vite ${version} on Node ${process.version}`);
  await build({ configFile: false, base, plugins: [resourceFallback(options)] });
} else {
  const { default: webpack } = await import('webpack');
  const { default: HtmlWebpackPlugin } = await import('html-webpack-plugin');
  const { ResourceFallbackWebpackPlugin } = require(pluginName);
  assert.equal(typeof (await import(pluginName)).ResourceFallbackWebpackPlugin, 'function');
  console.log(`Building with Webpack ${webpack.version} on Node ${process.version}`);
  await new Promise((resolve, reject) => {
    webpack(
      {
        mode: 'production',
        entry: './entry.js',
        output: {
          path: join(process.cwd(), 'dist'),
          publicPath: base,
          filename: 'entry.[contenthash].js',
          chunkFilename: 'lazy.[contenthash].js',
          clean: true,
        },
        plugins: [
          new HtmlWebpackPlugin({ templateContent: html }),
          new ResourceFallbackWebpackPlugin(options),
        ],
      },
      (error, stats) => {
        if (error) reject(error);
        else if (stats.hasErrors()) reject(new Error(stats.toString('errors-only')));
        else resolve();
      },
    );
  });
}

const generatedRuntime = (await readdir(join('dist', '__rf'))).find((name) =>
  /^runtime\.[a-f0-9]+\.js$/.test(name),
);
// A new HTML build must get its runtime even if the old runtime.js is cached.
assert.ok(generatedRuntime, 'plugins must emit a fingerprinted external runtime');
assert.equal(await readFile(join('dist', '__rf', generatedRuntime), 'utf8'), runtime);
const manifest = JSON.parse(await readFile(join('dist', 'manifest.json'), 'utf8'));
assert.match(manifest.version, /^rf-/);
const workerGlobal = { registration: { scope: appUrl }, addEventListener() {} };
runInNewContext(await readFile(join('dist', 'rf-sw.js'), 'utf8'), {
  self: workerGlobal,
  URL,
  location: new URL(appUrl),
});
assert.equal(workerGlobal.__RF_SW_PRELOAD__?.manifest.version, manifest.version);

const browser = await chromium.launch();
try {
  for (const scenario of ['entry-failure', 'lazy-failure', 'disabled', 'disposed']) {
    const page = await browser.newPage();
    try {
      page.setDefaultTimeout(15_000);
      await page.addInitScript(() => {
        window.__rfCspViolations = [];
        document.addEventListener('securitypolicyviolation', (event) => {
          window.__rfCspViolations.push(`${event.effectiveDirective}: ${event.blockedURI}`);
        });
        Object.defineProperty(window, '__RF__', {
          configurable: true,
          set(runtime) {
            const install = runtime.install;
            runtime.install = function (configuration) {
              window.__rfConsumerManifestVersion = configuration.serviceWorkerManifest?.version;
              return install.call(this, configuration);
            };
            Object.defineProperty(window, '__RF__', {
              configurable: true,
              enumerable: true,
              writable: true,
              value: runtime,
            });
          },
        });
      });
      let failPrimary = scenario === 'entry-failure';
      const failed = new Set();
      const recovered = new Set();
      await page.route(`${base}**`, async (route) => {
        const { pathname } = new URL(route.request().url());
        if (failPrimary) {
          failed.add(pathname);
          return route.abort('failed');
        }
        await route.fulfill({
          path: join('dist', pathname),
          headers: { 'access-control-allow-origin': '*' },
        });
      });
      await page.route(`${appUrl}**`, async (route) => {
        const { pathname } = new URL(route.request().url());
        const file = pathname.slice(appPath.length);
        if (!file) {
          return route.fulfill({
            path: join('dist', 'index.html'),
            headers: { 'content-security-policy': csp },
          });
        }
        if (!file.endsWith('.js')) return route.fulfill({ status: 404 });
        await route.fulfill({ path: join('dist', file) });
        if (failed.has(`/${file}`)) recovered.add(file);
      });

      await page.goto(scenario === 'disabled' ? `${appUrl}?__rf=off` : appUrl);
      assert.equal(
        await page.locator('script:not([src]):not([type="application/json"])').count(),
        0,
      );
      const scripts = await page
        .locator('script[src]')
        .evaluateAll((tags) => tags.map((tag) => tag.src));
      assert.ok(
        scripts.includes(new URL(`__rf/${generatedRuntime}`, appUrl).href),
        'HTML must reference the emitted runtime on the page origin',
      );
      assert.equal(
        await page.evaluate(() => window.__rfConsumerManifestVersion),
        manifest.version,
        'HTML must install the emitted manifest version',
      );
      await page.getByText('Entry loaded', { exact: true }).waitFor();
      if (scenario === 'disposed') await page.evaluate(() => window.__RF__.dispose());
      if (scenario === 'lazy-failure') failPrimary = true;
      await page.locator('#load').click();
      await page.getByText('Lazy chunk loaded', { exact: true }).waitFor();
      assert.deepEqual(await page.evaluate(() => window.__rfCspViolations), []);

      if (scenario.endsWith('failure'))
        assert.ok(recovered.size > 0, `${scenario} must switch to the origin`);
      else assert.equal(failed.size, 0);
      console.log(`Verified ${scenario}`);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
