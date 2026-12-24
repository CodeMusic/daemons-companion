// How it is today, and its care keys (C-13): FEED, DRINK, TRAIN, SLEEP and WAKE. (C-753: out of Daemon.tsx.)
import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import { creatorNow } from "../../server/src/psyche/witching";   // C-314: only the real hour keeps a dawn
import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { Pressable } from "../shared/pad/native";
import { Text, XStack, YStack } from "../shared/pad/controls";
import { playerId } from "../state/data";
import { DenStage, type Spiral } from "../shared/ui/denStage";
import { KIND_COLOUR } from "./ReverieDoor";   // C-550: one colour a kind, the door's and the spirals'
import { onSleep, sleepState, type SleepState } from "../sound/sleepSession";   // C-555: a reverie playing -- spirals in its eyes
import { api, ON_PHONE, redrawWidgetNow } from "../platform/net";
import { Daemon, Life, Today } from "../state/types";
import { Art, Card, CareKey, careSound, Eyebrow, Small } from "../shared/ui/ui";
import { hearSettings, soundLevel } from "../sound/tuneSound";
import { useMouth } from "../sound/speaking";   // C-213
import { Under } from "../shared/pages/Reads";   // C-203, C-204
import { AsAbove, HalloweenNote, HourCount, useAurora, useDawn, useDawnTone, useHalloween, useWitching, useWitchingLevel, WitchingHour } from "../shared/pages/Witching";   // C-236, C-237, C-240; T-519
import { FirstSight } from "../shared/pages/Hermetic";   // C-238
import { useApi } from "../platform/useApi";
import { pretendLife, useDev } from "../state/dev";
import { onLifeHeard } from "../state/lifeHeard";   // C-300
import { GIVEN, phraseMs, PROVISIONS } from "./Provision";   // C-302
import type { Serving } from "../shared/ui/served";   // C-752
import { evolves, SongCard, songLine } from "./OwnSong";    // C-418: TRAIN sings; C-419: ITS SONG
import type { Singing } from "../shared/ui/singNotes";   // C-752
import { lesson as lessonOf, triedFor, type Tries } from "../../server/src/damagotchi/ownsong";
import { MealPicker } from "./Meals";   // THE MEALS, C-635
import { ownSongUri } from "../sound/ownSong";
import { WidgetSettings } from "./WidgetSettings";   // C-739
import { jingle } from "../sound/jingles";   // C-739
import { openSite } from "../state/siteOpen";
import NIGHT from "../modules/daemons-night/index";                       // C-284: the phone's own night   // C-269: as </> sets its mood and care (C-275: in the </> tab)
import { CareStats } from "./CareStats";
import { useBubble } from "../platform/bubbles";            // C-803: THE DAEMON SPEAKS
import { SpeakKey, SpeechBubble } from "./Bubble";
import { TalkCard } from "./TalkCard";
import type { Talk } from "./useTalk";
import { HEARD_MARKS, THINKING_MARKS } from "../../server/src/damagotchi/talkmarks";
import type { Drawn } from "../../server/src/damagotchi/expressions";

// C-327: the household space, as /api/device/state carries it (server/src/devices/household.ts)
type TogetherState = { device: string; side: "left" | "right"; since: string; until: string;
                       daemon: { slot: number; species: number; name: string; nickname: string; level: number; art: string; artKey: string } | null;
                       care: { kind: string; by: string; at: string; mine: boolean } | null };
 // C-119: how it looks now, decided on the server

// C-122: what a press does to the day, assumed before anyone answers -- the widget's presume() (targets/widget/Care.swift)
export function presumed(l: Life, what: "feed" | "water" | "train" | "sleep" | "wake"): Life {
  const woke = l.tired === "asleep" ? "awake" : l.tired;   // tended, it wakes (C-114)
  switch (what) {
    case "feed":  return { ...l, fed: { ...l.fed, today: Math.min(3, l.fed.today + 1) }, tired: woke };
    case "water": return { ...l, watered: { ...l.watered, today: Math.min(3, l.watered.today + 1) }, tired: woke };
    case "train": return { ...l, trained: true, tired: woke };
    case "sleep": return { ...l, tired: "asleep" };
    case "wake":  return { ...l, tired: "awake" };
  }
}

