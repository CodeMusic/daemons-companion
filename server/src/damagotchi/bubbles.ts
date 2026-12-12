// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// C-803: THE DAEMON SPEAKS. Now and then the daemon looks up and says something in a bubble of one to three symbols,
// each with its own note, so the words come framed in a chord (🪄❤️☀️: a wish for a lovely sunny day). It says what it
// needs the same way, softly and only when it is so (life.ts's never-pester rule); now and then a 📣 carries an
// announcement read in its own voice; and once in a while a speech key appears, as if it has something to say.
// MIND: which bubble, when, and its words. The voice for the words is made by the hub before the bubble is offered
// (api.ts); the sound of the symbols is the app's and the widget's, from `notes`.
import type { Season } from "../psyche/seasons.js";

export type BubbleKind = "wish" | "need" | "lonely" | "announce" | "speak" | "dream";
export type Bubble = {
  id: string;                 // the same bubble has the same id wherever it is drawn
  kind: BubbleKind;
  emoji: string[];            // one to three; an announcement's first is 📣, a speech's 💬
  notes: number[];            // MIDI, one for each symbol, the first the chord's root
  meaning: string;            // the symbols in words, for the history and for a reader (DRAFT)
  text?: string;              // announce and speak: what is said aloud
  from: string;               // ISO, when it appears
  until: string;              // and when it goes by itself
};

// Each symbol and its note, as semitones above the bubble's root. Glad things sit on the major chord's tones and its
// colours (3rd, 5th, 9th, major 7th), wistful ones on the minor's, needs on the suspended tones that ask to resolve.
// DRAFT, every meaning.
export const SYMBOLS: Record<string, { semis: number; means: string }> = {
  "❤️": { semis: 4, means: "love" }, "🪄": { semis: 11, means: "wishing you" }, "☀️": { semis: 7, means: "a sunny day" },
  "🌤️": { semis: 7, means: "a bright day" }, "🌧️": { semis: 3, means: "the rain" }, "❄️": { semis: 14, means: "the snow" },
  "🌫️": { semis: 10, means: "the fog" }, "⛈️": { semis: 1, means: "the storm" }, "☁️": { semis: 9, means: "a soft grey day" },
  "🌙": { semis: 9, means: "good night" }, "⭐": { semis: 14, means: "a star" }, "✨": { semis: 12, means: "a little magic" },
  "🌅": { semis: 2, means: "good morning" }, "☕": { semis: 5, means: "something warm" }, "🌈": { semis: 16, means: "after the rain" },
  "🍀": { semis: 9, means: "good luck" }, "🎵": { semis: 7, means: "a song" }, "🌸": { semis: 9, means: "spring" },
  "🌻": { semis: 4, means: "summer" }, "🍂": { semis: 10, means: "autumn" }, "⛄": { semis: 14, means: "winter" },
  "🎉": { semis: 16, means: "celebrate" }, "🫶": { semis: 4, means: "thank you" }, "😊": { semis: 7, means: "happy" },
  "💪": { semis: 16, means: "you can do it" }, "🌱": { semis: 2, means: "growing" }, "🕊️": { semis: 11, means: "peace" },
  "🍎": { semis: 2, means: "hungry" }, "💧": { semis: 5, means: "thirsty" }, "😴": { semis: -3, means: "sleepy" },
  "📖": { semis: 2, means: "to learn something" }, "🥺": { semis: 3, means: "missing you" }, "🫂": { semis: 8, means: "a hug" },
  "💤": { semis: -5, means: "dreaming" }, "📣": { semis: 12, means: "news" }, "💬": { semis: 7, means: "something to say" },
};
const sym = (e: string) => SYMBOLS[e] ?? { semis: 0, means: e };

export type BubbleInput = {
  personality: number;
  nickname: string;
  root?: number;               // the day's note (tunes.h dayRoot); C a fifth below middle C's octave by default
  life: { fed: { today: number; due: number }; watered: { today: number; due: number }; trained: boolean;
          tired: string; quietDays: number; companionship?: number };
  hoursQuiet?: number | null;  // since anything was done together, today
  sky?: "clear" | "cloudy" | "fog" | "rain" | "snow" | "storm" | null;
  holiday?: string | null;     // its name, a day that is not quiet
  season?: Season | null;
  songReady?: boolean;         // its song is whole and it has a form to become
  news?: News[];               // anything else worth a 📣, newest first (POST /api/daemon/bubble/news)
};

export type News = { key: string; text: string; at: string };
export const NEWS_MOST = 20;
/** news given now, said in the first slot that leaves the hub ten minutes to voice it */
export function newsWith(list: News[], text: string, now: Date): News[] {
  const t = text.replace(/\s+/g, " ").trim().slice(0, 280);
  return t ? [{ key: String(now.getTime()), text: t, at: now.toISOString() }, ...list].slice(0, NEWS_MOST) : list;
}
export function readNews(json: string | null): News[] {
  try { const v = JSON.parse(json ?? "[]"); return Array.isArray(v) ? v.filter((n) => typeof n?.text === "string" && typeof n?.at === "string") : []; } catch { return []; }
}

