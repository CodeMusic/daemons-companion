// THE AETHER from this device (C-673; the user, 2026-11-30): the household's own cloud -- THE HOARD (its files, asked in
// hoard.ts), and here the rest of it, as the hub answers it (server/src/aether/http.ts):
//
//   FRIENDS        C-644: an invite code made, a code entered, a friend revoked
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
