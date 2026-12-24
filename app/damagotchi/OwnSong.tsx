// C-418 (DAEMONS T-594): TRAIN SINGS -- the notes rising from its mouth are shared/ui/singNotes.tsx (C-752), drawn in the
// den. Here: the line under its den, ITS SONG on its own page (C-419), and a note it has not learned, opened (C-587).
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { Modal, Pressable } from "../shared/pad/native";
import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import { api, ON_PHONE } from "../platform/net";
import { useApi } from "../platform/useApi";
import { noteUri } from "../sound/ownSong";
import { heardAt, noteColours, songOf, type SongPart, type Tries } from "../../server/src/damagotchi/ownsong";
import { Text as Words, XStack, YStack } from "../shared/pad/controls";
import { SongStaff, SongStaves, useSinging } from "../shared/ui/staff";
import { Action, Card, Eyebrow, Small } from "../shared/ui/ui";
import { ListenControl } from "../shared/ui/listenControl";
import type { SongNow } from "../../server/src/core";
import speciesJson from "../../server/data/species.json";

const SPECIES = speciesJson as unknown as Record<string, { art?: { front?: string }; evolutions?: unknown[] }>;
/** Whether a species has a form still to become (its whole part makes it READY). */
export const evolves = (species: number) => (SPECIES[String(species)]?.evolutions ?? []).length > 0;

/** The line under its den: how much of its part it knows, and -- whole -- where to take it (DRAFT). */
export function songLine(s: { share: number; perfect: boolean; ready: boolean; atHome: boolean } | null | undefined): string {
  if (!s) return "";
  if (s.ready && !s.atHome) return "Its part of its song is whole. Take it home to SING.";   // DRAFT: C-418's nudge
  if (s.ready) return "Its part of its song is whole.";                                       // DRAFT: at home here too
  if (s.perfect) return "Its song is whole.";                                                 // DRAFT: a final form, matured
  return `song ${Math.floor(s.share * 100)}%`;                                                // DRAFT
}

// C-419 (the user, 2026-11-18: "in the index you can still look at a past form ... and hear its song"): ITS SONG on the
// daemon's own page -- the whole of its song so far, each part on its staff, the earlier parts whole and its own as it
// knows it (static where it has not learned), and SING to hear it so. Every word DRAFT.
export function SongCard({ song, ink }: { song: SongNow | null | undefined; ink: string }) {
  const sung = useSinging(), species = song?.species, shiny = !!song?.shiny;   // the song stops as the page goes (C-440)
  const [staticOpen, setStatic] = useState<{ part: SongPart; share: number; note: number } | null>(null);   // C-587
  const parts = useMemo(() => (species !== undefined ? songOf(species, shiny) : []), [species, shiny]);   // C-482: a shiny's
  if (!song || !parts.length) return null;
  const shares = parts.map((_, i) => (i < parts.length - 1 ? 1 : song.share));
  const open = staticOpen;
  const key = `own-${song.species}${shiny ? "s" : ""}-${Math.round(song.share * 1000)}`;
  return (
    <Card>
      <Eyebrow>{shiny ? "ITS SONG ✦ SHINY" : "ITS SONG"}</Eyebrow>{/* C-482: DRAFT */}
      <Small>{parts.length > 1
        ? "Every part it has been, whole, then its own as it knows it so far. A note it has not learned is static."   // DRAFT
        : "Its own part, as it knows it so far. A note it has not learned is static."}</Small>{/* DRAFT */}
      <XStack marginVertical={4}>
        <ListenControl label="SING" phase={sung.singing === key ? sung.phase : null} ink={ink}
                       onListen={() => sung.sing(key, parts, shares, 0, { species: song.species, shiny }, song.how)} onStop={sung.hush} />
      </XStack>
      {sung.failed ? <Small color="$color8">{sung.failed}</Small> : null}
      <YStack><SongStaves parts={parts} shares={shares} at={sung.singing === key ? sung.at : null}
                          onStatic={(part, share, note) => setStatic({ part, share, note })} /></YStack>
      {open ? <StaticNote {...open} onClose={() => setStatic(null)} /> : null}
      <Words fontSize={12} lineHeight={17} color="$color10">
        {"Each note in its colour: C red, D orange, E yellow, F green, G blue, A indigo, B violet; a sharp or flat the two either side. Each part in its type's key."}
      </Words>{/* DRAFT */}
    </Card>
  );
}

