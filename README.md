# review-bot

GitLab MR 评审机器人仓库。当前核心实现位于 `backend/`，`webui/` 用于后续评审控制台。

## Getting Started

```bash
cd backend
npm install
cp .env.example .env
npm test
npm run dev
```

## Docs

- `docs/README.md` - 文档导航
- `docs/architecture/technical-architecture.md` - 当前架构总览
- `docs/runbook.md` - 运行与排障手册

## Modules

- `backend/` - Node.js + TypeScript 主服务
- `webui/` - 预留中的评审控制台前端
- `docs/` - 运维与架构文档
- `ai-docs/` - AI 协作与设计辅助文档

## Development

后端常用命令：

- `npm run dev`
- `npm run build`
- `npm test`
- `npm run typecheck`

## Admin UI Build And Hosting

- `backend/dist` 只存放后端 TypeScript 编译产物。
- `webui/dist` 存放前端 Vite 构建产物。
- 后端启动后会直接读取 `webui/dist` 并托管到 `/admin`，不需要把前端产物复制到 `backend/dist`。

示例流程：

```bash
cd webui
npm run build

cd ../backend
npm run build
npm run dev
```
