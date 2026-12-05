// C-290: this file runs on the phone too (C-111) -- keep it free of Node-only APIs (node:*, fs).
// C-739 (the user, 2026-12-04): TALK's TRIGGER WORDS -- the first word of what was said, when it asks for something to be
// made or opened, routes the rest there instead of into the conversation:
//   paint / draw ...           THE EASEL paints the rest
//   sing about ...             IT SINGS makes a song about the rest ("sing" without "about" is talk)
//   sing along, sing your song its own song, the part it is learning, as it knows it
//   sing your song about ...   its own song's melody, with words about the rest
//   open ...                   that site or tab, by its name
//   dream ...                  REVERIE makes a drift about the rest
// Anything else -- and a trigger word with nothing after it -- is conversation. The phone runs it on what it or the hub
// heard (app/platform/commandsRun.ts); the lock screen's beta sends anything that looks like one to the app (LockTalk.swift).

export type CommandKind = "paint" | "sing" | "singOwn" | "singOwnAbout" | "open" | "dream" | "talk";
export type Command = { kind: CommandKind; rest: string; place?: string };

const tidy = (s: string) => s.replace(/^[\s,.:;!?-]+|[\s,.:;!?]+$/g, "").replace(/\s+/g, " ");

/** what was heard, read for a trigger word */
export function command(heard: string, places: { id: string; names: string[] }[]): Command {
  const said = tidy(heard ?? "");
  const talk: Command = { kind: "talk", rest: said };
  const m = /^(\w+)\b[\s,.:;!?-]*(.*)$/s.exec(said);
  if (!m) return talk;
  const first = m[1].toLowerCase(), rest = tidy(m[2]);
  const after = (re: RegExp): string | null => { const x = re.exec(rest); return x ? tidy(x[1] ?? "") : null; };
  switch (first) {
    case "paint": case "draw":
      return rest ? { kind: "paint", rest } : talk;
    case "dream": {
      const what = after(/^(?:of|about)\s+(.+)$/i) ?? rest;
      return what ? { kind: "dream", rest: what } : talk;
    }
    case "sing": {
      const own = after(/^(?:your|its)\s+(?:own\s+)?song\s+about\s+(.+)$/i);
      if (own) return { kind: "singOwnAbout", rest: own };
      if (/^(?:along|(?:your|its)\s+(?:own\s+)?song)$/i.test(rest)) return { kind: "singOwn", rest: "" };
      const about = after(/^about\s+(.+)$/i);
      return about ? { kind: "sing", rest: about } : talk;
    }
    case "open": {
      if (!rest) return talk;
      const asked = ` ${rest.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim()} `;
      // the longest name that the words start with, or hold whole ("the engine room please")
      let best: { id: string; len: number } | null = null;
      for (const p of places) for (const n of p.names) {
        const name = ` ${n.toLowerCase()} `;
        if (asked.includes(name) && (!best || n.length > best.len)) best = { id: p.id, len: n.length };
      }
      return best ? { kind: "open", rest, place: best.id } : talk;
    }
    default:
      return talk;
  }
}
