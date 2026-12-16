---
name: handoff
description: "Write or receive a work handoff: use when work will continue in another chat, Claude, thread or person, when the user says handoff, or when a handoff is pasted in."
---

# Handoffs

## When to write one
Write a handoff whenever work will continue somewhere else: another chat, another Claude or thread, another person, another machine, or this chat after a long gap. Write it before the session runs out, not after. If the user says "handoff", produce one straight away.

## Who it is for
Write for a reader who has none of this conversation. If it only makes sense to someone who was here, it is not finished.

## Structure, in this order
1. One line saying what this is, the date, and the repo(s) and machine it concerns.
2. WHAT CHANGED: new facts since the last shared state. Numbered.
3. DECISIONS: each marked agreed, proposed, or open, with who decided or who still has to.
4. WHAT I NEED FROM YOU: lettered tasks, each one checkable.
5. NOT VERIFIED: anything assumed or inferred, said plainly.
6. RULES: the standing working rules, restated in full.
7. A last line saying how to start, such as "tell me your plan before changing anything".

## Content rules
- State facts with their source and their limits. "About 3,000, a ceiling from the highest ticket number per team" is right. A bare "3,000" is not.
- Never present a proposal as a decision. If something was sent "if there are no objections", it is proposed until someone confirms.
- Say what must not be touched, as well as what to do. Name the areas, files or systems that are off limits.
- Name the source of truth for each document or artifact (repo + path, PR, ticket id), and say which older versions must not be regenerated.
- Give the reason with each instruction, briefly, so the reader can handle a case the handoff did not foresee.
- Put real values in: exact names, paths relative to the repo root, ticket ids, PR numbers, counts. Never absolute home-folder paths, because machines differ: say "the DAEMONS repo, tools/push.py", not a path under a home folder.
- Flag anything likely to change, and ask for it to be built as a setting, not hard-coded.
- Leave out the story of how we got here. Keep only what the reader needs to act.

## When you receive one
- Read all of it before acting.
- Reply first with what you would change and in what order. Do not write code or edit documents until the user confirms.
- If the handoff conflicts with what you already have (repo state, project memory, tickets), say so and ask. Do not pick one silently.
- If something in it looks wrong, say so. A handoff can be out of date: check the repo and tickets before trusting it.

## Standing rules to restate in every handoff
- No em dashes in anything the user sends.
- Claude opens pull requests; the user reviews and merges. Deploying merged work follows the project's standing go-ahead, if it has one.
- No secrets, keys or personal data in repos, tickets, wikis or handoffs.
- Tickets are never deleted (Redmine, PRAXIS, or any tracker): close or supersede them instead.

## Adapting to a context
The structure and content rules never change. The RULES section is where a context adds its own standing rules on top of the four above. Pull those from the current Project instructions, or the repo's CLAUDE.md or README, not from memory, so the handoff restates what is current.
