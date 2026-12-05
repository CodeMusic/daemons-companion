// DAEMON -- Yours (its life, care, TALK, SYNC, NEARBY, meetings), Party; the INDEX and the Routines are their own files. (C-157: out of App.tsx.)
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioRecorder } from "expo-audio";
import { creatorNow } from "../../server/src/psyche/witching";   // C-314: only the real hour keeps a dawn
import { File } from "expo-file-system";
import { keepStreamed, keepVoice, readingVoice, voiceFile } from "../platform/voiceFile";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Pressable } from "react-native";
import { Button, Input, Text, XStack, YStack } from "tamagui";
import { ACTS, castLine, playerId } from "../state/data";
import { DenStage, type Spiral } from "./Den";
import { KIND_COLOUR } from "./ReverieDoor";   // C-550: one colour a kind, the door's and the spirals'
import { onSleep, sleepState, type SleepState } from "../sound/sleepSession";   // C-555: a reverie playing -- spirals in its eyes
import { ALONE, api, LOCAL, MEETING, ON_PHONE, redrawWidgetNow, WIDGET } from "../platform/net";
import { Carried, Cast, Daemon, DeviceRow, IndexEntry, Life, Listen, Meeting, Message, Settings, Spoken, Today } from "../state/types";
import { Action, Art, Card, CareKey, careSound, Choice, Eyebrow, Segments, Small, whenSaid } from "../shared/ui/ui";
import { hearSettings, soundLevel } from "../sound/tuneSound";
import { IndexScreen } from "../shared/pages/Index";
import { OwnVoiceOverlay, ShimmerArt, useOwnVoice } from "../shared/pages/OwnVoice";   // C-303
import { RoutinesCard } from "./Routines";
import { SoundingsScreen } from "./Soundings";
import { DreamsScreen } from "./Dreams";   // C-200
import { MindScreen } from "./Mind";       // C-254
import { CreationsScreen } from "./Creations";   // C-358
import { followVoice, useMouth } from "../sound/speaking";   // C-213
import { MeetingsScreen } from "./Meetings";   // C-212
import { ReadsCard, Under } from "../shared/pages/Reads";   // C-203, C-204
import { AsAbove, HalloweenNote, HourCount, useAurora, useDawn, useDawnTone, useHalloween, useWitching, useWitchingLevel, WitchingHour } from "../shared/pages/Witching";   // C-236, C-237, C-240; T-519
import { FirstSight } from "../shared/pages/Hermetic";   // C-238
import { meshTalk, trailSaid } from "../platform/mesh";   // C-307
import { useApi, useFresh } from "../platform/useApi";
import { heardSync } from "../shared/ui/received";              // C-261
import type { Arrival } from "../../server/src/core";
import type { Care } from "../../server/src/damagotchi/care";   // C-266
import { pretendLife, useDev } from "../state/dev";
import { onLifeHeard } from "../state/lifeHeard";   // C-300
import { GIVEN, phraseMs, PROVISIONS, type Serving } from "./Provision";   // C-302
import { evolves, SongCard, songLine, type Singing } from "./OwnSong";    // C-418: TRAIN sings; C-419: ITS SONG
import { lesson as lessonOf, triedFor, type Tries } from "../../server/src/damagotchi/ownsong";
import { MealPicker } from "./Meals";   // THE MEALS, C-635
import { ownSongUri } from "../sound/ownSong";
import { WidgetSettings } from "./WidgetSettings";   // C-739
import { jingle } from "../sound/jingles";   // C-739
// C-327: the household space, as /api/device/state carries it (server/src/devices/household.ts)
type TogetherState = { device: string; side: "left" | "right"; since: string; until: string;
                       daemon: { slot: number; species: number; name: string; nickname: string; level: number; art: string; artKey: string } | null;
                       care: { kind: string; by: string; at: string; mine: boolean } | null };
import NIGHT from "../modules/daemons-night/index";                       // C-284: the phone's own night   // C-269: as </> sets its mood and care (C-275: in the </> tab)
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

