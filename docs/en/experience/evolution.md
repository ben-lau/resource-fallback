---
title: Evolution
description: Follow the fixes behind asset paths, chunk loading and upgrades with multiple tabs.
---

<script setup>
import LoaderPuzzle from '../../.vitepress/theme/tide/LoaderPuzzle.vue'
</script>

# Evolution

A page turn lasts a few seconds. Keeping it reliable involves three decisions. Which URL comes next? Who owns the failure? Which listener needs the result? Each milestone uses the first release tag containing the linked change.

<Milestones />

## v0.0.4 · Keep the right part of the URL {#prefix}

Moving `https://a.example.com/app/assets/b.js` from the prefix `https://a.example.com/app/` to `/static/` should produce `/static/assets/b.js`. Replacing only the host retains an extra `app/`. Taking only the filename loses the directory.

[7305e80](https://github.com/ben-lau/resource-fallback/commit/7305e80) fixed an early path construction bug. Use the [URL preview](../guide/url-preview.md) to test overlapping rules, the longest matching prefix, subdirectories and query strings.

## v0.1.0 · One import, several resources {#dependencies}

A successful script request tells you little about the extracted CSS. [dfcbc26](https://github.com/ben-lau/resource-fallback/commit/dfcbc26) fixed CSS dependencies in async modules. [b08f835](https://github.com/ben-lau/resource-fallback/commit/b08f835) introduced the optional Hybrid Service Worker to recover managed assets such as images and fonts.

Test scripts, stylesheets and images separately. For images, first check that the worker controls the page and owns the URL in the manifest.

## v0.3.0 · Share recovery decisions {#ownership}

The [observer](https://github.com/ben-lau/resource-fallback/commit/1c085e7), [Vite](https://github.com/ben-lau/resource-fallback/commit/0e84ec4) and [Webpack](https://github.com/ben-lau/resource-fallback/commit/49d9081) began delegating recovery to the coordinator. Each adapter kept its own completion rules for imports, chunk registration or DOM events.

Calls with the same owner and logical key can share an in-flight session. That session can still make several network attempts. [Trace the paths by asset type](../design/architecture.md#ownership-lab).

## v0.3.2 · The backup returned 200. Why is the route stuck? {#css}

<LoaderPuzzle />

The loader listens on the original `link` while a replacement node receives the successful response. Updating the DOM alone leaves the loader waiting. [077954b](https://github.com/ben-lau/resource-fallback/commit/077954b) forwards the final outcome to the original node. That is why the [journal](../index.md#reel) has two distinct last frames.

A timed-out script can still execute later. [474dea0](https://github.com/ben-lau/resource-fallback/commit/474dea0) guards against replaying execution on this path. Count your initialization side effects on a slow connection to check that they run only once.

## v0.3.2 to v0.3.3 · Two releases at once {#clients}

An older tab may request assets from the previous release. [8ac4db7](https://github.com/ben-lau/resource-fallback/commit/8ac4db7) keeps release and bypass state per client. [781c933](https://github.com/ben-lau/resource-fallback/commit/781c933) negotiates upgrades over a message port. Leave the old tab open during deployment and trigger a lazy route in both versions. See [SW operations](../guide/sw-operations.md).

## v0.4.0 · Catch problems during the build {#deployment}

[03ff976](https://github.com/ben-lau/resource-fallback/commit/03ff976) added automatic external runtime assets. [24e988b](https://github.com/ben-lau/resource-fallback/commit/24e988b) introduced build diagnostics. When using `externalRuntime`, verify that the hashed script referenced by the HTML is deployed, its origin is allowed, and the JSON configuration belongs to the same release.

Continue with [upgrades](../guide/migration.md), [CSP and SRI](../guide/csp-sri.md) or the [complete changelog](../changelog.md).
