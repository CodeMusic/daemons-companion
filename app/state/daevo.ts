// C-870: what the DAEVO card on PLACES decides, apart from drawing it. Types only, so the server's tests can load it.
import type { Carried, DeviceRow } from "./types";

export type DaevoTv = { device: string; name: string; added: number };
export type Shown = { personality: number; name: string | null; species: number | null; art: string | null };
export type Sofa = { party: { lead: number | null; daemons: number[] }; most: number; shown: Shown[]; readable: boolean };
export type Person = { id: string; name: string };
export type Bring = { personality: number; name: string; from: string | null; label: string };

const SOFA = "'s sofa"; // DRAFT

/** every daemon out of the game that is not on this TV's sofa, in `away`'s order */
export function bringable(tv: string, away: Carried[], devices: DeviceRow[], tvs: DaevoTv[], sofas: Record<string, Sofa>,
                          deviceName: (d: DeviceRow) => string): Bring[] {
  const here = sofas[tv]?.party.daemons ?? [];
  return away.filter((d) => !here.includes(d.personality)).map((d) => {
    const personality = d.personality, name = d.nickname || d.name;
    const other = tvs.find((t) => t.device !== tv && sofas[t.device]?.party.daemons.includes(personality));
    if (other) {
      const from = `${other.name}${SOFA}`;
      return { personality, name, from, label: `${name}, on ${from}` }; // DRAFT
    }
    const host = devices.find((x) => x.daemon?.personality === personality);
    if (!host) return { personality, name, from: null, label: name };
    const from = deviceName(host);
    return { personality, name, from, label: `${name}, in ${from}` }; // DRAFT
  });
}

/** what the card says after a move that took a daemon from somewhere; null when it came from nowhere */
export function movedLine(name: string, from: string | null): string | null {
  if (from === null) return null;
  return from.endsWith(SOFA)
    ? `${name} left ${from} for this one.` // DRAFT
    : `${name} left ${from} for the sofa.`; // DRAFT
}

const REFUSALS: Record<string, string> = {
  "full": "The sofa holds six. Call one back first.", // DRAFT
  "home": "That daemon is in the game. SEND it from the party, then SYNC.", // DRAFT
  "taken": "Someone in the house already has that name.", // DRAFT
  "name": "A name needs a letter or a figure.", // DRAFT
  "not here": "That is not here any more. Refresh, and look again.", // DRAFT
  "tv": "That TV is not paired with this hub any more.", // DRAFT
  "unknown member": "That person is not in the household any more. Refresh, and look again.", // DRAFT
};

/** the sentence for one of the hub's bare refusals; any other text comes back as it was. The hub says "full" of a sofa
 *  and of the household alike, so a change to the people says that it is one */
export function refusalWords(error: string, of: "sofa" | "people" = "sofa"): string {
  if (of === "people" && error === "full") return DAEVO_WORDS.householdFull;
  return Object.hasOwn(REFUSALS, error) ? REFUSALS[error] : error;
}

export type PeopleChange = { op: "add"; name: string } | { op: "rename"; id: string; name: string } | { op: "remove"; id: string } | { op: "me"; id: string | null };
/** whether a change whose answer was a failure is there all the same, the people read again. A name that was already
 *  someone's in `before` is not an add that landed */
export function peopleChanged(b: PeopleChange, before: Person[], now: { members: Person[]; me: string | null }): boolean {
  const kept = (name: string) => name.normalize("NFC").replace(/\s+/g, " ").trim();   // as the hub keeps it
  switch (b.op) {
    case "add": return now.members.some((p) => p.name === kept(b.name) && !before.some((x) => x.id === p.id));
    case "rename": return now.members.some((p) => p.id === b.id && p.name === kept(b.name));
    case "remove": return !now.members.some((p) => p.id === b.id);
    case "me": return now.me === b.id;
  }
}

/** the TV that paired since `before` was read: one not in it, or one whose `added` moved */
export function pairedSince(before: DaevoTv[], now: DaevoTv[]): DaevoTv | null {
  return now.find((t) => !before.some((b) => b.device === t.device && b.added === t.added)) ?? null;
}

export const DAEVO_WORDS = {
  head: "DAEVO", // DRAFT
  about: "The daemons you bring to a TV watch with you.", // DRAFT
  sofa: "On the sofa", // DRAFT
  leads: "leads", // DRAFT
  count: (n: number, most: number) => `${n} of ${most}`, // DRAFT
  bring: "Bring one", // DRAFT
  full: "Six is the most a sofa holds.", // DRAFT
  unread: "The hub cannot read the game just now, so nobody can be brought.", // DRAFT
  unsure: "The hub did not say where every daemon is. Refresh, and look again.", // DRAFT
  nameless: "A daemon", // DRAFT
  noneOut: "SEND a daemon from the party in the game and SYNC: it can come to the sofa.", // DRAFT
  makeLead: "Make it lead", // DRAFT
  callBack: "Call it back", // DRAFT
  watching: "Watching", // DRAFT
  forget: "Forget this TV", // DRAFT
  forgetSure: "Tap again to forget it", // DRAFT
  pair: "Pair a TV", // DRAFT
  pairHow: (address: string) => `Open DAEVO on the TV, then type ${address} and this code.`, // DRAFT
  pairElse: (address: string) => `If the TV does not find it, type ${address} instead.`, // DRAFT
  pairClosed: "The hub is not open to the home network yet. SETTINGS, PAIR A PHONE opens it.", // DRAFT
  pairMinutes: (m: number) => `The code lasts ${m} ${m === 1 ? "minute" : "minutes"}.`, // DRAFT
  pairRanOut: "That code ran out. Ask for a new one.", // DRAFT
  pairAway: "A TV is paired at home.", // DRAFT
  pairNone: "No TV is paired yet.", // DRAFT
  household: "THE HOUSEHOLD", // DRAFT
  householdFull: "The household holds twelve. Remove someone first.", // DRAFT
  addPerson: "Add a person", // DRAFT
  personHint: "Their name", // DRAFT
  rename: "Rename", // DRAFT
  save: "Save", // DRAFT
  cancel: "Cancel", // DRAFT
  remove: "Remove", // DRAFT
  removeSure: "Tap again to remove them", // DRAFT
  thisPhone: "This phone is", // DRAFT
  nobody: "Nobody", // DRAFT
  refresh: "Refresh", // DRAFT
  paired: (when: string) => `Paired ${when}`, // DRAFT
};
