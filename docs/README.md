# 文档导航

本目录只保留与当前实现直接相关的长期维护文档，默认不再保留历史实施计划。

## 推荐阅读顺序

1. `后端链路梳理/总览.md`
   当前后端所有主链路、分支和模块文档导航。
2. `后端链路梳理/01-启动与依赖装配.md`
   服务启动、依赖装配、HTTP 服务、worker 和钉钉 Stream 的初始化过程。
3. `后端链路梳理/02-消息接入与任务提交.md`
   HTTP / 钉钉 Stream 两条接入路径，以及任务去重和入库分支。
4. `后端链路梳理/03-Review执行与结果回传.md`
   worker 执行、AI review、GitLab 评论、钉钉通知的完整链路。
5. `后端链路梳理/04-数据模型与管理接口.md`
   持久化模型、规则快照、审计和管理接口。
6. `architecture/technical-architecture.md`
   当前系统总览、技术分层、模块职责和核心数据流。
7. `architecture/message-ingress.md`
   当前消息入口协议、命令识别和 `senderContext` 映射规则。
8. `architecture/module-boundaries.md`
   当前代码中的稳定模块边界和主要耦合点。
9. `architecture/review-execution-evolution.md`
   review 执行器、skill package 和 sandbox 方向的演进设计。
10. `architecture/review-engine-phase1.md`
   第一阶段落地方案：接口、表结构、worker 改造切点。
11. `architecture/review-control-plane-design.md`
   后台功能、控制面 API、配置快照和页面结构设计。
12. `architecture/review-modes-webui-design.md`
   基于现有 webUI 的 API Review / 深度 Review 页面与交互设计。
13. `runbook.md`
   本地运行、环境变量、常见故障排查。

## 目录说明

### `architecture/`

记录“当前实现事实”和长期稳定约束，应在架构、模块边界、接入协议发生变化时同步更新。

### `后端链路梳理/`

记录 `backend/` 当前真实运行链路、每条链路的分支和可以继续简化的点。适合作为新人阅读和重构前的事实基线。

## 当前实现摘要

- 消息入口：OpenClaw 上游通过 `POST /message` 调用后端。
- 同时支持钉钉 Stream 直连入口，二者会在 intake service 汇合。
- 命令识别：当前以 “消息中唯一合法 GitLab MR URL” 触发 review，不再依赖 `status` 文本命令。
- 持久化：生产实现为 MySQL / OceanBase + Drizzle，不再是早期方案中的 SQLite。
- 执行模型：同一后端进程内同时承载 HTTP 路由、任务入库、即时触发、30 秒轮询 worker 和通知发送。
- 演进方向：后续建议把 review 执行抽象为可插拔 engine，并引入 `review profile` 与 `skill package`。
