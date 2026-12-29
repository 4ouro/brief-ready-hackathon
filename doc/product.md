# Product

<!-- impeccable:product-schema 1 -->

Written from the problem statement PDF and the owner's instructions of 2026-12-28 and 2026-12-29, without a separate interview.

## Platform

web

## Stack
Next.js 16 with TypeScript, CSS modules, the Anthropic API, one Ubuntu server with Caddy and PM2. MongoDB Atlas for saved projects.

## Users
A solo freelancer who has just received a client's message and must reply or quote, often on a phone. Second: small studios of 2 to 10 people. The client never uses the tool.

## Product Purpose
Paste one client message. See what the client confirmed, what is unclear and what is missing. Leave with a brief that contains only proven facts and a short list of questions to send. Success is a better reply sent in one sitting.

## Positioning
Every confirmed line carries the client's own words, and code checks those words against the message. The AI cannot confirm anything by itself.

## Capabilities and Constraints
- No accounts. A draft stays on the device. The server stores a project only when the user saves it, for 30 days, behind a private link.
- Works with the AI off.
- Terms: Confirmed, Unclear, Missing, Quiet guess, To be confirmed.
- Not a marketplace and not a chatbot.

## Evidence on Hand
20 real Freelancer.com posts were marked by hand (`tests/fixtures/requests.json` holds 19 of them, `sample-phrases.json` their vague wording). There are no testimonials, users or measured results yet. Do not invent any.

## Product Principles
1. Show what is missing instead of hiding it.
2. A wrong "Confirmed" is worse than an extra "Unclear".
3. The user has the last word, and their changes are marked as theirs.

## Accessibility & Inclusion
WCAG 2.2 AA. Labels use words as well as colour. Everything works by keyboard and screen reader.
