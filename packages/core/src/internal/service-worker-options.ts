import type { NormalizedServiceWorkerOptions, ServiceWorkerOptions } from '../types';

export const SW_CLIENT_CONFIG = 'RF_SW_CLIENT_CONFIG';

export function normalizeServiceWorkerOptions(
  input: boolean | ServiceWorkerOptions | undefined,
): NormalizedServiceWorkerOptions {
  const options = typeof input === 'object' && input ? input : { enabled: !!input };
  const scope = normalizeScope(options.scope || '/');
  return {
    ...normalizeWorkerRecoveryOptions(options),
    path: options.path || scope + 'rf-sw.js',
    scope,
  };
}

export function normalizeWorkerRecoveryOptions(options: ServiceWorkerOptions = {}) {
  return {
    enabled: options.enabled !== false,
    includeStyleImports: options.includeStyleImports !== false,
    fallbackOnOpaque: options.fallbackOnOpaque === true,
    cache: {
      enabled: options.cache?.enabled !== false,
      cacheOpaque: options.cache?.cacheOpaque === true,
    },
  };
}

function normalizeScope(scope: string): string {
  const absolute = scope[0] === '/' ? scope : '/' + scope;
  return absolute.endsWith('/') ? absolute : absolute + '/';
}
