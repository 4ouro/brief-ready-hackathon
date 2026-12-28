# Changelog

## 2026-12-29
- Saved projects: `/api/projects` with service, repo and database layers. Off until `MONGODB_URI` is set. No screen uses it yet.
- `AGENTS.md`, `CLAUDE.md`, `DESIGN.md` and `PRODUCT.md` left the root (decision 17).
- Server code moved to `src/server/`, test settings to `tests/`, and the clickable mock to `doc/user-journey.html`.
- Project created with docs, rules engine, review API and the paste, review, brief and questions screens.
- Works with the AI off. The AI path is written and tested with a fake AI answer, not yet with a real API key.
- Claude is called through the official Anthropic API, not Amazon Bedrock (decision 10).
