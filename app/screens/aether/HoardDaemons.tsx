// C-641 (the user, 2026-11-30, by multiple choice): THE HOARD holds daemons. A daemon PUT in the household's hoard MOVES
// there: it leaves your game at its next SYNC, as a gift given does (C-223), so there is never a copy. Anyone in the
// household TAKES it into their own game, where it arrives at their next SYNC in the first empty box. It rides THE
// EXCHANGE (server/src/commons/exchange.ts, TRADE and LEND's road, C-219), so this companion must have joined it (YOU,
// TRADE). Each step waits for the one before, and the page says which a daemon is at:
//
//   LEAVING   put in; still in your game, kept AWAY until its SYNC lets it go -- CALL IT OFF keeps it
//   IN THE HOARD   in no game at all: TAKE IT INTO MY GAME
//   ARRIVING  taken; it arrives in the taker's game at their next SYNC -- they may CALL IT OFF until then
//
// Every word DRAFT.
import { useCallback, useEffect, useState } from "react";
import { Text, XStack, YStack } from "tamagui";
import { api } from "../../platform/net";
import { Action, Art, Card, Eyebrow, Small, whenSaid } from "../../shared/ui/ui";

type Away = { personality: number; species: number; name: string; nickname: string; level: number; busy: boolean };
type Hoarded = { id: string; at: string; state: "leaving" | "held" | "arriving"; heldAt: string | null; species: number; nickname: string; level: number; edition: string;
                 personality: number; by: string; mine: boolean; taking: boolean; takenBy: string | null };
type View = { me: { id: string; name: string } | null; needsHub?: boolean; game: string | null; edition: string; away: Away[]; hoard?: Hoarded[] | null; pending: number; waiting: number };

const STATE: Record<Hoarded["state"], string> = { leaving: "LEAVING", held: "IN THE HOARD", arriving: "ARRIVING" };
function stateSaid(h: Hoarded): string {
  if (h.state === "leaving") return h.mine ? "It leaves your game at your next SYNC. Until then you can call it off." : `It leaves ${h.by}'s game at their next SYNC.`;
  if (h.state === "held") return `In the household's hoard since ${h.heldAt ? whenSaid(h.heldAt) : "its SYNC"}, put in by ${h.mine ? "you" : h.by}. In no game: anyone in the household can take it.`;
  return h.taking ? "It arrives in your game at your next SYNC, in the first empty box. Until then you can call it off." : `${h.takenBy ?? "Someone"} is taking it into their game.`;
}

function Row({ species, title, sub, children }: { species: number; title: string; sub: string; children?: React.ReactNode }) {
  return (
    <XStack gap={10} alignItems="center" paddingVertical={8} borderTopWidth={1} borderColor="$color5" flexWrap="wrap">
      <YStack width={48} height={48} borderRadius={8} backgroundColor="$color3" alignItems="center" justifyContent="center">
        <Art path={`/art/species/${species}.png`} size={40} />
      </YStack>
      <YStack flex={1} minWidth={150}>
        <Text fontSize={15} fontWeight="600" color="$color12" numberOfLines={1}>{title}</Text>
        <Small color="$color10">{sub}</Small>
      </YStack>
      {children}
    </XStack>
  );
}

