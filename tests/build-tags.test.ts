import { describe, expect, it } from 'vitest';
import { JSDOM, ResourceLoader } from 'jsdom';

import {
  buildInjectedTags,
  defineConfig,
  getExternalRuntimeAsset,
  getRuntimeCode,
  serialiseConfig,
} from '../packages/core/src/index';

describe('buildInjectedTags', () => {
  it('ships an inline runtime without optional chaining or nullish coalescing', () => {
    const code = getRuntimeCode();
    expect(code).not.toMatch(/\?\.|\?\?/);
    expect(code).toContain('import(');
  });

  it('allows the injected runtime to dispose and install again', () => {
    const dom = new JSDOM(`<script>${getRuntimeCode()}</script>`, {
      runScripts: 'dangerously',
      url: 'https://app.example.com/',
    });
    const config = { rules: [{ base: 'https://cdn.example.com/', urls: ['/'] }] };
    try {
      const runtime = dom.window.__RF__;
      expect(runtime.version).toMatch(/^\d+\./);
      runtime.install(config);
      runtime.dispose();
      expect(dom.window.__RF__).toBeUndefined();
      runtime.install(config);
      expect(dom.window.__RF__.installed).toBe(true);
    } finally {
      dom.window.close();
    }
  });

  it('emits preconnect for each unique fallback host', () => {
    const tags = buildInjectedTags(
      defineConfig({
        rules: [
          {
            base: 'https://cdn1.example.com/',
            urls: ['https://cdn1.example.com/', 'https://cdn2.example.com/'],
          },
        ],
      }),
    );
    const preconnects = tags.filter(
      (t) => t.tagName === 'link' && t.attributes['rel'] === 'preconnect',
    );
    expect(preconnects.length).toBe(2);
  });

  it('skips preconnect for relative URLs (same origin / origin fallback)', () => {
    const tags = buildInjectedTags(
      defineConfig({
        rules: [
          {
            base: 'https://cdn1.example.com/',
            urls: ['https://cdn1.example.com/', '/', './local/'],
          },
        ],
      }),
    );
    const preconnects = tags.filter(
      (t) => t.tagName === 'link' && t.attributes['rel'] === 'preconnect',
    );
    expect(preconnects.length).toBe(1);
    expect(preconnects[0].attributes['href']).toBe('https://cdn1.example.com');
    expect(
      tags.find(
        (t) =>
          t.attributes['rel'] === 'preconnect' && t.attributes['href'] === 'http://dummy.local',
      ),
    ).toBeUndefined();
  });

  it('skips preconnect when injectPreconnect=false', () => {
    const tags = buildInjectedTags(
      defineConfig({
        rules: [{ base: 'https://x/', urls: ['https://x/'] }],
        injectPreconnect: false,
      }),
    );
    expect(tags.find((t) => t.attributes['rel'] === 'preconnect')).toBeUndefined();
  });

  it('emits CSP nonce on injected script', () => {
    const tags = buildInjectedTags(
      defineConfig({
        rules: [{ base: 'https://x/', urls: ['https://x/'] }],
        injectPreconnect: false,
        nonce: 'abc123',
      }),
    );
    const script = tags.find((t) => t.tagName === 'script');
    expect(script?.attributes['nonce']).toBe('abc123');
  });

  it('installs a custom external runtime from inert JSON configuration', async () => {
    const base = 'https://cdn.example.com/</script>/';
    const rules = [{ base, urls: ['/'] }];
    const tags = buildInjectedTags(
      defineConfig({
        rules,
        injectPreconnect: false,
        externalRuntime: true,
        externalRuntimePath: '/static/runtime.js',
        nonce: 'abc123',
      }),
    );
    const [config, runtime] = tags;
    expect(config.attributes).toMatchObject({ type: 'application/json' });
    expect(config.innerHTML).not.toContain('</script>');
    expect(JSON.parse(config.innerHTML!)).toEqual({ rules });
    expect(runtime.attributes).toMatchObject({ src: '/static/runtime.js', nonce: 'abc123' });
    expect(runtime.innerHTML || '').toBe('');

    class RuntimeLoader extends ResourceLoader {
      override fetch(url: string) {
        if (url !== 'https://app.example.com/static/runtime.js') return null;
        return Object.assign(Promise.resolve(Buffer.from(getRuntimeCode())), { abort() {} });
      }
    }

    const html = tags.map(({ attributes, innerHTML }) => {
      const script = document.createElement('script');
      for (const [name, value] of Object.entries(attributes))
        script.setAttribute(name, String(value));
      script.textContent = innerHTML ?? '';
      return script.outerHTML;
    });
    const dom = new JSDOM(html.join(''), {
      url: 'https://app.example.com/',
      resources: new RuntimeLoader(),
      runScripts: 'dangerously',
    });
    try {
      await new Promise((resolve) => dom.window.addEventListener('load', resolve, { once: true }));
      expect(dom.window.__RF__.installed).toBe(true);
      expect(dom.window.__RF__.url('example.js')).toBe(`${base}example.js`);
    } finally {
      dom.window.close();
    }
  });

  it('serialises string base in install config', () => {
    const tags = buildInjectedTags(
      defineConfig({
        rules: [{ base: 'https://cdn1.example.com/', urls: ['https://cdn1/'] }],
        injectPreconnect: false,
      }),
    );
    const script = tags.find((t) => t.tagName === 'script' && t.innerHTML?.includes('install('));
    expect(script?.innerHTML).toContain('https://cdn1.example.com/');
    expect(script?.innerHTML).toContain('"base"');
  });

  it('preserves retry options without invoking custom serialization', () => {
    class RetryConfig {
      max = 0;
      toJSON() {
        return { max: 10 };
      }
    }
    const options = {
      rules: [{ base: 'https://cdn.example.com/', urls: ['/'] }],
      defaults: { retry: new RetryConfig() },
    };
    expect(JSON.parse(serialiseConfig(options))).toMatchObject({
      defaults: { retry: { max: 0 } },
    });
  });

  it('escapes </script> in config strings to prevent HTML injection', () => {
    const tags = buildInjectedTags(
      defineConfig({
        rules: [{ base: 'https://cdn.example.com/</script>/', urls: ['https://x/'] }],
        injectPreconnect: false,
      }),
    );
    const script = tags.find((t) => t.tagName === 'script' && t.innerHTML?.includes('install('));
    expect(script?.innerHTML).not.toContain('</script>');
  });

  it('serialises service worker manifest into the install config when provided', () => {
    const tags = buildInjectedTags(
      defineConfig({
        rules: [{ base: 'https://cdn.example.com/', urls: ['https://cdn.example.com/', '/'] }],
        injectPreconnect: false,
        serviceWorker: true,
        serviceWorkerManifest: {
          version: 'rf-test',
          rules: [{ base: 'https://cdn.example.com/', urls: ['https://cdn.example.com/', '/'] }],
          assets: [{ url: 'https://cdn.example.com/logo.png', type: 'image', owner: 'sw' }],
        },
      }),
    );
    const script = tags.find((t) => t.tagName === 'script' && t.innerHTML?.includes('install('));
    expect(script?.innerHTML).toContain('"serviceWorker":true');
    expect(script?.innerHTML).toContain('"serviceWorkerManifest"');
    expect(script?.innerHTML).toContain('"owner":"sw"');
  });
});

describe('emitted external runtime', () => {
  it.each([
    ['/app/', 'nested/index.html', '/app/__rf/'],
    ['./', 'nested/index.html', '../__rf/'],
    ['https://cdn.example.com/app/', 'nested/index.html', '../__rf/'],
    ['https://cdn.example.com/app/', 'nested\\index.html', '../__rf/'],
    ['//cdn.example.com/app/', 'index.html', './__rf/'],
  ])('references the asset for base %s from %s', (base, htmlFile, directory) => {
    const asset = getExternalRuntimeAsset({ externalRuntime: true })!;
    const name = asset.fileName.split('/').at(-1)!;
    expect(asset.fileName).toMatch(/^__rf\/runtime\.[a-f0-9]+\.js$/);
    expect(asset.url(base, htmlFile)).toBe(directory + name);
  });

  it('leaves explicitly hosted runtimes and inline mode out of the build output', () => {
    expect(getExternalRuntimeAsset({})).toBeUndefined();
    expect(
      getExternalRuntimeAsset({
        externalRuntime: true,
        externalRuntimePath: 'https://static.example.com/runtime.js',
      }),
    ).toBeUndefined();
  });
});
