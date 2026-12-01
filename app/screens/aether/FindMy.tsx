// C-642 (the user, 2026-11-30, by multiple choice): FIND MY DAEMON -- like Find My: where each of your daemons is now.
// A daemon away is carried on a device (the watch, this phone, a handheld) or on none, at the hub; its place is the newest
// fix a device carrying it told (the walks' GNSS, C-174), or home when the household has said where home is.
//
//   THE MAP     every daemon you may see, sketched as dots in a box, north up -- no map tiles are fetched, so no one
//               else's servers learn where anyone is (as the walk's trail, C-174). OPEN IN MAPS hands one place to Maps.
//   WHOSE       a daemon is CLAIMED by its owner. Its place is theirs alone unless they SHOW THE HOUSEHOLD; never a
//               friend's, never public. One no one has claimed is listed with no place, to be claimed.
//   C-675       PLAY A SOUND and LOST, on a daemon you can act for (its card, below the map).
//
// Asked live every time (platform/aether.ts says why). Every word DRAFT.
import { useCallback, useEffect, useState } from "react";
import { Linking } from "react-native";
import { Text, XStack, YStack } from "tamagui";
import { claimDaemon, findNow, letGoDaemon, markLost, playSound, setHomePlace, showToHousehold, type Carrier, type FindNow, type Found } from "../../platform/aether";
import { notYet } from "../../platform/hoard";
import { Action, Art, Card, Choice, Entry, Eyebrow, Small, whenSaid } from "../../shared/ui/ui";

const OLDER = "This hub has no FIND MY DAEMON yet. Update it (the hub's deploy), then come back.";
const SEEN: { now: FindNow | null } = { now: null };
const ago = (iso: string) => (iso ? whenSaid(iso) : "never");
const metresSaid = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);
const placeSaid = (d: Found) => (!d.place ? (d.atHub ? "At the hub. Say where home is to see it on the map." : "No place yet: none of its devices has told one.")
  : `${d.atHub ? "At home, with the hub" : `By ${d.place.by}`}, ${ago(d.place.at)}${d.place.metres ? `, within ${metresSaid(d.place.metres)}` : ""}.`);
const carrierSaid = (c: Carrier) => [c.name, `heard ${ago(c.lastSeen)}`, c.battery ? `${c.battery.percent}%${c.battery.charging ? ", charging" : ""}` : ""].filter(Boolean).join(" · ");

// ---- the map: dots in a box, north up, no tiles ----
type Dot = { key: string; lat: number; lon: number; label: string; mine: boolean; home?: boolean };
function Sketch({ dots, ink, picked, onPick }: { dots: Dot[]; ink: string; picked: string | null; onPick: (k: string) => void }) {
  const [box, setBox] = useState(0);
  if (!dots.length) return null;
  const lats = dots.map((d) => d.lat), lons = dots.map((d) => d.lon);
  const k = Math.cos((lats[0] * Math.PI) / 180);                       // a degree east is shorter than a degree north
  const n = Math.max(...lats), s = Math.min(...lats), w = Math.min(...lons), e = Math.max(...lons);
  const span = Math.max(n - s, (e - w) * k, 0.002), pad = 26, inner = Math.max(0, box - pad * 2);
  // the middle of what is there, so one dot sits in the centre rather than in a corner
  const cy = (n + s) / 2, cx = (w + e) / 2;
  const at = (d: Dot) => ({ left: box / 2 + ((d.lon - cx) * k / span) * inner, top: box / 2 - ((d.lat - cy) / span) * inner });
  const across = span * 111_000;                                       // a degree north is about 111 km
  return (
    <YStack width="100%" aspectRatio={1} maxWidth={420} alignSelf="center" backgroundColor="$color2" borderRadius={10} borderWidth={1} borderColor="$color5"
            position="relative" overflow="hidden" onLayout={(e: any) => setBox(e.nativeEvent.layout.width)}>
      {[0.25, 0.5, 0.75].map((f) => (
        <YStack key={`h${f}`} position="absolute" left={0} right={0} top={`${f * 100}%` as any} height={1} backgroundColor="$color4" />
      ))}
      {[0.25, 0.5, 0.75].map((f) => (
        <YStack key={`v${f}`} position="absolute" top={0} bottom={0} left={`${f * 100}%` as any} width={1} backgroundColor="$color4" />
      ))}
      <Text position="absolute" top={6} left={0} right={0} textAlign="center" fontFamily="$mono" fontSize={10} letterSpacing={2} color="$color9">N</Text>
      <Text position="absolute" bottom={6} right={10} fontFamily="$mono" fontSize={10} color="$color9">{`${metresSaid(across)} across`}</Text>
      {box > 0 ? dots.map((d) => {
        const p = at(d), on = picked === d.key, size = d.home ? 22 : on ? 18 : 14;
        return (
          <YStack key={d.key} position="absolute" left={p.left - size / 2} top={p.top - size / 2} alignItems="center" cursor="pointer" role="button"
                  aria-label={d.label} onPress={() => onPick(d.key)}>
            <YStack width={size} height={size} borderRadius={size / 2} alignItems="center" justifyContent="center"
                    backgroundColor={d.home ? "$color4" : d.mine ? ink : "$color9"} borderWidth={on ? 3 : 2} borderColor="$color1">
              {d.home ? <Text fontSize={12} color="$color12">⌂</Text> : null}
            </YStack>
            <Text marginTop={2} fontFamily="$mono" fontSize={10} letterSpacing={0.5} color="$color12" fontWeight={on ? "700" : "400"} numberOfLines={1}>{d.label}</Text>
          </YStack>
        );
      }) : null}
    </YStack>
  );
}

