import { rfError } from '../error';
import type {
  CircuitOptions,
  FallbackRule,
  RetryOptions,
  RuntimeConfig,
  SriPolicy,
} from '../types';
import { mergeCircuit } from '../runtime/circuit';
import { mergeRetry } from '../runtime/retry';
import { normalizeFallbackRule } from '../runtime/utils';

declare const __RF_SW_BUILD__: true;

const INTERNAL_DEADLINES = Object.freeze({
  attemptMs: 30_000,
  sessionMs: 120_000,
});

export interface ConfigIssue {
  readonly path: string;
  readonly message: string;
}

export interface PreparedRule {
  readonly id: string;
  readonly base: string;
  readonly urls: readonly string[];
  readonly retry: Readonly<Required<RetryOptions>>;
  readonly circuit: Readonly<Required<CircuitOptions>>;
  readonly isolatedCircuit: boolean;
}

export interface PreparedRuntimeConfig {
  readonly rules: readonly PreparedRule[];
  readonly sri: SriPolicy;
  readonly deadlines: Readonly<{ attemptMs: number; sessionMs: number }>;
}

/**
 * Compile raw user options into the immutable shape consumed by the recovery
 * runtime. The compatibility facade may still accept an empty rule list; it
 * is useful for installing the global stub without enabling recovery.
 * @internal
 */
export function compileRuntimeConfig(input: RuntimeConfig): PreparedRuntimeConfig {
  const rawRules = input.rules || [];
  const seenBases = new Map<string, number>();
  const prepared = rawRules.map((rawRule, index) => {
    const normalized = normalizeRule(rawRule, index);
    const previous = seenBases.get(normalized.base);
    if (previous !== undefined) {
      throw configError(
        typeof __RF_SW_BUILD__ === 'undefined' &&
          `rules[${index}].base duplicates rules[${previous}].base: ${normalized.base}`,
      );
    }
    seenBases.set(normalized.base, index);

    const urls = validateCandidates(normalized, index);
    const retry = validateRetry(mergeRetry(input.defaults?.retry, normalized.retry), index);
    const circuit = validateCircuit(
      mergeCircuit(input.defaults?.circuit, normalized.circuit),
      index,
    );

    return {
      id: `rule-${index}`,
      base: normalized.base,
      urls,
      retry,
      circuit,
      isolatedCircuit: !!normalized.circuit,
    } satisfies PreparedRule;
  });

  prepared.sort((a, b) => b.base.length - a.base.length);

  const sri = input.sri || 'strip';
  if (sri !== 'strip' && sri !== 'keep' && sri !== 'strict') {
    throw configError(
      typeof __RF_SW_BUILD__ === 'undefined' && `sri must be one of "strip", "keep", or "strict"`,
    );
  }
  const attemptMs = input.timeouts?.attemptMs ?? INTERNAL_DEADLINES.attemptMs;
  const sessionMs = input.timeouts?.sessionMs ?? INTERNAL_DEADLINES.sessionMs;
  assertTimerDuration(attemptMs, typeof __RF_SW_BUILD__ === 'undefined' && 'timeouts.attemptMs');
  assertTimerDuration(sessionMs, typeof __RF_SW_BUILD__ === 'undefined' && 'timeouts.sessionMs');

  return deepFreeze({
    rules: prepared,
    sri,
    deadlines: { attemptMs, sessionMs },
  });
}

function normalizeRule(rule: FallbackRule, index: number): FallbackRule {
  try {
    return normalizeFallbackRule(rule);
  } catch (error) {
    throw configError(
      typeof __RF_SW_BUILD__ === 'undefined' && `rules[${index}]: ${messageOf(error)}`,
    );
  }
}

