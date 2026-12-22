import type {
  AttemptResult,
  RecoveryCoordinator,
  RecoveryTransport,
} from '../internal/coordinator';
import type { OwnershipRegistry } from '../internal/ownership';
import { urlResourceKey, webpackResourceKey } from '../internal/resource-identity';
import type { Logger } from './logger';

export type WebpackEvent = Event | { type: string; target?: { src: string } } | undefined;
type OnLoad = (event?: WebpackEvent) => void;

export interface WebpackRequireLike {
  l?: (
    url: string,
    done: OnLoad,
    key?: string,
    chunkId?: string | number,
    fetchPriority?: string,
  ) => void;
  __rfWrapped?: boolean;
}

export interface WebpackLoadRequest {
  readonly runtime: object;
  readonly url: string;
  readonly key?: string;
  readonly chunkId?: string | number;
  load(url: string, done: OnLoad): void;
  done: OnLoad;
}

type RecoverWebpackLoad = (request: WebpackLoadRequest) => boolean;

type ChunkPushArg = [
  chunkIds: Array<string | number>,
  modules: Record<string, unknown>,
  runtimeFn?: (req: WebpackRequireLike) => unknown,
];

interface ChunkArrayLike extends Array<ChunkPushArg> {
  __rfHooked?: boolean;
}

export interface WebpackAdapterDeps {
  coordinator: RecoveryCoordinator;
  ownership: OwnershipRegistry;
  log: Logger;
  canRecover?(url: string): boolean;
  recoverLoad?: RecoverWebpackLoad;
  chunkLoadingGlobals?: string[];
}

interface ArrayPatch {
  array: ChunkArrayLike;
  originalPush: ChunkArrayLike['push'];
  wrapper: ChunkArrayLike['push'];
  hadMarker: boolean;
  markerValue: boolean | undefined;
}

interface RuntimePatch {
  chunk: ChunkPushArg;
  original: NonNullable<ChunkPushArg[2]>;
  wrapper: NonNullable<ChunkPushArg[2]>;
}

interface RequirePatch {
  require: WebpackRequireLike;
  originalL: NonNullable<WebpackRequireLike['l']>;
  wrapper: NonNullable<WebpackRequireLike['l']>;
  hadMarker: boolean;
  markerValue: boolean | undefined;
}

export function createWebpackRecovery(
  deps: Pick<WebpackAdapterDeps, 'coordinator' | 'ownership' | 'canRecover'>,
): RecoverWebpackLoad {
  const runtimeIds = new WeakMap<object, number>();
  let nextRuntimeId = 0;

  return (request) => {
    if (deps.canRecover?.(request.url) === false) return false;
    const admission = deps.ownership.admit('webpack', urlResourceKey(request.url));
    if (admission.kind === 'denied') return false;

    let id = runtimeIds.get(request.runtime);
    if (id === undefined) {
      id = ++nextRuntimeId;
      runtimeIds.set(request.runtime, id);
    }
    const logicalKey = id + ':' + webpackResourceKey(request.url, request);
    const release = () => {
      if (admission.kind === 'acquired') admission.lease.release();
    };
    let recovery: Promise<WebpackEvent>;
    try {
      recovery = deps.coordinator.recover({
        owner: 'webpack',
        logicalKey,
        initialUrl: request.url,
        transport: createWebpackTransport(request, deps.ownership),
      });
    } catch (error) {
      release();
      request.done(toWebpackFailure(error, request.url));
      return true;
    }
    void recovery.then(
      (event) => {
        release();
        request.done(event);
      },
      (error) => {
        release();
        request.done(toWebpackFailure(error, request.url));
      },
    );
    return true;
  };
}

function createWebpackTransport(
  request: WebpackLoadRequest,
  ownership: OwnershipRegistry,
): RecoveryTransport<WebpackEvent> {
  return {
    retryAfterTimeout: false,
    attempt(input, signal) {
      if (signal.aborted) return Promise.resolve({ ok: false, failure: { kind: 'aborted' } });
      const admission = ownership.admit('webpack', urlResourceKey(input.url));
      if (admission.kind === 'denied') {
        return Promise.resolve({ ok: false, failure: { kind: 'ownership-conflict' } });
      }
      return new Promise((resolve) => {
        let done = false;
        const finish = (result: AttemptResult<WebpackEvent>) => {
          if (done) return;
          done = true;
          signal.removeEventListener('abort', onAbort);
          if (admission.kind === 'acquired') admission.lease.release();
          resolve(result);
        };
        const onAbort = () => finish({ ok: false, failure: { kind: 'aborted' } });
        signal.addEventListener('abort', onAbort, { once: true });
        try {
          // Webpack clears its in-progress entry and script before reporting a
          // load error. Reusing its loader then preserves output settings and plugins.
          request.load(input.url, (event) => {
            if (event?.type === 'error' || event?.type === 'timeout') {
              finish({
                ok: false,
                failure: {
                  kind: event.type === 'timeout' ? 'timeout' : 'load-error',
                  error: event,
                },
              });
            } else {
              finish({ ok: true, value: event });
            }
          });
        } catch (error) {
          finish({ ok: false, failure: { kind: 'execution', error } });
        }
      });
    },
  };
}

