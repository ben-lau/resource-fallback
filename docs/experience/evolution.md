---
title: 版本演进
description: 追踪资源回退从地址拼接、分块加载到多版本页面共存的关键修复。
---

<script setup>
import LoaderPuzzle from '../.vitepress/theme/tide/LoaderPuzzle.vue'
</script>

# 版本演进

首页翻页只用了几秒。让这次翻页可靠，库要回答三个问题。下一个地址怎么找，谁接手失败，最后该通知谁？下面的版本按首次包含对应提交的发布标签标注。点击提交号可以读到具体改动。

<Milestones />

## v0.0.4 · 先把地址拼对 {#prefix}

把 `https://a.example.com/app/assets/b.js` 回退到 `/static/`，预期是 `/static/assets/b.js`。如果只换域名，路径里会多出 `app/`。如果只取文件名，目录信息又会丢失。

[7305e80](https://github.com/ben-lau/resource-fallback/commit/7305e80) 修复了早期的资源路径拼接。现在可在[地址预览](../guide/url-preview.md)中用相互重叠的规则验证最长前缀匹配，尤其要检查子目录和查询参数。

## v0.1.0 · 一个模块带来多份资源 {#dependencies}

异步导入的脚本能下载，并不能证明提取出的 CSS 也会加载。[dfcbc26](https://github.com/ben-lau/resource-fallback/commit/dfcbc26) 修复了异步模块中的 CSS 依赖关系。同一阶段，[b08f835](https://github.com/ben-lau/resource-fallback/commit/b08f835) 引入可选的 Hybrid Service Worker，把受管图片、字体等请求纳入恢复范围。

验收时分别阻断脚本、样式和图片。最后一种场景要先确认 Worker 已控制页面，并检查清单中的资源归属。

## v0.3.0 · 多个入口共用一套决策 {#ownership}

[观察器](https://github.com/ben-lau/resource-fallback/commit/1c085e7)、[Vite](https://github.com/ben-lau/resource-fallback/commit/0e84ec4) 和 [Webpack](https://github.com/ben-lau/resource-fallback/commit/49d9081) 逐步把恢复委托给协调器。适配层仍负责各自的完成条件，包括模块导入、分块注册与节点事件。

同一所有者和逻辑键可以共享进行中的会话。一个会话内部仍可能发起多次网络尝试。[切换资源类型看调用路径](../design/architecture.md#ownership-lab)。

## v0.3.2 · 备用样式已到，为什么还卡着 {#css}

<LoaderPuzzle />

加载器监听的是原 `link`，实际成功的却是替换节点。只更新 DOM 会让原来的等待无法结束。[077954b](https://github.com/ben-lau/resource-fallback/commit/077954b) 在恢复结束时向原节点传递最终结果。这正是[摄影集](../index.md#reel)最后两帧分开的原因。

另一个陷阱是脚本超时。等待超时后，浏览器仍可能执行迟到的脚本。[474dea0](https://github.com/ben-lau/resource-fallback/commit/474dea0) 避免在这种情况下重复执行。可在慢网测试中给脚本副作用加计数，确认初始化只执行一次。

## v0.3.2 至 v0.3.3 · 两个版本同时在线 {#clients}

发布新版时，旧标签页可能仍在请求旧资源。[8ac4db7](https://github.com/ben-lau/resource-fallback/commit/8ac4db7) 按客户端保存版本和绕过状态，[781c933](https://github.com/ben-lau/resource-fallback/commit/781c933) 用消息端口协商升级。验收时保留旧标签页，再打开新版本分别触发懒加载。参考 [SW 运维](../guide/sw-operations.md)。

## v0.4.0 · 在构建阶段发现问题 {#deployment}

[03ff976](https://github.com/ben-lau/resource-fallback/commit/03ff976) 增加自动外链运行时，[24e988b](https://github.com/ben-lau/resource-fallback/commit/24e988b) 增加构建诊断。开启 `externalRuntime` 后，检查 HTML 引用的哈希脚本是否已经发布，是否允许从该来源加载，以及配置 JSON 是否和脚本来自同一版本。

继续阅读[升级指南](../guide/migration.md)、[CSP 与 SRI](../guide/csp-sri.md)或[完整更新日志](../changelog.md)。
