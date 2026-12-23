// the INDEX -- every entry the save holds, NATIVE, OPUS's margins, LISTEN. (C-157: out of App.tsx.)
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { readingVoice, voiceExt } from "../../platform/voiceFile";
import { memo, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Text, XStack, YStack } from "../pad/controls";
import { api, apiLater, ON_PHONE } from "../../platform/net";
import { Index, Reading, Spoken } from "../../state/types";
import type { Telling } from "./OwnVoice";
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
  // C-419: each part's share -- the earlier parts whole, its own as the INDEX says it is known (1, whole, held by no one)
  const shares = (e: Index["entries"][number]) => songOf(e.species).map((_, i, all) => (i < all.length - 1 ? 1 : e.song ?? 1));
  const busy = voice.reading !== null || own.told !== null || sung.singing !== null;
  // C-802: what a row does, always the latest, in one object that never changes -- so a row is drawn again only when
  // what it shows changes. A song's place moved every 60 ms and every card in the INDEX was drawn again with it.
  // Set after each render, before anything can be pressed (a ref is not written while drawing).
  const h = useRef<RowHandlers>(null as unknown as RowHandlers);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- on every render, by design; setPaletteOf is handed on, not called
  useLayoutEffect(() => { h.current = {
    toggle: (n) => setOpen(open === n ? null : n),
    speak: own.speak, palette: setPaletteOf, stopVoice: voice.stop, hush: sung.hush, ownStop: own.stop, ownGone: own.gone,
    listen: (species) => { if (!own.told && !sung.singing) voice.listen(species); },
    sing: (e) => { if (!own.told && !voice.reading) sung.sing(`ix-${e.species}`, songOf(e.species, e.shiny), shares(e), 0, { species: e.species, shiny: !!e.shiny }, e.how); },
  }; });
  if (error) return <Small>{error}</Small>;
  if (!ix) return <Small>Loading…</Small>;
  return (
    <YStack gap={10}>
      <Card>
        <Eyebrow>THE INDEX</Eyebrow>
        <Text fontSize={20} fontWeight="600" color="$color12">{ix.seen} seen · {ix.bound} bound</Text>
        {ix.opus ? <Small>OPUS is in your bag: where it has written beside an entry, it is shown.</Small> : null}
      </Card>
      {ix.entries.map((e) => {
        const key = `ix-${e.species}`, isOpen = open === e.national, here = sung.singing === key ? sung.at : null;
        return (
          <IndexRow key={e.national} e={e} ink={ink} hemisphere={ix.hemisphere} isOpen={isOpen} busy={busy} devOn={dev.on}
                    paletteOpen={paletteOf === e.national} h={h}
                    reading={voice.reading?.species === e.species ? voice.reading.phase : null}
                    singing={sung.singing === key ? sung.phase : null} atPart={here?.part ?? null} atNote={here?.note ?? null}
                    told={own.told?.species === e.species ? own.told.phase : null}
                    sungFailed={isOpen ? sung.failed : ""} voiceFailed={isOpen ? voice.failed : ""} ownFailed={isOpen ? own.failed : ""} />
        );
      })}
    </YStack>
  );
}

