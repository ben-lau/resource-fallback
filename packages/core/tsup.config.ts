import { readFileSync } from 'node:fs';
import { defineConfig } from 'tsup';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

export default defineConfig([
  // 1) Node-side entry: types + helpers consumed by webpack/vite plugins.
  {
    entry: { index: 'src/index.ts' },
    format: ['esm', 'cjs'],
    dts: true,
    clean: true,
    target: 'node18',
    outDir: 'dist',
    sourcemap: true,
    splitting: false,
    shims: true,
    define: {
      __RF_SW_BUILD__: 'undefined',
    },
  },
  // 2) Browser runtime: ES2019 syntax with native dynamic import.
  {
    entry: { runtime: 'src/runtime/entry.ts' },
    format: ['iife'],
    target: 'es2019',
    esbuildOptions(options) {
      options.supported = { ...options.supported, 'dynamic-import': true };
    },
    outDir: 'dist',
    outExtension: () => ({ js: '.iife.js' }),
    sourcemap: false,
    minify: true,
    clean: false,
    splitting: false,
    define: {
      __RF_SW_BUILD__: 'undefined',
      __RF_VERSION__: JSON.stringify(pkg.version),
    },
    // entry.ts owns window.__RF__. A top-level var with the same name would
    // replace the public object and prevent dispose() from deleting it.
  },
  // 3) Service Worker runtime: separate bundle because SW has no window/document.
  {
    entry: { 'rf-sw': 'src/sw/entry.ts' },
    format: ['iife'],
    target: 'es2018',
    outDir: 'dist',
    outExtension: () => ({ js: '.js' }),
    globalName: '__RF_SW__',
    sourcemap: false,
    minify: true,
    clean: false,
    splitting: false,
    define: {
      // The worker handles validation failures at its configuration boundary.
      __RF_SW_BUILD__: 'true',
    },
  },
]);
