---
title: Page turn lab
description: Follow an async Webpack stylesheet from a failed request to a mounted route.
---

<script setup>
import {withBase} from 'vitepress'
import RequestTrace from '../../.vitepress/theme/RequestTrace.vue'
</script>

# Page turn lab

Drag the corner of the [photo journal](../index.md#reel) to the left. When you see blue water under the curl, the replacement stylesheet has arrived. Step forward once. The original `link` receives `load` and the same page turn completes. The player slows down two adjacent events so you can see the difference.

The failed resource is the next route’s **CSS**. The illustrations ship with this site. The lab simulates failed addresses, loads a same-origin stylesheet for working ones, and records the library’s observer, coordinator and hook events. Recovering an image itself requires the optional [Hybrid Service Worker](./service-worker.md).

## Predict the request count {#predictions}

Leave retries per address at 2. An off switch means a host will fail when tried. All three hosts serve the same release of `assets/lazy-b.css`.

| First available host | Primary | Backup | Origin | Outcome                                    |
| -------------------- | ------: | -----: | -----: | ------------------------------------------ |
| Primary CDN          |       1 |      0 |      0 | First request succeeds, no recovery events |
| Backup CDN           |       3 |      1 |      0 | Success on attempt 4                       |
| Origin               |       3 |      3 |      1 | Success on attempt 7                       |
| None                 |       3 |      3 |      3 | Attempt 9 fails, the app takes over        |

Each address gets an initial attempt and two retries. Changing the base delay to 600 ms changes the wait while the counts stay the same. Open circuits, deadlines, cancellation and occupied candidates can change the path in a real application.

Hold **C** to compare the unprotected route. Scrub to `rf:fallback` and choose **Explain frame**. Check that the new URL retains the same asset path. Try your own prefixes in the [URL preview](./url-preview.md).

## Follow the loader {#loader}

1. **Script ready.** This Webpack import also depends on extracted CSS. The observer intercepts the stylesheet error during capture, leaving the original node’s listener pending.
2. **Replacement loaded.** The coordinator schedules retries and switches hosts. `rf:success` closes a successful recovery session. The route may still be waiting.
3. **Original node settled.** The observer dispatches `load` on the original `link`. If all candidates fail, it dispatches a marked `error` so the event cannot restart recovery. The app can offer a retry action.

See the [stylesheet fix](../experience/evolution.md#css) and [ownership walkthrough](../design/architecture.md#ownership-lab) for the case where the backup returned 200 but the route still hung.

## Inspect an event log {#events}

The separate replay below uses `/assets/app.js` and **one retry per address** to keep the log short. Select **Backup works** and expand the log. Look for `attempts: 3` in `rf:success`. Now make all hosts fail, copy the JSON and find the destination of the last `rf:fallback`.

<RequestTrace locale="en" :guide-link="withBase('/en/guide/quick-start#read-the-replay')" />

The core state machine generates this trace at build time. One resource can emit many events. An initial success can emit none. Measure user actions, final outcomes and latency separately in your application. See [runtime events](./runtime-events.md) for the payloads.

## Verify a production build {#verify}

- Confirm Webpack emits a separate stylesheet for a lazy route. Check the same file on all three hosts. Verify its version and contents so a fallback HTML page cannot pass as CSS.
- Disable caching in the network panel. Block only that stylesheet on the primary host. Enable **Preserve log** and navigate once. Look for primary retries followed by a backup request. Verify that styles apply and the route mounts once.
- Block the backup as well to check the origin path. Then block all hosts and verify that the app stops waiting and offers a way forward. Clear the blocks and use a fresh browser context between runs to avoid carrying over circuit state.

Open the [retry lab](../index.md#pulse) for 32 simultaneous readers. Disable jitter to align the columns, then enable it. The x-axis includes backoff only. Dot density cannot predict live requests per second.
