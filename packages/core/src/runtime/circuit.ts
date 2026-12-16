import type { CircuitOptions } from '../types';
import type { PreparedRule } from '../internal/config';
import { pick } from './utils';

export const CIRCUIT_DEFAULTS: Required<CircuitOptions> = {
  threshold: 5,
  cooldown: 30_000,
  shareAcrossTabs: true,
  storageTtl: 120_000,
};

const STORAGE_KEY = '__rf_circuit__';

interface HostState {
  fails: number;
  openedAt: number;
}

type StateMap = Record<string, HostState>;
type StoredStateMap = Record<string, HostState & { updatedAt?: number }>;

export interface CircuitHealth {
  isOpen(host: string): boolean;
  recordFailure(host: string): void;
  recordSuccess(host: string): void;
}

export interface CircuitBreaker extends CircuitHealth {
  snapshot(): StateMap;
  dispose(): void;
}

export interface CircuitRegistry extends CircuitBreaker {}

export function mergeCircuit(
  defaults: CircuitOptions | undefined,
  rule: CircuitOptions | undefined,
): Required<CircuitOptions> {
  return {
    threshold: pick(rule?.threshold, defaults?.threshold, CIRCUIT_DEFAULTS.threshold),
    cooldown: pick(rule?.cooldown, defaults?.cooldown, CIRCUIT_DEFAULTS.cooldown),
    shareAcrossTabs: pick(
      rule?.shareAcrossTabs,
      defaults?.shareAcrossTabs,
      CIRCUIT_DEFAULTS.shareAcrossTabs,
    ),
    storageTtl: pick(rule?.storageTtl, defaults?.storageTtl, CIRCUIT_DEFAULTS.storageTtl),
  };
}

export function hostOf(url: string): string {
  try {
    return new URL(url, typeof location !== 'undefined' ? location.href : 'http://x/').host;
  } catch {
    return url;
  }
}

function createHealth(
  opts: Required<CircuitOptions>,
  read: () => StoredStateMap,
  save: () => void,
): CircuitHealth {
  return {
    isOpen(host) {
      const states = read();
      const openedAt = states[host]?.openedAt;
      if (!openedAt) return false;
      if (Date.now() - openedAt < opts.cooldown) return true;
      delete states[host];
      save();
      return false;
    },
    recordFailure(host) {
      const states = read();
      const previous = states[host];
      const now = Date.now();
      const cooled = previous?.openedAt && now - previous.openedAt >= opts.cooldown;
      const fails = (cooled ? 0 : (previous?.fails ?? 0)) + 1;
      states[host] = { fails, openedAt: fails >= opts.threshold ? now : 0, updatedAt: now };
      save();
    },
    recordSuccess(host) {
      const states = read();
      if (!states[host]) return;
      delete states[host];
      save();
    },
  };
}

export function createMemoryCircuit(opts: Required<CircuitOptions>): CircuitHealth {
  const states: StoredStateMap = Object.create(null);
  return createHealth(
    opts,
    () => states,
    () => {},
  );
}

export function createCircuitBreaker(
  opts: Required<CircuitOptions>,
  key = STORAGE_KEY,
): CircuitBreaker {
  let memory: StoredStateMap = Object.create(null);
  let sharing = opts.shareAcrossTabs;

  function load(): StoredStateMap {
    if (!sharing) return memory;
    try {
      const stored = JSON.parse(localStorage.getItem(key) ?? 'null') as StoredStateMap | null;
      const current: StoredStateMap = Object.create(null);
      const cutoff = Date.now() - opts.storageTtl;
      for (const [host, state] of Object.entries(stored ?? {})) {
        if (
          state &&
          Number.isInteger(state.fails) &&
          state.fails > 0 &&
          Number.isFinite(state.openedAt) &&
          (state.updatedAt === undefined || state.updatedAt >= cutoff)
        ) {
          current[host] = state;
        }
      }
      memory = current;
    } catch {
      // Shared storage is optional. Keep the last usable state in memory.
      sharing = false;
    }
    return memory;
  }

  function save(): void {
    if (!sharing) return;
    try {
      if (Object.keys(memory).length) localStorage.setItem(key, JSON.stringify(memory));
      else localStorage.removeItem(key);
    } catch {
      sharing = false;
    }
  }

  return {
    ...createHealth(opts, load, save),
    snapshot() {
      return Object.fromEntries(
        Object.entries(load()).map(([host, { fails, openedAt }]) => [host, { fails, openedAt }]),
      );
    },
    dispose() {
      sharing = false;
      memory = Object.create(null);
    },
  };
}

export function createRuleCircuits<T extends CircuitHealth>(
  create: (options: Required<CircuitOptions>, key: string) => T,
) {
  const circuits = new Map<string, T>();
  return {
    forRule(rule: PreparedRule): T {
      const key = rule.isolatedCircuit ? `${STORAGE_KEY}:${rule.base}` : STORAGE_KEY;
      let circuit = circuits.get(key);
      if (!circuit) {
        circuit = create(rule.circuit, key);
        circuits.set(key, circuit);
      }
      return circuit;
    },
    circuits,
  };
}

/** Shared naming for new runtime services; kept as an alias for compatibility. */
export function createCircuitRegistry(opts: Required<CircuitOptions>): CircuitRegistry {
  return createCircuitBreaker(opts);
}