export function LifeCard({ ink, name, daemon, talk }: { ink: string; name: string; daemon: Daemon; talk?: ReactNode }) {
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
    const again = () => api<Life>("/api/daemon/life").then(setL).catch(() => {});
    const off = onLifeHeard(again), t = setInterval(again, 30000);
    return () => { off(); clearInterval(t); };
  }, []);
  // C-327: another household device's daemon in this one's space -- read every few seconds, so a care given on the other
  // device is seen here too: its PROVISION in the middle and both daemons eating (each care once, by its time)
  const [together, setTogether] = useState<TogetherState | null>(null);
  const seenCare = useRef("");
  useEffect(() => {
    let on = true;
    const look = () => playerId().then((id) => api<{ together?: TogetherState }>(`/api/device/state?device=${encodeURIComponent(id)}`)).then((st) => {
      if (!on) return;
      const t = st.together ?? null;
      setTogether(t);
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
  if (!l) return talk ? <>{talk}</> : null;            // TALK still there while its day loads, or if it never does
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
          const uri = (sung?.part ? ownSongUri(sung.part, sung.before, 1, sung.tried) : null) ?? careSound(what, note);   // C-418: its song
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
        {/* C-739: the gear above the daemon -- WIDGET SETTINGS */}
        <Text role="button" aria-label="widget settings" fontSize={20} lineHeight={22} color="$color10" paddingLeft={12}
              onPress={() => { jingle("gear"); setGear(true); }}>⚙︎</Text>
      </XStack>
      {gear ? <WidgetSettings onClose={() => setGear(false)} /> : null}
      <YStack position="relative">
      <Pressable disabled={!witching && !halloween.on} onPress={() => witching ? setAbove(true) : setUnmasked((u) => !u)}
                 accessibilityLabel={witching ? "as above, so below" : halloween.on ? "the mask" : undefined}>{/* C-237: in the hour, a touch; C-240: the mask */}
      <DenStage species={daemon.species} asleep={l.tired === "asleep"} hop={hop} serving={serving} singing={singing} expression={masked ? null : shown.expression} thrive={l.thrive} witching={witching || halloween.on} shimmer={witching ? shimmer : 1} dawn={dawn.level} aurora={aurora ? sky.edition : null} both={sky.both} veiled={l.mask && !masked ? (l.maskEyes ?? []) : null} spiral={reverie.playing ? { eyes: l.eyes ?? null, colour: KIND_COLOUR[reverie.kind as keyof typeof KIND_COLOUR] ?? KIND_COLOUR.sleep, trend: reverie.trend, beat: reverie.beat ?? 6 } as Spiral : null}   // C-113, C-119; C-240: Halloween shimmers all day; C-357: THE MASK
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
      <Small>{`fed ${l.fed.today} of 3 · water ${l.watered.today} of 3${l.trained ? " · trained" : ""}${l.rested ? " · slept" : ""}`}</Small>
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
          <CareKey label="Train" onPress={() => care("train", "Trained.")} ink={ink} />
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
    {talk}{/* the user, 2026-11-29: HOLD TO TALK right under the daemon, not a scroll away below ITS SONG */}
    <SongCard song={l.song} ink={ink} />{/* C-419: ITS SONG, every part so far */}
  </>);
}
// C-266 (the user, 2026-11-01: "in the app in the daemon companion view you can see their stats, like mood, and the
// health ones"): how it is, and how it has been looked after -- each a bar, the care's words beside it (DRAFT). Weight is
// the one with a middle: its balance is the centre, thinner to the left, heavier to the right.
const CARE_ROWS: [string, (c: Care, mood: number) => number, (n: number) => string][] = [
  ["MOOD", (_, m) => m, (n) => (n >= 72 ? "good" : n >= 55 ? "fair" : "low")],
  ["REST", (c) => c.rest, (n) => (n >= 70 ? "rested" : n >= 40 ? "tired" : "worn out")],
  ["FED", (c) => 100 - c.hunger, (n) => (n >= 80 ? "full" : n >= 50 ? "peckish" : "hungry")],
  ["WATER", (c) => 100 - c.thirst, (n) => (n >= 80 ? "watered" : n >= 50 ? "dry" : "thirsty")],
  ["COMPANY", (c) => c.companionship, (n) => (n >= 80 ? "close" : n >= 50 ? "near" : "distant")],
];
// THE MEALS (C-636): HEALTH what lasts, ENERGY what it can do now, MANA what it can make of itself -- 50 where each rests
const MEASURE_ROWS: [string, "health" | "energy" | "mana", (n: number) => string][] = [
  ["HEALTH", "health", (n) => (n >= 65 ? "strong" : n >= 40 ? "steady" : "run down")],
  ["ENERGY", "energy", (n) => (n >= 65 ? "bright" : n >= 40 ? "even" : "flagging")],
  ["MANA", "mana", (n) => (n >= 65 ? "brimming" : n >= 40 ? "kept" : "spent")],
];
// the filled part in the day's colour ($color9): ink is the text-on-colour shade, near white on a light day, and drew the
// empty part as the bar (FED 35 read as 65)
function CareStats({ mood, care, measures }: { mood: number; care: Care; measures?: Life["measures"] }) {
  const bar = (n: number) => (
    <XStack flex={1} height={8} borderRadius={4} backgroundColor="$color4" overflow="hidden">
      <YStack width={`${Math.max(0, Math.min(100, n))}%`} backgroundColor="$color9" />
    </XStack>);
  const w = care.weight, weightWord = w <= -40 ? "thin" : w < -12 ? "lean" : w <= 12 ? "balanced" : w < 40 ? "plump" : "heavy";
  return (
    <YStack gap={4} marginTop={6} accessibilityLabel="its care">
      {CARE_ROWS.map(([label, of, word]) => { const n = of(care, mood); return (
        <XStack key={label} alignItems="center" gap={8}>
          <Text fontFamily="$mono" fontSize={10} width={62} color="$color11">{label}</Text>
          {bar(n)}
          <Text fontFamily="$mono" fontSize={10} width={64} color="$color10">{word(n)}</Text>
        </XStack>); })}
      {measures ? MEASURE_ROWS.map(([label, k, word]) => (   /* THE MEALS (C-636): beside FED and WATERED, DRAFT */
        <XStack key={label} alignItems="center" gap={8}>
          <Text fontFamily="$mono" fontSize={10} width={62} color="$color11">{label}</Text>
          {bar(measures[k])}
          <Text fontFamily="$mono" fontSize={10} width={64} color="$color10">{word(measures[k])}</Text>
        </XStack>)) : null}
      {measures?.owed.length ? <Text fontFamily="$mono" fontSize={10} color="$color10">{measures.owed.map((o) =>
        `${o.measure.toUpperCase()} ${o.amount > 0 ? "+" : ""}${o.amount} at ${new Date(o.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} (${o.food.toLowerCase()})`).join(" · ")}</Text> : null}
      <XStack alignItems="center" gap={8}>
        <Text fontFamily="$mono" fontSize={10} width={62} color="$color11">WEIGHT</Text>
        <XStack flex={1} height={8} borderRadius={4} backgroundColor="$color4" position="relative">
          <YStack position="absolute" left="50%" top={-2} bottom={-2} width={1} backgroundColor="$color9" />
          <YStack position="absolute" top={0} bottom={0} borderRadius={4} backgroundColor="$color9"
                  left={`${w < 0 ? 50 + w / 2 : 50}%`} width={`${Math.max(1, Math.abs(w) / 2)}%`} />
        </XStack>
        <Text fontFamily="$mono" fontSize={10} width={64} color="$color10">{weightWord}</Text>
      </XStack>
    </YStack>
  );
}

// C-119, C-213: the picture's query -- its expression's shade, and the mouth open while it speaks
const artQuery = (expression: string | undefined, mouth: boolean) => {
  const q = [expression && expression !== "awake" ? `expression=${expression}` : "", mouth ? "mouth=open" : ""].filter(Boolean).join("&");
  return q ? `?${q}` : "";
};
// a voice to play: the hub's base64, a kept file (platform/voiceFile.ts) played from where it is, or (C-317) a voice
// streamed from the hub, played from its link as it is made
export function useVoice() {
  const player = useAudioPlayer(null);
  return (v?: string | File | { stream: string } | null) => {
    if (!v) return;
    const uri = typeof v === "string" ? voiceFile("voice", v).uri : v instanceof File ? v.uri : v.stream;
    player.replace({ uri }); player.play();
    followVoice(player);                                   // C-213: its mouth moves while it speaks
  };
}

// C-66: push to talk -- hold TALK, say something, let go. The companion hears it (speech to text on the user's own
// server), the daemon answers as itself, and the INDEX voice says it.
export function TalkCard({ ink, name }: { ink: string; name: string }) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const speak = useVoice();
  const [state, setState] = useState<"" | "listening" | "thinking">("");
  const [said, setSaid] = useState<Spoken | null>(null);
  const [trail, setTrail] = useState("");   // C-307: which minds took part
  const [heard, setHeard] = useState<File | null>(null);   // the answer's voice, kept on the phone to hear again
  const answered = (r: Spoken) => {
    const f = r.audioBase64 && r.answer ? keepVoice(`talk:${r.answer}`, r.audioBase64) : null;
    setHeard(f); speak(f ?? r.audioBase64);
  };
  // C-317: a streamed answer played as it comes, and kept whole once it has all come, to hear again
  const streamed = (answer: string, stream: string) => {
    setHeard(null); speak({ stream });
    keepStreamed(`talk:${answer}`, stream).then((f) => { if (f) setHeard(f); });
  };
  const start = async () => {
    const ok = await requestRecordingPermissionsAsync();
    if (!ok.granted) { setSaid({ error: "The microphone is off for this app (Settings, then DAEMONS)." }); return; }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync(); recorder.record(); setState("listening");
  };
  const stop = async () => {
    if (state !== "listening") return;
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    if (!recorder.uri) { setState(""); return; }
    setState("thinking");
    try {
      // C-307: THE MIND -- heard, thought and said by whichever minds the ring allows; the words shown as soon as thought
      const uri = recorder.uri;
      const r = await meshTalk({ kind: "talk", name, recording: uri, audioBase64: () => new File(uri).base64(), audioMime: "audio/mp4" });
      setSaid(r); setTrail(trailSaid(r.trail)); setState("");
      const v = await r.voice;
      setTrail(trailSaid(r.trail));
      if (v?.stream && r.answer) streamed(r.answer, v.stream);
      else if (v?.audioBase64) answered({ ...r, audioBase64: v.audioBase64 });
    } catch (e) { setSaid({ error: (e as Error).message }); } finally { setState(""); }
  };
  return (
    <Card borderLeftWidth={6} borderLeftColor="$color9">
      <Eyebrow>{`TALK WITH ${name}`}</Eyebrow>
      <Button onPressIn={start} onPressOut={stop} backgroundColor={state === "listening" ? "$color9" : "$color3"}
              borderColor="$color9" disabled={state === "thinking"}>
        <Text color={state === "listening" ? ink : "$color12"} fontFamily="$mono" letterSpacing={1.5}>
          {state === "listening" ? "LISTENING…" : state === "thinking" ? "THINKING…" : "HOLD TO TALK"}
        </Text>
      </Button>
      {said?.heard ? <Small color="$color10">{`“${said.heard}”`}</Small> : null}
      {said?.answer ? <Text fontSize={16} lineHeight={24} color="$color12">{said.answer}</Text> : null}
      {said?.answer && trail ? <Small color="$color8">{trail}</Small> : null}{/* C-307, DRAFT */}
      {heard && state === "" ? <Action label="HEAR IT AGAIN" ink={ink} onPress={() => speak(heard)} /> : null}{/* DRAFT */}
      {said?.error ? <Small color="$color8">{said.error}</Small> : null}
    </Card>
  );
}

export function DaemonScreen({ ink, goSettings }: { ink: string; goSettings: () => void }) {
  const [seg, setSeg] = useState<"yours" | "party" | "index" | "routines" | "soundings" | "dreams" | "mind" | "meetings" | "creations">("yours");   // C-156; C-200 dreams; C-254 mind
  const [party, setParty] = useState<Daemon[] | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<{ species: number; name: string; category: string; entry: string; said?: string;
                                     mouth?: IndexEntry["mouth"] } | null>(null);
  const speak = useVoice();
  const telling = useOwnVoice();                           // C-303: the daemon's own telling, by a tap on its sprite
  const [reading, setReading] = useState(false);
  const readAloud = async (species: number) => {           // C-65: the INDEX entry, in the INDEX voice
    setReading(true);
    try { speak(await readingVoice({ species })); } catch { /* the card says nothing new */ }   // kept on the phone after the first time
    finally { setReading(false); }
  };
  const [note, setNote] = useState("");
  const [needPath, setNeedPath] = useState(false);   // C-30: SYNC with no save path set -> a modal that teaches it
  const [canPick, setCanPick] = useState(false);
  // C-116: the daemon this phone tends -- a party daemon AWAY if there is one, else the one its widget hosts, else the
  // first AWAY anywhere (C-103: most wait in a box, and the card was hidden for all of them)
  const [hosted, setHosted] = useState<Daemon | null>(null);
  const [own, setOwn] = useState(false);                 // the phone's own, as TODAY shows it, over any other away
  // C-416 (the user, 2026-11-18, by multiple choice): the widget follows the app. The app and its widget are one device
  // to the companion (the widget's id, asThisDevice), so the daemon shown here is the one that device carries; a phone
  // that carries none yet takes the first away that no other device has, here, so the widget draws the same one.
  const [choices, setChoices] = useState<{ me: string; away: Carried[]; now: number | null } | null>(null);
  const load = useCallback(() => {
    api<{ party: Daemon[] }>("/api/party").then((r) => { setParty(r.party); setError(""); }).catch((e) => setError(e.message));
    api<{ devices: DeviceRow[]; away: Carried[] }>("/api/devices").then(async (v) => {
      const mine = WIDGET ? await WIDGET.widgetId() : null;
      let own = v.devices.find((x) => x.id === mine)?.daemon ?? null;
      if (mine && !own && !ALONE) {
        const taken = new Set(v.devices.filter((x) => x.id !== mine && x.daemon).map((x) => x.daemon!.personality));
        const free = v.away.find((a) => !taken.has(a.personality));
        if (free) {
          const w = await api<{ devices: DeviceRow[]; away: Carried[] }>("/api/devices/carry", { id: mine, personality: free.personality }).catch(() => null);
          own = w?.devices.find((x) => x.id === mine)?.daemon ?? null;
          if (own) redrawWidgetNow();
        }
      }
      const d = own ?? v.away[0] ?? null;
      setHosted(d ? { ...d, friendship: 0, away: true, asked: false, holding: null } : null);
      setOwn(!!own);
      setChoices(mine && !ALONE ? { me: mine, away: v.away, now: own?.personality ?? null } : null);
    }).catch(() => {});
  }, []);
  const carryHere = async (personality: number | null) => {   // C-416: this phone's daemon, and so its widget's
    if (!choices) return;
    await api("/api/devices/carry", { id: choices.me, personality }).catch(() => {});
    redrawWidgetNow(); load();
  };
  const fresh = useFresh();   // C-344: a fresher answer read again in place
  useEffect(load, [load, fresh]);
  // C-21: the one SYNC. It reads the save, receives or returns a daemon if the game asked, links the save (so the
  // game shows SEND), and settles a daemon brought home without the app. Close the game first.
  const doSync = async () => {
    const r = await api<{ sameGame: boolean; firstSave: boolean; married: { name: string }; received: string[];
                          returned: string[]; refused: string[]; firstLink: boolean; recalledSeen: boolean;
                          grew: { nickname: string; exp: number; from: number; to: number } | null;
                          backup: string | null; casino: { won: number; spins: number; from: number; to: number } | null;
                          player?: string; arrivals?: Arrival[] }>("/api/sync", {});
    heardSync(r);                                               // C-261: RECEIVED, for what it brought
    const said: string[] = [];
    if (!r.sameGame) said.push(`This save belongs to a different game. Your companion hosts daemons from ${r.married.name}'s.`);
    if (r.firstLink) said.push("Linked. Your game now offers SEND in a daemon's menu.");
    r.received.forEach((n) => said.push(`${n} is with your device now.`));
    r.returned.forEach((n) => said.push(`${n} is home.`));
    r.refused.forEach((n) => said.push(n));                     // T-397: the server says why, whole
    if (r.recalledSeen) said.push("The daemon you brought home in the game is settled here too.");
    if (r.casino) {                                             // C-149: the CASINO's coins, written into the save's money (DRAFT)
      const c = r.casino, spins = `${c.spins} spin${c.spins === 1 ? "" : "s"}`;
      said.push(c.to === c.from && c.won > 0 ? `The CASINO won ${c.won.toLocaleString()} over ${spins}, but your MONEY is already full.`
        : c.won >= 0 ? `The CASINO won ${c.won.toLocaleString()} over ${spins}: MONEY ${c.from.toLocaleString()} to ${c.to.toLocaleString()}.`
        : `The CASINO lost ${(-c.won).toLocaleString()} over ${spins}: MONEY ${c.from.toLocaleString()} to ${c.to.toLocaleString()}.`);
    }
    if (r.grew) said.push(r.grew.to > r.grew.from ? `${r.grew.nickname} came home grown: level ${r.grew.from} to ${r.grew.to}.`
                                                  : `${r.grew.nickname} came home with ${r.grew.exp} more experience.`);   // C-45
    // C-111: on a phone alone the game's save changed here -- it goes back to Delta, or the game never sees it
    if (ALONE && r.backup) said.push("Now give the save back to Delta: Save to Files, then in Delta, hold the game and Import Save File.");
    setNote(said.length ? said.join(" ") : "Synced. Nothing was waiting.");
    load();
    if (ALONE) redrawWidgetNow();
    if (ALONE && r.backup) await LOCAL!.shareSave().catch(() => {});
  };
  // C-30: before syncing, make sure a save is set. If not, teach it rather than fail.
  // Reviewed 2026-10-04: a SYNC that fails (a file that is not a DAEMONS save, a save the game is still writing) used
  // to fail silently; now it says why. And the check is that the file IS a save, not merely that it exists.
  const syncNow = async () => {
    try {
      const s = await api<Settings>("/api/settings");
      setCanPick(s.canPick);
      if (!s.valid) { setNeedPath(true); return; }
      await doSync();
    } catch (e) { setNote(`SYNC did not finish: ${(e as Error).message}`); }
  };
  const pickAndSync = async () => {
    try {
      const r = await api<Settings & { picked: string | null }>("/api/settings/pick", {});
      if (r.picked && r.valid) { setNeedPath(false); await doSync(); }
      else if (r.picked) setNote("That file is not a DAEMONS save. Choose the .sav the game writes.");
    } catch (e) { setNote(`Could not set the save: ${(e as Error).message}`); }
  };
  // The SYNC card is always shown -- when no save is set yet, SYNC is how the user is taught to set one (C-30).
  const asked = party?.some((d) => d.asked) ?? false;
  const away = (own ? hosted : null) ?? party?.find((d) => d.away) ?? hosted ?? undefined;
  return (
    <YStack gap={14}>
      <Segments value={seg} onChange={setSeg} options={[["yours", "Yours"], ["party", "Party"], ["index", "INDEX"], ["routines", "Routines"], ["soundings", "SOUNDINGS"], ["dreams", "DREAMS"], ["meetings", "MEETINGS"]]} />
      {seg === "index" ? <IndexScreen ink={ink} /> : null}
      {seg === "soundings" ? <SoundingsScreen /> : null}
      {seg === "dreams" ? <DreamsScreen ink={ink} /> : null}
      {seg === "mind" ? <MindScreen /> : null}
      {seg === "meetings" ? <MeetingsScreen ink={ink} /> : null}
      {seg === "creations" ? <CreationsScreen ink={ink} onClose={() => setSeg("yours")} /> : null}{/* C-358 */}
      {seg === "routines" ? <RoutinesCard ink={ink} daemon={away && !ALONE ? { nickname: away.nickname, slot: away.slot ?? null } : null} /> : null}{/* IT SINGS, THE EASEL, SLEEP SOUNDS: its routines */}
      {seg === "yours" ? (<>
      {away ? <LifeCard ink={ink} name={away.nickname} daemon={away}
                        talk={ON_PHONE && !ALONE ? <TalkCard ink={ink} name={away.nickname} /> : null} /> : null}
      {choices && choices.away.length > 1 ? (
        <YStack gap={4}>
          <Small>On this phone and its widget. DRAFT</Small>
          <Choice<number | null> value={choices.now} ink={ink} onPick={carryHere}
            options={[...choices.away.map((a): [number | null, string] => [a.personality, a.nickname || a.name]), [null, "None"]]} />
        </YStack>
      ) : null}{/* C-416 */}
      {away ? <Text fontFamily="$mono" fontSize={13} letterSpacing={2} fontWeight="700" color={ink} cursor="pointer" role="link"
                    onPress={() => setSeg("mind")}>{"THE MIND ›"}</Text> : null}{/* C-254: a look around its mind, DRAFT */}
      <Text fontFamily="$mono" fontSize={13} letterSpacing={2} fontWeight="700" color={ink} cursor="pointer" role="link"
            onPress={() => setSeg("creations")}>{"ITS GALLERIES ›"}</Text>{/* C-358: what the daemons made -- songs, paintings, sleep sounds; making them is in ROUTINES. DRAFT */}
      {needPath ? (
        <Card borderColor="$color9" borderLeftWidth={6} borderLeftColor="$color9">
          <Eyebrow>FIRST, YOUR SAVE</Eyebrow>
          <Small>To sync, the app needs your DAEMONS save (a .sav file). From an emulator, it is the .sav beside the ROM; from a cartridge, pull the save to your computer first.</Small>
          <XStack gap={8} flexWrap="wrap" marginTop={4}>
            {canPick ? <Action label="Choose a save…" onPress={pickAndSync} ink={ink} /> : null}
            <Action label="Settings" onPress={() => { setNeedPath(false); goSettings(); }} ink={ink} />
          </XStack>
        </Card>
      ) : null}
      <Card borderColor={asked ? "$color9" : "$color5"}>
        <Small>{asked ? "The game is asking. Close it first, then SYNC." : "Close the game, then SYNC to bring your save across."}</Small>
        <Action label="SYNC" onPress={syncNow} ink={ink} />
      </Card>
      {note ? <Small>{note}</Small> : null}
      {error && !needPath ? <Small color="$color8">{error}</Small> : null}
      <NearbyCard ink={ink} />
      <MeetingsCard />
      <ReadsCard />
      </>) : null}
      {seg === "party" ? (<>
      <XStack flexWrap="wrap" gap={12}>
        {(party ?? []).map((d) => (
          <YStack key={d.slot} width={150} alignItems="center" backgroundColor="$color1" borderWidth={1}
                  borderColor="$color5" borderRadius={4} padding={10} gap={2} opacity={d.away ? 0.45 : 1}
                  cursor="pointer" hoverStyle={{ borderColor: "$color9" }} role="button"
                  onPress={() => api<any>(`/api/species/${d.species}`).then((x) => setOpen({ species: d.species, name: x.name, category: x.category, entry: x.entry, said: x.said, mouth: x.mouth }))}>
            <Art path={`/art/party/${d.slot}.png`} size={128} />
            <Text fontFamily="$mono" fontSize={13} fontWeight="700" color="$color12">{d.nickname}</Text>
            <Small>{d.name} · L{d.level}</Small>
            {d.away ? <Small color="$color10">ON YOUR DEVICE</Small> : null}
            {d.holding ? <Small>holding {d.holding}</Small> : null}
            {d.spirits?.words ? <Small color="$color10">{d.spirits.words}</Small> : null}{/* DAEMONS T-519: as the game's summary says it */}
            {d.asked ? <Small color="$color10">{d.away ? "ASKED HOME" : "ASKED TO GO"}</Small> : null}
          </YStack>
        ))}
      </XStack>
      {open ? (
        <Card borderColor="$color9" position="relative" overflow="hidden">
          {/* C-303 (DAEMONS T-522; the user, 2026-11-06): the card shows the record and reads it in the INDEX voice; the
              daemon's own telling is the sprite's -- it shimmers, and a tap lays the daemon over the card to say it. */}
          <XStack gap={12} alignItems="center">
            <ShimmerArt path={`/art/species/${open.species}.png`} size={64} on={!!open.said && !telling.told && !reading}
                        onPress={() => telling.speak(open.species, open.said!)} />
            <YStack flex={1}><Eyebrow>{open.name} · {open.category} DAEMON</Eyebrow></YStack>
          </XStack>
          <Text fontSize={16} lineHeight={24} color="$color12">{open.entry}</Text>
          {ON_PHONE ? <Action label={reading ? "Reading…" : "Read aloud"} onPress={() => { if (!telling.told) readAloud(open.species); }} ink={ink} /> : null}
          {telling.failed ? <Small color="$color8">{telling.failed}</Small> : null}
          {telling.told?.species === open.species ? (
            <OwnVoiceOverlay species={open.species} art={`/art/species/${open.species}.png`} name={open.name} mouth={open.mouth} phase={telling.told.phase}
                             onStop={telling.stop} onGone={telling.gone} />
          ) : null}
        </Card>
      ) : null}
      </>) : null}
    </YStack>
  );
}
// C-154 (the user, 2026-10-18: "all devices (even if not in casino) should get the notifications (either messages, daemons
// moves, or casino)"): what another daemon says or does -- a word, an act, a JACKPOT -- shown on every tab as it arrives,
// not only on NEARBY. Asked every 15 s; the first answer only learns what is already there. A tap opens NEARBY.
export const NEWS_SEEN = new Set<string>();

export let newsPrimed = false;

export function useNews(onTap: () => void, ink = "#fbfaf6") {
  const [news, setNews] = useState<{ id: string; line: string } | null>(null);
  useEffect(() => {
    let gone: ReturnType<typeof setTimeout> | null = null;
    const ask = () => api<{ items: Cast[] }>("/api/broadcasts").then((r) => {
      const fresh = r.items.filter((c) => !NEWS_SEEN.has(c.id));
      fresh.forEach((c) => NEWS_SEEN.add(c.id));
      const theirs = fresh.filter((c) => !c.mine);
      if (newsPrimed && theirs.length) {
        const c = theirs[theirs.length - 1];
        setNews({ id: c.id, line: castLine(c) + (theirs.length > 1 ? `  (+${theirs.length - 1})` : "") });
        if (gone) clearTimeout(gone);
        gone = setTimeout(() => setNews(null), 7000);
      }
      newsPrimed = true;
    }).catch(() => {});
    ask();
    const t = setInterval(ask, 15000);
    return () => { clearInterval(t); if (gone) clearTimeout(gone); };
  }, []);
  const banner = news ? (
    <XStack position="absolute" left={16} right={16} top={ON_PHONE ? 122 : 112} alignItems="center" gap={10} padding={14}
            borderRadius={10} backgroundColor="$color9" maxWidth={720} alignSelf="center" cursor="pointer" role="button"
            onPress={() => { setNews(null); onTap(); }}>
      <Text fontFamily="$mono" fontSize={11} letterSpacing={1.5} color={ink}>NEARBY</Text>
      <Text flex={1} fontSize={14} fontWeight="700" color={ink}>{news.line}</Text>
    </XStack>
  ) : null;
  return banner;
}

export function NearbyCard({ ink }: { ink: string }) {
  const [items, setItems] = useState<Cast[]>([]);
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const load = useCallback(() => { api<{ items: Cast[] }>("/api/broadcasts").then((r) => setItems(r.items)).catch(() => {}); }, []);
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [load]);
  // C-141: while NEARBY is open the phone also listens by Bluetooth, and a send goes out as the boards' pieces too
  useEffect(() => { MEETING?.listenForCasts(true); return () => { MEETING?.listenForCasts(false); }; }, []);
  const send = async (body: object) => {
    try {
      const r = await api<{ cast?: { id: string; kind: "say" | "act" | "reply"; species: number; name: string; text?: string; act?: string; replyTo?: string } }>("/api/broadcast", body);
      if (r?.cast) MEETING?.burst(r.cast);
      setNote(""); load();
    }
    catch (e) { setNote((e as Error).message); }                 // e.g. no daemon is away to say it
  };
  const answered = (id: string) => items.some((o) => o.replyTo === id && o.mine);
  return (
    <Card>
      <Eyebrow>NEARBY</Eyebrow>
      {items.length ? items.slice(-8).map((c) => (
        <XStack key={c.id} alignItems="center" gap={8} justifyContent="space-between">
          <Text flex={1} fontSize={15} lineHeight={21} color={c.mine ? "$color10" : "$color12"}>{castLine(c)}</Text>
          {c.kind === "act" && !c.mine && !answered(c.id)
            ? <Action label="Answer" ink={ink} onPress={() => send({ kind: "reply", act: c.act, replyTo: c.id })} /> : null}
        </XStack>
      )) : <Small>Nothing said yet.</Small>}
      <XStack gap={8} alignItems="center" marginTop={6}>
        <Input flex={1} value={text} maxLength={40} onChangeText={setText} placeholder="Say something to every daemon nearby"
               backgroundColor="$color1" borderColor="$color6" color="$color12" fontSize={14}
               onSubmitEditing={() => { if (text.trim()) { send({ kind: "say", text: text.trim() }); setText(""); } }} />
        <Action label="Say" ink={ink} onPress={() => { if (text.trim()) { send({ kind: "say", text: text.trim() }); setText(""); } }} />
      </XStack>
      <XStack gap={6} flexWrap="wrap">
        {ACTS.acts.map((a) => <Action key={a.code} label={a.label} ink={ink} onPress={() => send({ kind: "act", act: a.code })} />)}
      </XStack>
      {note ? <Small color="$color10">{note}</Small> : null}
    </Card>
  );
}

