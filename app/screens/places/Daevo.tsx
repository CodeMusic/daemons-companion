// C-870: DAEVO -- each paired TV's sofa of daemons and who is watching it, pairing a TV by a code, and the household's
// people. What it decides is state/daevo.ts's; this card draws it and asks the hub (docs/DAEVO.md). Every word DRAFT.
import { useCallback, useEffect, useRef, useState } from "react";
import { Input, Text, XStack, YStack } from "../../shared/pad/controls";
import { ALONE, apiLive, isAway, KEYED } from "../../platform/net";
import { type Bring, bringable, DAEVO_WORDS as W, type DaevoTv, movedLine, pairedSince, type PeopleChange, peopleChanged, type Person, refusalWords, type Sofa } from "../../state/daevo";
import type { Carried, DeviceRow } from "../../state/types";
import { Action, Art, Card, Choice, Eyebrow, Pending, Small } from "../../shared/ui/ui";
import { nameOf } from "./Devices";

type Out = { away: Carried[]; devices: DeviceRow[] };
type Members = { members: Person[]; watching: string[]; me: string | null };
type Lan = { address: string | null; name: string | null; tailnet: string | null; port: number; open: boolean };
type Code = { code: string; minutes: number; lan: Lan };
type Pairing = Code & { before: DaevoTv[]; until: number };
/** one change, its failure said under `row`; true when it went */
type Act = (row: string, what: () => Promise<unknown>) => Promise<boolean>;

const NAME_MOST = 40, ASK_EVERY_MS = 4000, SURE_MS = 5000, TV_PORT = 4730;   // the port DAEVO on the TV adds by itself
const field = { backgroundColor: "$color1", borderColor: "$color6", color: "$color12", fontSize: 15 } as const;
const at = (path: string, tv: string) => `/api/daevo/${path}?tv=${encodeURIComponent(tv)}`;
// a device as a sentence names it: "ROOK, in the Cardputer", "PIP, in this phone's widget"
const placeName = (d: DeviceRow) => d.kind === "iphone-widget"
  ? nameOf(d).replace(/^(This|Another) phone/, (s) => s.toLowerCase()) : `the ${nameOf(d)}`;   // DRAFT
// ?p= tells one slot's daemons apart by address; away, a picture is asked for by its plain path (artByJson)
const pictureOf = (art: string) => (isAway() ? art.split("?")[0] : art);
const addresses = (lan: Lan) => [lan.tailnet && (lan.port === TV_PORT ? lan.tailnet : `${lan.tailnet}:${lan.port}`),
  lan.address && `${lan.address}:${lan.port}`, lan.name && `${lan.name}:${lan.port}`].filter((a): a is string => !!a);

export function DaevoCard({ ink }: { ink: string }) {
  return ALONE ? null : <HubDaevo ink={ink} />;             // a phone hosting alone has no hub to ask
}

