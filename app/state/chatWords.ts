// BRAIN: none -- CHAT's words
// C-795: what CHAT's screens say, worked out apart from them: who is in the list and what each row says, why a message was
// not answered, whose a message is for VoiceOver, and where a day's heading goes. Plain code, tested in
// server/test/chatroom.test.ts. Every word DRAFT.
import { sayable } from "../../server/src/machine/say";
import type { Turn } from "./chatTurns";

type Row = { nickname: string; level: number; out: boolean; last: { answer: string } | null };
export const HELLO = "Say hello";   // DRAFT
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** those out, then those home with something said: each as the list came, newest said first */
export const inOrder = <T extends { out: boolean }>(chats: T[]): { out: T[]; home: T[] } => ({ out: chats.filter((c) => c.out), home: chats.filter((c) => !c.out) });
export const lastLine = (c: Row): string => (c.last ? oneLine(c.last.answer) : HELLO);
/** a row, as VoiceOver hears it */
export const rowSaid = (c: Row): string => sayable(`${c.nickname}, ${c.out ? `level ${c.level}` : "home in the game"}. ${lastLine(c)}`);   // DRAFT
/** any words, as VoiceOver hears them */
export const heardAs = (words: string): string => sayable(words);
/** a message, as VoiceOver hears it */
export const saidBy = (who: string, words: string): string => sayable(`${who}: ${words}`);

/** why a message, or a conversation, could not be had; `byPhone`, where the phone was asked to answer too */
export function whyNot(no: { code?: string; message?: string; status?: number }, name: string, byPhone: boolean): string {
  switch (no.code) {                                                  // DRAFT, all of them
    case "home": return `${name} is home, in the game.`;
    case "gone": return `${name} is not in your save any more.`;
    case "old hub": return "The hub needs an update for CHAT.";
    case "alone": return "CHAT needs the hub, and this phone is hosting on its own.";
    case "refused": return no.status === 401 || no.status === 403 ? "The hub does not know this phone. Pair it again in SETTINGS." : `The hub said no: ${no.message || "it gave no reason"}`;
    case "away": return byPhone ? "The hub cannot be reached, and this phone could not answer by itself." : "The hub cannot be reached.";
    default: return /^This phone cannot/.test(no.message ?? "") ? no.message! : `${name} did not answer just now.`;
  }
}

/** why it cannot be written to: instead of the box */
export const readOnly = (name: string, gone: boolean, draft: string): string =>
  (gone ? `${name} is not in your save any more.` : `${name} is home, in the game. SEND ${name} out again to write.`) + (draft.trim() ? " What you wrote is kept." : "");   // DRAFT

/** how many messages the hub has not had: those owed to it, and those not answered in what each conversation keeps (chatRoom.ts Kept) */
export function unsent(owed: string[], kept: unknown[]): number {
  const left = kept.flatMap((k) => (k as { unsaid?: { turn: string }[] } | null)?.unsaid ?? []);
  return new Set([...owed, ...left.map((u) => u.turn)]).size;
}
/** what leaving the companion leaves */
export const leaveSaid = (unsent: number): string => (!unsent ? "Everything stays on the companion"   // DRAFT
  : `${unsent === 1 ? "1 message in CHAT has" : `${unsent} messages in CHAT have`} not reached the companion, and will be lost unless ${unsent === 1 ? "it reaches" : "they reach"} it first. Everything else stays on it`);

/** what is drawn under a message: its answer, the dots while it is thought about, or why there is none */
export const drawnAs = (t: Pick<Turn, "answer">, thinking: boolean): "answer" | "dots" | "failed" => (t.answer !== null ? "answer" : thinking ? "dots" : "failed");

/** by whom, where that is worth saying */
export const answeredBy = (by: string | undefined, device: string): string | null => (by === "this phone" ? `Answered by this ${device}` : null);   // DRAFT

/** what a song is sung about: the last thing said to it */
export const singAbout = (turns: Turn[]): string => oneLine(turns.filter((t) => t.answer !== null).at(-1)?.said ?? "").slice(0, 200) || "saying hello";   // DRAFT

/** the day's heading over each turn that begins one; null where the day has not changed */
export function dayHeads(turns: Pick<Turn, "at">[], now = new Date()): (string | null)[] {
  let was = "";
  return turns.map((t) => {
    const d = new Date(t.at), day = d.toDateString();
    if (Number.isNaN(d.getTime()) || day === was) return null;
    was = day;
    const back = Math.round((new Date(now.toDateString()).getTime() - new Date(day).getTime()) / 86400_000);
    return back === 0 ? "Today" : back === 1 ? "Yesterday"            // DRAFT
      : d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
  });
}

/** the biggest a sprite can be drawn in `most` points, each of its 64 pixels a whole number of the screen's where there is room */
export const crisp = (most: number, dots: number): number => (Math.floor((most * dots) / 64) * 64) / dots || most;
