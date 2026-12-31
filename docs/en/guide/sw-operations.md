---
title: SW operations
description: Inspect the controlling worker, update its manifest, disable the intended registration, and verify existing clients.
outline: [2, 3]
---

# SW operations

Hybrid SW persists across page lifetimes. Check the page runtime, registration, and controlled clients separately when enabling, updating, or disabling it.

## Identify the controller {#controller}

Run in the target page's Console:

```js
console.log('controller', navigator.serviceWorker.controller?.scriptURL);
console.table(
  (await navigator.serviceWorker.getRegistrations()).map((registration) => ({
    scope: registration.scope,
    active: registration.active?.scriptURL,
    waiting: registration.waiting?.scriptURL,
    installing: registration.installing?.scriptURL,
  })),
);
```

For `scope: '/app/'`, the default script is `/app/rf-sw.js` on the page origin. Verify that it returns JavaScript, then inspect `controller` to identify the worker controlling the page. A cross-origin `<base>` leaves SW script and scope resolution relative to the page URL.

## Updates and caches {#updates}

1. Deploy generated `rf-sw.js` and its manifest with the same application build.
2. Registration uses `updateViaCache: 'none'` and calls `registration.update()`; still inspect actual installation/activation in Application tools.
3. A page sends its version when the controller changes. The SW stores tab configuration and bypass state in a scope-specific Cache Storage entry so it can recover after a worker restart. `cache.enabled` controls resource responses separately. After a worker restart, a tab's first eligible requests share one configuration lookup.
4. After receiving page configuration, the SW checks clients in its scope before retiring caches. Keep serving immutable hashed files from older releases while their pages are still open.
5. Test existing and new tabs, first and controlled visits, and cold and warm caches. Cache hits emit `rf:success` with `source: 'cache'`.

Once the upgrade handshake confirms per-tab configuration support, the new SW can activate with old tabs still open. If the handshake is incomplete, as when upgrading from `0.3.1`, the new SW waits until pages controlled by the previous SW leave. The previous worker continues to serve those pages with their existing configuration. Managed resources on new pages get the new recovery policy once the new worker activates.

Manifest version includes assets, rules, and key cache policies. Worker circuit state is independent from page localStorage.

## Disable configuration and shut down {#disable}

The query, cookie, and global kill switches ask the matching worker to pass through requests from the current tab. Early requests may start before the worker receives the message. To disable Hybrid SW across a deployment, follow these steps.

1. Keep the original `path` and `scope`, and set `enabled: false`, so cleanup does not revert to `/rf-sw.js`.
2. Publish the new HTML/config. The runtime requests bypass for the current tab and attempts to unregister a registration with the matching script URL and scope. Older workers may require closing all controlled pages.
3. For manual cleanup, inspect registrations first, then target the script and scope below.
4. Close tabs still controlled by the old worker, reopen the page, and inspect controller, Network, and actual resources. If another PWA controls the page, evaluate its intended integration.

```ts
serviceWorker: {
  enabled: false,
  path: '/app/rf-sw.js',
  scope: '/app/',
}
```

```js
const expectedScript = new URL('/app/rf-sw.js', location.origin).href;
const expectedScope = new URL('/app/', location.origin).href;
for (const registration of await navigator.serviceWorker.getRegistrations()) {
  const scripts = [registration.active, registration.waiting, registration.installing].filter(
    Boolean,
  );
  if (
    registration.scope === expectedScope &&
    scripts.length > 0 &&
    scripts.every((worker) => worker.scriptURL === expectedScript)
  ) {
    console.log('unregistered', await registration.unregister());
  }
}
```

Target only the verified library registration. Do not unregister every worker or clear all origin storage. Remove only verified library cache names after confirming no old client needs them; disabling and cache deletion are separate operations.

## Existing PWA / Workbox {#existing-pwa}

Inspect existing scopes before integration. Registering a different script for the same scope affects the existing registration, so an independent `rf-sw.js` cannot simply be layered over another PWA. This repository does not continuously validate a merged Workbox integration. Design unified worker routes or isolated scopes, then verify fetch ownership, cache updates, and shutdown.

To re-enable, deploy matching resources and worker first, enable the option, then repeat [release acceptance](./deployment.md#verification).
