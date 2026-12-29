# BriefReady

A freelancer pastes one client message. BriefReady shows what the client confirmed, what is unclear and what is missing, then gives a brief and a short list of questions to send back. The brief can be copied, saved as PDF or saved with a private link.

## Run it

Needs Node 22.24 or newer.

```
npm install
cp .env.example .env
npm run dev
```

It starts with the AI off. To use the AI, set `AI_MODE=on` and `ANTHROPIC_API_KEY` in `.env`. To save projects, set `MONGODB_URI`.

## Check it

| Command | Checks |
| --- | --- |
| `npm test` | Rules, API and draft. The tests that need a database are skipped unless `TEST_MONGODB_URI` is set |
| `npm run test:ai` | Tricky messages through the real AI. Needs the key in `.env` and costs a few cents |
| `npm run test:e2e` | The whole flow in a browser. Run `npm run build` first |
| `npm run lint`, `npm run typecheck` | Code |

GitHub Actions runs all of these except `test:ai`, plus `npm audit` and a secret scan.

On Windows, start from `C:\` with a capital C. From `c:\` the tests stop with "Cannot read properties of undefined (reading 'config')".

To run the database tests, start a throwaway MongoDB. Never use the address from `.env`:

```
docker run -d --rm --name brief-ready-test-mongo -p 127.0.0.1:27117:27017 mongo:8.0
```

Then set `TEST_MONGODB_URI=mongodb://127.0.0.1:27117` and run `npm test`.

## Read next

[doc/handoff.md](doc/handoff.md) says where the work stands, [doc/agents.md](doc/agents.md) has the coding rules, [doc/architecture.md](doc/architecture.md) explains how it works, [doc/decisions.md](doc/decisions.md) explains why, and [doc/todo.md](doc/todo.md) lists what is left.

## Use of AI

The app uses Claude Haiku 5.5 and Claude Sonnet 5.6. Claude Code helped to write the code and tests.

## Deploy on AWS Amplify

Amplify does not pass settings to server code by itself. The build must write `AI_MODE`, `ANTHROPIC_API_KEY` and `MONGODB_URI` into `.env.production` before `npm run build` ([AWS guide](https://docs.aws.amazon.com/amplify/latest/userguide/ssr-environment-variables.html)). Not tried yet.