function validateCandidates(rule: FallbackRule, index: number): readonly string[] {
  if (rule.urls.length === 0) {
    throw configError(
      typeof __RF_SW_BUILD__ === 'undefined' &&
        `rules[${index}].urls must contain at least one candidate`,
    );
  }

  const seen = new Set<string>();
  for (let candidateIndex = 0; candidateIndex < rule.urls.length; candidateIndex++) {
    const candidate = rule.urls[candidateIndex];
    if (!candidate) {
      throw configError(
        typeof __RF_SW_BUILD__ === 'undefined' &&
          `rules[${index}].urls[${candidateIndex}] must be non-empty`,
      );
    }
    if (seen.has(candidate)) {
      throw configError(
        typeof __RF_SW_BUILD__ === 'undefined' &&
          `rules[${index}].urls contains duplicate candidate ${candidate}`,
      );
    }
    seen.add(candidate);
  }
  return [...rule.urls];
}

function validateRetry(retry: Required<RetryOptions>, index: number): Required<RetryOptions> {
  assertNonNegativeInteger(
    retry.max,
    typeof __RF_SW_BUILD__ === 'undefined' && `rules[${index}].retry.max`,
  );
  assertFiniteNonNegative(
    retry.baseDelay,
    typeof __RF_SW_BUILD__ === 'undefined' && `rules[${index}].retry.baseDelay`,
  );
  assertFiniteNonNegative(
    retry.maxDelay,
    typeof __RF_SW_BUILD__ === 'undefined' && `rules[${index}].retry.maxDelay`,
  );
  if (retry.maxDelay < retry.baseDelay) {
    throw configError(
      typeof __RF_SW_BUILD__ === 'undefined' &&
        `rules[${index}].retry.maxDelay must be >= retry.baseDelay`,
    );
  }
  if (typeof retry.jitter !== 'boolean') {
    throw configError(
      typeof __RF_SW_BUILD__ === 'undefined' && `rules[${index}].retry.jitter must be boolean`,
    );
  }
  return { ...retry };
}

function validateCircuit(
  circuit: Required<CircuitOptions>,
  index: number,
): Required<CircuitOptions> {
  assertPositiveInteger(
    circuit.threshold,
    typeof __RF_SW_BUILD__ === 'undefined' && `rules[${index}].circuit.threshold`,
  );
  assertFiniteNonNegative(
    circuit.cooldown,
    typeof __RF_SW_BUILD__ === 'undefined' && `rules[${index}].circuit.cooldown`,
  );
  assertFiniteNonNegative(
    circuit.storageTtl,
    typeof __RF_SW_BUILD__ === 'undefined' && `rules[${index}].circuit.storageTtl`,
  );
  if (typeof circuit.shareAcrossTabs !== 'boolean') {
    throw configError(
      typeof __RF_SW_BUILD__ === 'undefined' &&
        `rules[${index}].circuit.shareAcrossTabs must be boolean`,
    );
  }
  return { ...circuit };
}

function assertNonNegativeInteger(value: number, path: string | false): void {
  if (!Number.isInteger(value) || value < 0) {
    throw configError(
      typeof __RF_SW_BUILD__ === 'undefined' && `${path} must be a non-negative integer`,
    );
  }
}

function assertPositiveInteger(value: number, path: string | false): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw configError(
      typeof __RF_SW_BUILD__ === 'undefined' && `${path} must be a positive integer`,
    );
  }
}

function assertFiniteNonNegative(value: number, path: string | false): void {
  if (!Number.isFinite(value) || value < 0) {
    throw configError(
      typeof __RF_SW_BUILD__ === 'undefined' && `${path} must be a finite non-negative number`,
    );
  }
}

function assertTimerDuration(value: number, path: string | false): void {
  assertPositiveInteger(value, path);
  if (value > 0x7fffffff) {
    throw configError(
      typeof __RF_SW_BUILD__ === 'undefined' && `${path} exceeds the maximum timer duration`,
    );
  }
}

function configError(message: string | false): Error {
  return rfError(message ? `invalid runtime config: ${message}` : 'invalid runtime config');
}

function messageOf(error: unknown): string {
  return error instanceof Error
    ? error.message.replace(/^\[resource-fallback\]\s*/, '')
    : String(error);
}

function deepFreeze<T>(value: T): T {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value as Record<string, unknown>)) {
    deepFreeze(child);
  }
  return value;
}
