---
title: Design overview
description: Follow a failed stylesheet request through recovery decisions, loader events and the optional Hybrid Service Worker.
---

# Design overview

The backup CDN delivered the stylesheet. Why is the album still on the previous page? In the [original node experiment](../experience/evolution.md#css), dispatch `load` to the replacement node, then to the original. Watch which one lets the loader continue.

## Who recovers a request? {#ownership}

Switch between a script, a stylesheet and an image in [How it works](./architecture.md#ownership-lab). Follow each request to the module that handles it. Then inspect the [event log](../guide/recovery-lab.md#events) to see why one recovery session can make several network requests.

## When does a Service Worker help? {#worker}

The page loader knows which code is waiting for a script or stylesheet. The optional Hybrid Service Worker can handle requests for images, fonts and CSS background images.

Read the [Service Worker comparison](./sw-comparison.md) to see where the responsibilities split. Use the [integration guide](../guide/service-worker.md) to check whether the worker controls the page and the manifest includes the resource.