export function MeetingsCard() {
  const [m] = useApi<{ meetings: Meeting[]; messages?: Message[]; heardOurs: { at: string } | null; lastListen: Listen }>("/api/meetings");
  if (!m) return null;
  return (
    <Card borderColor="$color5">
      <Eyebrow>MET NEARBY</Eyebrow>
      {m.meetings.length ? m.meetings.map((x, i) => (
        <XStack key={i} gap={10} alignItems="center">
          {x.art ? <Art path={x.art} size={48} /> : <YStack width={48} height={48} />}
          <YStack flex={1}>
            <Text fontFamily="$mono" fontSize={13} fontWeight="700" color="$color12">{x.name}</Text>
            <Small>{whenSaid(x.at)}{x.how === "lora" ? (x.hops ? ` · over LoRa, passed on by ${x.hops === 1 ? "a board" : "two boards"}` : " · over LoRa") : ""} · {x.written ? "in your INDEX" : "in your INDEX after the next SYNC"}</Small>
          </YStack>
        </XStack>
      )) : <Small>No one yet. A meeting needs another companion nearby: someone else's handheld, or the app on someone else's phone.</Small>}
      {m.messages?.length ? (
        <YStack gap={4} marginTop={6}>
          <Eyebrow>WAVES AND WORDS</Eyebrow>
          {m.messages.map((x, i) => (
            <Small key={i} color="$color11">
              {x.dir === "in" ? `${x.name}${x.ours ? " (one of yours)" : ""} ${x.kind === "wave" ? "waved" : `said “${x.text}”`}`
                              : `${x.name} ${x.kind === "wave" ? "waved at" : `said “${x.text}” to`} ${x.peer === "00000000" ? "everyone nearby" : "a daemon nearby"}`}
              {" · "}{whenSaid(x.at)}{x.hops ? " · passed on" : ""}
            </Small>
          ))}
        </YStack>
      ) : null}
      {m.lastListen || m.heardOurs ? (
        <Small color="$color8">
          {m.lastListen ? `Last listen ${whenSaid(m.lastListen.at)}: ${m.lastListen.started ? `${m.lastListen.devices} devices heard` : "the radio was busy"}.` : ""}
          {m.heardOurs ? ` Your phone and handheld last heard each other ${whenSaid(m.heardOurs.at)}.` : ""}
        </Small>
      ) : null}
    </Card>
  );
}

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