export const SLOT_MIN = 40;    // a bubble may come once in each forty minutes
const SHOWN_MIN = 9;           // and stays nine, unless closed
const MS = 60_000;

// a small seeded generator: the same slot of the same daemon decides the same way everywhere
function seeded(seed: string) {
  let s = 2166136261;
  for (const c of seed) s = Math.imul(s ^ c.charCodeAt(0), 16777619) >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return (s >>> 8) / 16777216; };
}
const pick = <T>(r: () => number, xs: T[]): T => xs[Math.floor(r() * xs.length) % xs.length];
const localDay = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

const SKY: Record<NonNullable<BubbleInput["sky"]>, string> = { clear: "☀️", cloudy: "☁️", fog: "🌫️", rain: "🌧️", snow: "❄️", storm: "⛈️" };
const SEASON: Record<Season, string> = { spring: "🌸", summer: "🌻", autumn: "🍂", winter: "⛄" };

// What it needs now, if anything, and food or drink only in a meal's own time (the cue's rule, life.ts MEALS): the first unmet
const MEALTIMES: [number, number][] = [[6, 10], [11, 14], [17, 21]];
function needNow(i: BubbleInput, hour: number): string[] | null {
  const l = i.life, meal = MEALTIMES.some(([a, b]) => hour >= a && hour < b);
  if (l.tired === "asleep") return null;
  if (meal && l.fed.today < l.fed.due) return ["🍎"];
  if (meal && l.watered.today < l.watered.due) return ["💧"];
  if (l.tired === "drowsy" && hour >= 20) return ["😴", "🌙"];
  if (!l.trained && hour >= 15 && hour < 20) return ["📖", "✨"];
  return null;
}
const lonelyNow = (i: BubbleInput) => i.life.quietDays > 0 || (i.hoursQuiet ?? 0) >= 8 || (i.life.companionship ?? 100) < 35;

// A wish for the hour, the sky and the season: two or three symbols, the wish first when there is room
function wishNow(i: BubbleInput, hour: number, r: () => number): string[] {
  const time = hour < 11 ? pick(r, ["🌅", "☕"]) : hour >= 20 || hour < 5 ? pick(r, ["🌙", "⭐"]) : null;
  const sky = i.sky ? SKY[i.sky] : null, season = i.season ? SEASON[i.season] : null;
  const warm = pick(r, ["❤️", "🫶", "😊", "💪", "🍀", "🕊️", "🌱"]);
  const pool = [time, sky, season].filter((x): x is string => !!x);
  const out = [pick(r, ["🪄", "✨", warm]), warm, ...(pool.length ? [pick(r, pool)] : [])];
  return [...new Set(out)].slice(0, 3);
}

// The words a speech key says: short, in its own manner, about now. DRAFT, every one.
function speechNow(i: BubbleInput, hour: number, r: () => number): string {
  const n = i.nickname || "Your daemon";
  const sky = i.sky === "rain" ? "It is raining. I like the sound of it on the den."
    : i.sky === "snow" ? "Snow! Everything outside went quiet and soft."
    : i.sky === "clear" ? "The sky is clear today. I hope you get to see it."
    : i.sky === "storm" ? "There is a storm out there. I am glad we are in here."
    : null;
  const time = hour < 11 ? "Good morning. I was waiting for you to look in."
    : hour >= 20 ? "It is getting late. Thank you for spending the day with me."
    : "I was just thinking about you. That is all.";
  const lines = [time, "Whatever today asks of you, I think you can do it.", "I learned something new about my song. Want to hear it soon?",
                 `${n} is here. ${n} is glad you are too.`, "Take a breath with me. In, and out. There.",
                 ...(sky ? [sky] : []), ...(i.season ? [`I like ${i.season}. It smells different.`] : [])];
  return pick(r, lines);
}

// The announcement for a day, if it has one: a holiday, its song ready, or news given to it
function newsNow(i: BubbleInput): { key: string; emoji: string[]; text: string } | null {
  if (i.holiday) return { key: `holiday:${i.holiday}`, emoji: ["📣", "🎉"], text: `Happy ${i.holiday}! I wanted to be the first to say it.` };   // DRAFT
  if (i.songReady) return { key: "song", emoji: ["📣", "🎵"], text: "I know my whole song now. Something is changing in me. Sing it with me when you can." };   // DRAFT
  return null;
}
// news given: in the first slot starting ten minutes or more after it was given
const newsIn = (i: BubbleInput, slotStart: Date) =>
  i.news?.find((n) => slotOf(new Date(Date.parse(n.at) + 10 * MS + (SLOT_MIN * MS - 1))).getTime() === slotStart.getTime()) ?? null;