export function HoardDaemons({ ink }: { ink: string }) {
  const [v, setV] = useState<View | null>(null), [said, setSaid] = useState(""), [busy, setBusy] = useState("");
  const [sure, setSure] = useState<number | null>(null);
  const [sureDel, setSureDel] = useState<string | null>(null);   // C-679
  const load = useCallback(() => { api<View>("/api/trade").then((x) => { setV(x); setSaid(""); }).catch((e) => setSaid((e as Error).message)); }, []);
  useEffect(load, [load]);
  const act = async (key: string, path: string, body: unknown, done: string) => {
    if (busy) return;
    setBusy(key); setSaid("");
    try { await api(path, body); setSaid(done); load(); } catch (e) { setSaid((e as Error).message); } finally { setBusy(""); }
  };
  const put = (d: Away) => {
    if (sure !== d.personality) { setSure(d.personality); setTimeout(() => setSure((x) => (x === d.personality ? null : x)), 6000); return; }
    setSure(null);
    act(`put${d.personality}`, "/api/trade/hoard/put", { personality: d.personality }, `${d.nickname} leaves your game at your next SYNC, and is in the household's hoard after it.`);
  };
  // C-679: one you put in, deleted from the household's hoard -- kept thirty days in RECENTLY DELETED
  const del = (h: Hoarded) => {
    if (sureDel !== h.id) { setSureDel(h.id); setTimeout(() => setSureDel((x) => (x === h.id ? null : x)), 6000); return; }
    setSureDel(null);
    act(`d${h.id}`, "/api/trade/hoard/delete", { id: h.id }, `${h.nickname} is in RECENTLY DELETED for thirty days, where you can bring it back.`);
  };
  if (!v) return <Card><Eyebrow>DAEMONS</Eyebrow><Small color="$color8">{said || "…"}</Small></Card>;
  if (!v.me || v.hoard == null) return (
    <Card>
      <Eyebrow>DAEMONS</Eyebrow>
      <Small>A daemon put in the household's hoard travels by THE EXCHANGE, as a trade does. Join it first: YOU, TRADE.</Small>
      {said ? <Small color="$color8">{said}</Small> : null}
    </Card>
  );
  const hoard = v.hoard, held = hoard.filter((h) => h.state === "held"), moving = hoard.filter((h) => h.state !== "held");
  const putIn = new Set(hoard.filter((h) => h.mine && h.state === "leaving").map((h) => h.personality));
  const free = v.away.filter((d) => !d.busy && !putIn.has(d.personality >>> 0));
  return (
    <YStack gap={14}>
      <Card borderLeftWidth={6} borderLeftColor={ink}>
        <Eyebrow>{"THE HOUSEHOLD'S DAEMONS · DRAFT"}</Eyebrow>
        <Small>A daemon put here leaves your game: it is never copied. Anyone in the household can take it into their own game. Each move happens at a SYNC.</Small>
        {held.length ? held.map((h) => (
          <Row key={h.id} species={h.species} title={`${h.nickname} · LV ${h.level}`} sub={`${STATE[h.state]} · ${h.edition} · ${stateSaid(h)}`}>
            <Action label={busy === h.id ? "TAKING…" : "TAKE IT INTO MY GAME"} ink={ink}
                    onPress={() => act(h.id, "/api/trade/hoard/take", { id: h.id }, `${h.nickname} arrives in your game at your next SYNC.`)} />
            {h.mine ? <Action label={busy === `d${h.id}` ? "…" : sureDel === h.id ? "TAP AGAIN TO DELETE" : "DELETE"} ink={ink} onPress={() => del(h)} /> : null}
          </Row>
        )) : <Small color="$color10">No daemon is in the household's hoard now.</Small>}
      </Card>
      {moving.length ? (
        <Card>
          <Eyebrow>ON THEIR WAY</Eyebrow>
          {moving.map((h) => (
            <Row key={h.id} species={h.species} title={`${h.nickname} · LV ${h.level}`} sub={`${STATE[h.state]} · ${stateSaid(h)}`}>
              {(h.state === "leaving" && h.mine) || (h.state === "arriving" && h.taking)
                ? <Action label={busy === h.id ? "…" : "CALL IT OFF"} ink={ink} onPress={() => act(h.id, "/api/trade/hoard/calloff", { id: h.id }, "Called off.")} /> : null}
            </Row>
          ))}
        </Card>
      ) : null}
      <Card>
        <Eyebrow>PUT ONE OF YOURS IN</Eyebrow>
        <Small color="$color10">{`Only a daemon AWAY from ${v.game ?? "your game"} can go: SEND it from the game first. It is the household's then, not yours.`}</Small>
        {free.length ? free.map((d) => (
          <Row key={d.personality} species={d.species} title={`${d.nickname} · LV ${d.level}`} sub={d.name}>
            <Action label={busy === `put${d.personality}` ? "PUTTING IN…" : sure === d.personality ? "TAP AGAIN: IT LEAVES YOUR GAME" : "PUT IT IN THE HOARD"} ink={ink} onPress={() => put(d)} />
          </Row>
        )) : <Small>No daemon of yours is away and free to go.</Small>}
        {v.pending || v.waiting ? <Small color="$color10">Something waits for your next SYNC.</Small> : null}
      </Card>
      {said ? <Small color="$color12">{said}</Small> : null}
    </YStack>
  );
}
