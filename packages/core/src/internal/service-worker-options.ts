import type { NormalizedServiceWorkerOptions, ServiceWorkerOptions } from '../types';

export function normalizeServiceWorkerOptions(
  input: boolean | ServiceWorkerOptions | undefined,
): NormalizedServiceWorkerOptions {
  const options = typeof input === 'object' && input ? input : {};
  const scope = normalizeScope(options.scope || '/');
  return {
    enabled: input === true || (!!input && options.enabled !== false),
    path: options.path || scope + 'rf-sw.js',
    scope,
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
