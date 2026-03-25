# 文档导航

本目录只保留与当前实现直接相关的长期维护文档，默认不再保留历史实施计划。

## 推荐阅读顺序

1. `architecture/technical-architecture.md`
   当前系统总览、技术分层、模块职责和核心数据流。
2. `architecture/message-ingress.md`
   当前消息入口协议、命令识别和 `senderContext` 映射规则。
3. `architecture/module-boundaries.md`
   当前代码中的稳定模块边界和主要耦合点。
4. `architecture/review-execution-evolution.md`
   review 执行器、skill package 和 sandbox 方向的演进设计。
5. `architecture/review-engine-phase1.md`
   第一阶段落地方案：接口、表结构、worker 改造切点。
6. `architecture/review-control-plane-design.md`
   后台功能、控制面 API、配置快照和页面结构设计。
7. `architecture/review-modes-webui-design.md`
   基于现有 webUI 的 API Review / 深度 Review 页面与交互设计。
8. `runbook.md`
   本地运行、环境变量、常见故障排查。

## 目录说明

### `architecture/`

记录“当前实现事实”和长期稳定约束，应在架构、模块边界、接入协议发生变化时同步更新。

## 当前实现摘要

- 消息入口：OpenClaw 上游通过 `POST /message` 调用后端。
- 命令识别：当前以 “消息中唯一合法 GitLab MR URL” 触发 review，不再依赖 `status` 文本命令。
- 持久化：生产实现为 MySQL / OceanBase + Drizzle，不再是早期方案中的 SQLite。
- 执行模型：同一后端进程内同时承载 HTTP 路由、任务入库、30 秒轮询 worker 和通知发送。
- 演进方向：后续建议把 review 执行抽象为可插拔 engine，并引入 `review profile` 与 `skill package`。
