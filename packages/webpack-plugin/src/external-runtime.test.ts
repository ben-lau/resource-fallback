// @vitest-environment node

import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import HtmlWebpackPlugin from 'html-webpack-plugin';
import { expect, it } from 'vitest';
import webpack from 'webpack';
import { ResourceFallbackWebpackPlugin } from './index';

it('keeps the external runtime referenced by cached HTML above the asset directory', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'rf-webpack-runtime-'));
  const entry = join(directory, 'entry.js');
  const template = join(directory, 'index.html');
  const output = join(directory, 'dist', 'assets');
  const htmlOutput = join(directory, 'dist', 'index.html');
  try {
    await writeFile(entry, 'window.entryVersion = 1;');
    await writeFile(template, '<!doctype html><html><head></head><body></body></html>');
    const compiler = webpack({
      context: directory,
      mode: 'production',
      entry: './entry.js',
      output: { path: output, filename: 'main.js', clean: true },
      plugins: [
        new HtmlWebpackPlugin({ template, filename: '../index.html' }),
        new ResourceFallbackWebpackPlugin({
          externalRuntime: true,
          rules: [{ base: 'https://cdn.example.com/', urls: ['/'] }],
        }),
      ],
    });
    const build = () =>
      new Promise<void>((resolve, reject) => {
        compiler.run((error, stats) => {
          if (error) reject(error);
          else if (stats?.hasErrors()) reject(new Error(stats.toString('errors-only')));
          else resolve();
        });
      });

    try {
      await build();
      const html = await readFile(htmlOutput, 'utf8');
      const [runtime] = await readdir(join(output, '__rf'));
      expect(html).toContain(`assets/__rf/${runtime}`);

      await writeFile(entry, 'window.entryVersion = 2;');
      compiler.inputFileSystem.purge?.(entry);
      await build();

      expect(await readFile(join(output, 'main.js'), 'utf8')).toContain('entryVersion=2');
      expect(await readFile(htmlOutput, 'utf8')).toBe(html);
      await expect(readFile(join(output, '__rf', runtime), 'utf8')).resolves.toContain('__RF__');
    } finally {
      await new Promise<void>((resolve, reject) => {
        compiler.close((error) => (error ? reject(error) : resolve()));
      });
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