function HubDaevo({ ink }: { ink: string }) {
  const [tvs, setTvs] = useState<DaevoTv[] | null>(null), [sofas, setSofas] = useState<Record<string, Sofa>>({});
  const [out, setOut] = useState<Out | null>(null);
  const [people, setPeople] = useState<{ members: Person[]; me: string | null } | null>(null);
  const [watching, setWatching] = useState<Record<string, string[]>>({});
  const [pairing, setPairing] = useState<Pairing | null>(null), [moved, setMoved] = useState<{ tv: string; text: string | null } | null>(null);
  const [said, setSaid] = useState<Record<string, string | null>>({});
  const [ready, setReady] = useState(false), [busy, setBusy] = useState(false);
  const alive = useRef(true), acting = useRef(false);
  // a bring the hub has not been heard to answer: the next read of that sofa tells whether the daemon moved
  const unheard = useRef<{ tv: string; personality: number; text: string | null; seated: boolean } | null>(null);

  const say = useCallback((row: string, text: string | null) => { if (alive.current) setSaid((s) => ({ ...s, [row]: text })); }, []);
  const ask = useCallback(async <T,>(row: string, path: string): Promise<T | null> => {
    try { const r = await apiLive<T>(path); say(row, null); return r; }
    catch (e) { say(row, refusalWords((e as Error).message)); return null; }
  }, [say]);
  // one thing at a time, so that no read is overtaken by a change
  const doing = useCallback<Act>(async (row, what) => {
    if (acting.current) return false;
    acting.current = true; setBusy(true); say(row, null);
    try { await what(); return true; }
    catch (e) { say(row, refusalWords((e as Error).message)); return false; }
    finally { acting.current = false; if (alive.current) setBusy(false); }
  }, [say]);
  const change: Act = (row, what) => { if (!acting.current) setMoved(null); return doing(row, what); };

  // where every daemon out of the game is: the devices and every sofa together. null when any of them did not answer
  const readWhere = useCallback(async (list: DaevoTv[]) => {
    const [o, ...parties] = await Promise.all([ask<Out>("devices", "/api/devices"),
      ...list.map((t) => ask<Sofa>(`sofa:${t.device}`, at("party", t.device)))] as [Promise<Out | null>, ...Promise<Sofa | null>[]]);
    const read = Object.fromEntries(list.flatMap((t, i) => { const s = parties[i]; return s ? [[t.device, s] as const] : []; }));
    if (!alive.current) return null;
    if (o) setOut(o);
    setSofas((s) => ({ ...s, ...read }));
    const b = unheard.current, sofa = b && read[b.tv];
    if (b && sofa) {
      unheard.current = null;
      b.seated = sofa.party.daemons.includes(b.personality);
      if (b.seated) { setMoved({ tv: b.tv, text: b.text }); say(`bring:${b.tv}`, null); }
    }
    return o && parties.every(Boolean) ? { ...o, sofas: read } : null;
  }, [ask, say]);
  // the people come with each TV's watching, so any one answer names them
  const readPeople = useCallback(async (list: DaevoTv[]) => {
    const all = await Promise.all((list.length ? list.map((t) => at("members", t.device)) : ["/api/daevo/members"]).map((path) =>
      apiLive<Members>(path).then((m) => ({ m, why: null }), (e) => ({ m: null, why: refusalWords((e as Error).message) }))));
    if (!alive.current) return null;
    const first = all.find((r) => r.m)?.m ?? null;
    if (first) setPeople({ members: first.members, me: first.me });
    say("people", first ? null : all[0].why);
    list.forEach((t, i) => say(`watching:${t.device}`, all[i].why));
    setWatching((w) => ({ ...w, ...Object.fromEntries(list.flatMap((t, i) => { const { m } = all[i]; return m ? [[t.device, m.watching] as const] : []; })) }));
    return first;
  }, [say]);
  const load = useCallback(async () => {
    const r = await ask<{ tvs: DaevoTv[] }>("tvs", "/api/daevo/tvs");
    if (!r || !alive.current) return;
    setTvs(r.tvs);
    await Promise.all([readWhere(r.tvs), readPeople(r.tvs)]);
  }, [ask, readWhere, readPeople]);

  useEffect(() => {
    alive.current = true;
    doing("tvs", () => load().finally(() => { if (alive.current) setReady(true); }));
    return () => { alive.current = false; };
  }, [doing, load]);

  // while a code is showing, and only then, the TVs are asked for again; away from home it stops
  useEffect(() => {
    if (!pairing) return;
    let asking = false, gone = false;
    const t = setInterval(async () => {
      if (asking) return;
      asking = true;
      const r = await ask<{ tvs: DaevoTv[] }>("pair", "/api/daevo/tvs");
      asking = false;
      if (gone) return;
      if (r && pairedSince(pairing.before, r.tvs)) {
        if (acting.current) return;                          // a change is out: the next ask finds the TV again
        setPairing(null); doing("tvs", load);
      } else if (isAway()) setPairing(null);
      else if (Date.now() >= pairing.until) { setPairing(null); say("pair", W.pairRanOut); }
    }, ASK_EVERY_MS);
    return () => { gone = true; clearInterval(t); };
  }, [pairing, ask, say, doing, load]);

  if (!ready) return <Pending title={W.head} height={[300, 260]} />;
  const list = tvs ?? [];
  const party = (tv: string, op: "remove" | "lead", personality: number) => change(`sofa:${tv}`, async () => {
    await apiLive(at("party", tv), { op, personality });
    await readWhere(list);
  });
  const bring = (tv: string, b: Bring) => change(`bring:${tv}`, async () => {
    // YOUR DEVICES, on this same page, may have moved it since: where it is now is what the card says it left
    const now = await readWhere(list);
    if (!now) throw new Error(W.unsure);
    if (!now.sofas[tv].readable || now.sofas[tv].party.daemons.includes(b.personality)) return;   // the row says so
    const from = bringable(tv, now.away, now.devices, list, now.sofas, placeName).find((x) => x.personality === b.personality)?.from ?? null;
    const sent = { tv, personality: b.personality, text: movedLine(b.name, from), seated: false };
    unheard.current = sent;
    let failed: unknown = null;
    try {
      await apiLive(at("party", tv), { op: "add", personality: b.personality });
      unheard.current = null;
      if (alive.current) setMoved({ tv, text: sent.text });
    } catch (e) { failed = e; }
    await readWhere(list);
    if (failed && !sent.seated) throw failed;
  });
  const watch = (tv: string, members: string[]) => change(`watching:${tv}`, async () => {
    const r = await apiLive<{ watching: string[] }>(at("watching", tv), { members });
    if (alive.current) setWatching((w) => ({ ...w, [tv]: r.watching }));   // kept though the read below may fail
    await readPeople(list);
  });
  const forget = (tv: string) => change(`forget:${tv}`, async () => { await apiLive("/api/daevo/tvs/forget", { device: tv }); await load(); });
  const member = (b: PeopleChange) => change("people", async () => {
    let failed: Error | null = null;
    try { await apiLive("/api/daevo/members", b); } catch (e) { failed = e as Error; }
    const now = await readPeople(list);                      // after a failure too: the hub may have made the change
    if (failed && !(now && peopleChanged(b, people?.members ?? [], now))) throw new Error(refusalWords(failed.message, "people"));
  });
  const pair = () => doing("pair", async () => {
    const { tvs: before } = await apiLive<{ tvs: DaevoTv[] }>("/api/daevo/tvs");
    if (isAway()) return;                                    // the row now says that it is done at home
    const c = await apiLive<Code>("/api/daevo/tvs/code", {});
    if (alive.current) setPairing({ ...c, before, until: Date.now() + c.minutes * 60000 });
  });
  const known = !!out && list.every((t) => sofas[t.device]);

  return (
    <Card borderLeftWidth={6} borderLeftColor={list.length ? "$color9" : "$color5"}>
      <Eyebrow>{W.head}</Eyebrow>
      <Small>{W.about}</Small>
      <Said text={said.tvs} />
      {list.map((t) => (
        <TvBlock key={t.device} tv={t} ink={ink} busy={busy} sofa={sofas[t.device]} said={said}
                 brings={known ? bringable(t.device, out.away, out.devices, list, sofas, placeName) : null}
                 moved={moved?.tv === t.device ? moved.text : null} people={people?.members ?? []} watching={watching[t.device]}
                 onParty={(op, p) => party(t.device, op, p)} onBring={(b) => bring(t.device, b)}
                 onWatch={(m) => watch(t.device, m)} onForget={() => forget(t.device)} />
      ))}
      {tvs ? <>
        {tvs.length ? null : <Small>{W.pairNone}</Small>}
        {pairing ? <PairCode p={pairing} ink={ink} onCancel={() => { setPairing(null); say("pair", null); }} /> : <>
          <XStack><Chip label={W.pair} ink={ink} off={busy || isAway()} onPress={pair} /></XStack>
          {isAway() ? <Small color="$color10">{W.pairAway}</Small> : null}
        </>}
        <Said text={said.pair} />
        <Household people={people} ink={ink} busy={busy} said={said.people} onMember={member} />
      </> : null}
      <YStack opacity={busy ? 0.55 : 1}><Action label={W.refresh} ink={ink} onPress={() => { doing("tvs", load); }} /></YStack>
    </Card>
  );
}