export function LifeCard({ ink, name, daemon, talk }: { ink: string; name: string; daemon: Daemon; talk?: Talk }) {
  const [l, setL] = useState<Life | null>(null);
  const [said, setSaid] = useState("");
  const [under, setUnder] = useState("");                   // C-204: words under words, once the book is held
  const witching = useWitching();                           // C-236: 3 to 4 in the morning
  const [above, setAbove] = useState(false);               // C-237: AS ABOVE SO BELOW, opened by a touch in the hour
  const halloween = useHalloween(daemon.species);           // C-240: the shimmer all day, the costume, the treats
  const [unmasked, setUnmasked] = useState(false);
  const masked = halloween.on && !!halloween.costume && !unmasked;
  const [hop, setHop] = useState(0);                       // C-113: tended, it hops in its den
  const [reverie, setReverie] = useState<SleepState>(sleepState());   // C-555: a reverie playing
  useEffect(() => onSleep(setReverie), []);
  const [serving, setServing] = useState<Serving | null>(null);   // C-302: the fruit or the glass, eaten or drunk
  const [singing, setSinging] = useState<Singing | null>(null);   // C-418: TRAIN -- its part sung, the error carried back
  const mouth = useMouth();                                 // C-213: open and shut while its voice plays
  const [note, setNote] = useState("C");                    // C-114: the day's note, for its phrase
  const [sky, setSky] = useState<{ edition: string; mended: boolean; both: boolean }>({ edition: "CONTENT", mended: false, both: false });   // C-305, C-306: the aurora's
  const aurora = useAurora(sky.mended);                     // C-305: a night of light, the book mended
  const shimmer = useWitchingLevel();                       // T-519: the shimmer as strong as the hour is now, caught up to
  const dawn = useDawn();                                   // T-519: THE CREATOR'S HOUR, 4:24 to 5:12 -- its light and its tone
  useDawnTone(dawn.tone, note);
  const dawnKept = useDawnKept(dawn.level > 0);             // C-314: this morning kept with it, toward THE EUDAIMON LAYER
  const player = useAudioPlayer(null);
  const [tries] = useApi<{ tries: Tries }>("/api/song/tries");   // C-587: the notes the player asked it to try
  const [menu, setMenu] = useState<"feed" | "water" | null>(null);   // THE MEALS: FEED or DRINK held
  const [shownMore, setShownMore] = useState(false);       // C-739: its numbers folded away until asked for
  const [gear, setGear] = useState(false);                 // C-739: WIDGET SETTINGS
  useDev();                                                 // C-269: drawn again as </> moves its sliders
  const bubble = useBubble();                               // C-803: what it says now, if anything
  useEffect(() => {
    api<Life>("/api/daemon/life").then(setL).catch(() => {});
    api<Today>("/api/today").then((t) => { setNote(t.day.note); setSky({ edition: t.edition, mended: t.mended === true, both: t.both === true }); }).catch(() => {});
    // C-160: this phone's own SOUND (PLACES, ITS SETTINGS) -- away, as it was last heard
    playerId().then((id) => api<{ settings: { sound?: boolean; volume?: number } }>(`/api/devices/${encodeURIComponent(id)}/settings`))
      .then((r) => hearSettings(r.settings)).catch(() => {});
  }, []);
  // C-300: tended elsewhere -- the widget, a watch -- read again: when the app is back at the front (shell/sync.ts, after
  // the widget's kept presses are sent) and every half minute while it is shown
  useEffect(() => {
    const again = () => api<Life>("/api/daemon/life").then((n) => setL((was) => (JSON.stringify(was) === JSON.stringify(n) ? was : n))).catch(() => {});   // C-752: only if it changed
    const off = onLifeHeard(again), t = setInterval(again, 30000);
    return () => { off(); clearInterval(t); };
  }, []);
  // C-327: another household device's daemon in this one's space -- read every few seconds, so a care given on the other
  // device is seen here too: its PROVISION in the middle and both daemons eating (each care once, by its time)
  const [together, setTogether] = useState<TogetherState | null>(null);
  const seenCare = useRef("");
  const togetherWas = useRef("");
  useEffect(() => {
    let on = true;
    const look = () => playerId().then((id) => api<{ together?: TogetherState }>(`/api/device/state?device=${encodeURIComponent(id)}`)).then((st) => {
      if (!on) return;
      const t = st.together ?? null;
      // C-752: set only when it changed -- a fresh object every five seconds redrew the whole card while nothing moved
      const seen = JSON.stringify(t);
      if (seen !== togetherWas.current) { togetherWas.current = seen; setTogether(t); }
      const c = t?.care;
      if (c && c.at !== seenCare.current) {
        const first = !seenCare.current; seenCare.current = c.at;
        if (!first && !c.mine && (c.kind === "feed" || c.kind === "water")) {
          setServing({ provision: PROVISIONS[GIVEN[c.kind]], at: Date.now(), ms: phraseMs(c.kind) }); setHop((n) => n + 1);
        }
      }
    }).catch(() => {});
    look();
    const t = setInterval(look, 5000);
    return () => { on = false; clearInterval(t); };
  }, []);
  const talkMark = useTalkMark(talk?.state ?? "");        // C-684: its listening and thinking faces
  // TALK still there while its day loads, or if it never does -- and the same TALK once it has (its key): drawn anew, the
  // finger holding it would never be seen to let go, and the microphone would stay on
  const talkCard = talk ? <TalkCard key="talk" ink={ink} talk={talk} /> : null;
  if (!l) return <>{null}{talkCard}{null}</>;
  const shown = pretendLife(l);                             // C-269: as </> sets it, or as it is
  const care = async (what: "feed" | "water" | "train" | "sleep" | "wake", word: string, meal?: string) => {   // THE MEALS: the meal chosen, if one was
    setSaid(word); setUnder(""); if (what !== "sleep") setHop((n) => n + 1);   // C-118: seen at once; the life it brings back follows
    if (what === "feed" || what === "water") setServing({ provision: PROVISIONS[GIVEN[what]], at: Date.now(), ms: phraseMs(what) });   // C-302
    setL((was) => was && presumed(was, what));            // C-122: the happy path, drawn before the companion answers
    // C-418: TRAIN sings the part it is learning and the error comes back -- the lesson worked out here, at once, as the
    // companion will (server/src/damagotchi/ownsong.ts); its answer corrects the line under the den
    const s = what === "train" ? l.song : null;
    const sung = s ? lessonOf(s.species, s.total, s.growth, s.trainsToday, evolves(s.species)) : null;
    if (sung?.part) sung.tried = triedFor(sung.part, sung.before, tries?.tries ?? {});   // C-587
    if (s && sung?.part) setSinging({ lesson: sung, at: Date.now(), species: s.species });
    if (ON_PHONE) {                                       // C-114: a phrase of the game's music, on the day's note
      try {
        if (what !== "wake" && soundLevel() > 0) {
          const uri = (sung?.part ? ownSongUri(sung.part, sung.before, 1, sung.tried, s?.how) : null) ?? careSound(what, note);   // C-418: its song
          await setAudioModeAsync({ playsInSilentMode: false }); player.replace({ uri });
          player.volume = soundLevel(); player.play();
        }
      }
      catch { /* quiet is fine */ }
    }
    // C-284: woken after a night in bed -- how often the phone was picked up meanwhile, from iOS's motion record (C-283)
    const slept = what !== "sleep" ? l.sleptAt : undefined;
    const stirs = slept && NIGHT ? await NIGHT.stirs(Date.parse(slept) / 1000, Date.now() / 1000).catch(() => null) : null;
    try {
      const r = await api<Life & { said?: string; under?: string; dream?: { id: number; text: string; by: string } }>(`/api/daemon/${what}`, { ...(typeof stirs === "number" ? { stirs } : {}), ...(meal ? { meal } : {}) });
      setL(r); if (r.said) setSaid(r.said); setUnder(r.under ?? "");   // its answer corrects the counts; C-196: its own line
      if (r.dream) {                                      // C-283: the night's dream -- the written one at once
        setSaid(r.dream.text);
        // C-293: and the talk AI's telling, "I dreamt ...", in its place when it comes (a minute at most)
        const id = r.dream.id;
        if (r.dream.by === "words") (async () => {
          for (let i = 0; i < 15; i++) {
            await new Promise((ok) => setTimeout(ok, 4000));
            const told = (await api<{ dreams: { id: number; text: string; by: string }[] }>("/api/dreams").catch(() => null))?.dreams.find((d) => d.id === id);
            if (told && told.by !== "words") { setSaid(told.text); return; }
          }
        })();
      }
    }
    catch (e) {                                            // out of reach, api() has kept it (C-62) -- once: the widget's
      if (!/^Kept on this phone/.test((e as Error).message))   // queue would send it again (the review, 2026-10-18); refused,
        api<Life>("/api/daemon/life").then(setL).catch(() => {});   // the companion's own counts replace the presumed ones
    }
    redrawWidgetNow();                                    // C-300: the widget too, at once -- not in half an hour (C-111: alone, drawn here)
  };
  return (<>
    <Card borderLeftWidth={6} borderLeftColor="$color9">
      <XStack justifyContent="space-between" alignItems="center">
        <Eyebrow>{`${name}, TODAY`}</Eyebrow>
        <XStack alignItems="center">
          {/* EUDAIMONIA's SOCIAL (the impulses design, 2026-12-13): the daemons' feed, in the site pane */}
          <Text role="button" aria-label="open social" fontSize={12} fontWeight="700" letterSpacing={1} color="$color10"
                paddingHorizontal={8} onPress={() => openSite("social")}>SOCIAL</Text>
          {/* C-739: the gear above the daemon -- WIDGET SETTINGS */}
          {Platform.OS === "android" ? null : <Text role="button" aria-label="widget settings" fontSize={20} lineHeight={22} color="$color10" paddingLeft={12}
                onPress={() => { jingle("gear"); setGear(true); }}>⚙︎</Text>}
        </XStack>
      </XStack>
      {gear ? <WidgetSettings onClose={() => setGear(false)} /> : null}
      <YStack position="relative">
      {/* C-684 (the user, 2026-11-30): the daemon itself held to talk, as TALK's key below it */}
      <Pressable disabled={!witching && !halloween.on && !talk} onPress={() => witching ? setAbove(true) : halloween.on ? setUnmasked((u) => !u) : undefined}
                 onLongPress={talk?.start} delayLongPress={350} onPressOut={talk?.stop} pressRetentionOffset={80}
                 accessibilityHint={talk ? "Hold to talk" : undefined}
                 accessibilityLabel={witching ? "as above, so below" : halloween.on ? "the mask" : undefined}>{/* C-237: in the hour, a touch; C-240: the mask */}
      <DenStage species={daemon.species} asleep={l.tired === "asleep"} hop={hop} serving={serving} singing={singing} expression={talkMark ? { ...(masked ? null : shown.expression), mark: talkMark } as Drawn : masked ? null : shown.expression} thrive={l.thrive} witching={witching || halloween.on} shimmer={witching ? shimmer : 1} dawn={dawn.level} aurora={aurora ? sky.edition : null} both={sky.both} veiled={l.mask && !masked ? (l.maskEyes ?? []) : null}
                look={!!bubble && l.tired !== "asleep" && !together?.daemon}
                overlay={bubble ? (bubble.kind === "speak" ? <SpeakKey key={bubble.id} b={bubble} height={180} onLook={() => setHop((n) => n + 1)} />
                                                          : <SpeechBubble key={bubble.id} b={bubble} height={180} onLook={() => { if (l.tired !== "asleep") setHop((n) => n + 1); }} />) : null} spiral={reverie.playing ? { eyes: l.eyes ?? null, colour: KIND_COLOUR[reverie.kind as keyof typeof KIND_COLOUR] ?? KIND_COLOUR.sleep, trend: reverie.trend, beat: reverie.beat ?? 6 } as Spiral : null}   // C-113, C-119; C-240: Halloween shimmers all day; C-357: THE MASK
                art={<Art key={`${l.expression?.name ?? "awake"}${mouth ? "-open" : ""}`}   // C-213: the mouth, open on the beat
                          path={masked ? `/art/species/${halloween.costume!.species}.png` : `/art/party/${daemon.slot}.png${artQuery(l.expression?.name, mouth)}`} size={together?.daemon ? 108 : 144} />} height={180}
                together={together?.daemon ? { mine: together.side, art: <Art key={together.daemon.artKey} path={together.daemon.art} size={108} /> } : null} />
      {together?.daemon ? <Small color="$color10">{`With ${together.daemon.nickname || together.daemon.name}, from another of your devices.`}</Small> : null}{/* C-327, DRAFT */}
      </Pressable>
      {witching ? <HourCount /> : null}
      {dawnKept ? <Small color="$color10">{dawnKept.earned ? (dawnKept.kept === dawnKept.needed ? "Seven dawns kept together. THE EUDAIMON LAYER is on your shelf." : "A dawn kept together.")
        : `A dawn kept together: ${dawnKept.kept} of ${dawnKept.needed}.`}</Small> : null}{/* C-314, DRAFT */}
      </YStack>
      {l.tired === "asleep"                                 // C-118: asleep, said plainly -- not the small word
        ? <Text fontSize={28} fontWeight="800" letterSpacing={2} color="$color12">ASLEEP</Text>
        : <Text fontSize={20} fontWeight="600" color="$color12">{shown.word}</Text>}
      {l.cue ? <Small color="$color10">{l.cue}</Small> : null}
      {/* C-739 (the user, 2026-12-04): its numbers -- the day's counts, its song, MOOD, REST, FED and the rest -- folded away,
          SHOW to open them and HIDE to fold them again; folded every time the page is opened. DRAFT */}
      <Text role="button" aria-label={shownMore ? "hide its numbers" : "show its numbers"} alignSelf="flex-start" marginTop={2}
            fontFamily="$mono" fontSize={11} letterSpacing={1.5} color="$color10"
            onPress={() => { jingle(shownMore ? "hide" : "show"); setShownMore((m) => !m); }}>{shownMore ? "HIDE ▴" : "SHOW ▾"}</Text>
      {shownMore ? (<YStack gap={2}>
      <Small>{`fed ${l.fed.today} of 3 · water ${l.watered.today} of 3${l.trained ? " · learned" : ""}${l.rested ? " · slept" : ""}`}</Small>
      {l.song ? <Small color={l.song.ready ? "$color12" : "$color10"}>{songLine(l.song)}</Small> : null}{/* C-418: its own song, as it knows it */}
      {shown.care ? <CareStats mood={shown.mood} care={shown.care} measures={l.measures} /> : null}
      {l.grown && l.grown.exp > 0 ? <Small>{l.grown.level > (l.level ?? 0)
        ? `Grown here: level ${l.level} to ${l.grown.level}. It takes that home with it.`
        : `Grown here: ${l.grown.exp} experience. It takes that home with it.`}</Small> : null}
      </YStack>) : null}
      {/* C-118: big, and as the boards have them: asleep, one WAKE; at bedtime SLEEP lit (DRAFT) */}
      {witching ? <FirstSight /> : null}{/* C-238: the hour, seen here the first time -- what is happening, and SPELLCRAFT */}
      {witching && above ? <AsAbove onClose={() => setAbove(false)} />   /* C-237: AS ABOVE SO BELOW, in place of CARE */
      : l.tired === "asleep" ? (
        <XStack marginTop={6}><CareKey label="Wake" lit onPress={() => care("wake", "Awake.")} ink={ink} /></XStack>
      ) : (
        <XStack gap={8} marginTop={6}>
          <CareKey label="Feed" onPress={() => care("feed", "Eaten.")} onLongPress={() => setMenu("feed")} ink={ink} />{/* C-279: feed, drink, train, sleep; THE MEALS: hold */}
          <CareKey label="Drink" onPress={() => care("water", "Drank.")} onLongPress={() => setMenu("water")} ink={ink} />
          <CareKey label="Learn" onPress={() => care("train", "Learned.")} ink={ink} />
          <CareKey label="Sleep" lit={l.tired === "drowsy"} onPress={() => care("sleep", "Asleep.")} ink={ink} />
        </XStack>
      )}
      {!ON_PHONE && l.tired !== "asleep" && !(witching && above) ? (   /* THE MEALS: a mouse does not hold -- the site's way in, as the widget's MENU */
        <XStack gap={16} marginTop={2}>
          <Text fontFamily="$mono" fontSize={12} letterSpacing={1} color="$color10" cursor="pointer" role="button" onPress={() => setMenu("feed")}>CHOOSE A MEAL ›</Text>
          <Text fontFamily="$mono" fontSize={12} letterSpacing={1} color="$color10" cursor="pointer" role="button" onPress={() => setMenu("water")}>CHOOSE A DRINK ›</Text>
        </XStack>) : null}
      {said ? <Small>{said}</Small> : null}
      {menu ? <MealPicker care={menu} onClose={() => setMenu(null)}
                          onPick={(f) => { setMenu(null); void care(menu, menu === "feed" ? `${f.emoji} ${f.name}, eaten.` : `${f.emoji} ${f.name}, drunk.`, f.id); }} /> : null}{/* THE MEALS, C-635, DRAFT */}
      <Under words={under || l.vesselUnder || l.maskUnder || ""} />{/* C-357 (5): CONTAINER -- a new form, the same one; C-357: THE MASK */}
      {witching ? <WitchingHour nickname={name} species={daemon.species} note={note} /> : null}
      <HalloweenNote h={halloween} masked={masked} name={name} />
    </Card>
    {talkCard}{/* the user, 2026-11-29: HOLD TO TALK right under the daemon, not a scroll away below ITS SONG */}
    <SongCard song={l.song} ink={ink} />{/* C-419: ITS SONG, every part so far */}
  </>);
}

