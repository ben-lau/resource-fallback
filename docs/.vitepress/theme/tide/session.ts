import { RETRY_DEFAULTS } from '../../../../packages/core/src/runtime/retry';

// Each VitePress layout owns its session. Translations share an experiment,
// while a fresh visit (including static rendering) starts with the same scenario.
export const createSession = () => ({
  settings: { ...RETRY_DEFAULTS, seed: 1802 },
  sites: [false, true, true],
  row: 7,
  active: 1,
  position: 1.015,
  details: false,
  vite: true,
  external: false,
  worker: false,
  ownership: 0,
  manager: 'pnpm',
  reveal: 58,
  asset: 'image',
  controlled: true,
  listed: true,
  trace: 'backup' as 'backup' | 'origin' | 'none',
  event: 1,
  milestone: 0,
  budget: { max: RETRY_DEFAULTS.max, delay: RETRY_DEFAULTS.baseDelay, target: 1 },
});
export const sessionKey = Symbol('tide');
export type TideSession = ReturnType<typeof createSession>;

export function installCommand({ manager, vite }: TideSession) {
  const packages = vite
    ? '@resource-fallback/vite-plugin'
    : '@resource-fallback/webpack-plugin html-webpack-plugin';
  return `${manager} ${manager === 'npm' ? 'install' : 'add'} -D ${packages}`;
}
