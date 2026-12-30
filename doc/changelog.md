# Changelog

## 2026-12-31
- Two screens instead of three: "Ask your client" and "Your brief". Each one says what it is for and what to do next (decision 35).
- Every question has a box for its answer. The answer goes into the brief with its topic. Questions about vague words can be answered too.
- "Unclear", "Missing", "Vague words", "Mark confirmed" and "Add answer" are gone from the page.
- The client's message stands in its own box on the left.
- The questions stand in a box titled "Questions to send to your client", with the copy button in its lilac title bar.
- The list "Already clear" is gone. The clear words are marked in green in the client's message, and the lines are in the brief. "Left out" moved to the brief.
- Fixed: the side column had its own scrollbar inside the page.
- The three steps and most helper texts are gone. Each answer stands beside its question, so a laptop shows the message and seven questions without scrolling (decision 36).
- "Project type" is now "Questions for" at the top of the page. Its list grows out of the field when it opens. Its list has the look of the page.
- Fixed: an answer typed in the brief left its "To be confirmed" standing. Each one is a box now, and the answer replaces it on the page, in the PDF and in the copied text.
- The brief is two boxes: the brief as a clean page, and "Still to confirm" with a box for every missing answer. The checklist and "Left out" are folded. The client's words behind a line show when the mouse rests on it (decision 37).
- Over the limit, the page says which limit it is, that people on the same connection share it, and how long to wait.
- Fixed: "Ready to quote?" counted 8 decisions while 10 questions were open. It counts the questions now.
- Fixed: the deadline line in the brief started with a bracket.

## 2026-12-30
- New look on every screen: a sage panel in an off-white frame, heavy titles, thin lines, square corners and one lilac accent. Our own drawing on the first screen (decision 34).
- The first screen fits the window without scrolling. Kept reviews moved to a button in the header.
- Works from 320px phones to large monitors, on a phone on its side, and with text at 200%. Four columns in the review from 1800px (decision 33).
- Fixed: the screen links and the header broke into uneven rows on small phones and between 640 and 740px. "Confirmed" ran out of its tile. The page scrolled sideways with large text.
- Wider screens: three columns in the review, a brief that reads like a document, and the client's message beside the questions.
- "Add answer" on every open item, in the review and in the brief. "Copy questions" in the review.
- Fixed: "I don't have a logo yet" was missing from the brief and the questions when another question on its topic was open.
- Fixed: "8 pages, not 5" confirmed neither number (decision 30). Two sides of a contradiction could both be confirmed.
- Fixed: questions now quote the client's unclear words, such as "Maybe Hindi too".
- Fixed: the PDF showed the web address and the date. It can carry a project name now.
- The save window says who the link is for, and that a localhost link works only on this computer.
- New Review screen: counts that filter, checklist progress, open items first, and the usual guess beside its missing item.
- Motion, numbered steps, and a theme switch that grows from the corner.
- Save with a private link, open it on another device, delete it. Save the brief as PDF.
- Haiku can fit the words of the questions to the project. Code drops any wording that adds a fact.
- Several reviews in one browser: keep the open one, start a new message, open or delete old ones (decision 29).
- Fixed: a removed vague word could not come back, and removing a brief line did not say where it went.
- Fixed: "8 pages, not 5" could confirm 5. Two different budgets were both confirmed.
- Fixed: "I will send the photos" also settled who writes the text (decision 25).
- Fixed: unclear wishes were missing from the brief, and a newsletter signup counted as visitor accounts.
- Fixed: a reload while the AI worked lost the message. A long specification ran out of time.
- Tests: 19 real Freelancer.com posts, and a check in GitHub Actions with a secret scan and `npm audit`.
- GitHub checks every push to `main` and can put it live, with a way back when the new version does not start (decision 22).
- One address can start 60 AI reviews a day, besides 10 per 10 minutes. Saving is limited to 300 calls a day per address.
- The server empties AI points that are not in the message, are too long, or copy our instructions (decision 21).
- Ten attack messages are now part of `npm run test:ai`.
- Fixed: a quick second click on the theme button crashed the tab in Chrome 158. GitHub's check found it.
- Browser tests have more time on slow machines, and GitHub names a failed one on the pull request.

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
