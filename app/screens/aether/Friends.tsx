// C-644 (the user, 2026-11-30, by multiple choice): THE AETHER's FRIENDS -- by invite code. You MAKE A CODE and give it
// to someone; they ENTER it once, and you are friends until either of you REVOKES it. A file in your own hoard can then
// be shared with them by name (its page, WHO IT IS SHARED WITH). A friend from outside the household
// reaches it on THE AETHER's site, by a passkey (C-613). Every word DRAFT.
import { useCallback, useEffect, useState } from "react";
import { Text, XStack, YStack } from "../../shared/pad/controls";
import { enterInvite, friendsNow, makeInvite, revokeFriend, type Friend, type FriendsNow } from "../../platform/aether";
import { notYet } from "../../platform/hoard";
import { Action, Card, Entry, Eyebrow, Small, whenSaid } from "../../shared/ui/ui";

const OLDER = "This hub has no FRIENDS yet. Update it (the hub's deploy), then come back.";
const day = (ms: number) => whenSaid(new Date(ms).toISOString());
const SEEN: { now: FriendsNow | null } = { now: null };
/** the code as it is easiest to read aloud: two groups of four */
const spaced = (c: string) => `${c.slice(0, 4)} ${c.slice(4)}`;

function FriendRow({ f, ink, onRevoked }: { f: Friend; ink: string; onRevoked: (l: Friend[]) => void }) {
  const [sure, setSure] = useState(false);
  const revoke = async () => {
    if (!sure) { setSure(true); setTimeout(() => setSure(false), 6000); return; }
    onRevoked((await revokeFriend(f.id)).friends);
  };
  return (
    <XStack gap={10} alignItems="center" paddingVertical={8} borderTopWidth={1} borderColor="$color5" flexWrap="wrap">
      <YStack width={34} height={34} borderRadius={17} backgroundColor="$color3" alignItems="center" justifyContent="center">
        <Text fontFamily="$mono" fontSize={14} fontWeight="700" color="$color11">{(f.name.trim()[0] ?? "?").toUpperCase()}</Text>
      </YStack>
      <YStack flex={1} minWidth={140}>
        <Text fontSize={15} fontWeight="600" color="$color12" numberOfLines={1}>{f.name}</Text>
        <Small color="$color10">{`${f.mine ? "entered your code" : "you entered their code"}, ${day(f.since)}${f.household ? "" : " · from outside the household"}`}</Small>
      </YStack>
      <Action label={sure ? "TAP AGAIN TO REVOKE" : "REVOKE"} ink={ink} onPress={revoke} />
    </XStack>
  );
}

export function FriendsPage({ ink }: { ink: string }) {
  const [now, setNow] = useState<FriendsNow | null>(SEEN.now), [said, setSaid] = useState("");
  const [code, setCode] = useState<{ code: string; until: number } | null>(null);
  const [typed, setTyped] = useState(""), [entered, setEntered] = useState(""), [busy, setBusy] = useState("");
  const load = useCallback(() => {
    friendsNow().then((n) => { SEEN.now = n; setNow(n); setSaid(""); }).catch((e) => setSaid(notYet(e) ? OLDER : (e as Error).message));
  }, []);
  useEffect(load, [load]);
  const make = async () => {
    if (busy) return;
    setBusy("make"); setSaid("");
    try { setCode(await makeInvite()); load(); } catch (e) { setSaid((e as Error).message); } finally { setBusy(""); }
  };
  const enter = async () => {
    if (busy || !typed.trim()) return;
    setBusy("enter"); setSaid(""); setEntered("");
    try { const r = await enterInvite(typed); setEntered(`You and ${r.friend.name} are friends now.`); setTyped(""); load(); }
    catch (e) { setSaid((e as Error).message); } finally { setBusy(""); }
  };
  const friends = now?.friends ?? [];
  return (
    <YStack gap={14}>
      <Card borderLeftWidth={6} borderLeftColor="$color9">
        <Eyebrow>MAKE A CODE</Eyebrow>
        <Small>Give it to someone you want to share with. They enter it once, and you are friends until either of you revokes it.</Small>
        {code ? (
          <YStack gap={4} paddingVertical={6}>
            <Text fontFamily="$mono" fontSize={30} letterSpacing={6} fontWeight="700" color="$color12" selectable>{spaced(code.code)}</Text>
            <Small color="$color10">{`Shown this once. It works for one person, until ${day(code.until)}.`}</Small>
          </YStack>
        ) : null}
        <Action label={busy === "make" ? "MAKING…" : code ? "MAKE ANOTHER" : "MAKE AN INVITE CODE"} ink={ink} onPress={make} />
        {now?.waiting.length ? <Small color="$color10">{now.waiting.length === 1 ? "One code of yours is waiting to be entered." : `${now.waiting.length} codes of yours are waiting to be entered.`}</Small> : null}
      </Card>
      <Card>
        <Eyebrow>ENTER A FRIEND'S CODE</Eyebrow>
        <XStack gap={8} alignItems="center" flexWrap="wrap">
          <Entry value={typed} onChange={(v) => setTyped(v.toUpperCase())} onSubmit={enter} placeholder="ABCD EFGH" limit={11} />
          <Action label={busy === "enter" ? "ENTERING…" : "ENTER IT"} ink={ink} onPress={enter} />
        </XStack>
        {entered ? <Small color="$color12">{entered}</Small> : null}
      </Card>
      <Card>
        <Eyebrow>{friends.length ? `YOUR FRIENDS · ${friends.length}` : "YOUR FRIENDS"}</Eyebrow>
        {!now ? <Small color="$color8">{said || "…"}</Small>
          : friends.length ? friends.map((f) => <FriendRow key={f.id} f={f} ink={ink} onRevoked={(l) => setNow({ ...now, friends: l })} />)
          : <Small>No friends yet. Make a code above, or enter one a friend gave you.</Small>}
        <Small color="$color10">Share a file of your own with a friend from its page in THE HOARD: WHO IT IS SHARED WITH, then FRIENDS. Revoking a friend closes everything shared with them by name. Never your daemons' places: FIND MY DAEMON is never shown to friends.</Small>
        {now && said ? <Small color="$color8">{said}</Small> : null}
      </Card>
      <Small color="$color8">{"A friend outside the household opens what you share on THE AETHER's site, signed in with a passkey made from your code. DRAFT"}</Small>
    </YStack>
  );
}