/** Hook the chunk array for pages that integrate the runtime without RuntimeModule. */
export function installWebpackAdapter(deps: WebpackAdapterDeps): { dispose(): void } {
  if (typeof window === 'undefined') return { dispose() {} };

  const w = window as unknown as Record<string, unknown>;
  const recoverLoad = deps.recoverLoad ?? createWebpackRecovery(deps);
  const arrayPatches: ArrayPatch[] = [];
  const runtimePatches: RuntimePatch[] = [];
  const requirePatches: RequirePatch[] = [];
  const createdGlobals: Array<{ name: string; array: ChunkArrayLike }> = [];
  const timers: ReturnType<typeof setTimeout>[] = [];
  let active = true;

  const knownGlobals = deps.chunkLoadingGlobals || [];
  for (const name of knownGlobals) {
    const existing = w[name] as ChunkArrayLike | undefined;
    const array = existing || ([] as ChunkArrayLike);
    if (!existing) {
      w[name] = array;
      createdGlobals.push({ name, array });
    }
    hookArray(array);
  }

  scanAndHook();
  for (const delay of [50, 150, 400, 1000]) {
    timers.push(setTimeout(scanAndHook, delay));
  }

  return {
    dispose() {
      if (!active) return;
      active = false;
      for (const timer of timers) clearTimeout(timer);
      deps.coordinator.cancelOwner('webpack');

      for (let i = requirePatches.length - 1; i >= 0; i--) {
        const patch = requirePatches[i];
        if (patch.require.l === patch.wrapper) patch.require.l = patch.originalL;
        if (patch.hadMarker) patch.require.__rfWrapped = patch.markerValue;
        else delete patch.require.__rfWrapped;
      }

      for (let i = runtimePatches.length - 1; i >= 0; i--) {
        const patch = runtimePatches[i];
        if (patch.chunk[2] === patch.wrapper) patch.chunk[2] = patch.original;
      }

      for (let i = arrayPatches.length - 1; i >= 0; i--) {
        const patch = arrayPatches[i];
        if (patch.array.push === patch.wrapper) patch.array.push = patch.originalPush;
        if (patch.hadMarker) patch.array.__rfHooked = patch.markerValue;
        else delete patch.array.__rfHooked;
      }

      for (const created of createdGlobals) {
        if (
          w[created.name] === created.array &&
          created.array.push === Array.prototype.push &&
          created.array.length === 0
        ) {
          delete w[created.name];
        }
      }
    },
  };

  function scanAndHook(): void {
    if (!active) return;
    for (const key in w) {
      if (!key.startsWith('webpackChunk')) continue;
      try {
        const candidate = w[key];
        if (Array.isArray(candidate)) hookArray(candidate as ChunkArrayLike);
      } catch {
        // 某些 window 属性可能因跨域访问而抛异常。
      }
    }
  }

  function hookArray(array: ChunkArrayLike): void {
    if (!active || array.__rfHooked) return;

    const originalPush = array.push;
    const hadMarker = Object.prototype.hasOwnProperty.call(array, '__rfHooked');
    const markerValue = array.__rfHooked;
    const wrapper = function (this: ChunkArrayLike, ...args: ChunkPushArg[]) {
      const chunk = args[0];
      if (chunk && typeof chunk[2] === 'function') {
        const originalRuntime = chunk[2];
        const runtimeWrapper = function (req: WebpackRequireLike) {
          const result = originalRuntime(req);
          wrapRequire(req);
          return result;
        };
        chunk[2] = runtimeWrapper;
        runtimePatches.push({ chunk, original: originalRuntime, wrapper: runtimeWrapper });
      }
      return originalPush.apply(this, args);
    };

    array.__rfHooked = true;
    array.push = wrapper;
    arrayPatches.push({ array, originalPush, wrapper, hadMarker, markerValue });
  }

  function wrapRequire(req: WebpackRequireLike): void {
    if (!active || !req || req.__rfWrapped) return;
    if (typeof req.l !== 'function') {
      deps.log.warn('webpack runtime detected but .l is missing — skip chunk hook');
      return;
    }
    if ((req.l as NonNullable<WebpackRequireLike['l']> & { __rf_wrapped?: boolean }).__rf_wrapped) {
      deps.log.debug('webpack plugin already wrapped .l; chunk-array adapter yields');
      return;
    }

    const originalL = req.l;
    const hadMarker = Object.prototype.hasOwnProperty.call(req, '__rfWrapped');
    const markerValue = req.__rfWrapped;
    const wrapper = function (
      this: unknown,
      url: string,
      done: OnLoad,
      key?: string,
      chunkId?: string | number,
      fetchPriority?: string,
    ): void {
      if (
        active &&
        recoverLoad({
          runtime: req,
          url,
          key,
          chunkId,
          done,
          load: (candidate, complete) =>
            originalL.call(this, candidate, complete, key, chunkId, fetchPriority),
        })
      )
        return;
      originalL.call(this, url, done, key, chunkId, fetchPriority);
    };

    (wrapper as NonNullable<WebpackRequireLike['l']> & { __rf_wrapped?: boolean }).__rf_wrapped =
      true;
    req.__rfWrapped = true;
    req.l = wrapper;
    requirePatches.push({ require: req, originalL, wrapper, hadMarker, markerValue });
  }
}

function toWebpackFailure(reason: unknown, initialUrl: string): WebpackEvent {
  if (reason && typeof reason === 'object') {
    const { error, kind } = reason as { error?: WebpackEvent; kind?: string };
    if (error?.type) return error;
    return { type: kind === 'timeout' ? 'timeout' : 'error', target: { src: initialUrl } };
  }
  return { type: 'error' };
}
