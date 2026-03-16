# openclaw-review

Monorepo-style single repository for the review bot backend, future web UI, and shared docs.

## Layout

- `backend/` - review-bot backend service
- `webui/` - future review console UI
- `docs/` - human-facing docs
- `ai-docs/` - AI collaboration and handoff docs

## Development

Backend:

```bash
cd backend
npm install
npm test
npm run typecheck
```
