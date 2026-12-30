# Decisions

Newest at the bottom. Each entry: what we chose, why, and what would change our mind.

## 1. One repo, one app (2026-12-29)
Not separate repos, and not a monorepo with packages. The rules must run in the browser (AI off) and on the server (to judge the AI's answer). Two repos would need a published package or a copy, and two deploys that must match. There is one developer and one API route.
**Change if:** a second app, such as a mobile app, needs the rules.

## 2. The API returns the AI's points, not labels
The browser and the server run the same `buildReview`. If the server sent labels too, the two could disagree.

## 3. Quotes with "no", "not" or "without"
The spec sends all of these to Excluded. That is wrong for "I do not have a logo yet", which is missing information. So the AI also says whether each point is `included`, `excluded` or `unknown`, and code combines that with the words in the quote. See `settleNegation` in `src/lib/rules/verify.ts`.

## 4. Contradictions become Unclear
If a message gives two different values for one decision ("5 pages", later "8 pages"), neither is confirmed. Both quotes are shown and the question is asked.

## 5. A point with a quote that is not in the message is dropped
It is not shown as Unclear, because that would suggest the client said it. The page says how many were left out.

## 6. A name, number or date in a point must be in its quote
Names are found by capital letters, so the AI is told to start each point in lower case. If it does not, the point falls to Unclear. That is the safe direction.

## 7. A vague word in the point itself makes the point Unclear
"A modern website" is Unclear. "A website" with the quote "modern website" is Confirmed, and "modern" is listed as Unclear on its own. We do not cut words out of the AI's sentence, because that leaves broken grammar.

## 8. Keywords never confirm anything
With the AI off, or when the AI skips a decision, code looks for words such as "deadline" or "weeks". A match shows as "May be mentioned" with the words. The user decides.

## 9. Confirmed lines keep the client's words beside them
A real quote proves the client wrote it, not that we understood it. The brief shows the quote on screen.

## 10. AI models, through the official Anthropic API
Claude Haiku 5.5 for messages up to 2,500 characters. Claude Sonnet 5.6 for longer ones, and when Haiku's answer has a false quote, an unproven detail or a contradiction.
The problem statement names Amazon Bedrock. The owner changed this to the official Anthropic API on 2026-12-29. It needs one key instead of an AWS sign-in, and the model names are the plain ones.
**What it costs us:** the problem statement promised zero data retention. By default Anthropic deletes API messages within 30 days, and keeps them longer if they break its usage policy ([source](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data)). Zero retention needs an agreement with Anthropic. Until then the page says 30 days.
**Change if:** a client needs data kept in one region or inside AWS.

## 11. Rate limits are kept in memory for now
10 reviews per 10 minutes and 60 a day for one IP address, and 500 a day overall, per server process. Without the 60, one script could use up the day for everyone. We run one process (decision 20), so the limit is exact, but a restart sets it back to zero. This is fine for testing and not enough for a public launch. The shared counter arrives with MongoDB. Listed in todo.md as a launch blocker.

## 12. Look copied from the HRMS app
The user named it as the reference. Same tokens, card frame, spacing and Lucide icons. CSS modules, no Tailwind.

## 13. Deadline is always checked
Figure 1 of the problem statement leaves Deadline out of Missing although its example has none. We treat that as a mistake in the figure.

## 14. Building before the official window
The problem statement says product code starts when the build window opens. The owner chose to start on 2026-12-29. Check the competition rules before submitting.

## 15. Service, repo and database layers for saved projects (2026-12-29)
The owner asked for these layers before the first saved project exists. Each one does a real job, listed in architecture.md. The review route keeps its shape: it stores nothing, so it has no repo.
New dependency: `mongodb`, the official driver. No Mongoose, because there is one collection and Zod already checks the shapes.

## 16. A saved project is opened with a secret, and each save is a new copy
There are no accounts, so whoever has the secret can open or delete the project. Copies are never changed after saving, so two tabs cannot overwrite each other.
**Change if:** users want to keep editing one saved project from several devices.

## 17. AI and design files live in `doc/`, not in the root
`.claude/CLAUDE.md` is one line that loads `doc/agents.md`. Next.js is told not to create `AGENTS.md` again, which also turns off its upgrade reminders. Tools that only read a root `AGENTS.md`, such as Codex, will not find the rules by themselves.

## 18. A second AI checks every point before it is Confirmed (2026-12-29)
A real quote does not prove the meaning. "We don't need a shop" holds the words "need a shop". Code catches the common cases, and a second model reads the rest.
Always Sonnet, with its own instructions, and it only sees the points that passed the rules. It can lower a point and never raise one, so an attack must fool both models and the code.
**What we measured** on 24 made-up messages with the real AI: wrongly confirmed went from 2 to 0 in each of five runs, missed points from 2 of 35 to 0 or 1. All 17 planted mistakes with real quotes were caught. A review takes about 2.7 seconds and costs about $0.001.
**What it costs us:** some clear points become a question. That is the safe direction.
Run it again with `npm run test:ai` after any change to the prompts or models.

## 19. A line removed from the brief goes back to Unclear
It used to vanish from the brief and from the questions, while the review still said Confirmed. Removing a line now sets the same label as "Mark unclear", so there is one place that holds this fact.

## 20. One Ubuntu server instead of AWS Amplify (2026-12-29)
The pages and the API run together under PM2, behind Caddy, on a server that already runs another app. It is there for the demo and can be removed after it. The owner chose this over pages on Firebase with the API on a server. That split needs two builds, access rules between two addresses, and a replacement for the script protection that changes on every visit. Firebase Hosting can only forward calls to Google's own services.
**What it costs us:** when the server is down, the whole site is down, and each release takes it offline for a moment (decision 22).
**Change if:** the site must stay up during a release, or needs more than one server. The rate limit must be shared first.

## 21. Code checks what leaves the server, not only the AI (2026-12-30)
A visitor can write orders to the AI in the message. The AI has no tools, database or key, so it can only reveal our instructions or do free writing work. It refused all ten attack messages in `tests/ai-cases.ts`, but a refusal is behaviour, not a guarantee.
So the server empties every point that is not in the message, is longer than 200 characters, or copies 8 words in a row from our instructions. The page already hid the first kind, but the raw answer still held it.
**What it does not catch:** our instructions reworded or translated into short points. They hold no secrets.
Fail2ban and the firewall do not help here. They see sign-ins and ports, not reviews.

## 22. GitHub checks every push and deploys over SSH (2026-12-30)
One workflow and one script, no other services. The key GitHub holds can only run `.github/deploy.sh`, and the script only accepts commits that are on `main`. The server builds in a second folder and swaps, because building in the live folder kept the site down for the whole build.
**What it costs us:** whoever can push to `main` can run code on the server. The variable `DEPLOY` switches deploys off.

## 23. Motion for movement, the browser for the theme (2026-12-30)
The owner asked for motion.dev. New dependency: `motion`. It moves rows between groups, the current step and the counts. We load it with `LazyMotion` in strict mode, so only `m` parts can be used.
The first screen has no `m` parts: they write a `style` attribute into the server's HTML, which our security policy blocks. The theme circle uses the browser's View Transitions, because Motion cannot animate a whole page change. Without support it switches at once.

## 24. PDF through the browser's print window, not S3
The problem statement planned a private S3 bucket. The owner chose the browser on 2026-12-30. Nothing is stored, no AWS access is needed, and every language prints. A PDF library would need its own fonts for that.
**What it costs us:** one more step, choosing "Save as PDF" in the window.

## 25. A partial answer leaves the rest open
"I will send the photos" used to settle all content. Now the text is still asked. The same goes for one named page, and for a "no" that names nothing, such as "no German version". See `stillOpen` in `src/lib/rules/decisions.ts`.

## 26. Unclear wishes stand in the brief as "To be confirmed"
In the client's own words, because the AI's words for an unclear point are not proven. A line the user removed stays out.

## 27. Long specifications give one point for each list
A real post of 6,000 characters gave one point for each bullet and ran out of time. The first AI now groups lists. The rules and the second AI check the group like any other point.

## 28. We stay on the Anthropic API
Confirmed by the owner on 2026-12-30. The problem statement still promises Amazon Bedrock and no sharing with the model maker, so that text must change before submitting.

## 29. A new message does not delete the old review (2026-12-30)
There was one draft, so "New message" meant deleting it, and "Keep it" only closed the window. Now the review goes on a list in this browser, shown on the first screen. Opening a saved link does the same with the open review. Nothing is dropped by itself when storage is full: the page says so.

## 30. "8 pages, not 5" confirms 8 (2026-12-30)
It used to confirm neither, and the owner chose to change that. Code accepts a correction only when one sentence names the new and the old value, with no doubt, choice, limit or question in it, and the old value does not come back later. The second AI must still agree. "5 pages. Actually 8 pages." has no such sentence, so it stays a contradiction that we ask about. See `correctionAt` in `src/lib/rules/verify.ts`.

## 31. The user's own words can settle an unclear point
"Mark confirmed" made no sense for "I don't have a logo yet". Now an unclear point also takes an answer, and the brief marks it as the user's. Confirming one side of a contradiction takes the confirmation away from the other.

## 32. The saved link is for the team, the PDF for the client
The link shows the client's message and the review, and anyone who has it can delete the project. The page says so. A link that shows only the brief would be a new feature.
The PDF page has no margin of its own, so browsers do not print our web address and the date on it. An optional project name heads the PDF and names the file. Drafts saved before this have an empty name.

## 33. Container queries for parts, window width for the page (2026-12-30)
The page layout still changes at window widths. The header links, count tiles and list rows follow the room they really have, measured in rem. So one rule covers a narrow phone, a narrow column on a wide screen, and large text. A header that stays would cover a third of a low screen, so it scrolls away under 500px of height.

## 34. A flat look with one drawing (2026-12-30)
The owner chose a reference video (a landing page called "Drift Desk") and asked for that simple look on every screen. We took its system: flat colours, one accent, heavy type, thin lines, square corners. We did not take its artwork or its words, because they belong to someone else. Our drawing is our own and shows the three labels. The font changed from DM Sans to Inter, still served from our own site.

## 35. One list of questions instead of a review (2026-12-31)
The owner found the screens confusing: they asked people to learn our labels before they got any help. The rules already turn what is unclear or missing into questions, so the review showed the same facts twice. Now the page shows the questions, the answers and the brief. The labels still exist in `buildReview`, which decides what is confirmed.
Points that no question covers, and points the message does not prove, stand under "Left out" beside the brief, so nothing disappears without a word.
What is clear is not listed next to the questions, because the brief already lists it. It is marked in the client's message instead. A vague word inside a clear part is not marked, because we ask about it. A line that is wrong is removed in the brief, and then it is a question again.
An answer is saved with Enter, with Save, or when the user leaves the box. The usual guesses are no longer shown. They stay in `decisions.ts` for the guessing game on the list of ideas.

## 36. The layout explains itself, instead of text (2026-12-31)
The owner found too much text and too much scrolling on the questions screen. The three numbered steps told people what the page can show: a title bar that says who gets the questions, a copy button in it, and a box named "Their answer" beside each question. A browser test keeps seven questions on one laptop screen. Longer questions and more of them still scroll, and the message stays beside them.

## 37. Missing answers stand in one box beside the brief (2026-12-31)
The brief mixed finished lines, open boxes, quotes and bins in one long list, and the owner found it crowded. Now the brief shows only what is known, and "Still to confirm" holds one box for each open question, from the same list as the questions screen, so the two counts cannot differ. A part of the brief with nothing in it says "To be confirmed". The PDF and the copied text still list every open point. The client's words behind a line are a tooltip and a description for screen readers, so touch screens do not show them. They can be seen in green in the message.
