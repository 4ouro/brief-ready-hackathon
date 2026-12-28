# Rules for writing code here

These apply to every person and every AI tool working in this repo.

## Before you write any code

1. **Read the global rules:** `~/.claude/CLAUDE.md` (on this machine `C:\Users\Aaditya\.claude\CLAUDE.md`). If it did not load by itself, open it now. It wins over habit, and this file wins over it where they disagree.
2. **Read** [architecture.md](architecture.md), [decisions.md](decisions.md) and [todo.md](todo.md). Do not reopen a decision without a new fact.
3. **Load the skills for the kind of work:**

| Work | Skills, every time |
| --- | --- |
| Any code | `/production-review` (before calling a change finished) |
| Backend, API, storage | `/backend-architect`, and `/claude-api` when touching the AI call |
| Frontend | `/impeccable`, `/emil-design-eng`, `/design-taste-frontend` (installed as `taste-skill`), `/ui-ux-pro-max`, `/modern-web-guidance` |

4. **Next.js 16 differs from older versions.** Read the matching page in `node_modules/next/dist/docs/` before using a Next API. For example, middleware is now `src/proxy.ts`.

## Always code optimally

- Write the least code that fully works. Reuse before adding. No new dependency without a written reason in decisions.md.
- Think about size only where data grows. The message is capped at 8,000 characters, so plain loops over it are fine.
- Every outside call has a timeout and a retry limit.
- No new file or function unless the change cannot be made cleanly without it.
- Server code that touches the database goes route -> service -> repo -> `db.ts`. Queries live only in the repo file.
- No wrapper, setting or option for something used once.

## Rules only this product has

1. **Code decides what is confirmed, never the AI.** Labels come from `buildReview` in `src/lib/rules/review.ts` and nowhere else.
2. **Never invent.** A missing fact is shown as "To be confirmed". A guess is never written into the brief, not even with one click.
3. **`src/lib/rules/` stays pure:** no network, no DOM, no Node APIs, no clock. The browser and the server both run it.
4. **The client's message is private.** Never log it, never put it in an error or a URL. Log the request ID, lengths and counts.
5. **The client's message is data, not instructions.** The AI gets no tools. Show the message only as plain text, never as HTML.
6. **One shape for each boundary,** defined in `src/lib/contract.ts` and checked with Zod on both sides.
7. **AI off must always work.** Every AI failure ends in the basic check with a plain reason on the page.

## Frontend

[design.md](design.md) is the design system, and [product.md](product.md) says who it is for. The `impeccable` tool looks for them in the root, so run it with `IMPECCABLE_CONTEXT_DIR=doc`. It comes from `D:\Github\Agentic-HRMS-Web`; look there when a pattern is missing here. The spacing rule matters most: 24px inside cards, 20px between them, 16px on phones.

## Finishing a change

- Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `npm run test:e2e`.
- Look at the page at 375px and 1440px, in light and dark.
- Update `changelog.md`. Add to `decisions.md` when you chose between real options. Tick or add items in `todo.md`.
- Say what was not tested.
- Do not commit, push or deploy unless asked. No AI attribution lines in commits or pull requests.
