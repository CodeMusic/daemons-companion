// the INDEX -- every entry the save holds, NATIVE, OPUS's margins, LISTEN. (C-157: out of App.tsx.)
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { readingVoice, voiceExt } from "../../platform/voiceFile";
import { useEffect, useRef, useState } from "react";
import { Text, XStack, YStack } from "tamagui";
import { api, apiLater, ON_PHONE } from "../../platform/net";
import { Index, Reading, Spoken } from "../../state/types";
import { Art, Card, Eyebrow, Small } from "../ui/ui";
import { ListenControl } from "../ui/listenControl";   // C-752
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
                                 onListen={() => { if (!own.told && !voice.reading) sung.sing(`ix-${e.species}`, songOf(e.species, e.shiny), shares(e), 0, { species: e.species, shiny: !!e.shiny }); }}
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
