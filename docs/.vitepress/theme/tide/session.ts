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
});
export const sessionKey = Symbol('tide');
export type TideSession = ReturnType<typeof createSession>;
