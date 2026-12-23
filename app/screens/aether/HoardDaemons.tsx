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
// C-676: LEFT AT A PLACE -- one you put in is left where you are (or at a place you type), for the household or your
// friends too. It is found by being there: LOOK AROUND says what is left within fifty metres, and TAKE IT HERE takes it
// (a move, as any take). Until then only you see where it is, and CALL IT BACK brings it into the household's hoard.
//
// Every word DRAFT.
import { useCallback, useEffect, useState } from "react";
import { canTellPosition, positionNow, positionSaid, type Position } from "../../platform/position";
import { Text, XStack, YStack } from "../../shared/pad/controls";
import { api } from "../../platform/net";
import { Action, Art, Card, Choice, Entry, Eyebrow, Small, whenSaid } from "../../shared/ui/ui";

type Away = { personality: number; species: number; name: string; nickname: string; level: number; busy: boolean };
type Left = { lat: number; lon: number; for: "household" | "friends"; at: string };
type Hoarded = { id: string; at: string; state: "leaving" | "held" | "arriving"; heldAt: string | null; species: number; nickname: string; level: number; edition: string;
                 personality: number; by: string; mine: boolean; taking: boolean; takenBy: string | null; left?: Left | null };
type Near = { id: string; species: number; nickname: string; level: number; edition: string; by: string; for: "household" | "friends"; leftAt: string; metres: number };

// C-676: where you are -- the device's own, when it can say; else typed in
function useWhere() {
  const [typed, setTyped] = useState(""), [said, setSaid] = useState("");
  const where = async (): Promise<Position | null> => {
    if (canTellPosition()) { const p = await positionNow(); if (p) return p; }
    const t = positionSaid(typed);
    if (!t) setSaid(canTellPosition() ? "This device would not say where it is. Type where you are: latitude, longitude." : "This build cannot tell where the phone is yet. Type where you are: latitude, longitude.");
    return t;
  };
  const field = canTellPosition() ? null : <Entry value={typed} onChange={setTyped} onSubmit={() => {}} placeholder="43.6532, -79.3832" limit={40} />;
  return { where, field, said, setSaid };
}
function NearYou({ ink, onTaken }: { ink: string; onTaken: (what: string) => void }) {
  const [near, setNear] = useState<Near[] | null>(null), [busy, setBusy] = useState("");
  const w = useWhere();
  const look = async () => {
    if (busy) return;
    setBusy("look"); w.setSaid("");
    try { const p = await w.where(); if (p) setNear((await api<{ near: Near[] }>("/api/trade/hoard/near", { lat: p.lat, lon: p.lon })).near); }
    catch (e) { w.setSaid((e as Error).message); } finally { setBusy(""); }
  };
  const take = async (d: Near) => {
    if (busy) return;
    setBusy(d.id); w.setSaid("");
    try {
      const p = await w.where();
      if (!p) return;
      await api("/api/trade/hoard/take", { id: d.id, lat: p.lat, lon: p.lon });
      setNear((l) => (l ?? []).filter((x) => x.id !== d.id)); onTaken(`${d.nickname} arrives in your game at your next SYNC.`);
    } catch (e) { w.setSaid((e as Error).message); } finally { setBusy(""); }
  };
  return (
    <Card>
      <Eyebrow>NEAR YOU</Eyebrow>
      <Small color="$color10">Daemons left at a place are found by being there: within fifty metres of where they were left.</Small>
      {w.field}
      <Action label={busy === "look" ? "LOOKING…" : "LOOK AROUND"} ink={ink} onPress={look} />
      {near ? (near.length ? near.map((d) => (
        <Row key={d.id} species={d.species} title={`${d.nickname} · LV ${d.level}`} sub={`left by ${d.by} ${whenSaid(d.leftAt)}, ${d.metres} m away${d.for === "friends" ? " · for friends too" : ""}`}>
          <Action label={busy === d.id ? "TAKING…" : "TAKE IT HERE"} ink={ink} onPress={() => take(d)} />
        </Row>
      )) : <Small>Nothing is left here.</Small>) : null}
      {w.said ? <Small color="$color8">{w.said}</Small> : null}
    </Card>
  );
}
function LeaveIt({ h, ink, onDone }: { h: Hoarded; ink: string; onDone: (said: string) => void }) {
  const [open, setOpen] = useState(false), [whom, setWhom] = useState<"household" | "friends">("household"), [busy, setBusy] = useState(false);
  const w = useWhere();
  if (!open) return <Action label="LEAVE IT AT A PLACE" ink={ink} onPress={() => setOpen(true)} />;
  const leave = async () => {
    if (busy) return;
    setBusy(true); w.setSaid("");
    try {
      const p = await w.where();
      if (!p) return;
      await api("/api/trade/hoard/leave", { id: h.id, lat: p.lat, lon: p.lon, for: whom });
      setOpen(false); onDone(`${h.nickname} is left there. Only you know where; whoever comes within fifty metres can find it.`);
    } catch (e) { w.setSaid((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <YStack gap={6} width="100%">
      <Choice value={whom} ink={ink} onPick={setWhom} options={[["household", "FOR THE HOUSEHOLD"], ["friends", "FOR FRIENDS TOO"]]} />
      {w.field}
      <XStack gap={8} flexWrap="wrap">
        <Action label={busy ? "LEAVING…" : canTellPosition() ? "LEAVE IT WHERE I AM" : "LEAVE IT THERE"} ink={ink} onPress={leave} />
        <Action label="NOT NOW" ink={ink} onPress={() => setOpen(false)} />
      </XStack>
      {w.said ? <Small color="$color8">{w.said}</Small> : null}
    </YStack>
  );
}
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
  const hoard = v.hoard, held = hoard.filter((h) => h.state === "held" && !h.left), moving = hoard.filter((h) => h.state !== "held");
  const leftThere = hoard.filter((h) => h.state === "held" && h.left);   // C-676: yours, left at a place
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
            {h.mine ? <LeaveIt h={h} ink={ink} onDone={(x) => { setSaid(x); load(); }} /> : null}
          </Row>
        )) : <Small color="$color10">No daemon is in the household's hoard now.</Small>}
      </Card>
      {leftThere.length ? (
        <Card>
          <Eyebrow>LEFT AT A PLACE</Eyebrow>
          {leftThere.map((h) => (
            <Row key={h.id} species={h.species} title={`${h.nickname} · LV ${h.level}`}
                 sub={`left ${whenSaid(h.left!.at)} at ${h.left!.lat.toFixed(5)}, ${h.left!.lon.toFixed(5)}, for ${h.left!.for === "friends" ? "the household and your friends" : "the household"}. Only you see where.`}>
              <Action label={busy === `b${h.id}` ? "…" : "CALL IT BACK"} ink={ink} onPress={() => act(`b${h.id}`, "/api/trade/hoard/callback", { id: h.id }, `${h.nickname} is back in the household's hoard.`)} />
            </Row>
          ))}
        </Card>
      ) : null}
      <NearYou ink={ink} onTaken={(x) => { setSaid(x); load(); }} />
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
