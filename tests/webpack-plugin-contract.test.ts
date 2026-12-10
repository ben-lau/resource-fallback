import { describe, expect, it, vi } from 'vitest';

import { generateWebpackRuntimeBridge } from '../packages/webpack-plugin/src/runtime-bridge';

describe('webpack runtime bridge contract', () => {
  it('uses the private coordinator bridge instead of the removed resolver', () => {
    const source = generateWebpackRuntimeBridge();

    expect(source).not.toContain('resolver');
    expect(source).toContain('window.__RF__.internal');
    expect(source).toContain('__rf_internal.recover');
    expect(source).toContain('__rf_wrapped');
  });

  it('delegates to the native loader for unmatched requests and after disposal', async () => {
    const url = 'https://cdn.example.com/chunk.js';
    const done = vi.fn();
    const load = vi.fn();
    const recover = vi.fn().mockResolvedValue({ type: 'load' });
    const internal = { canRecover: (value: string) => value === url, recover };
    const page = { __RF__: { internal } };
    const webpack = { l: load };
    new Function('window', '__webpack_require__', generateWebpackRuntimeBridge())(page, webpack);

    webpack.l('https://other.example.com/chunk.js', done, 'chunk-1', 1, 'high');
    expect(load).toHaveBeenCalledWith(
      'https://other.example.com/chunk.js',
      done,
      'chunk-1',
      1,
      'high',
    );
    expect(recover).not.toHaveBeenCalled();

    webpack.l(url, done, 'chunk-1', 1);
    await Promise.resolve();
    expect(recover).toHaveBeenCalledOnce();
    expect(done).toHaveBeenCalledWith({ type: 'load' });

    Reflect.deleteProperty(page.__RF__, 'internal');
    webpack.l(url, done, 'chunk-1', 1);
    expect(load).toHaveBeenLastCalledWith(url, done, 'chunk-1', 1);
    expect(recover).toHaveBeenCalledOnce();
  });
});
