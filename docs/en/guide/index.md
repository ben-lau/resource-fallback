---
title: User guide
description: Reproduce a CDN outage, integrate resource fallback, and verify the candidate URLs and loading outcome.
---

# User guide

In the [album on the homepage](../index.md#reel), turn off the primary CDN and leave the backup and origin available. Once the page turns, disable the backup too. Predict which request will reach the origin first, then check your answer in the [page turn lab](./recovery-lab.md#predictions).

## Integrate with your project {#integrate}

- **Check coverage.** Start with the [introduction](./introduction.md), then check [which scripts, stylesheets, images and fonts can recover](./coverage.md).
- **Build once.** Follow the [quick start](./quick-start.md) to add a backup URL. For an existing build, go straight to [Vite](./vite.md), [Webpack](./webpack.md) or [manual integration](./manual-integration.md).
- **Check the paths.** Copy a resource URL from the browser’s Network panel into the [URL prefix preview](./url-preview.md). Compare each candidate path with the directory where you deploy the file.

## Verify recovery {#verify}

1. [Deploy the same build](./deployment.md) to all locations. In a test environment, block the primary CDN and reload.
2. Use [runtime events](./runtime-events.md) to identify the successful attempt. Check that the original action now completes in the browser.
3. If the backup returns 200 and the page still hangs, check [which event the loader expects](./recovery-lab.md#loader), then follow the [troubleshooting guide](./troubleshooting.md).
