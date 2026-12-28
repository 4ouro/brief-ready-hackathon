# Architecture

One Next.js app: the pages, the API route and the rules live together.

```
Browser                                   Server (/api/review)              Anthropic API
mask contacts and passwords
  POST { message }  ------------------->  check origin, size, shape, limits
                                          Claude Haiku 5.5  ------------->  points with quotes
                                          run the rules on the answer
                                          weak answer? Claude Sonnet 5.6 ->  points with quotes
                                          points that passed the rules
                                          Claude Sonnet 5.6 looks for errors  one verdict for each point
  { extraction }    <-------------------  the points and verdicts, no labels
buildReview(message, extraction)
review, brief, checklist, questions

AI off or failed: buildReview(message, null) runs in the browser alone.
```

## How a point becomes Confirmed

It must pass every step. Each step can only take a point out of Confirmed, never put one in.

1. **The first AI** returns the point with the client's exact words. It cannot send a verdict: that field is not in its schema.
2. **Code** (`src/lib/rules/`) checks that the words are in the message, that no number, date, name, currency or web address was added, and that nothing around the words refuses or doubts them. Two different answers to one question confirm neither.
3. **A second AI** reads the whole message and looks for a reason to reject the point: it adds something, the client is unsure, the client changed it later, or it is not part of this project.
4. **The user** can change any label.

A point without a verdict is Unclear. So a failed, slow or strange second answer never confirms anything.

## Folders

| Path | Holds |
| --- | --- |
| `src/app/` | Pages, styles and the API routes, `api/review` and `api/projects` |
| `src/components/` | The screens, and everything else that runs only in the browser |
| `src/server/` | Settings, logging, limits, the call to Claude, and saved projects. Lint stops the browser from importing it |
| `src/lib/` | Code that both sides use |
| `src/lib/rules/` | The product's rules as pure functions |
| `src/lib/contract.ts` | The shapes that cross between browser, server and AI |
| `src/lib/draft.ts` | What the user changed, and how the brief is worked out from it |
| `tests/` | Rules, API and draft tests, and the test settings. `tests/e2e/` holds browser tests |

## Saving a project

```
api/projects/route.ts   HTTP only: checks, limits, status codes
  project-service.ts    makes the secret, hashes it, sets the 30 days
    project-repo.ts     the only file with database queries
      db.ts             the one connection and its time limits
```

A row is `{ _id: hash of the secret, draft: JSON text, expiresAt }`. The secret is given out once and never stored. MongoDB removes rows after `expiresAt`, and opening checks the date as well.

No screen uses this yet.

## One source for each fact

Stored in the browser: the masked message, the AI's points, the project type and the user's changes.
Worked out each time, never stored: labels, brief, checklist, questions, copied text.

## API

`POST /api/review` with `{ "message": string }`

| Status | Body |
| --- | --- |
| 200 | `{ requestId, extraction }` |
| 400, 403, 413, 415, 429, 502, 503, 504 | `{ requestId, error: { code, message } }` |

`/api/projects`. The secret goes in the header `x-project-secret`, never in the address.

| Call | Success | Refused |
| --- | --- | --- |
| `POST` with `{ draft }` | 201 `{ requestId, secret, expiresAt }` | 400, 413, 415 |
| `GET` | 200 `{ requestId, draft, expiresAt }` | 404 |
| `DELETE` | 204 | 404 |

Every call can also give 403 (another website), 429 (limit) and 503 (saving is off, or the database failed).

## Time limits

Amplify stops a request after 60 seconds. We give the whole review 50 seconds. Reading the message must end within 36 of them, with Haiku at most 12, so the second check always has time. The browser gives up after 55.

A database call fails after 5 seconds when no server answers, and after about 15 when the database stops answering halfway.

## Failures

| What fails | What happens |
| --- | --- |
| Haiku fails or its answer breaks the rules | Sonnet is asked once |
| Sonnet also fails, Haiku's answer was readable | Haiku's answer is used. The rules still apply, so nothing unproven is confirmed |
| Both fail | 502 or 504, and the page switches to the basic check |
| The second check fails or skips a point | The answer is 200. Those points are Unclear, and the page offers a new try |
| A setting is missing or wrong | The server stops at startup |
| Another tab changes or deletes the draft during a new try | The answer goes into the newest draft, or is thrown away when the message or points are different |
| Two tabs start two first reviews at once | The last answer wins, because there is one draft in the browser |
| Two tabs or a double click | Each review is separate and nothing is stored, so repeats are safe |
| The database is down | Only saving stops, with 503. The next call connects again by itself |
| The answer to a save gets lost | Saving again makes a second copy. The first has no known secret and goes after 30 days |
