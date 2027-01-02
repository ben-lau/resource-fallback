import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compileRuntimeConfig } from '../packages/core/src/internal/config';
import type { RuntimeConfig, SriPolicy } from '../packages/core/src/types';

const rule = { base: 'https://a.test/', urls: ['https://b.test/'] };
const invalidConfigs: [detail: string, options: Partial<RuntimeConfig>][] = [
  ['rules[0]: FallbackRule.base must be a non-empty string', { rules: [{ ...rule, base: '' }] }],
  [
    'rules[1].base duplicates rules[0].base: https://a.test/',
    { rules: [rule, { ...rule, base: 'https://a.test' }] },
  ],
  ['rules[0].urls must contain at least one candidate', { rules: [{ ...rule, urls: [] }] }],
  ['rules[0].urls[0] must be non-empty', { rules: [{ ...rule, urls: [''] }] }],
  [
    'rules[0].urls contains duplicate candidate https://b.test/',
    { rules: [{ ...rule, urls: ['https://b.test', 'https://b.test/'] }] },
  ],
  ['rules[0].retry.max must be a non-negative integer', { defaults: { retry: { max: -1 } } }],
  [
    'rules[0].retry.baseDelay must be a finite non-negative number',
    { defaults: { retry: { baseDelay: Number.POSITIVE_INFINITY } } },
  ],
  ['rules[0].retry.maxDelay must be >= retry.baseDelay', { defaults: { retry: { maxDelay: 1 } } }],
  [
    'rules[0].retry.jitter must be boolean',
    { defaults: { retry: { jitter: 'false' as unknown as boolean } } },
  ],
  [
    'rules[0].circuit.threshold must be a positive integer',
    { rules: [{ ...rule, circuit: { threshold: Number.NaN } }] },
  ],
  [
    'rules[0].circuit.cooldown must be a finite non-negative number',
    { defaults: { circuit: { cooldown: -1 } } },
  ],
  [
    'rules[0].circuit.shareAcrossTabs must be boolean',
    { defaults: { circuit: { shareAcrossTabs: 'false' as unknown as boolean } } },
  ],
  ['sri must be one of "strip", "keep", or "strict"', { sri: 'unknown' as SriPolicy }],
  ['timeouts.sessionMs must be a positive integer', { timeouts: { sessionMs: 0 } }],
  ['timeouts.attemptMs exceeds the maximum timer duration', { timeouts: { attemptMs: 2 ** 31 } }],
];

describe('compileRuntimeConfig', () => {
  it('normalizes, assigns stable ids, merges defaults, and freezes output', () => {
    const result = compileRuntimeConfig({
      rules: [{ base: 'https://a.test', urls: ['https://b.test'] }],
      defaults: { retry: { max: 1 } },
    });

    expect(result.rules[0]).toMatchObject({
      id: 'rule-0',
      base: 'https://a.test/',
      urls: ['https://b.test/'],
    });
    expect(result.rules[0].retry.max).toBe(1);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.rules[0])).toBe(true);
    expect(Object.isFrozen(result.rules[0].retry)).toBe(true);
    expect(Object.isFrozen(result.rules[0].circuit)).toBe(true);
  });

  it('orders overlapping rules by longest base prefix', () => {
    const result = compileRuntimeConfig({
      rules: [
        { base: 'https://cdn.test/', urls: ['https://fallback.test/'] },
        { base: 'https://cdn.test/app/', urls: ['https://fallback.test/app/'] },
      ],
    });

    expect(result.rules.map((rule) => rule.base)).toEqual([
      'https://cdn.test/app/',
      'https://cdn.test/',
    ]);
  });

  describe.each([
    { build: 'page', workerBuild: undefined },
    { build: 'service worker', workerBuild: true },
  ])('$build validation', ({ workerBuild }) => {
    beforeEach(() => {
      vi.stubGlobal('__RF_SW_BUILD__', workerBuild);
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it.each(invalidConfigs)('rejects %s', (detail, options) => {
      const message = '[resource-fallback] invalid runtime config';
      expect(() => compileRuntimeConfig({ rules: [rule], ...options })).toThrow(
        new Error(workerBuild ? message : `${message}: ${detail}`),
      );
    });
  });
});
