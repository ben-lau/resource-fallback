---
title: CSP & SRI
---

# CSP & SRI

By default, resource-fallback injects one inline script into `<head>` to run the runtime and call `install(...)`. With `externalRuntime`, an external script reads the configuration from the HTML and installs itself.

## CSP: no `unsafe-eval` required

The runtime IIFE targets ES2019 and uses native `import()` for dynamic loads.

## CSP: nonce support

Set `nonce` to attach a CSP nonce to the injected script tags.

```ts
resourceFallback({
  nonce: 'XYZ123',
  rules: [...],
});
```

CSP header example:

```
script-src 'self' 'nonce-XYZ123' https://cdn1.example.com https://cdn2.example.com;
```

The nonce is applied to every injected script tag. Fallback domains used for script loading should also appear in `script-src` if scripts are loaded from those hosts.

<span id="csp-externalruntime-the-automatic-initializer-still-needs-a-nonce"></span>

## CSP with an external runtime {#external-runtime}

Static sites can use external mode with a policy that prohibits inline scripts. The plugin puts the configuration in a `<script type="application/json">` data block. The external runtime reads it and installs itself. Vite and Webpack emit `__rf/runtime.<hash>.js` by default.

```ts
resourceFallback({
  externalRuntime: true,
  rules: [...],
});
```

Allow the runtime and the script origins you use in `script-src`. A same-origin runtime can use `'self'`, and the `nonce` option also works in external mode. See [production deployment](./deployment.md#external-runtime) for URL rules and self-hosting.

::: tip hooks with externalRuntime
Both modes serialize the build configuration as data and drop function-valued `hooks`.
:::

Live hooks must be supplied during the **first installation**. A repeated `install()` after plugin auto-initialization is ignored. The following only applies before installation; see [Manual integration](./manual-integration.md) for the full startup sequence:

```ts
window.__RF__.install({
  rules: [...],
  hooks: {
    onError: (e) => monitor.send('resource.error', e),
    onFallback: (e) => monitor.send('resource.fallback', e),
  },
});
```

With automatic injection, use DOM `rf:*` events.

## CSP sources by resource type

When CSP limits the origins for a resource type, include the primary and fallback origins actually used in the corresponding directive:

| Resource type                 | resource-fallback path              | Relevant CSP directive |
| ----------------------------- | ----------------------------------- | ---------------------- |
| JavaScript                    | Page Observer / build-tool adapters | `script-src`           |
| Stylesheets and CSS `@import` | Page Observer / Hybrid SW           | `style-src`            |
| Images, including CSS `url()` | Hybrid SW                           | `img-src`              |
| Fonts                         | Hybrid SW                           | `font-src`             |
| Audio and video               | Hybrid SW                           | `media-src`            |

This table covers CSP source restrictions only. Cross-origin fonts and Hybrid SW requests must still satisfy browser CORS, MIME, SRI, and related security constraints.

The nonce option is a build-time string. For a per-response nonce, replace a placeholder in the HTML at the server or edge and use the same value in the CSP response header. The plugin does not generate per-response nonces; see [Production deployment](./deployment.md#nonce).

## SRI strategies

SRI verifies file contents. Deploying identical build artifacts to multiple CDNs preserves the same hash. When Observer creates a recovery `<script>` or `<link>`, `sri` controls `integrity` handling:

| Strategy          | Behavior                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| `strip` (default) | Do not copy `integrity` onto recovery tags, including same-URL retries; that tag no longer verifies SRI |
| `keep`            | Preserve `integrity`; browser verification failure triggers error and continues to next fallback        |
| `strict`          | Same as `keep`, with more explicit semantics                                                            |

```ts
resourceFallback({
  sri: 'strip', // or 'keep' | 'strict'
  rules: [...],
});
```

::: info Preserving SRI across CDNs
To keep SRI on all CDNs, ensure **the same file produces the same hash on every CDN** — recommended: sync build artifacts to multiple object storage buckets.
:::

### SW and SRI

Service Worker returns different responses but **cannot modify** original HTML tag attributes. If a tag has `integrity` and fallback CDN content hash differs, browser verification fails even when SW fetch succeeds.

## Kill switch

Three ways to disable the runtime without a new release:

| Method          | Example                        | Use case                                                             |
| --------------- | ------------------------------ | -------------------------------------------------------------------- |
| Global variable | `window.__RF_DISABLE__ = true` | Nonced inline script or authorized external bootstrap before runtime |
| Query parameter | Visit `?__rf=off`              | Temporary debugging                                                  |
| Cookie          | `__rf_disable=1`               | Gateway-level disable per session/user                               |

Customize names:

```ts
resourceFallback({
  disableGlobals: ['__RF_DISABLE__', '__MY_APP_RF_OFF__'],
  disableQueryParam: '__rf',
  disableCookie: '__rf_disable',
  rules: [...],
});
```

Kill-switch globals accept only `true`, `1`, `'1'`, or `'true'`.

### Strict CSP and the global kill switch

The inline global bootstrap is also subject to `script-src`. Use the same per-response nonce supplied to the CSP header and `resourceFallback({ nonce })` (`XYZ123` below is a placeholder), and run it **before** the runtime script:

```html
<script nonce="XYZ123">
  window.__RF_DISABLE__ = true;
</script>
<!-- runtime injected below -->
```

If the policy disallows an inline bootstrap entirely, put the same assignment in an external script authorized by `script-src` that runs before the runtime.

::: warning Emergency shutoff
Kill switch disables page runtime. If Hybrid SW is enabled, verify SW pass-through behavior separately — SW may continue serving cached fallback responses until unregistered.
:::

## Related docs

- [Configuration Reference](./configuration.md)
- [Runtime Events](./runtime-events.md)
- [Best Practices](./best-practices.md)
