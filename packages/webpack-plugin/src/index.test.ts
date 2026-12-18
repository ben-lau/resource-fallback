// @vitest-environment node
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import HtmlWebpackPlugin from 'html-webpack-plugin';
import { expect, it } from 'vitest';
import webpack from 'webpack';
import { ResourceFallbackWebpackPlugin } from './index';

it('shares a content-sensitive worker manifest across all HTML outputs', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'resource-fallback-webpack-')));
  const output = join(root, 'dist');
  const image = join(root, 'logo.svg');
  await writeFile(join(root, 'main.js'), 'import logo from "./logo.svg"; window.logo = logo;');
  try {
    const release = async (width: number) => {
      await writeFile(image, `<svg width="${width}"/>`);
      const compiler = webpack({
        context: root,
        mode: 'production',
        entry: './main.js',
        output: { path: output, publicPath: '/', assetModuleFilename: 'assets/logo.svg' },
        module: { rules: [{ test: /\.svg$/, type: 'asset/resource' }] },
        optimization: { minimize: false },
        plugins: [
          new HtmlWebpackPlugin(),
          new HtmlWebpackPlugin({ filename: 'nested/second.html' }),
          new ResourceFallbackWebpackPlugin({
            rules: [{ base: '/', urls: ['/backup/'] }],
            serviceWorker: true,
          }),
        ],
      });
      await new Promise<void>((resolve, reject) => {
        compiler.run((error, stats) => {
          compiler.close((closeError) => {
            if (error || closeError) reject(error || closeError);
            else if (stats?.hasErrors()) reject(new Error(stats.toString('errors-only')));
            else resolve();
          });
        });
      });
      const manifest = JSON.parse(await readFile(join(output, 'manifest.json'), 'utf8'));
      expect(manifest.assets).toEqual([{ url: '/assets/logo.svg', type: 'image', owner: 'sw' }]);
      for (const name of ['index.html', 'nested/second.html', 'rf-sw.js']) {
        expect(await readFile(join(output, name), 'utf8')).toContain(
          `"version":"${manifest.version}"`,
        );
      }
      return manifest.version;
    };

    const previous = await release(16);
    expect(await release(32)).not.toBe(previous);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
