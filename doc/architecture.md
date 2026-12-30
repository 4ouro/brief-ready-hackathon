# Architecture

One Next.js app: the pages, the API route and the rules live together.

```
Browser                                   Server (/api/review)              AI service
mask contacts and passwords
  POST { message }  ------------------->  check origin, size, shape, limits
                                          fast model  ------------------->  points with quotes
                                          run the rules on the answer
                                          weak answer? stronger model  -->  points with quotes
                                          points that passed the rules
                                          stronger model looks for errors     one verdict for each point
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
| `src/app/` | Pages, styles and the API routes, `api/review`, `api/questions` and `api/projects` |
| `src/components/` | The screens, and everything else that runs only in the browser |
| `src/server/` | Settings, logging, limits, the call to the AI, and saved projects. Lint stops the browser from importing it |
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

The Brief screen saves and deletes. The link is `/#open=<secret>`: browsers never send the part after `#`, and the page takes it out of the address once the project is open. The secrets of a draft's copies stay in the browser with the draft.

## Rewording the questions

`POST /api/questions` sends the message and the questions to the fast model. Code decides which questions exist. It keeps a new wording only when it is a question, is short, and adds no number, date, name or price (`addsDetail` in `src/lib/rules/verify.ts`). A wording belongs to the exact text it replaced, so a question that changes goes back to its own words.

## PDF

`print-sheet.tsx` holds a paper version of the brief that only shows when printing. "Save as PDF" opens the browser's print window. No file reaches our server.

## One source for each fact

Stored in the browser: the masked message, the AI's points, the project type, the user's changes and better words for questions. The links to saved copies are kept beside it. Reviews the user put aside are a list in the same browser, each with its own changes and links. While the AI reads, the masked message is kept for that tab, so a reload does not lose it.
Worked out each time, never stored: labels, brief, checklist, questions, copied text.

## API

`POST /api/review` with `{ "message": string }`

| Status | Body |
| --- | --- |
| 200 | `{ requestId, extraction }` |
| 400, 403, 413, 415, 429, 502, 503, 504 | `{ requestId, error: { code, message } }` |

`POST /api/questions` with `{ message, questions: [{ id, text }] }` answers 200 with `{ requestId, questions }`, holding only the questions that got better words. It refuses with the same codes as `/api/review`. Both share their checks in `src/server/ai-call.ts`.

`/api/projects`. The secret goes in the header `x-project-secret`, never in the address.

| Call | Success | Refused |
| --- | --- | --- |
| `POST` with `{ draft }` | 201 `{ requestId, secret, expiresAt }` | 400, 413, 415 |
| `GET` | 200 `{ requestId, draft, expiresAt }` | 404 |
| `DELETE` | 204 | 404 |

Every call can also give 403 (another website), 429 (limit) and 503 (saving is off, or the database failed).

## Time limits

We give the whole review 50 seconds. Reading the message must end within 36 of them, with the fast model at most 12, so the second check always has time. The browser gives up after 55.

A database call fails after 5 seconds when no server answers, and after about 15 when the database stops answering halfway.

## Failures

| What fails | What happens |
| --- | --- |
| The fast model fails or its answer breaks the rules | The stronger model is asked once |
| The stronger model also fails, the first answer was readable | The first answer is used. The rules still apply, so nothing unproven is confirmed |
| Both fail | 502 or 504, and the page switches to the basic check |
| The second check fails or skips a point | The answer is 200. Those points are Unclear, and the page offers a new try |
| A setting is missing or wrong | The server stops at startup |
| Another tab changes or deletes the draft during a new try | The answer goes into the newest draft, or is thrown away when the message or points are different |
| Two tabs start two first reviews at once | The last answer is open, and the other one is on the list of kept reviews |
| The browser has no room to keep a review | The page says so, and the review stays open |
| Two tabs or a double click | Each review is separate and nothing is stored, so repeats are safe |
| The database is down | Only saving stops, with 503. The next call connects again by itself |
| The answer to a save gets lost | Saving again makes a second copy. The first has no known secret and goes after 30 days |
