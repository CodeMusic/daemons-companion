// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// C-629 (the user, 2026-11-30: "in these notes in the journal [...] the two kinds of languages [...] ones like we do words
// and maybe some emoji sprinkled in but the other one is the vocabulary of just emojis [...] 3️⃣ represented idea and a
// space and another emoji [...] it can be the odd word in there if it's helpful but that allows you to submit into your
// journal or notes things that you don't really have the words for"): every journal entry and every note is written in
// one of two TONGUES --
//
//   WORDS   as we write, an emoji sprinkled in if you like
//   EMOJI   a vocabulary of emoji alone: each IDEA a short run of emoji, a space between ideas, the odd word where it
//           helps -- for what there are no words for yet
//
// Nothing here reads or translates an emoji entry: it is kept, and shown, as it was written. Every word shown is DRAFT.

export const TONGUES = ["words", "emoji"] as const;
export type Tongue = (typeof TONGUES)[number];
export const cleanTongue = (v: unknown): Tongue => (v === "emoji" ? "emoji" : "words");

// a pictograph: the property escape where the engine has it, a plain range of the emoji blocks where it does not
let PICTO: RegExp;
try { PICTO = new RegExp("[\\p{Extended_Pictographic}\\u20e3]", "u"); }
catch { PICTO = /[‼-㊙⃣]|\ud83c[\udc00-\udfff]|\ud83d[\udc00-\udfff]|\ud83e[\udc00-\udfff]/; }
/** is there an emoji in it */
export const hasEmoji = (s: string): boolean => PICTO.test(s);

/** an emoji entry's IDEAS: what lies between its spaces (a new line is a space too) */
export function ideasOf(text: string): string[] { return String(text ?? "").split(/\s+/).filter(Boolean); }

/** an emoji entry as it reads: its ideas, and how many of them are words rather than emoji */
export function emojiReading(text: string): { ideas: number; words: number } {
  const ideas = ideasOf(text);
  return { ideas: ideas.length, words: ideas.filter((i) => !hasEmoji(i)).length };
}

/** an emoji entry tidied: one space between ideas, its lines kept */
export function tidyEmoji(text: string): string {
  return String(text ?? "").replace(/\r\n?/g, "\n").split("\n").map((l) => ideasOf(l).join(" ")).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

// The few the app offers by the keyboard's side, a row each. Any emoji the phone's own keyboard has is welcome too. DRAFT.
export const EMOJI_ROWS: { name: string; emoji: string[] }[] = [
  { name: "FEELING", emoji: ["😊", "🥹", "😢", "😠", "😨", "😬", "😌", "😶", "🫠", "🤯", "😴", "🥱"] },
  { name: "BODY", emoji: ["🫀", "🧠", "🫁", "👁️", "✋", "🦶", "💪", "🤕", "🤒", "🍽️", "💤", "🚶"] },
  { name: "PEOPLE", emoji: ["👤", "👥", "👪", "🧒", "🧓", "🤝", "🫂", "💬", "🗣️", "🙈", "🐾", "👋"] },
  { name: "WORLD", emoji: ["☀️", "🌙", "⭐", "🌧️", "⛈️", "🌊", "🔥", "🌱", "🌳", "🍂", "❄️", "🌈"] },
  { name: "PLACES", emoji: ["🏠", "🏢", "🏫", "🏥", "🛤️", "🚗", "🚌", "✈️", "⛰️", "🏖️", "🌃", "🛏️"] },
  { name: "THINGS", emoji: ["💼", "📚", "💻", "📱", "🎵", "🎨", "☕", "💊", "💸", "🎁", "🔑", "✉️"] },
  { name: "TIME", emoji: ["⏰", "⏳", "🌅", "🌄", "📅", "🔁", "⏮️", "⏭️", "⌛", "🕰️", "🆕", "🔚"] },
  { name: "HOW MUCH", emoji: ["0️⃣", "1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "🔟", "➕", "➖", "♾️", "🔺", "🔻"] },
  { name: "SIGNS", emoji: ["➡️", "⬅️", "⬆️", "⬇️", "🔄", "❓", "❗", "❤️", "💔", "🔒", "🔓", "✨", "🌀", "🕳️", "🚫", "✅"] },
];