function DaemonCard({ d, ink, onNow, picked }: { d: Found; ink: string; onNow: (n: FindNow) => void; picked: boolean }) {
  const [busy, setBusy] = useState(""), [said, setSaid] = useState("");
  const act = async (what: string, f: () => Promise<FindNow>) => {
    if (busy) return;
    setBusy(what); setSaid("");
    try { onNow(await f()); } catch (e) { setSaid((e as Error).message); } finally { setBusy(""); }
  };
  return (
    <Card borderLeftWidth={6} borderLeftColor={d.mine ? ink : d.claimable ? "$color5" : "$color9"} {...(picked ? { borderColor: "$color8" } : {})}>
      <XStack gap={12} alignItems="center">
        <YStack width={56} height={56} borderRadius={8} backgroundColor="$color3" alignItems="center" justifyContent="center">
          <Art path={`/art/species/${d.species}.png`} size={48} />
        </YStack>
        <YStack flex={1}>
          <Text fontSize={17} fontWeight="600" color="$color12" numberOfLines={1}>{d.nickname || d.name}</Text>
          <Small color="$color10">{[`Lv ${d.level}`, d.mine ? "yours" : d.owner ? `${d.owner}'s` : "no one's yet", d.shown ? "shown to the household" : ""].filter(Boolean).join(" · ")}</Small>
        </YStack>
      </XStack>
      {d.claimable ? (<>
        <Small>No one has said this daemon is theirs. Claim it, and only you will see where it is.</Small>
        <Action label={busy === "claim" ? "CLAIMING…" : "IT IS MINE"} ink={ink} onPress={() => act("claim", () => claimDaemon(d.personality))} />
      </>) : (<>
        <Small color="$color12">{placeSaid(d)}</Small>
        {d.on.map((c) => <Small key={c.id} color="$color10">{`On ${carrierSaid(c)}`}</Small>)}
        {d.place ? <Text fontFamily="$mono" fontSize={12} letterSpacing={1} color="$color9" cursor="pointer" role="link"
                         onPress={() => Linking.openURL(`https://maps.apple.com/?ll=${d.place!.lat},${d.place!.lon}&q=${encodeURIComponent(d.nickname || d.name)}`)}>{"OPEN IN MAPS ›"}</Text> : null}
      </>)}
      {d.canAct ? <SoundAndLost d={d} ink={ink} busy={busy} act={act} /> : null}
      {d.mine ? (<>
        <Choice<boolean> value={d.shown} ink={ink} onPick={(on) => act("show", () => showToHousehold(d.personality, on))}
                         options={[[false, "ONLY ME"], [true, "SHOW THE HOUSEHOLD"]]} />
        <Small color="$color10">{d.shown ? "Everyone in the household can see where it is. Never a friend, never anyone else." : "Only you can see where it is."}</Small>
        <Text fontFamily="$mono" fontSize={11} letterSpacing={1} color="$color8" cursor="pointer" role="button"
              onPress={() => act("letgo", () => letGoDaemon(d.personality))}>{busy === "letgo" ? "…" : "IT IS NOT MINE"}</Text>
      </>) : null}
      {said ? <Small color="$color8">{said}</Small> : null}
    </Card>
  );
}

