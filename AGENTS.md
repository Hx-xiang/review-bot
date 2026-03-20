# Repository Guidelines

## 项目结构与模块组织

本仓库是一个轻量 monorepo，当前核心是评审机器人后端。

- `backend/`：Node.js + TypeScript 主服务。源码在 `backend/src`，编译产物输出到 `backend/dist`，测试位于 `backend/tests`。
- `webui/`：预留给后续评审控制台前端，除非任务明确涉及 UI，否则不要在这里扩展实现。
- `docs/`：面向人工维护者的说明文档和 runbook。
- `ai-docs/`：AI 协作、交接和设计辅助文档。
- `.env`、`logs/`、`*.db`、`coverage/` 等运行产物已被忽略，禁止提交。

## 构建、测试与开发命令

以下命令默认在 `backend/` 目录执行：

- `npm install`：安装依赖。
- `npm run dev`：使用 `tsx` 启动本地开发服务。
- `npm run build`：将 TypeScript 编译到 `dist/`。
- `npm test`：运行 Vitest 测试。
- `npm run typecheck`：执行 TypeScript 严格类型检查，不生成文件。
- `npm run pm2:start` / `npm run pm2:restart`：管理部署中的机器人进程。
- `npm run db:generate` / `npm run db:migrate`：执行 Drizzle 相关的数据库变更流程。

## 代码风格与命名约定

后端采用 TypeScript、`strict` 模式和 ES Module。请遵循 `backend/src` 中现有风格：

- 不使用分号，导入路径使用相对路径并显式带 `.js` 后缀。
- 模块保持小而专一，例如 `gitlab/client.ts`、`review/worker.ts`。
- 变量和函数使用 `camelCase`，类型使用 `PascalCase`，测试文件使用 `*.spec.ts`，可采用 `gitlab.client.spec.ts` 这类点分命名。

仓库未单独提供 Prettier 或 ESLint 配置，提交前至少运行 `npm run typecheck`，并保持与周边代码风格一致。

## 测试规范

测试框架为 Vitest。新增测试请放在 `backend/tests` 下，并使用 `*.spec.ts` 命名。测试文件应尽量对应目标模块，例如：

- `gitlab.client.spec.ts`
- `worker-runner.failure.spec.ts`

优先补充解析逻辑、GitLab 集成、任务流转、通知格式化等方面的单元测试。提交 PR 前必须运行 `npm test`。

## 提交与 Pull Request 规范

最近提交历史采用 Conventional Commits 风格，如 `feat:`、`fix:`、`docs:`、`chore:`。提交信息应使用祈使句，单次提交聚焦单一变更。

PR 至少应包含：

- 变更目的与方案的简要说明
- 对应 issue / 任务链接（如有）
- 测试证明，通常写明执行过的命令
- 涉及 `webui/` 的界面改动时附截图

## 配置与安全提示

敏感配置保存在 `backend/.env`，应从 `backend/.env.example` 复制初始化。不要提交 token、Webhook 密钥、本地数据库文件或日志文件。
