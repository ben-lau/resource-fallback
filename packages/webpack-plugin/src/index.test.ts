// @vitest-environment node
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import HtmlWebpackPlugin from 'html-webpack-plugin';
import { expect, it } from 'vitest';
import webpack, { type Configuration, type Stats } from 'webpack';
import { ResourceFallbackWebpackPlugin } from './index';

async function build(config: Configuration): Promise<Stats> {
  const compiler = webpack(config);
  try {
    return await new Promise<Stats>((resolve, reject) => {
      compiler.run((error, stats) => {
        if (error) reject(error);
        else if (!stats || stats.hasErrors()) {
          reject(new Error(stats?.toString('errors-only') || 'Webpack returned no stats'));
        } else resolve(stats);
      });
    });
  } finally {
    await new Promise<void>((resolve, reject) => {
      compiler.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

it('rejects rules that normalize to the same base before compiling', () => {
  expect(() =>
    webpack({
      mode: 'production',
      plugins: [
        new HtmlWebpackPlugin(),
        new ResourceFallbackWebpackPlugin({
          rules: [
            { base: 'https://cdn.example.com', urls: ['/backup/'] },
            { base: 'https://cdn.example.com/', urls: ['/'] },
          ],
        }),
      ],
    }),
  ).toThrow('rules[1].base duplicates rules[0].base');
});

it('reports one warning for duplicated pages with the same unmatched script URL', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'resource-fallback-webpack-')));
  const output = join(root, 'dist');
  try {
    await writeFile(join(root, 'main.js'), 'window.loaded = true;');
    const stats = await build({
      context: root,
      mode: 'production',
      entry: './main.js',
      output: { path: output, publicPath: '/webpack/', filename: 'main.js' },
      optimization: { minimize: false },
      plugins: [
        new HtmlWebpackPlugin({ publicPath: '/deployed/' }),
        new HtmlWebpackPlugin({ filename: 'other.html', publicPath: '/deployed/' }),
        new ResourceFallbackWebpackPlugin({
          externalRuntime: true,
          externalRuntimePath: '/bootstrap/runtime.js',
          rules: [
            { base: '/webpack/', urls: ['/backup/'] },
            { base: '/bootstrap/', urls: ['/backup/'] },
          ],
        }),
      ],
    });
    expect(await readFile(join(output, 'index.html'), 'utf8')).toContain('/deployed/main.js');
    expect(stats.compilation.warnings.map(({ message }) => message)).toEqual([
      expect.stringMatching(/rules\[\]\.base.*"\/deployed\/main\.js"/),
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('checks the deployed URL after another plugin rewrites the HTML tags', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'resource-fallback-webpack-')));
  const output = join(root, 'dist');
  try {
    await writeFile(join(root, 'main.js'), 'window.loaded = true;');
    const stats = await build({
      context: root,
      mode: 'production',
      entry: './main.js',
      output: { path: output, publicPath: '/webpack/', filename: 'main.js' },
      optimization: { minimize: false },
      plugins: [
        new HtmlWebpackPlugin(),
        new ResourceFallbackWebpackPlugin({ rules: [{ base: '/deployed/', urls: ['/backup/'] }] }),
        {
          apply(compiler) {
            compiler.hooks.compilation.tap('DeployUrls', (compilation) => {
              HtmlWebpackPlugin.getHooks(compilation).alterAssetTagGroups.tap(
                'DeployUrls',
                (data) => {
                  for (const tag of [...data.headTags, ...data.bodyTags]) {
                    if (tag.attributes.src === '/webpack/main.js') {
                      tag.attributes.src = '/deployed/main.js';
                    }
                  }
                },
              );
            });
          },
        },
      ],
    });
    expect(await readFile(join(output, 'index.html'), 'utf8')).toContain('/deployed/main.js');
    expect(stats.compilation.warnings).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('checks a template that manually renders HtmlWebpackPlugin tags', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'resource-fallback-webpack-')));
  try {
    await writeFile(join(root, 'main.js'), 'window.loaded = true;');
    const stats = await build({
      context: root,
      mode: 'production',
      entry: './main.js',
      output: { path: join(root, 'dist'), publicPath: '/deployed/', filename: 'main.js' },
      optimization: { minimize: false },
      plugins: [
        new HtmlWebpackPlugin({
          inject: false,
          templateContent: ({ htmlWebpackPlugin }) =>
            `<head>${htmlWebpackPlugin.tags.headTags}</head><body>${htmlWebpackPlugin.tags.bodyTags}</body>`,
        }),
        new ResourceFallbackWebpackPlugin({ rules: [{ base: '/other/', urls: ['/backup/'] }] }),
      ],
    });
    expect(stats.compilation.warnings.map(({ message }) => message)).toEqual([
      expect.stringContaining('/deployed/main.js'),
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('shares a content-sensitive worker manifest across all HTML outputs', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'resource-fallback-webpack-')));
  const output = join(root, 'dist');
  const image = join(root, 'logo.svg');
  await writeFile(join(root, 'main.js'), 'import logo from "./logo.svg"; window.logo = logo;');
  try {
    const release = async (width: number) => {
      await writeFile(image, `<svg width="${width}"/>`);
      await build({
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
