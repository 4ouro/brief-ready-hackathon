# To do

## Needs the owner
- [ ] Write `settleNegation` in `src/lib/rules/verify.ts` (marked `TODO(human)`)
- [x] Anthropic API key in `.env`, with `AI_MODE=on`
- [ ] Check whether the competition allows code written before the build window

## Next
- [ ] Run real reviews with a key. Check speed, cost, and that `cacheRead` in the logs is above 0
- [ ] Test set of 30 requests with marked answers, and the share of invented facts (target under 2%)
- [ ] Let Haiku reword questions to fit the project

## Before a public launch
- [ ] Shared rate limit in MongoDB (decision 11)
- [ ] Confirm which `x-forwarded-for` entry Amplify sets, see `src/server/limit.ts`
- [ ] Spend limit and alert in the Claude Console
- [ ] Ask Anthropic for zero data retention. Without it, the page must keep saying that messages can be kept for a time
- [ ] Secret scan and `npm audit` in CI

## Later, in this order
- [x] Save a project, server side
- [ ] Save button and open-by-link on the page. Put the secret after `#` in the link, and change the text that says we do not store the message
- [ ] PDF export: private S3, download links that expire in minutes
- [ ] Update the brief from the client's reply, only if everything else is done

## Not building
Accounts, payments, price estimates, links to other apps, contacting clients.
