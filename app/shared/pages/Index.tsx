// the INDEX -- every entry the save holds, NATIVE, OPUS's margins, LISTEN. (C-157: out of App.tsx.)
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { readingVoice, voiceExt } from "../../platform/voiceFile";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { Spinner, Text, XStack, YStack } from "tamagui";
import { api, apiLater, ON_PHONE } from "../../platform/net";
import { Index, Reading, Spoken } from "../../state/types";
import { Art, Card, Eyebrow, Small } from "../ui/ui";
import { useApi } from "../../platform/useApi";
import { OwnVoiceOverlay, ShimmerArt, useOwnVoice } from "./OwnVoice";   // C-303: the daemon tells of itself
import { songOf } from "../../../server/src/damagotchi/ownsong";
import { SongStaves, useSinging } from "../ui/staff";   // C-419: SONG for CRY -- the INDEX sings
import { useDev } from "../../state/dev";
import { PaletteIcon, PaletteWindow, paletteFor } from "./PaletteWindow";   // C-490: DEVELOPER MODE's palette
export function useIndexReader() {
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const [reading, setReading] = useState<Reading>(null);
  const [failed, setFailed] = useState("");
  const turn = useRef(0);                                  // a stopped request's answer is recognised and dropped
  useEffect(() => { if (status.didJustFinish) setReading((r) => (r?.phase === "speaking" ? null : r)); }, [status.didJustFinish]);
  const listen = async (species: number) => {
    if (reading) return;
    const mine = ++turn.current;
    setFailed(""); setReading({ species, phase: "making" });
    try {
      let uri: string;
      if (ON_PHONE) {                       // the phone: the voice kept from the first time, else the hub's, kept
        const f = await readingVoice({ species });
        if (turn.current !== mine) return;
        if (!f) { setFailed("No voice came back."); setReading(null); return; }   // DRAFT
        uri = f.uri;
        await setAudioModeAsync({ playsInSilentMode: true });
      } else {                              // the site plays it as it came
        const r = await apiLater<Spoken>("/api/ai/speak", { species });   // C-180
        if (turn.current !== mine) return;
        if (!r.audioBase64) { setFailed(r.error ?? "No voice came back."); setReading(null); return; }
        uri = `data:audio/${voiceExt(r.audioBase64) === "wav" ? "wav" : "mpeg"};base64,${r.audioBase64}`;
      }
      player.replace({ uri }); player.play();
      setReading({ species, phase: "speaking" });
    } catch (e) { if (turn.current === mine) { setFailed((e as Error).message); setReading(null); } }
  };
  const stop = () => { turn.current++; player.pause(); setReading(null); };
  return { reading, failed, listen, stop };
}

