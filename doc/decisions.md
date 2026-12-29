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
