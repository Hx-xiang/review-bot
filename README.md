# openclaw-review

Monorepo-style single repository for the review bot backend, future web UI, and shared docs.

## Layout

- `backend/` - review-bot backend service
- `webui/` - future review console UI
- `docs/` - human-facing docs
- `ai-docs/` - AI collaboration and handoff docs

## Docs

- `docs/README.md` - 文档导航
- `docs/architecture/technical-architecture.md` - 当前架构总览
- `docs/runbook.md` - 运行与排障手册

## Development

Backend:

```bash
cd backend
npm install
npm test
npm run typecheck
```