// C-587 (the user, 2026-11-26: "A tap on a superposition cluster opens a dialog: the staff behind it, the candidates
// spread out (by colour, each sounding when tapped), and 'try this note next time?', with a small symbol to hear it again
// and a close button"): a note it has not learned, opened. Its part's staff faint behind, the note marked; its candidates
// in a row in their colours, each sounding when tapped; ↻ hears the whole superposition again; TRY IT keeps the one
// picked for the next TRAIN (the hub's, /api/song/try) -- right or wrong, as the player guessed. Every word DRAFT.
const NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
const nameOf = (m: number) => `${NAMES[((Math.round(m) % 12) + 12) % 12]}${Math.floor(Math.round(m) / 12) - 1}`;
function StaticNote({ part, share, note, onClose }: { part: SongPart; share: number; note: number; onClose: () => void }) {
  const n = heardAt(part, share)[note], player = useAudioPlayer(null);
  const [tries, setTries] = useApi<{ tries: Tries }>("/api/song/tries");
  const kept = tries?.tries?.[part.name]?.[note];
  const [picked, setPicked] = useState<number | null>(kept ?? null);
  const [said, setSaid] = useState("");
  useEffect(() => { if (kept !== undefined) setPicked(kept); }, [kept]);
  const play = async (what: { midi: number } | { cluster: number[] }) => {
    try {
      const uri = noteUri(what);
      if (!uri) { setSaid("The instrument is still being tuned."); return; }   // DRAFT
      if (ON_PHONE) await setAudioModeAsync({ playsInSilentMode: true });
      player.replace({ uri }); player.play();
    } catch (e) { setSaid((e as Error).message); }
  };
  useEffect(() => { if (n) void play({ cluster: n.candidates }); }, []);   // it sounds as it opens
  if (!n) return null;
  const spread = [...n.candidates].sort((a, b) => a - b);   // low to high, so the true one is not first
  const keep = (midi: number | null) => api<{ tries: Tries }>("/api/song/try", { part: part.name, note, midi })
    .then((t) => { setTries(t); setSaid(midi === null ? "Forgotten: it will guess again." : `Next lesson it will try ${nameOf(midi)}.`); },   // DRAFT
          (e) => setSaid((e as Error).message));
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "center", padding: 16 }}>
        <Pressable onPress={() => {}} style={{ maxWidth: 560, width: "100%", alignSelf: "center" }}>
          <Card>
            <XStack justifyContent="space-between" alignItems="center">
              <Eyebrow>A NOTE IT HAS NOT LEARNED</Eyebrow>
              <Words fontSize={22} color="$color11" cursor="pointer" role="button" aria-label="close" onPress={onClose} paddingHorizontal={6}>✕</Words>
            </XStack>
            <YStack opacity={0.55} pointerEvents="none" marginVertical={4}><SongStaff part={part} share={share} sung={note} g={7} /></YStack>
            <Small>{`Note ${note + 1} of ${part.name}: ${n.candidates.length} notes it might be, sounding one after another until it learns which.`}</Small>
            <XStack gap={10} flexWrap="wrap" justifyContent="center" marginVertical={10}>
              {spread.map((m) => {
                const c = noteColours(m), on = picked === m;
                return (
                  <YStack key={m} alignItems="center" gap={4} cursor="pointer" role="button" aria-label={nameOf(m)}
                          onPress={() => { setPicked(m); void play({ midi: m }); }}>
                    <View style={{ width: 40, height: 40, borderRadius: 20, borderWidth: on ? 3 : 0, borderColor: "#fff",
                                   backgroundColor: c[0], overflow: "hidden", flexDirection: "row" }}>
                      {c[1] ? <View style={{ flex: 1 }} /> : null}{c[1] ? <View style={{ flex: 1, backgroundColor: c[1] }} /> : null}
                    </View>
                    <Words fontFamily="$mono" fontSize={12} color="$color11">{nameOf(m)}</Words>
                  </YStack>
                );
              })}
            </XStack>
            <XStack gap={10} alignItems="center" flexWrap="wrap">
              <Words fontSize={22} color="$color11" cursor="pointer" role="button" aria-label="hear it again"
                     onPress={() => void play({ cluster: n.candidates })}>↻</Words>
              <Words flex={1} fontSize={15} color="$color12">{picked === null ? "Tap a note to hear it." : `Try ${nameOf(picked)} next time?`}</Words>
              {picked !== null && picked !== kept ? <Action label="TRY IT" onPress={() => void keep(picked)} /> : null}
              {kept !== undefined ? <Action label="FORGET IT" onPress={() => { setPicked(null); void keep(null); }} /> : null}
            </XStack>
            {said ? <Small>{said}</Small> : null}
          </Card>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
