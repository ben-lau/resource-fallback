// @vitest-environment node
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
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

describe('Vite production build', () => {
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

  it('preserves native dynamic imports in an SSR build', async () => {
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
      plugins: [resourceFallback({ rules })],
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
