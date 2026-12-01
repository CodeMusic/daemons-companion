// THE AETHER from this device (C-673; the user, 2026-11-30): the household's own cloud -- THE HOARD (its files, asked in
// hoard.ts), and here the rest of it, as the hub answers it (server/src/aether/http.ts):
//
//   FRIENDS        C-644: an invite code made, a code entered, a friend revoked
//   FIND MY DAEMON C-642: where each of your daemons is, claimed, shown to the household or kept to yourself;
//                  C-675: PLAY A SOUND on the devices that carry it, and LOST
//
// Never kept and never through what the phone kept (apiLive, not api): who your friends are, and where your daemons are,
// are worth a moment's wait rather than an answer from hours ago. Every word a person reads is DRAFT.
import { apiLive } from "./net";

// ---- FRIENDS (C-644) ----
/** a friend, as you see them: their name, since when, whether they are of this household, and whether you made the code */
export type Friend = { id: string; name: string; since: number; household: boolean; mine: boolean };
export type FriendsNow = { friends: Friend[]; waiting: { until: number }[] };
export const friendsNow = () => apiLive<FriendsNow>("/api/aether/friends");
export const makeInvite = () => apiLive<{ code: string; until: number }>("/api/aether/friends/invite", {});
export const enterInvite = (code: string) => apiLive<{ friend: Friend }>("/api/aether/friends/enter", { code });
export const revokeFriend = (id: string) => apiLive<{ friends: Friend[] }>("/api/aether/friends/revoke", { id });

// ---- FIND MY DAEMON (C-642) ----
export type Place = { lat: number; lon: number; metres: number; at: string; by: string };
export type Carrier = { id: string; kind: string; name: string; lastSeen: string; battery: { percent: number; charging: boolean } | null;
                        lost: { since: string; message: string; home: string } | null; heardSinceLost: boolean; sounding: boolean };
export type Found = { personality: number; species: number; nickname: string; name: string; level: number;
                      mine: boolean; owner: string | null; shown: boolean; claimable: boolean; on: Carrier[]; atHub: boolean; place: Place | null; canAct: boolean };
export type FindNow = { daemons: Found[]; home: { lat: number; lon: number } | null; keeper: boolean };
export const findNow = () => apiLive<FindNow>("/api/aether/find");
export const claimDaemon = (personality: number) => apiLive<FindNow>("/api/aether/find/claim", { personality });
export const letGoDaemon = (personality: number) => apiLive<FindNow>("/api/aether/find/letgo", { personality });
export const showToHousehold = (personality: number, household: boolean) => apiLive<FindNow>("/api/aether/find/show", { personality, household });
// C-675: PLAY A SOUND on the devices that carry it (stop: taken back), and LOST (on: false, FOUND)
export const playSound = (personality: number, stop = false) => apiLive<FindNow>("/api/aether/find/sound", { personality, ...(stop ? { stop: true } : {}) });
export const markLost = (personality: number, on: boolean, message = "", home = "") => apiLive<FindNow>("/api/aether/find/lost", { personality, on, message, home });
export const setHomePlace = (lat: number | null, lon: number | null) =>
  apiLive<FindNow>("/api/aether/find/home", lat === null || lon === null ? { clear: true } : { lat, lon });