// C-675: PLAY A SOUND, as Find My does -- its devices chirp so it can be found in the house (FIND, C-174: a device
// that hears it sounds until it is found or ten minutes pass) -- and LOST: its devices show a message and a way home, and
// say where they are when they next wake. A device draws the message once its firmware knows LOST; until then it sounds.
function SoundAndLost({ d, ink, busy, act }: { d: Found; ink: string; busy: string; act: (what: string, f: () => Promise<FindNow>) => void }) {
  const sounding = d.on.some((c) => c.sounding), lost = d.on.find((c) => c.lost)?.lost ?? null;
  const [writing, setWriting] = useState(false), [message, setMessage] = useState(""), [home, setHome] = useState("");
  const heard = d.on.filter((c) => c.lost && c.heardSinceLost);
  return (
    <YStack gap={8} marginTop={4}>
      <XStack gap={8} flexWrap="wrap">
        <Action label={busy === "sound" ? "…" : sounding ? "STOP THE SOUND" : "PLAY A SOUND"} ink={ink} onPress={() => act("sound", () => playSound(d.personality, sounding))} />
        {d.mine && !lost && !writing ? <Action label="MARK AS LOST" ink={ink} onPress={() => setWriting(true)} /> : null}
        {d.mine && lost ? <Action label={busy === "lost" ? "…" : "FOUND IT"} ink={ink} onPress={() => act("lost", () => markLost(d.personality, false))} /> : null}
      </XStack>
      {sounding ? <Small color="$color10">Asked: it sounds the next time it checks in, for ten minutes or until you stop it.</Small> : null}
      {writing ? (
        <YStack gap={6} backgroundColor="$color2" borderRadius={6} padding={12}>
          <Text fontFamily="$mono" fontSize={11} letterSpacing={1} color="$color10">LOST</Text>
          <Small color="$color10">Its devices show this, and how to bring it home. Say nothing you would not want a stranger to read.</Small>
          <Entry value={message} onChange={setMessage} onSubmit={() => {}} placeholder="This daemon is lost. Please help it home." limit={140} />
          <Entry value={home} onChange={setHome} onSubmit={() => {}} placeholder="a way home: a number, or where to leave it" limit={140} />
          <XStack gap={8} flexWrap="wrap">
            <Action label={busy === "lost" ? "MARKING…" : "MARK IT LOST"} ink={ink} onPress={() => { setWriting(false); act("lost", () => markLost(d.personality, true, message, home)); }} />
            <Action label="NOT NOW" ink={ink} onPress={() => setWriting(false)} />
          </XStack>
        </YStack>
      ) : null}
      {lost ? (
        <YStack gap={2} backgroundColor="$color3" borderRadius={6} padding={10}>
          <Text fontFamily="$mono" fontSize={11} letterSpacing={1.5} fontWeight="700" color="$color12">{`LOST SINCE ${whenSaid(lost.since).toUpperCase()}`}</Text>
          <Small color="$color12">{`“${lost.message}”${lost.home ? ` ${lost.home}` : ""}`}</Small>
          <Small color="$color10">{heard.length ? `Heard from since: ${heard.map((c) => `${c.name}, ${ago(c.lastSeen)}`).join("; ")}.` : "Not heard from since. It says where it is when it next wakes."}</Small>
        </YStack>
      ) : null}
    </YStack>
  );
}