// C-802: one entry of the INDEX, drawn again only when what it shows changes (memo: every prop is a value, or `h`)
type Entry = Index["entries"][number];
type RowHandlers = {
  toggle: (national: number) => void; speak: (species: number, said: string) => void; palette: (national: number | null) => void;
  listen: (species: number) => void; stopVoice: () => void; sing: (e: Entry) => void; hush: () => void;
  ownStop: () => void; ownGone: () => void;
};
type RowProps = {
  e: Entry; ink: string; hemisphere: Index["hemisphere"]; isOpen: boolean; busy: boolean; devOn: boolean; paletteOpen: boolean;
  reading: NonNullable<Reading>["phase"] | null; singing: "making" | "speaking" | null; atPart: number | null; atNote: number | null;
  told: NonNullable<Telling>["phase"] | null; sungFailed: string; voiceFailed: string; ownFailed: string;
  h: RefObject<RowHandlers>;
};
const IndexRow = memo(function IndexRow({ e, ink, hemisphere, isOpen, busy, devOn, paletteOpen, reading, singing, atPart, atNote,
                                         told, sungFailed, voiceFailed, ownFailed, h }: RowProps) {
  const flat = (s: string) => s.replace(/\n/g, " ");      // the game's line breaks are for its own window
  const shares = songOf(e.species).map((_, i, all) => (i < all.length - 1 ? 1 : e.song ?? 1));
  return (
    <Card padding={12} cursor={e.bound && !busy ? "pointer" : "default"}
          position="relative" overflow="hidden"   // C-303: the daemon's overlay is laid over this card, and no further
          borderLeftWidth={6} borderLeftColor={e.colour?.hex ?? "$color6"}
          opacity={busy && !isOpen ? 0.45 : 1}
          onPress={() => e.bound && !busy && h.current.toggle(e.national)}>
      <XStack gap={12} alignItems="center">
        {/* C-303: opened, a daemon with something to say of itself shimmers; a tap on it and it says so */}
        {e.art ? <ShimmerArt path={e.art} size={64} on={isOpen && !!e.said && !busy}
                             onPress={() => h.current.speak(e.species, e.said!)} /> : null}
        <YStack flex={1}>
          {/* C-310: a daemon with seasonal forms says which season it is shown in (DRAFT) */}
          <Text fontFamily="$mono" fontSize={11} color="$color10">{`No. ${String(e.national).padStart(3, "0")}${e.season ? ` · ${e.season.toUpperCase()}` : ""}`}</Text>
          <Text fontSize={16} fontWeight="600" color="$color12">{e.name}</Text>
          {e.bound ? <Small>{`${e.category} · ${(e.types ?? []).join(" / ")}`}</Small> : <Small>Seen</Small>}
        </YStack>
        {e.margin ? <Text fontFamily="$mono" fontSize={11} color="$color9">MARGIN</Text> : null}
        {devOn && e.bound && isOpen && paletteFor(e.national, e.types, hemisphere) ? (
          <PaletteIcon rows={paletteFor(e.national, e.types, hemisphere)!} label={`${e.name}'s palette`}
                       onPress={() => h.current.palette(e.national)} />
        ) : null}
      </XStack>
      {isOpen ? (
        <YStack gap={8} marginTop={8}>
          <Text fontSize={15} lineHeight={22} color="$color12">{flat(e.entry ?? "")}</Text>
          <XStack gap={22} flexWrap="wrap" rowGap={8}>
            {e.entry ? (
              <ListenControl phase={reading} ink={ink} gear
                             onListen={() => h.current.listen(e.species)} onStop={() => h.current.stopVoice()} />
            ) : null}
            {e.song !== undefined && songOf(e.species).length ? (   /* C-419: SONG, where the game had its cry */
              <ListenControl label="SONG" phase={singing} ink={ink}
                             onListen={() => h.current.sing(e)}
                             onStop={() => h.current.hush()} />
            ) : null}
          </XStack>
          {sungFailed ? <Small color="$color8">{sungFailed}</Small> : null}
          {e.song !== undefined && songOf(e.species).length ? (
            <SongStaves parts={songOf(e.species, e.shiny)} shares={shares} at={atPart === null || atNote === null ? null : { part: atPart, note: atNote }} />
          ) : null}
          {voiceFailed ? <Small color="$color8">{voiceFailed}</Small> : null}
          {ownFailed ? <Small color="$color8">{ownFailed}</Small> : null}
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
      {paletteOpen && paletteFor(e.national, e.types, hemisphere) ? (
        <PaletteWindow name={e.name} national={e.national} rows={paletteFor(e.national, e.types, hemisphere)!}
                       onClose={() => h.current.palette(null)} />
      ) : null}
      {told && e.art ? (
        <OwnVoiceOverlay species={e.species} art={e.art} name={e.name} mouth={e.mouth} phase={told}
                         onStop={() => h.current.ownStop()} onGone={() => h.current.ownGone()} />
      ) : null}
    </Card>
  );
});
