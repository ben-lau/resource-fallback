---
title: Production deployment
description: Align CDN and origin paths, publish identical artifacts, deploy the external runtime, and verify recovery and rollback.
outline: [2, 3]
---

# Production deployment

Publish the same build artifacts to every candidate path before publishing the HTML that references them. This example uses an `/app/` deployment.

## Align paths {#paths}

| Item                                      | Example                                          |
| ----------------------------------------- | ------------------------------------------------ |
| Page                                      | `https://app.example.com/app/`                   |
| Vite `base` / Webpack `output.publicPath` | `https://cdn1.example.com/app/`                  |
| Rule `base`                               | `https://cdn1.example.com/app/`                  |
| Candidates                                | `https://cdn2.example.com/app/`, `/app/`         |
| Build file                                | `assets/app-HASH.js`                             |
| Required origin resource                  | `https://app.example.com/app/assets/app-HASH.js` |

```ts
resourceFallback({
  rules: [
    {
      base: 'https://cdn1.example.com/app/',
      urls: ['https://cdn2.example.com/app/', '/app/'],
      retry: { max: 1 },
    },
  ],
});
```

Fallback replaces the entire `base` and retains `assets/app-HASH.js`. `'/'` means the page origin root; use `'/app/'` when files are deployed there. Check the [URL prefix preview](./url-preview.md).

## Publish and retain old artifacts {#release}

1. Build once and synchronize identical hashed JS, CSS, and subresources to every CDN and the origin. SRI requires identical contents.
2. Check each URL for real resource contents, the correct `Content-Type`, and the CORS/CSP required by the application.
3. Publish HTML after candidates are ready. Retain old hashed assets for clients with cached HTML or already-open pages; choose retention according to application cache and session lifetimes.
4. Open an unloaded route from an old page and verify its old chunk remains available. Before rollback, confirm the previous resources exist, then restore the matching HTML and configuration.

The origin fallback path must actually serve the file instead of forwarding back to the failed CDN. Missing static files should return 404 rather than the SPA HTML with status 200.

## Deploy an external runtime {#external-runtime}

Set `externalRuntime: true` to have Vite and Webpack emit `__rf/runtime.<hash>.js`. Publish that file alongside the HTML on the page origin. The filename changes with the runtime content, so the HTML can reference the runtime from its build.

Automatic installation uses the generated classic `<script>` and its `data-rf-config` reference. If you load the runtime as a module in a custom setup, call `window.__RF__.install(config)` before the application entry runs.

For a same-origin absolute asset prefix such as `/app/`, the runtime URL uses that prefix. With a CDN or relative asset prefix, the runtime URL is relative to the generated HTML file. If a SPA serves the same HTML at several route depths, use an absolute same-origin prefix or set an explicit runtime URL. If `<base href>` changes how the generated URL resolves, use `externalRuntimePath` to supply the full URL to a self-hosted runtime.

The default `head-prepend` places the runtime early in `<head>`. If you select `head-append`, ensure the application entry runs after the runtime installs.

### Self-hosting the runtime

Set `externalRuntimePath` to a URL you deploy. Export the file with `getRuntimeCode()` from the same version of `@resource-fallback/core` as your plugin. A Vite dev server with `enableDev` can also serve this file from `public/`.

```bash
pnpm add -D @resource-fallback/core
```

```js
// scripts/copy-rf-runtime.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { getRuntimeCode } from '@resource-fallback/core';

await mkdir('public/__rf', { recursive: true });
await writeFile('public/__rf/runtime.js', getRuntimeCode());
```

```ts
resourceFallback({
  externalRuntime: true,
  externalRuntimePath: '/app/__rf/runtime.js',
  rules: [
    {
      base: 'https://cdn1.example.com/app/',
      urls: ['https://cdn2.example.com/app/', '/app/'],
    },
  ],
});
```

Vite copies `public/` files into the build output. With Webpack, deploy the file to the configured URL. Update the self-hosted file on upgrade so new HTML loads a compatible runtime. Verify that the external runtime installs before application entry and that `script-src` allows the runtime and the script origins you use.

## Per-response nonce {#nonce}

The `nonce` option is a string, not an automatic dynamic value:

1. Use a dedicated build placeholder such as `nonce: '__RF_NONCE__'`.
2. Generate a new cryptographically secure random value for each HTML response at the server/edge, replacing the injected placeholder.
3. Use that same value in the response's CSP `script-src 'nonce-value'` and authorize the actual resource origins.
4. Ensure HTML caching never pairs an old nonce in the HTML with a new nonce in the header.

For static hosting without response transformation, use the [external runtime](./csp-sri.md#external-runtime) or CSP hash authorization.

## Release acceptance {#verification}

| Scenario               | Verify                                                            |
| ---------------------- | ----------------------------------------------------------------- |
| Healthy primary        | First attempt succeeds, without recovery events                   |
| Blocked primary        | Backup actually succeeds; events match Network                    |
| Blocked CDNs           | Origin path, response body, and MIME are correct                  |
| All candidates fail    | Entry degradation or route error boundary appears; no reload loop |
| Old page opens a route | Old hashed files remain available                                 |
| Hybrid SW              | First/controlled visits and cold/warm caches checked separately   |

See [Quick start](./quick-start.md#verification) for fault injection and [SW operations](./sw-operations.md) for update and shutdown.
