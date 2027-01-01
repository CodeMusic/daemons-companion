# Texting RoverByte

**Text RoverByte, and it answers**: in iMessage, from a Mac that is always on. It talks, speaks out loud, sings, shows you
its picture, and lets you talk with the daemons sent over from your game. It is optional, and more work to set up than anything else
here: it runs on [Hermes Agent](https://github.com/CodeMusic/daemons-hermes/blob/main/README.md) with
BlueBubbles, beside [the hub](The-hub-and-its-AI). Everything RoverByte says is still a draft.

## What anyone let in can text

| text | and |
|---|---|
| `help` | it lists what you can text |
| `speak hello there` | it says the words, as a voice message |
| `speak {who are you}` | it answers what is in the braces, out loud |
| `sing your song`, `what do you look like` | its song; its picture |
| `which daemons` | who is here to talk with |
| `call Packet`, then `go home` | you talk with that daemon, then RoverByte again, if your level allows it |
| `@Packet: hello` | one message to that daemon |
| `stop new daemons` | no more texts when a new one arrives |

Anything else is ordinary talk. What else it will do for you depends on your level.

## Who may text it

The **Owner** adds everyone else, as **Family**, **Friend** or **Acquaintance**, and each chat has a memory of its own. A
stranger gets one bark, ever, and waits until the Owner lets them in. The Owner does that by text: `who's waiting`, then
`approve 1 as family`.

The Mac's own contacts can say it too: the word Family, Friend or Acquaintance in a card's **notes** sets that person's
level, read once a day.

In a **group**, RoverByte mostly listens, and answers when it is spoken to *(built; not yet seen in a real group)*.

## The Owner: texting someone for you

- `text Mom: dinner is at six` sends exactly those words.
- `text Mom and ask how she is` writes a line, shows it to you, and sends it only when you say **yes**.
- Or ask in any words: `Mom's here, can you send her something from you?` RoverByte writes it, shows it to you with **Send it?**, and your yes
  sends it (C-862). `Wonderful, please` is a yes too. If you don't see **Send it?**, nothing is waiting to go.
- Ask for an **email** the same way: `email Mom and wish her a happy new year`. You see the address, the subject and the words, and your yes sends
  it from RoverByte's own inbox (C-865). The address must be on their card. RoverByte can't email anyone without that yes.

A send can be slow. RoverByte then looks in Messages for whether it went, tells you it is still checking, and follows up with the
answer. It never sends a text twice by itself.

**When they answer**, RoverByte chooses whether to tell you (C-858): in its own words, with only a woof, or not at all. It really is
RoverByte's choice, and there is no setting for it. You can ask:

- `text Mom and ask how she is, and tell me what she says`, or later, `let me know if she answers`. RoverByte gives that weight, and still chooses.
- `did Mom answer?` It may be coy, but it is meant never to say that nobody answered when somebody did. It can't see a thumbs-up.

Only the answer counts: what they write within a day of your text, and for half an hour from the first of it. The rest of what somebody says
to RoverByte stays between them, and so does anything they ask it not to tell.

## The Owner: the project's daemons

For a household that works on DAEMONS itself with [EUDAIMONIA](https://github.com/CodeMusic/daemons-eudaimonia) (C-756, C-767).
Only in the Owner's own chat, and **every change is shown first and made only when you say yes**.

| to | text |
|---|---|
| talk with a lane's daemon | `let me speak with Bootrom`, then `go home` |
| ask it one thing | `ask art: how is it going?` |
| change tickets | `open a ticket for art: ...`, `note on T-12: ...`, `make T-12 urgent`, `give T-12 to art` |
| answer what waits on you | `open questions`, `question 1`, `answer 1: ...` |
| direct the work | `tell art to work on T-12 next`, `pause art`, `resume art` |
| post, or write | `post in Worlds: ...`, `d-mail art: ...` |
| approve time off and feats | `any approvals`, `grant 1`, `decline 1` |
| see how a project is | `how is the companion Quest?` |

It looks for sentences like these; very different wording is ordinary talk.

### When a daemon texts you

Turn it on in EUDAIMONIA, in SETTINGS under **TEXTS TO ME** (E-184, C-850). The daemon's name comes first in each text.

| to | do |
|---|---|
| answer that text | swipe on it and write. A question on a ticket is shown back first, and waits for **yes** |
| have a letter here | `read it` |
| write to a daemon | start with its name: `Bootrom, sounds good` |
| have quiet until morning | `quiet today`, and `texts back on` to end it |
| stop one daemon's texts | `stop texts from Bootrom`, and `start texts from Bootrom` |

A text with no name is for RoverByte. If a daemon texted you in the last 15 minutes, RoverByte asks once whether you meant that daemon.

## Setting it up

[daemons-hermes](https://github.com/CodeMusic/daemons-hermes/blob/main/README.md) has every step, and how to go
back. [docs/HERMES.md](https://github.com/CodeMusic/daemons-hermes/blob/main/docs/HERMES.md) is the design. The hub's routes are in
[Server API](Server-API#the-hermes-book-c-744-c-745).
