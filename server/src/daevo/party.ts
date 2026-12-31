// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// BRAIN: none -- storage and rules: the party of daemons each TV holds
// Shared with the phone through damagotchi/carry.ts: keep it free of node: imports.
// C-860: a TV holds up to six daemons, one of them leading. A daemon is in one party or on one device, never both.
import { assignWithin, carrying } from "../damagotchi/carry.js";
import type { Store } from "../shared/store.js";

export const PARTY_MOST = 6;
/** personalities, in the order they came */
export type Party = { lead: number | null; daemons: number[] };

const KEY = "daevo.party";
function all(store: Store): Record<string, Party> {
  try { return JSON.parse(store.getSetting(KEY) ?? "{}"); } catch { return {}; }
}
function keep(store: Store, tv: string, party: Party): Party {
  store.setSetting(KEY, JSON.stringify({ ...all(store), [tv]: party }));
  return party;
}

export function partyOf(store: Store, tv: string): Party { return all(store)[tv] ?? { lead: null, daemons: [] }; }
/** the TV that has it */
export function partyHolding(store: Store, personality: number): string | null {
  return Object.entries(all(store)).find(([, p]) => p.daemons.includes(personality))?.[0] ?? null;
}

/** whether a daemon is away now. A home one stays in the stored party and is not shown: "home" is only what the save
 *  followed now says, so a read never writes. With no save to read, pass none: nothing is hidden */
type Away = (personality: number) => boolean;
const anyone: Away = () => true;
export function partyShown(party: Party, isAway = anyone): Party {
  const daemons = party.daemons.filter(isAway);
  return { lead: party.lead !== null && daemons.includes(party.lead) ? party.lead : daemons[0] ?? null, daemons };
}

/** six are counted among the daemons shown; home ones give up their places, oldest first, only as an add needs them */
export function partyAdd(store: Store, tv: string, personality: number, isAway = anyone): Party {
  return store.together(() => {
    let party = partyOf(store, tv);
    if (party.daemons.includes(personality)) return party;
    if (party.daemons.filter(isAway).length >= PARTY_MOST) throw new Error("full");
    const over = party.daemons.length + 1 - PARTY_MOST;
    if (over > 0) for (const p of party.daemons.filter((x) => !isAway(x)).slice(0, over)) party = takeFromParty(store, tv, p);
    const other = partyHolding(store, personality);
    if (other) takeFromParty(store, other, personality);
    for (const [device, p] of Object.entries(carrying(store))) if (p === personality) assignWithin(store, device, null);
    return keep(store, tv, { lead: party.lead ?? personality, daemons: [...party.daemons, personality] });
  });
}

/** partyRemove, for a caller already inside store.together; when the lead goes, the next in order leads */
export function takeFromParty(store: Store, tv: string, personality: number): Party {
  const party = partyOf(store, tv), at = party.daemons.indexOf(personality);
  if (at < 0) return party;
  const daemons = party.daemons.filter((p) => p !== personality);
  const lead = party.lead === personality ? daemons[at % daemons.length] ?? null : party.lead;
  return keep(store, tv, { lead, daemons });
}

/** the TV's whole party goes; its daemons are then in no device */
export function partyClear(store: Store, tv: string): void {
  const { [tv]: _gone, ...rest } = all(store);
  store.setSetting(KEY, JSON.stringify(rest));
}

export function partyRemove(store: Store, tv: string, personality: number): Party {
  return store.together(() => takeFromParty(store, tv, personality));
}

export function partyLead(store: Store, tv: string, personality: number, isAway = anyone): Party {
  return store.together(() => {
    const party = partyOf(store, tv);
    if (!party.daemons.includes(personality) || !isAway(personality)) throw new Error("not here");
    return keep(store, tv, { ...party, lead: personality });
  });
}