function make(i: BubbleInput, kind: BubbleKind, emoji: string[], start: Date, text?: string): Bubble {
  const root = i.root ?? 60;
  const meaning = emoji.map((e) => sym(e).means).join(", ");
  return { id: `${i.personality >>> 0}:${start.getTime()}`, kind, emoji, notes: emoji.map((e) => root + sym(e).semis), meaning,
           ...(text ? { text } : {}), from: start.toISOString(), until: new Date(start.getTime() + SHOWN_MIN * MS).toISOString() };
}

// The bubble a slot holds, if any. A slot is SLOT_MIN minutes from midnight; the bubble comes somewhere in its first half.
export function bubbleInSlot(i: BubbleInput, slotStart: Date): Bubble | null {
  const r = seeded(`${i.personality >>> 0}:${slotStart.getTime()}`);
  const at = new Date(slotStart.getTime() + Math.floor(r() * (SLOT_MIN - SHOWN_MIN)) * MS);
  const hour = at.getHours() + at.getMinutes() / 60, roll = r();
  if (i.life.tired === "asleep") return roll < 0.18 ? make(i, "dream", ["💤", pick(r, ["🌙", "⭐", "✨", "🌈"])], at) : null;
  if (hour < 6) return null;                                         // nobody is asked anything before morning
  // a need, or missing you, is said gently: in one slot of three at most (two hours), never every time it looks up
  const turn = (Math.floor((slotStart.getHours() * 60 + slotStart.getMinutes()) / SLOT_MIN) + (i.personality >>> 0)) % 3 === 0;
  const need = needNow(i, hour);
  if (need && turn && roll < 0.75) return make(i, "need", need, at);
  if (lonelyNow(i) && turn && roll < 0.6) return make(i, "lonely", pick(r, [["🥺"], ["🥺", "🫂"], ["🫂", "❤️"]]), at);
  // an announcement: at most once a slot in four, and only in a slot the day picks for it (newsSlot)
  const given = newsIn(i, slotStart);
  if (given) return make(i, "announce", ["📣", "✨"], at, given.text);
  const news = newsNow(i);
  if (news && slotStart.getTime() === newsSlot(i, at)) return make(i, "announce", news.emoji, at, news.text);
  if (roll < 0.08) return make(i, "speak", ["💬"], at, speechNow(i, hour, r));
  return roll < 0.5 ? make(i, "wish", wishNow(i, hour, r), at) : null;
}

// The day's announcement comes in one slot, picked from the day and the daemon, between 9 and 19
function newsSlot(i: BubbleInput, d: Date): number {
  const r = seeded(`news:${i.personality >>> 0}:${localDay(d)}`);
  const midnight = new Date(d); midnight.setHours(0, 0, 0, 0);
  const first = Math.ceil((9 * 60) / SLOT_MIN), last = Math.floor((19 * 60) / SLOT_MIN);
  return midnight.getTime() + (first + Math.floor(r() * (last - first + 1))) * SLOT_MIN * MS;
}

export function slotOf(now: Date): Date {
  const m = new Date(now); m.setHours(0, 0, 0, 0);
  const k = Math.floor((now.getTime() - m.getTime()) / (SLOT_MIN * MS));
  return new Date(m.getTime() + k * SLOT_MIN * MS);
}

// The bubbles from `now` for `hours`: the one showing now first, if any, then those to come
export function bubblesAhead(i: BubbleInput, now: Date, hours = 3): Bubble[] {
  const out: Bubble[] = [], end = now.getTime() + hours * 3600_000;
  for (let s = slotOf(now); s.getTime() < end; s = new Date(s.getTime() + SLOT_MIN * MS)) {
    const b = bubbleInSlot(i, slotOf(s));   // past midnight the slots start again from it
    if (b && Date.parse(b.until) > now.getTime()) out.push(b);
  }
  return out;
}

export const showingAt = (b: Bubble, now: Date) => Date.parse(b.from) <= now.getTime() && now.getTime() < Date.parse(b.until);

// --- what it has said: kept per daemon, newest first, so the DAEMON tab can look back ---
export type Heard = Bubble & { seen: string; closed?: boolean; played?: boolean; voiced?: boolean };
export const HEARD_MOST = 120;
export function heardWith(list: Heard[], b: Bubble, now: Date, voiced = false): Heard[] {
  const had = list.find((x) => x.id === b.id);
  if (had) return voiced && !had.voiced ? list.map((x) => (x.id === b.id ? { ...x, voiced: true } : x)) : list;
  return [{ ...b, seen: now.toISOString(), ...(voiced ? { voiced } : {}) }, ...list].slice(0, HEARD_MOST);
}
export function markHeard(list: Heard[], id: string, mark: "closed" | "played"): Heard[] {
  return list.map((x) => (x.id === id ? { ...x, [mark]: true } : x));
}
export function readHeard(json: string | null): Heard[] {
  try { const v = JSON.parse(json ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
