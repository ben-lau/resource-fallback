---
title: 设计导览
description: 从一次样式加载故障理解恢复决策、加载器事件与 Hybrid Service Worker 的分工。
---

# 设计导览

备用 CDN 已经返回了样式，为什么相册还停在上一页？打开[原节点实验](../experience/evolution.md#css)，分别把 `load` 事件发给替换节点和原节点，看看哪一次能让加载器继续。

## 一次请求由谁恢复 {#ownership}

在[工作原理](./architecture.md#ownership-lab)里切换脚本、样式和图片，跟着请求找到负责恢复的模块。再对照[事件记录](../guide/recovery-lab.md#events)，看一次恢复会话为什么可能发出多次网络请求。

## 哪些请求交给 Service Worker {#worker}

页面里的加载器知道谁在等待脚本或样式。图片、字体和 CSS 背景图的请求则可以由按需开启的 Hybrid Service Worker 接手。

先读 [Service Worker 方案对比](./sw-comparison.md)了解分工，再按[接入指南](../guide/service-worker.md)核对页面是否已受控、地址是否在资源清单里。