// C-684: while it is held to talk, the mark over its head -- sound arriving, then a thought rising -- two frames, turn about
function useTalkMark(state: Talk["state"]) {
  const [f, setF] = useState(0);
  useEffect(() => {
    if (!state) return;
    const t = setInterval(() => setF((n) => 1 - n), 600);
    return () => clearInterval(t);
  }, [state]);
  return state ? (state === "listening" ? HEARD_MARKS : THINKING_MARKS)[f] : null;
}

// C-119, C-213: the picture's query -- its expression's shade, and the mouth open while it speaks
const artQuery = (expression: string | undefined, mouth: boolean) => {
  const q = [expression && expression !== "awake" ? `expression=${expression}` : "", mouth ? "mouth=open" : ""].filter(Boolean).join("&");
  return q ? `?${q}` : "";
};

// C-314 (the user, 2026-11-10): in THE CREATOR'S HOUR, the den open tells the companion once a morning -- seven mornings
// open THE EUDAIMON LAYER in the companion (server/src/psyche/dawns.ts; the hub checks the hour on its own clock). A forced dawn
// (</>) is never counted: only the real hour.
function useDawnKept(inHour: boolean) {
  const [k, setK] = useState<{ kept: number; needed: number; earned: boolean } | null>(null);
  useEffect(() => {
    if (!inHour || !creatorNow()) return;
    api<{ kept: number; needed: number; earned: boolean; now: boolean }>("/api/dawn/kept", {})
      .then((r) => { if (r.now) setK(r); }).catch(() => {});
  }, [inHour]);
  return inHour ? k : null;
}
