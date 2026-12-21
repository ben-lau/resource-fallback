import {
  matchRecoveryRule,
  type RecoveryCoordinator,
  type RecoveryTransport,
} from '../internal/coordinator';
import type { PreparedRuntimeConfig } from '../internal/config';
import type { OwnershipRegistry } from '../internal/ownership';
import { urlResourceKey } from '../internal/resource-identity';
import { appendRetryParam } from './utils';

export interface ViteAdapterDeps {
  config: PreparedRuntimeConfig;
  coordinator: RecoveryCoordinator;
  ownership: OwnershipRegistry;
  target: Record<string, unknown>;
  resolveUrl(filename: string): string;
}

export type ImportModule = (url: string) => Promise<unknown>;
type NativeImport = () => Promise<unknown>;

let importModule: ImportModule = (url) => import(/* @vite-ignore */ /* webpackIgnore: true */ url);

/** @internal 仅供测试替换动态 import。传入 null 恢复默认。 */
export function setViteImportModule(fn: ImportModule | null): void {
  importModule = fn || ((url) => import(/* @vite-ignore */ /* webpackIgnore: true */ url));
}

export function createViteTransport(
  importer: ImportModule,
  nativeImport?: NativeImport,
): RecoveryTransport<unknown> {
  return {
    retryAfterTimeout: false,
    async attempt(input, signal) {
      if (signal.aborted) return { ok: false, failure: { kind: 'aborted' } };

      const importUrl =
        input.attempt > 1 ? appendRetryParam(input.url, input.attempt - 1) : input.url;
      try {
        const value = await (input.totalAttempts === 1 && nativeImport
          ? nativeImport()
          : importer(importUrl));
        return { ok: true, value };
      } catch (error) {
        return {
          ok: false,
          failure: { kind: isModuleLoadError(error) ? 'load-error' : 'execution', error },
        };
      }
    },
  };
}

function isModuleLoadError(error: unknown): boolean {
  return (
    error instanceof TypeError &&
    // Match module-loader diagnostics. A generic fetch rejection can escape
    // from module evaluation with the same message and no stack.
    /^(?:Failed to fetch dynamically imported module:|error loading dynamically imported module:|Importing a module script failed\.?$|'[^']*' is not a valid JavaScript MIME type\.?$)/i.test(
      error.message,
    )
  );
}

/**
 * Preserve Vite's emitted import for the initial request. The build URL identifies
 * the intended rule even when the importing chunk itself loaded from a mirror.
 */
export function installViteAdapter(deps: ViteAdapterDeps): { dispose(): void } {
  if (typeof window === 'undefined') return { dispose() {} };

  const target = deps.target;
  const installedUrl = (filename: string) => deps.resolveUrl(filename);
  const importer: ImportModule = (url) => importModule(url);
  const transport = createViteTransport(importer);
  const load = (
    initialUrl: string,
    nativeImport: NativeImport,
    recoveryTransport: RecoveryTransport<unknown>,
    ruleId: string,
    initialCandidateIndex?: number,
  ): Promise<unknown> => {
    const logicalKey = urlResourceKey(initialUrl);
    const admission = deps.ownership.admit('vite', logicalKey);

    if (admission.kind === 'denied') return nativeImport();

    let recovery: Promise<unknown>;
    try {
      recovery = deps.coordinator.recover({
        owner: 'vite',
        logicalKey,
        initialUrl,
        ruleId,
        initialCandidateIndex,
        mapFailure: unwrapFailure,
        transport: recoveryTransport,
      });
    } catch (error) {
      if (admission.kind === 'acquired') admission.lease.release();
      return Promise.reject(error);
    }

    if (admission.kind === 'acquired') {
      void recovery
        .finally(() => admission.lease.release())
        .catch(() => {
          // load() 的返回 promise 负责把原生失败交给调用方。
        });
    }

    return recovery;
  };
  const installedLoad = (filename: string): Promise<unknown> => {
    const initialUrl = deps.resolveUrl(filename);
    const nativeImport = () => importer(initialUrl);
    const rule = matchRecoveryRule(deps.config, initialUrl);
    return rule ? load(initialUrl, nativeImport, transport, rule.id) : nativeImport();
  };
  const installedLoadImport = (url: string, nativeImport: NativeImport, builtUrl: string) => {
    const rule = matchRecoveryRule(deps.config, builtUrl);
    if (!rule) return nativeImport();
    const recoveryTransport = createViteTransport(importer, nativeImport);
    if (isSameUrl(builtUrl, url)) {
      return load(builtUrl, nativeImport, recoveryTransport, rule.id, rule.urls.indexOf(rule.base));
    }

    const suffix = builtUrl.slice(rule.base.length);
    const candidates = rule.urls.map((prefix) => prefix + suffix);
    const index = candidates.findIndex((candidate) => isSameUrl(candidate, url));
    if (index === -1) return nativeImport();
    return load(candidates[index], nativeImport, recoveryTransport, rule.id, index);
  };

  target.url = installedUrl;
  target.load = installedLoad;
  target.loadImport = installedLoadImport;

  return {
    dispose() {
      deps.coordinator.cancelOwner('vite');
      if (target.url === installedUrl) delete target.url;
      if (target.load === installedLoad) delete target.load;
      if (target.loadImport === installedLoadImport) delete target.loadImport;
    },
  };
}

function isSameUrl(value: string, absoluteUrl: string): boolean {
  try {
    return new URL(value, document.baseURI).href === absoluteUrl;
  } catch {
    return false;
  }
}

function unwrapFailure(reason: unknown): unknown {
  if (!reason || typeof reason !== 'object') return reason;
  const error = (reason as { error?: unknown }).error;
  return error === undefined ? reason : error;
}
