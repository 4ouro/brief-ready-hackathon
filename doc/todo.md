# To do

## Needs the owner
- [x] `settleNegation` in `src/lib/rules/verify.ts`
- [x] Anthropic API key in `.env`, with `AI_MODE=on`
- [ ] Check whether the competition allows code written before the build window

## Next
- [x] Run real reviews with a key: about 2.7 seconds and $0.001 each, caching works
- [ ] Add real client messages to `tests/ai-cases.ts`. The 24 there are made up
- [ ] Very long messages: more than 80 points, or a quote over 600 characters, still rejects the whole AI answer
- [ ] Two different budgets in one message are only caught by the second AI, not by code
- [ ] A reload while the AI works loses the pasted message
- [ ] Some ordinary requests near a "no" or an "if" become questions. Measure how often with real messages, then loosen `verify.ts`
- [ ] Let Haiku reword questions to fit the project

## Before a public launch
- [ ] Shared rate limit in MongoDB (decision 11)
- [x] Put it on a server with [deploy.md](deploy.md)
- [ ] Own domain instead of the free sslip.io name
- [ ] On the server: a request body that never finishes is only cut off by Node, after 5 minutes. Fine for the demo
- [ ] Raise the limit of 10 reviews per 10 minutes if several people will test from one Wi-Fi. They share one address
- [ ] Spend limit and alert in the Claude Console. It is the only hard stop on cost
- [ ] If the site ever gets an IPv6 address, count a whole /64 network as one visitor
- [ ] Ask Anthropic for zero data retention. Without it, the page must keep saying that messages can be kept for a time
- [x] Checks and `npm audit` in CI
- [ ] Secret scan in CI

## Later, in this order
- [x] Save a project, server side
- [ ] Save button and open-by-link on the page. Put the secret after `#` in the link, and change the text that says we do not store the message
- [ ] PDF export: private S3, download links that expire in minutes
- [ ] Update the brief from the client's reply, only if everything else is done

## Not building
Accounts, payments, price estimates, links to other apps, contacting clients.
