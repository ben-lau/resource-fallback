---
title: Upgrading and migration
description: Verify rules, events, circuit behavior, Service Workers, and old assets when upgrading resource-fallback.
---

# Upgrading and migration

This page is for library users. The displayed documentation version comes from repository package.json; main may include unreleased changes. See the [changelog](../changelog.md) for releases.

## Before upgrading

1. Record installed versions, build configuration, and worker path/scope; retain rollback HTML and artifacts.
2. Upgrade the plugin you use. All three packages release together; direct core users should also check the core version so custom runtime files match the plugin.
3. Rebuild and deploy the runtime, SW, and assets with the HTML. If you set `externalRuntimePath`, deploy the runtime from the matching version.

```bash
# Choose your plugin
pnpm up -D @resource-fallback/vite-plugin
# Or
pnpm up -D @resource-fallback/webpack-plugin
```

## Current behavior and older assumptions {#behavior}

External mode now reads its configuration from a JSON data block in the HTML. On upgrade, use the plugin's generated `__rf/runtime.<hash>.js`, or deploy the matching runtime to your self-hosted URL before publishing the new HTML.

| Older assumption or usage                         | Current migration                                                                          |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| RegExp / function rule matching                   | Use a string `base` aligned with the build prefix                                          |
| Branch on page reason strings                     | Use retry/fallback events to establish recovery; page reason is unknown                    |
| Circuit options came from the first compiled rule | Move shared settings to `defaults.circuit` and override a rule with `FallbackRule.circuit` |
| `__RF__.url()` skips open hosts                   | It builds the initial URL from the first declared rule                                     |
| Bare filenames used the longest rule prefix       | Put the default rule first or pass a complete URL                                          |
| Build-config hooks survive serialization          | Use DOM events; live hooks only in the first manual install                                |
| Page and SW counted attempts differently          | Both use [total attempts](./runtime-events.md#rf-success)                                  |
| Every first-try success emits success             | Only network success after retry/fallback emits it                                         |

Historical changelog entries describe their releases. Use matching-version guides/source when diagnosing current behavior.

## Verify and roll back

Run [release acceptance](./deployment.md#verification) for entry, lazy routes, and CSS; old pages must still retrieve old hashed files. With SW enabled, also test first visits, old/new clients, and cold/warm caches.

Rollback restores matching HTML, configuration, runtime, and resources. A page-file rollback does not immediately remove SW registration; follow [SW operations](./sw-operations.md). Confirm old artifacts and target scope before disabling or deleting caches.
