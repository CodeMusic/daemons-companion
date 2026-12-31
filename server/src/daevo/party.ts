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

export function partyAdd(store: Store, tv: string, personality: number, stillAway = anyone): Party {
  return store.together(() => {
    const party = prune(store, tv, stillAway);
    if (party.daemons.includes(personality)) return party;
    if (party.daemons.length >= PARTY_MOST) throw new Error("full");
    const other = partyHolding(store, personality);
    if (other) takeFromParty(store, other, personality);
    for (const [device, p] of Object.entries(carrying(store))) if (p === personality) assignWithin(store, device, null);
    return keep(store, tv, { lead: party.lead ?? personality, daemons: [...party.daemons, personality] });
  });
}

/** whether a daemon is still away; one that came home leaves the party, in the same write as what follows */
type StillAway = (personality: number) => boolean;
const anyone: StillAway = () => true;
function prune(store: Store, tv: string, stillAway: StillAway): Party {
  let party = partyOf(store, tv);
  for (const p of party.daemons) if (!stillAway(p)) party = takeFromParty(store, tv, p);
  return party;
}
export function partyKeep(store: Store, tv: string, stillAway: StillAway): Party {
  return store.together(() => prune(store, tv, stillAway));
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

export function partyRemove(store: Store, tv: string, personality: number, stillAway = anyone): Party {
  return store.together(() => { prune(store, tv, stillAway); return takeFromParty(store, tv, personality); });
}

export function partyLead(store: Store, tv: string, personality: number, stillAway = anyone): Party {
  return store.together(() => {
    const party = prune(store, tv, stillAway);
    if (!party.daemons.includes(personality)) throw new Error("not here");
    return keep(store, tv, { ...party, lead: personality });
  });
}
