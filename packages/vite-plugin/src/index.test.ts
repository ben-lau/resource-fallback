// @vitest-environment node
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, createLogger, type InlineConfig } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import resourceFallback from './index';

const base = 'https://primary.example.com/';
const rules = [{ base, urls: ['https://mirror.example.com/'] }];
let root: string;

beforeAll(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'resource-fallback-vite-')));
  await mkdir(join(root, 'src'));
  await writeFile(join(root, 'index.html'), '<script type="module" src="/src/main.js"></script>');
  await writeFile(
    join(root, 'src/main.js'),
    'export const lazy = () => import("./lazy.js"); window.lazy = lazy;',
  );
  await writeFile(join(root, 'src/lazy.js'), 'export const loaded = true;');
});

afterAll(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

async function buildWithDiagnostics(config: InlineConfig) {
  const warnings: string[] = [];
  const logger = createLogger('silent');
  logger.warnOnce = (message) => {
    if (message.includes('rules[].base')) warnings.push(message);
  };
  const bundle = await build({
    root,
    configFile: false,
    customLogger: logger,
    base,
    ...config,
    build: { ...config.build, write: false },
  });
  if (!('output' in bundle)) throw new Error('expected a single build output');
  return { output: bundle.output, warnings };
}

describe('Vite production build', () => {
  it('fails the build when a runtime timeout is invalid', async () => {
    await expect(
      build({
        root,
        configFile: false,
        logLevel: 'silent',
        base,
        build: { write: false },
        plugins: [resourceFallback({ rules, timeouts: { attemptMs: -1 } })],
      }),
    ).rejects.toThrow('timeouts.attemptMs must be a positive integer');
  });

  it('warns with an emitted URL when all built URLs miss the rules', async () => {
    const { output, warnings } = await buildWithDiagnostics({
      plugins: [
        resourceFallback({ rules: [{ base: 'https://different.example.com/', urls: ['/'] }] }),
      ],
    });
    const chunks = output.filter((file) => file.type === 'chunk');
    expect(warnings).toHaveLength(1);
    expect(chunks.some((chunk) => warnings[0].includes(base + chunk.fileName))).toBe(true);
  });

  it('warns about a stylesheet when Vite removes the empty entry chunk', async () => {
    const page = join(root, 'styles.html');
    await writeFile(page, '<script type="module" src="/src/styles.js"></script>');
    await writeFile(join(root, 'src/styles.js'), 'import "./page.css";');
    await writeFile(join(root, 'src/page.css'), 'body { color: navy; }');

    const { output, warnings } = await buildWithDiagnostics({
      base: '/static/',
      build: {
        modulePreload: false,
        rollupOptions: { input: page, output: { entryFileNames: 'entry/[name].js' } },
      },
      plugins: [resourceFallback({ rules: [{ base: '/static/entry/', urls: ['/backup/'] }] })],
    });
    expect(output.some((file) => file.type === 'chunk')).toBe(false);
    const stylesheet = output.find((file) => file.fileName.endsWith('.css'));
    expect(stylesheet).toBeDefined();
    expect(warnings).toEqual([expect.stringContaining(`/static/${stylesheet!.fileName}`)]);
  });

  it('checks stylesheet URLs after Vite replaces HTML asset placeholders', async () => {
    const page = join(root, 'print.html');
    await writeFile(page, '<link rel="stylesheet" href="/src/print.css" media="print">');
    await writeFile(join(root, 'src/print.css'), 'body { color: black; }');
    const { output, warnings } = await buildWithDiagnostics({
      base: '/static/',
      build: {
        assetsInlineLimit: 0,
        modulePreload: false,
        rollupOptions: { input: page },
      },
      plugins: [resourceFallback({ rules })],
    });
    const stylesheet = output.find((file) => file.fileName.endsWith('.css'));
    expect(stylesheet).toBeDefined();
    expect(warnings).toEqual([expect.stringContaining(`/static/${stylesheet!.fileName}`)]);
  });

  it('checks URLs changed by later HTML hooks', async () => {
    const { warnings } = await buildWithDiagnostics({
      base: '/static/',
      plugins: [
        resourceFallback({ rules: [{ base: '/deployed/', urls: ['/backup/'] }] }),
        {
          name: 'rewrite-script-url',
          transformIndexHtml: {
            order: 'post',
            handler(html) {
              return html.replaceAll('/static/assets/', '/deployed/assets/');
            },
          },
        },
      ],
    });
    expect(warnings).toEqual([]);
  });

  it('reports unmatched network scripts alongside a data URL stylesheet', async () => {
    const page = join(root, 'data-style.html');
    await writeFile(
      page,
      '<link rel="stylesheet" href="data:text/css,body%7B%7D"><script type="module" src="/src/main.js"></script>',
    );
    const { warnings } = await buildWithDiagnostics({
      base: '/static/',
      build: { rollupOptions: { input: page } },
      plugins: [resourceFallback({ rules })],
    });
    expect(warnings).toEqual([expect.stringContaining('/static/assets/')]);
  });

  it('accepts a rule scoped to the emitted entry directory', async () => {
    const { warnings } = await buildWithDiagnostics({
      build: { rollupOptions: { output: { entryFileNames: 'entry/[name].js' } } },
      plugins: [resourceFallback({ rules: [{ base: `${base}entry`, urls: ['/backup/'] }] })],
    });
    expect(warnings).toEqual([]);
  });

  it('leaves relative output URLs to runtime matching', async () => {
    const { warnings } = await buildWithDiagnostics({
      base: './',
      plugins: [resourceFallback({ rules })],
    });
    expect(warnings).toEqual([]);
  });

  it('allows renderBuiltUrl to determine the deployed prefix', async () => {
    const cdn = 'https://custom.example.com/';
    const { output, warnings } = await buildWithDiagnostics({
      experimental: { renderBuiltUrl: (file) => cdn + file },
      plugins: [resourceFallback({ rules: [{ base: cdn, urls: ['/backup/'] }] })],
    });
    const html = output.find((file) => file.fileName === 'index.html');
    expect(html?.type === 'asset' && String(html.source)).toContain(`${cdn}assets/`);
    expect(warnings).toEqual([]);
  });

  it('reports a static URL rewritten by renderBuiltUrl when it misses the rules', async () => {
    const cdn = 'https://custom.example.com/';
    const { warnings } = await buildWithDiagnostics({
      experimental: { renderBuiltUrl: (file) => cdn + file },
      plugins: [resourceFallback({ rules })],
    });
    expect(warnings).toEqual([expect.stringContaining(`${cdn}assets/`)]);
  });

  it('keeps an HTML page with only the fallback runtime quiet', async () => {
    const page = join(root, 'empty.html');
    await writeFile(page, '<!doctype html><title>Empty page</title>');
    const { warnings } = await buildWithDiagnostics({
      build: { modulePreload: false, rollupOptions: { input: page } },
      plugins: [resourceFallback({ rules, externalRuntime: true })],
    });
    expect(warnings).toEqual([]);
  });

  it('keeps the native import and hashes the transformed entry with a composed source map', async () => {
    async function getEntry(withFallback: boolean) {
      const bundle = await build({
        root,
        configFile: false,
        logLevel: 'silent',
        base,
        build: { sourcemap: true, write: false },
        plugins: withFallback ? [resourceFallback({ rules })] : [],
      });
      if (!('output' in bundle)) throw new Error('expected a single build output');
      return bundle.output.find((chunk) => chunk.type === 'chunk' && chunk.isEntry)!;
    }

    const native = await getEntry(false);
    const wrapped = await getEntry(true);
    if (native.type !== 'chunk' || wrapped.type !== 'chunk')
      throw new Error('expected entry chunks');
    expect(wrapped.code).toContain('loadImport');
    expect(wrapped.code).toMatch(/import\(["']\.\/lazy-[^"']+\.js["']\)/);
    expect(wrapped.fileName).not.toBe(native.fileName);
    expect(wrapped.map?.mappings).not.toBe(native.map?.mappings);
    expect(wrapped.map?.sources).toEqual(native.map?.sources);
  });

  it('preserves native dynamic imports and skips browser config validation in SSR', async () => {
    await writeFile(join(root, 'src/server.js'), 'export const lazy = () => import("./lazy.js");');
    const outDir = join(root, 'server');
    await build({
      root,
      configFile: false,
      logLevel: 'silent',
      base,
      build: {
        ssr: 'src/server.js',
        outDir,
        rollupOptions: { output: { entryFileNames: 'server.mjs' } },
      },
      plugins: [resourceFallback({ rules, timeouts: { attemptMs: -1 } })],
    });
    const server = await readFile(join(outDir, 'server.mjs'), 'utf8');
    expect(server).toContain('import(');
    expect(server).not.toContain('__RF__');
  });

  it('keeps the emitted client chunk compatible with an ESM target before optional chaining', async () => {
    const bundle = await build({
      root,
      configFile: false,
      logLevel: 'silent',
      base,
      build: { target: 'safari13', minify: false, write: false },
      plugins: [resourceFallback({ rules })],
    });
    if (!('output' in bundle)) throw new Error('expected a single build output');
    const entry = bundle.output.find((file) => file.type === 'chunk' && file.isEntry);
    if (entry?.type !== 'chunk') throw new Error('expected an entry chunk');
    expect(entry.code).toContain('loadImport');
    expect(entry.code).toMatch(/import\(["']\.\/lazy-[^"']+\.js["']\)/);
    expect(entry.code).not.toMatch(/\?\.|\?\?|\bglobalThis\b/);
  });

  it('uses the same content-sensitive release version in HTML and the worker', async () => {
    const plugin = resourceFallback({ rules, serviceWorker: true });
    let image = '<svg width="16"/>';
    async function release() {
      const bundle = await build({
        root,
        configFile: false,
        logLevel: 'silent',
        base,
        build: { write: false },
        plugins: [
          {
            name: 'fixed-asset',
            buildStart() {
              this.emitFile({ type: 'asset', fileName: 'assets/logo.svg', source: image });
            },
          },
          plugin,
        ],
      });
      if (!('output' in bundle)) throw new Error('expected a single build output');
      const read = (name: string) => {
        const asset = bundle.output.find((file) => file.fileName === name);
        if (asset?.type !== 'asset') throw new Error(`missing ${name}`);
        return String(asset.source);
      };
      const manifest = JSON.parse(read('manifest.json'));
      expect(manifest.assets).toContainEqual({
        url: base + 'assets/logo.svg',
        owner: 'sw',
        type: 'image',
      });
      expect(read('index.html')).toContain(`"version":"${manifest.version}"`);
      expect(read('rf-sw.js')).toContain(`"version":"${manifest.version}"`);
      return manifest.version;
    }

    const previous = await release();
    image = '<svg width="32"/>';
    expect(await release()).not.toBe(previous);
  });
});
