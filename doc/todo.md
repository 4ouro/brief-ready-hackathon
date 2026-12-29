# To do

## Needs the owner
- [x] `settleNegation` in `src/lib/rules/verify.ts`
- [x] Anthropic API key in `.env`, with `AI_MODE=on`
- [x] Building is allowed now, confirmed on 2026-12-30
- [ ] Correct the problem statement: Anthropic API instead of Bedrock, up to 30 days at Anthropic, PDF made in the browser instead of S3
- [ ] At least five interviews and the user tests that the problem statement promises
- [ ] Two people write the correct answers for the test set and compare them

## Next
- [x] Run real reviews with a key: about 2.7 seconds and $0.001 each, caching works
- [x] Add real client messages to `tests/ai-cases.ts`. 19 real posts are in `tests/fixtures/requests.json`. Number 17 was not found
- [x] Very long messages: more than 80 points, or a quote over 600 characters, still rejects the whole AI answer
- [x] Two different budgets in one message are only caught by the second AI, not by code
- [x] A reload while the AI works loses the pasted message
- [ ] The longest real post takes about 35 seconds of the 50 we have. Watch this after changes to the prompts
- [ ] Some ordinary requests near a "no" or an "if" become questions. Measure how often with real messages, then loosen `verify.ts`
- [x] Let Haiku reword questions to fit the project

## Before a public launch
- [ ] Shared rate limit in MongoDB (decision 11)
- [x] Put it on a server with [deploy.md](deploy.md)
- [ ] Own domain instead of the free sslip.io name
- [ ] On the server: a request body that never finishes is only cut off by Node, after 5 minutes. Fine for the demo
- [ ] Raise the limit of 10 reviews per 10 minutes if several people will test from one Wi-Fi. They share one address
- [ ] Spend limit and alert in the Claude Console. It is the only hard stop on cost
- [ ] If the site ever gets an IPv6 address, count a whole /64 network as one visitor
- [ ] Ask Anthropic for zero data retention. Without it, the page must keep saying that messages can be kept for a time
- [x] Checks, secret scan and `npm audit` in CI
- [ ] Saving is hidden on the live site until its `.env` has `MONGODB_URI`. Use a new database user for it

## Later, in this order
- [x] Save a project, server side
- [x] Save button and open-by-link on the page. Put the secret after `#` in the link, and change the text that says we do not store the message
- [x] PDF export, in the browser (decision 24)
- [ ] Update the brief from the client's reply, only if everything else is done

## Not building
Accounts, payments, price estimates, links to other apps, contacting clients.
