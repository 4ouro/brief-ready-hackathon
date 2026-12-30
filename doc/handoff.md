# Handoff, 2026-12-30

> On 2026-12-31 the Review screen was replaced, see decision 35. The parts about `review-view.tsx` and `answer.tsx` below are history.

Where the work stands, for whoever continues. The reasons are in [decisions.md](decisions.md) (23 to 32), how it works is in [architecture.md](architecture.md), and what is left is in [todo.md](todo.md).

Everything below is on the branch `review-screens-and-fixes`, together with the newest `main` (server hosting, daily limits and checks on what the AI returns).

## What the owner decided

- Stay on the Anthropic API, not Amazon Bedrock.
- Make the PDF in the browser, not with S3.
- The database in `.env` is for this project, and the save feature may use it. Tests use a throwaway one.
- Building is allowed now.
- Go ahead without the global rules file and the skills named in `agents.md`. They are not on this machine.

## Done

| Part | Where |
| --- | --- |
| Review screen: counts that filter, checklist progress, open items first, usual guess beside its missing item | `review-view.tsx` |
| Motion, numbered steps, theme circle from the top right corner | `workspace.tsx`, `theme-button.tsx` |
| Several reviews in one browser: keep, reopen, delete | `kept-reviews.tsx`, `draft-store.ts` |
| Save with a private link, open, delete | `saved.tsx`, `api/projects` |
| Save as PDF through the print window | `print-sheet.tsx`, `print.module.css` |
| Haiku fits the questions to the project | `api/questions`, `rewordQuestions` in `extract.ts` |
| Shared checks for both AI routes | `src/server/ai-call.ts` |
| Calls from the browser, was `request-review.ts` | `src/components/api.ts` |
| Tests, package audit and secret scan on GitHub | `.github/workflows/ci.yml` |

Rules fixed: "8 pages, not 5" could confirm 5; two budgets were both confirmed; "I will send the photos" also settled the text; unclear wishes were missing from the brief; a newsletter signup counted as accounts; long specifications ran out of time; a reload lost the message.

Dead ends fixed: "Keep it" only closed the window; a saved link replaced the open review; two tabs lost one result; a removed vague word could not come back; clicks were lost while the theme changed.

## Last test results

| Check | Result |
| --- | --- |
| Lint, types, build | Pass |
| Browser tests | 44 of 44 |
| Rules, draft and API tests | 270 of 270 |
| Project tests | 5 pass and 7 skipped in the last run. All 12 passed earlier with a test database |
| Real AI, 24 made-up messages, one run | 0 wrongly confirmed, 0 of 35 missed |
| Real AI, planted mistakes | All 17 caught |
| Real AI, 19 real posts | All read. Nobody has compared the points with agreed answers |
| Save, open and delete in the real database | Works. The test record was deleted |

## Second round, same day

The owner asked for fuller screens and correct results, and accepted three proposals: decisions 30, 31 and 32. New file: `src/components/answer.tsx`, used by the review and the brief.

| Check after this round | Result |
| --- | --- |
| Lint, types, build | Pass |
| Browser tests | 48 of 48 |
| Rules, draft, API and project tests | All pass, project tests with a throwaway database |
| Real AI, 24 made-up messages, one run | 0 wrongly confirmed, 1 of 35 missed (it became a question) |
| Real AI, planted mistakes and 19 real posts | All caught, all read |
| Yoga message, three live runs | 8 pages confirmed, 5 not, the logo is asked |

## Not tested

- The GitHub workflow has never run. It starts with the first push.
- These changes on the live server. Its `.env` has no `MONGODB_URI`, so the save button stays hidden there.
- Browsers other than Chrome.

## Good to know

- Run commands from `C:\` with a capital C. From `c:\` Vitest stops with "Cannot read properties of undefined (reading 'config')".
- Run `npm run build` before `npm run test:e2e`. It tests the build, not the dev server.
- `stays fast on hostile text` can fail when the computer is busy. Run it alone before looking for a bug.
- No `m` parts from Motion on the first screen. They write a `style` attribute that the security policy blocks, and only the production build shows it.
- The longest real post took about 35 of the 50 seconds we allow.
- `tests/fixtures/requests.json` holds the full public text of 19 Freelancer.com posts. Number 17 was not found. Decide whether this belongs in the repo.
- `doc/BriefReady_Problem_Statement (3).pdf` is not tracked by git.

## Next

1. Review and merge the pull request. A merge into `main` goes live by itself when the GitHub variable `DEPLOY` is `on`.
2. Correct the problem statement: it still promises Bedrock, no sharing with the model maker, and S3.
3. Move the usage limits to MongoDB (decision 11).
4. Set a spending limit in the Claude Console.
5. Team: five interviews, user tests, and agreed answers for the test set.
