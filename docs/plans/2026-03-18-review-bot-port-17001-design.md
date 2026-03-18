# Review Bot Port 17001 Design

**Date:** 2026-03-18

## Goal

将 openclaw-review 的 review-bot 整条链路从 3000 统一迁移到 17001，彻底避开本机前端/Vite 对 3000 的占用，消除请求误打到错误服务实例的问题。

## Problem Summary

当前 review-bot 后端默认监听 3000，但本机同时存在另一个前端开发服务占用 `127.0.0.1:3000`。结果是：

- 某些调用打到 Vite，而不是 review-bot
- `/health` 返回 HTML 而不是 JSON
- `/message` 请求表现为 404、空响应或“服务没正常响应”
- 用户看到的症状像是 review-bot 异常，但根因是端口与入口冲突

## Decision

采用**一次性统一切换**方案：

- review-bot 后端默认端口从 `3000` 改为 `17001`
- 仓库内所有 review-bot 调用入口统一改为 `17001`
- 文档、示例、运行说明同步更新为 `17001`
- 不保留 3000 兼容入口，避免双端口并存继续制造歧义

## Scope

### In Scope
- backend 默认端口配置与示例配置
- 仓库内所有硬编码 `3000` 的 review-bot 入口引用
- README / runbook / 相关开发文档
- 启动后健康检查与 message 接口验证

### Out of Scope
- 新增反向代理
- 为旧端口保留重定向或兼容代理
- 修改 review 业务逻辑、任务模型或 GitLab 交互逻辑

## Approach

1. 搜索仓库内所有 `3000`、`localhost:3000`、`127.0.0.1:3000`、宿主机 `:3000` 引用
2. 仅修改与 review-bot 服务入口相关的配置/文档/调用代码
3. 将默认监听端口改为 `17001`
4. 更新调用方 URL 到 `17001`
5. 启动服务并验证：
   - `GET /health` 返回 JSON
   - `POST /message` 能返回符合预期的结构
6. 复查确保仓库中不再残留 review-bot 对 3000 的旧引用

## Risks

- 隐藏调用方未改到，仍然请求 3000
- 文档遗漏导致后续开发者继续使用旧端口
- 本地环境变量或 PM2 启动配置未同步

## Mitigations

- 全仓库搜索确认所有入口
- 修改后再次搜索残留引用
- 用真实 HTTP 请求验证 `/health` 与 `/message`
- 明确在文档中标注 17001 为默认端口

## Success Criteria

满足以下条件即视为完成：

1. review-bot 默认监听端口为 `17001`
2. 仓库内 review-bot 相关入口不再依赖 `3000`
3. 文档中默认端口已更新为 `17001`
4. `http://127.0.0.1:17001/health` 或等效入口返回正确 JSON
5. review 请求不再因打到 Vite/错误服务而失败
