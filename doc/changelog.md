# Changelog

## 2026-12-30
- GitHub checks every push to `main` and can put it live, with a way back when the new version does not start (decision 22).
- One address can start 60 AI reviews a day, besides 10 per 10 minutes. Saving is limited to 300 calls a day per address.
- The server empties AI points that are not in the message, are too long, or copy our instructions (decision 21).
- Ten attack messages are now part of `npm run test:ai`.

## 2026-12-29
- Hosting changed from AWS Amplify to one Ubuntu server that already runs another app (decision 20). Live on 2026-12-30, tested from outside on desktop and phone sizes. Steps are in `doc/deploy.md`.
- A second AI checks every point before it is Confirmed (decision 18). Points it did not check are Unclear.
- Code reads the words around a quote: "don't need", "Not needed:", "if budget allows", "Shop? No thanks".
- Card numbers, passwords and hidden characters are removed before anything is sent.
- Fixed: a long number followed by a letter froze the page and the server. One very large save froze the server for 30 seconds.
- Fixed: a new AI try could bring back a draft deleted in another tab, or wipe answers added there.
- Fixed: wrong settings now stop the server at startup. A reload during a review no longer saves a false connection error.
- Fixed: a removed brief line was never asked about, "Use an example" replaced typed text, long links widened the page, and keyboard users lost their place.
- Saved projects: `/api/projects` with service, repo and database layers. Off until `MONGODB_URI` is set. No screen uses it yet.
- `AGENTS.md`, `CLAUDE.md`, `DESIGN.md` and `PRODUCT.md` left the root (decision 17).
- Server code moved to `src/server/`, test settings to `tests/`, and the clickable mock to `doc/user-journey.html`.
- Project created with docs, rules engine, review API and the paste, review, brief and questions screens.
- Works with the AI off. The AI path is written and tested with a fake AI answer, not yet with a real API key.
- Claude is called through the official Anthropic API, not Amazon Bedrock (decision 10).