// One TV: its sofa, who may come to it, who is watching, and letting it go
function TvBlock({ tv, ink, busy, sofa, said, brings, moved, people, watching, onParty, onBring, onWatch, onForget }: {
  tv: DaevoTv; ink: string; busy: boolean; sofa?: Sofa; said: Record<string, string | null>; brings: Bring[] | null; moved: string | null;
  people: Person[]; watching?: string[]; onParty: (op: "remove" | "lead", personality: number) => Promise<boolean>; onBring: (b: Bring) => void;
  onWatch: (members: string[]) => void; onForget: () => void;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const lead = sofa?.party.lead ?? null, full = !!sofa && sofa.party.daemons.length >= sofa.most;
  const seated = sofa ? [...sofa.shown].sort((a, b) => Number(b.personality === lead) - Number(a.personality === lead)) : [];
  const picked = seated.find((d) => d.personality === open);
  const move = async (op: "remove" | "lead", p: number) => { if (await onParty(op, p)) setOpen(null); };
  return (
    <YStack gap={6} paddingVertical={8} borderBottomWidth={1} borderColor="$color4">
      <XStack gap={8} alignItems="baseline" justifyContent="space-between" flexWrap="wrap">
        <Text fontSize={17} fontWeight="600" color="$color12">{tv.name}</Text>
        <Small color="$color10">{W.paired(new Date(tv.added).toLocaleDateString(undefined, { day: "numeric", month: "short" }))}</Small>
      </XStack>

      <XStack justifyContent="space-between" gap={8}>
        <Small>{W.sofa}</Small>
        {sofa ? <Small color="$color10">{W.count(sofa.party.daemons.length, sofa.most)}</Small> : null}
      </XStack>
      {seated.length ? <XStack gap={4} flexWrap="wrap">
        {seated.map((d) => {
          const name = d.name ?? W.nameless;
          return <Chip key={d.personality} label={d.personality === lead ? `${name}, ${W.leads}` : name} art={d.art} ink={ink}
                       on={d.personality === open} onPress={() => setOpen(d.personality === open ? null : d.personality)} />;
        })}
      </XStack> : null}
      {picked ? <XStack gap={4} flexWrap="wrap">
        {picked.personality === lead ? null : <Chip label={W.makeLead} ink={ink} off={busy} onPress={() => move("lead", picked.personality)} />}
        <Chip label={W.callBack} ink={ink} off={busy} onPress={() => move("remove", picked.personality)} />
      </XStack> : null}
      <Said text={said[`sofa:${tv.device}`]} />

      {sofa ? <>
        <YStack opacity={full || !sofa.readable ? 0.55 : 1}><Small>{W.bring}</Small></YStack>
        {!sofa.readable ? <Small color="$color10">{W.unread}</Small>
          : full ? <Small color="$color10">{W.full}</Small>
          : !brings ? (said.devices ? null : <Small color="$color10">{W.unsure}</Small>)
          : !brings.length ? <Small color="$color10">{W.noneOut}</Small>
          : <XStack gap={4} flexWrap="wrap">
              {brings.map((b) => <Chip key={b.personality} label={b.label} ink={ink} off={busy} onPress={() => onBring(b)} />)}
            </XStack>}
        {moved ? <Small color="$color12">{moved}</Small> : null}
        <Said text={said[`bring:${tv.device}`] ?? (sofa.readable ? said.devices : null)} />
      </> : null}

      {people.length || said[`watching:${tv.device}`] ? <>
        <Small>{W.watching}</Small>
        {watching && people.length ? <XStack gap={4} flexWrap="wrap">
          {people.map((p) => {
            const on = watching.includes(p.id);
            return <Chip key={p.id} label={p.name} ink={ink} on={on} off={busy}
                         onPress={() => onWatch(on ? watching.filter((id) => id !== p.id) : [...watching, p.id])} />;
          })}
        </XStack> : null}
        <Said text={said[`watching:${tv.device}`]} />
      </> : null}

      <XStack><Twice label={W.forget} sure={W.forgetSure} ink={ink} off={busy} onSure={onForget} /></XStack>
      <Said text={said[`forget:${tv.device}`]} />
    </YStack>
  );
}

function PairCode({ p, ink, onCancel }: { p: Pairing; ink: string; onCancel: () => void }) {
  const [first, other] = addresses(p.lan);
  return (
    <YStack gap={2} marginTop={4}>
      <Text fontFamily="$mono" fontSize={34} letterSpacing={6} fontWeight="700" color="$color12">{p.code}</Text>
      {first ? <Small>{W.pairHow(first)}</Small> : null}
      {other ? <Small color="$color10">{W.pairElse(other)}</Small> : null}
      <Small>{W.pairMinutes(p.minutes)}</Small>
      {p.lan.open ? null : <Small color="$color9">{W.pairClosed}</Small>}
      <XStack marginTop={4}><Chip label={W.cancel} ink={ink} onPress={onCancel} /></XStack>
    </YStack>
  );
}

// The household's people, named here, and which of them this phone is
function Household({ people, ink, busy, said, onMember }: {
  people: { members: Person[]; me: string | null } | null; ink: string; busy: boolean; said?: string | null;
  onMember: (b: PeopleChange) => Promise<boolean>;
}) {
  const [naming, setNaming] = useState<{ id: string | null; name: string } | null>(null);   // id null: someone new
  const save = async () => {
    if (!naming) return;
    if (await onMember(naming.id === null ? { op: "add", name: naming.name } : { op: "rename", id: naming.id, name: naming.name })) setNaming(null);
  };
  const box = naming ? (
    <XStack gap={8} alignItems="center">
      <Input flex={1} value={naming.name} maxLength={NAME_MOST} onChangeText={(n) => setNaming({ ...naming, name: n.slice(0, NAME_MOST) })}
             onSubmitEditing={save} placeholder={W.personHint} autoCapitalize="words" autoCorrect={false} {...field} />
      <Chip label={W.save} ink={ink} off={busy} onPress={save} />
      <Chip label={W.cancel} ink={ink} onPress={() => setNaming(null)} />
    </XStack>
  ) : null;
  return (
    <YStack gap={6} marginTop={8}>
      <Eyebrow>{W.household}</Eyebrow>
      {people ? <>
        {people.members.map((p) => naming?.id === p.id ? <YStack key={p.id}>{box}</YStack> : (
          <XStack key={p.id} gap={4} alignItems="center" flexWrap="wrap">
            <Text flex={1} fontSize={15} color="$color12">{p.name}</Text>
            <Chip label={W.rename} ink={ink} off={busy} onPress={() => setNaming({ id: p.id, name: p.name })} />
            <Twice label={W.remove} sure={W.removeSure} ink={ink} off={busy} onSure={() => onMember({ op: "remove", id: p.id })} />
          </XStack>
        ))}
        {naming?.id === null ? box : <XStack><Chip label={W.addPerson} ink={ink} off={busy} onPress={() => setNaming({ id: null, name: "" })} /></XStack>}
        {KEYED && people.members.length ? <>
          <Small>{W.thisPhone}</Small>
          <YStack opacity={busy ? 0.55 : 1}>
            <Choice<string | null> value={people.me} options={[...people.members.map((p): [string, string] => [p.id, p.name]), [null, W.nobody]]}
                                   ink={ink} onPick={(id) => { if (id !== people.me) onMember({ op: "me", id }); }} />
          </YStack>
        </> : null}
      </> : null}
      <Said text={said} />
    </YStack>
  );
}

const Said = ({ text }: { text?: string | null }) => (text ? <Small color="$color9">{text}</Small> : null);

// one small key, as Choice draws its own; `off` is dimmed and does nothing
function Chip({ label, art, ink, on = false, off = false, onPress }:
              { label: string; art?: string | null; ink: string; on?: boolean; off?: boolean; onPress: () => unknown }) {
  return (
    <XStack role="button" aria-disabled={off} cursor={off ? "default" : "pointer"} gap={6} alignItems="center" borderRadius={3} paddingHorizontal={12} paddingVertical={6}
            borderWidth={1} borderColor={on ? "$color9" : "$color6"} backgroundColor={on ? "$color9" : "$color1"} opacity={off ? 0.55 : 1}
            hoverStyle={off ? undefined : { borderColor: "$color9" }} onPress={off ? undefined : () => { onPress(); }}>
      {art ? <Art path={pictureOf(art)} size={32} /> : null}
      <Text fontSize={13} fontWeight={on ? "700" : "400"} color={on ? ink : "$color12"}>{label}</Text>
    </XStack>
  );
}

// a key that asks once more in place before it does anything
function Twice({ label, sure, ink, off, onSure }: { label: string; sure: string; ink: string; off: boolean; onSure: () => unknown }) {
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!asked) return;
    const t = setTimeout(() => setAsked(false), SURE_MS);
    return () => clearTimeout(t);
  }, [asked]);
  return <Chip label={asked ? sure : label} ink={ink} off={off} onPress={() => { setAsked(!asked); if (asked) onSure(); }} />;
}