// where home is: the hub's place, for a daemon carried on no device (a keeper's to say)
function HomeCard({ now, ink, onNow }: { now: FindNow; ink: string; onNow: (n: FindNow) => void }) {
  const [typed, setTyped] = useState(now.home ? `${now.home.lat}, ${now.home.lon}` : ""), [said, setSaid] = useState("");
  const keep = async () => {
    const [a, b] = typed.split(/[,\s]+/).filter(Boolean).map(Number);
    try { onNow(await setHomePlace(typed.trim() ? a : null, typed.trim() ? b : null)); setSaid(typed.trim() ? "Kept." : "Forgotten."); }
    catch (e) { setSaid((e as Error).message); }
  };
  return (
    <Card>
      <Eyebrow>WHERE HOME IS</Eyebrow>
      <Small color="$color10">A daemon on no device is with the hub. Say where home is (a latitude and a longitude) to see it on the map. Kept on the hub only.</Small>
      <XStack gap={8} alignItems="center" flexWrap="wrap">
        <Entry value={typed} onChange={setTyped} onSubmit={keep} placeholder="51.5007, -0.1246" limit={40} />
        <Action label="KEEP IT" ink={ink} onPress={keep} />
      </XStack>
      {said ? <Small color="$color10">{said}</Small> : null}
    </Card>
  );
}

export function FindMyPage({ ink }: { ink: string }) {
  const [now, setNow] = useState<FindNow | null>(SEEN.now), [said, setSaid] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const keep = (n: FindNow) => { SEEN.now = n; setNow(n); };
  const load = useCallback(() => {
    findNow().then((n) => { keep(n); setSaid(""); }).catch((e) => setSaid(notYet(e) ? OLDER : (e as Error).message));
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 30_000); return () => clearInterval(t); }, [load]);
  if (!now) return <Card><Eyebrow>FIND MY DAEMON</Eyebrow><Small color="$color8">{said || "…"}</Small></Card>;
  const dots: Dot[] = [
    ...(now.home ? [{ key: "home", lat: now.home.lat, lon: now.home.lon, label: "HOME", mine: false, home: true }] : []),
    ...now.daemons.filter((d) => d.place && !d.atHub).map((d) => ({ key: String(d.personality), lat: d.place!.lat, lon: d.place!.lon, label: (d.nickname || d.name).toUpperCase(), mine: d.mine })),
  ];
  const mine = now.daemons.filter((d) => !d.claimable), open = now.daemons.filter((d) => d.claimable);
  const order = picked ? [...mine.filter((d) => String(d.personality) === picked), ...mine.filter((d) => String(d.personality) !== picked)] : mine;
  return (
    <YStack gap={14}>
      <Card borderLeftWidth={6} borderLeftColor={ink}>
        <Eyebrow>{"FIND MY DAEMON · DRAFT"}</Eyebrow>
        <Small>Where each of your daemons is now: on the watch, this phone, a handheld, or at home with the hub. Only you see yours, unless you show the household.</Small>
        {dots.length ? <Sketch dots={dots} ink={ink} picked={picked} onPick={setPicked} />
          : <Small color="$color10">Nothing to put on the map yet: a daemon's place comes from a device that knows where it is (the watch's GNSS), or from home once it is said.</Small>}
        {said ? <Small color="$color8">{said}</Small> : null}
      </Card>
      {order.map((d) => <DaemonCard key={d.personality} d={d} ink={ink} onNow={keep} picked={picked === String(d.personality)} />)}
      {open.length ? (
        <YStack gap={10}>
          <Text fontFamily="$mono" fontSize={11} letterSpacing={1.5} color="$color10">{"NO ONE'S YET"}</Text>
          {open.map((d) => <DaemonCard key={d.personality} d={d} ink={ink} onNow={keep} picked={false} />)}
        </YStack>
      ) : null}
      {!now.daemons.length ? <Card><Small>No daemon of yours is away from the game. SEND one from the game, and it is found here.</Small></Card> : null}
      {now.keeper ? <HomeCard now={now} ink={ink} onNow={keep} /> : null}
      <Small color="$color8">DRAFT</Small>
    </YStack>
  );
}