// LISTEN (a play mark in a ring), the spinner with its stop square, and HUSH -- each a ring and a word, so the control
// keeps its place and its size as it changes.
// C-303: `gear` is the INDEX's own LISTEN -- the play mark in a cog, because what reads the record is the device.
const COG = [0, 45, 90, 135];
export function ListenControl({ phase, onListen, onStop, ink, gear = false, ring: tint = "$color9", word = "$color12", label = "LISTEN" }: { phase: "making" | "speaking" | null; onListen: () => void;
                                                           onStop: () => void; ink: string; gear?: boolean; ring?: string; word?: string; label?: string }) {   // C-309: ring, word -- a book's own colours; C-419: label, SONG or SING
  const Word = ({ children }: { children: string }) =>
    <Text fontFamily="$mono" fontSize={12} letterSpacing={1.5} color={word}>{children}</Text>;
  const ring = { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" } as const;
  if (phase === "making") return (
    <XStack alignItems="center" gap={10} role="button" aria-label="Stop" cursor="pointer" onPress={onStop}>
      <YStack {...ring}>
        <Spinner size="large" color={tint} position="absolute" />
        <View style={{ width: 12, height: 12, borderRadius: 2, backgroundColor: "#888" }} />
      </YStack>
      <Word>STOP</Word>
    </XStack>
  );
  if (phase === "speaking") return (
    <XStack alignItems="center" gap={10} role="button" aria-label="Hush" cursor="pointer" onPress={onStop}>
      <YStack {...ring} borderWidth={2} borderColor={tint}>
        <XStack gap={3} alignItems="flex-end">
          {[8, 14, 10].map((h, i) => <YStack key={i} width={3} height={h} borderRadius={1} backgroundColor={tint} />)}
        </XStack>
      </YStack>
      <Word>HUSH</Word>
    </XStack>
  );
  return (
    <XStack alignItems="center" gap={10} role="button" aria-label={label[0] + label.slice(1).toLowerCase()} cursor="pointer" onPress={onListen}>
      <YStack {...ring} backgroundColor={gear ? "transparent" : tint}>
        {gear ? (<>
          {COG.map((a) => (   // four bars through the middle: eight teeth
            <YStack key={a} position="absolute" width={9} height={44} borderRadius={2} backgroundColor={tint} rotate={`${a}deg`} />
          ))}
          <YStack position="absolute" width={34} height={34} borderRadius={17} backgroundColor={tint} />
        </>) : null}
        <View style={{ width: 0, height: 0, marginLeft: 4, borderTopWidth: 8, borderBottomWidth: 8, borderLeftWidth: 13,
                       borderTopColor: "transparent", borderBottomColor: "transparent", borderLeftColor: ink }} />
      </YStack>
      <Word>{label}</Word>
    </XStack>
  );
}

export function IndexScreen({ ink }: { ink: string }) {
  const [ix, , error] = useApi<Index>("/api/index");
  const [open, setOpen] = useState<number | null>(null);
  const voice = useIndexReader();
  const own = useOwnVoice();                               // C-303: the daemon's own telling, by a tap on its sprite
  // C-419 (DAEMONS T-595; the user, 2026-11-18: "in the index you can still look at a past form (in app or game) and hear
  // its song"): SONG -- its line's parts, a past form's whole and its own as the one carried (else the first held) knows it
  const sung = useSinging();                               // it stops as the page goes: its player is released (C-440)
  const dev = useDev();                                    // C-490: DEVELOPER MODE shows each opened entry's palette
  const [paletteOf, setPaletteOf] = useState<number | null>(null);
  const busy = voice.reading !== null || own.told !== null || sung.singing !== null;
  if (error) return <Small>{error}</Small>;
  if (!ix) return <Small>Loading…</Small>;
  const flat = (s: string) => s.replace(/\n/g, " ");      // the game's line breaks are for its own window
  // C-419: each part's share -- the earlier parts whole, its own as the INDEX says it is known (1, whole, held by no one)
  const shares = (e: Index["entries"][number]) => songOf(e.species).map((_, i, all) => (i < all.length - 1 ? 1 : e.song ?? 1));
  return (
    <YStack gap={10}>
      <Card>
        <Eyebrow>THE INDEX</Eyebrow>
        <Text fontSize={20} fontWeight="600" color="$color12">{ix.seen} seen · {ix.bound} bound</Text>
        {ix.opus ? <Small>OPUS is in your bag: where it has written beside an entry, it is shown.</Small> : null}
      </Card>
      {ix.entries.map((e) => (
        // C-186: the card in its colour once gleaned (the user's rule: type match, server/src/game/save/index.ts), grey till then
        <Card key={e.national} padding={12} cursor={e.bound && !busy ? "pointer" : "default"}
              position="relative" overflow="hidden"   // C-303: the daemon's overlay is laid over this card, and no further
              borderLeftWidth={6} borderLeftColor={e.colour?.hex ?? "$color6"}
              opacity={busy && open !== e.national ? 0.45 : 1}
              onPress={() => e.bound && !busy && setOpen(open === e.national ? null : e.national)}>
          <XStack gap={12} alignItems="center">
            {/* C-303: opened, a daemon with something to say of itself shimmers; a tap on it and it says so */}
            {e.art ? <ShimmerArt path={e.art} size={64} on={open === e.national && !!e.said && !busy}
                                 onPress={() => own.speak(e.species, e.said!)} /> : null}
            <YStack flex={1}>
              {/* C-310: a daemon with seasonal forms says which season it is shown in (DRAFT) */}
              <Text fontFamily="$mono" fontSize={11} color="$color10">{`No. ${String(e.national).padStart(3, "0")}${e.season ? ` · ${e.season.toUpperCase()}` : ""}`}</Text>
              <Text fontSize={16} fontWeight="600" color="$color12">{e.name}</Text>
              {e.bound ? <Small>{`${e.category} · ${(e.types ?? []).join(" / ")}`}</Small> : <Small>Seen</Small>}
            </YStack>
            {e.margin ? <Text fontFamily="$mono" fontSize={11} color="$color9">MARGIN</Text> : null}
            {dev.on && e.bound && open === e.national && paletteFor(e.national, e.types, ix.hemisphere) ? (
              <PaletteIcon rows={paletteFor(e.national, e.types, ix.hemisphere)!} label={`${e.name}'s palette`}
                           onPress={() => setPaletteOf(e.national)} />
            ) : null}
          </XStack>
          {open === e.national ? (
            <YStack gap={8} marginTop={8}>
              <Text fontSize={15} lineHeight={22} color="$color12">{flat(e.entry ?? "")}</Text>
              <XStack gap={22} flexWrap="wrap" rowGap={8}>
                {e.entry ? (
                  <ListenControl phase={voice.reading?.species === e.species ? voice.reading.phase : null} ink={ink} gear
                                 onListen={() => { if (!own.told && !sung.singing) voice.listen(e.species); }} onStop={voice.stop} />
                ) : null}
                {e.song !== undefined && songOf(e.species).length ? (   /* C-419: SONG, where the game had its cry */
                  <ListenControl label="SONG" phase={sung.singing === `ix-${e.species}` ? sung.phase : null} ink={ink}
                                 onListen={() => { if (!own.told && !voice.reading) sung.sing(`ix-${e.species}`, songOf(e.species, e.shiny), shares(e)); }}
                                 onStop={sung.hush} />
                ) : null}
              </XStack>
              {sung.failed && open === e.national ? <Small color="$color8">{sung.failed}</Small> : null}
              {e.song !== undefined && songOf(e.species).length ? (
                <SongStaves parts={songOf(e.species, e.shiny)} shares={shares(e)} at={sung.singing === `ix-${e.species}` ? sung.at : null} />
              ) : null}
              {voice.failed && open === e.national ? <Small color="$color8">{voice.failed}</Small> : null}
              {own.failed && open === e.national ? <Small color="$color8">{own.failed}</Small> : null}
              {e.native?.length ? (   /* T-407: NATIVE, as the game's area page says it */
                <YStack gap={2}>
                  <Eyebrow>NATIVE</Eyebrow>
                  {e.native.map((n) => <Text key={n} fontFamily="$mono" fontSize={13} color="$color11">{n}</Text>)}
                </YStack>
              ) : null}
              {e.margin ? (
                <YStack borderLeftWidth={3} borderLeftColor={e.colour?.hex ?? "$color6"} paddingLeft={10}>
                  <Text fontSize={14} lineHeight={21} fontStyle="italic" color="$color11">{flat(e.margin.text)}</Text>
                </YStack>
              ) : null}
            </YStack>
          ) : null}
          {paletteOf === e.national && paletteFor(e.national, e.types, ix.hemisphere) ? (
            <PaletteWindow name={e.name} national={e.national} rows={paletteFor(e.national, e.types, ix.hemisphere)!}
                           onClose={() => setPaletteOf(null)} />
          ) : null}
          {own.told?.species === e.species && e.art ? (
            <OwnVoiceOverlay species={e.species} art={e.art} name={e.name} mouth={e.mouth} phase={own.told.phase}
                             onStop={own.stop} onGone={own.gone} />
          ) : null}
        </Card>
      ))}
    </YStack>
  );
}
