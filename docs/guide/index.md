---
title: 使用指南
description: 用一次 CDN 故障验证资源回退，选择接入方式，核对候选地址和加载结果。
---

# 使用指南

在[首页摄影集](../index.md#reel)里关掉主 CDN，保留备用 CDN 和源站。翻页恢复后，再关掉备用 CDN。猜猜第几次请求会到达源站，然后到[翻页故障实验](./recovery-lab.md#predictions)核对。

## 接入项目 {#integrate}

- **先判断能否覆盖。** 读[简介](./introduction.md)，再按脚本、样式、图片或字体核对[覆盖范围](./coverage.md)。
- **跑通一次构建。** 按[快速开始](./quick-start.md)配置第一个备用地址。已有构建流程可以直接看 [Vite](./vite.md)、[Webpack](./webpack.md) 或[手动集成](./manual-integration.md)。
- **检查地址。** 从浏览器的 Network 面板复制一条真实资源 URL，粘贴到 [URL 前缀预览](./url-preview.md)，核对每个候选路径和实际部署目录。

## 验证回退 {#verify}

1. 按[生产部署](./deployment.md)把同一版产物发布到各个地址。在测试环境屏蔽主 CDN，重新打开页面。
2. 对照[运行时事件](./runtime-events.md)查看哪次尝试成功，再确认页面能完成原来的操作。
3. 如果备用请求返回了 200，页面仍卡在加载中，先看[加载器在等哪个事件](./recovery-lab.md#loader)，再按[故障排查](./troubleshooting.md)定位。
