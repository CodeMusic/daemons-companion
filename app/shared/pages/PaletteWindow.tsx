// C-490 (the user, 2026-11-24): with DEVELOPER MODE on, a daemon's INDEX entry shows a palette icon -- "like the artist's
// palette, a note on each colour" -- that opens a window listing each category (TYPE, DAY, MONTH), its key or note and its
// colours, with the wheels' own words (server/src/psyche/palette.ts, from SYNESTHESIA's three notes, T-612). A note
// outside its key is marked as its accidental. Every word DRAFT.
import { View } from "react-native";
import { Modal } from "../pad/native";
import { Text, XStack, YStack } from "../pad/controls";
import { daemonPalette, type PaletteRow } from "../../../server/src/psyche/palette";
import { PALETTE } from "../../state/look";
import { Action, Eyebrow, onColour } from "../ui/ui";

const WORDS = {   // DRAFT
  open: (name: string) => `${name}'s palette`, title: "ITS PALETTE", close: "CLOSE",
  accidental: "OUTSIDE ITS KEY: sounded in passing, never held", also: (t: string) => `also ${t}, which gives no note`,
};

/** The artist's palette: a board with a thumb hole and a note on each of its three colours. */
export function PaletteIcon({ rows, onPress, label }: { rows: PaletteRow[]; onPress: () => void; label: string }) {
  const spots = [{ left: 6, top: 6 }, { left: 21, top: 4 }, { left: 29, top: 16 }];
  return (
    <YStack position="relative" width={44} height={34} role="button" aria-label={label} cursor="pointer" onPress={onPress}
            hoverStyle={{ opacity: 0.85 }} pressStyle={{ opacity: 0.6 }}>
      <View style={{ position: "absolute", left: 0, top: 0, width: 44, height: 34, borderRadius: 17, borderTopRightRadius: 10,
                     backgroundColor: "#d9b98a", borderWidth: 1, borderColor: "#8a6a3c" }} />
      <View style={{ position: "absolute", left: 10, top: 21, width: 8, height: 8, borderRadius: 4, backgroundColor: "#00000055" }} />
      {rows.map((r, i) => (
        <View key={r.category} style={{ position: "absolute", ...spots[i], width: 12, height: 12, borderRadius: 6,
                                        backgroundColor: r.colours[0], alignItems: "center", justifyContent: "center" }}>
          <Text fontSize={8} lineHeight={10} color={onColour(r.colours[0])}>♪</Text>
        </View>
      ))}
    </YStack>
  );
}

function Row({ r }: { r: PaletteRow }) {
  return (
    <YStack gap={6} paddingVertical={10} borderTopWidth={1} borderTopColor="#ffffff22">
      <XStack alignItems="center" gap={10}>
        <Text width={58} fontFamily="$mono" fontSize={11} letterSpacing={2} color="#c9bfae">{r.category}</Text>
        <Text flex={1} fontFamily="$mono" fontSize={14} fontWeight="700" letterSpacing={1} color="#fbfaf6">
          {r.category === "TYPE" ? `${r.name} · ${r.label}` : r.label}
        </Text>
      </XStack>
      <XStack height={22} borderRadius={4} overflow="hidden" marginLeft={68}>
        {r.colours.map((c, i) => (
          <View key={`${c}${i}`} style={{ flex: 1, backgroundColor: c, justifyContent: "center", paddingLeft: 6 }}>
            <Text fontFamily="$mono" fontSize={10} color={onColour(c)}>{c.toUpperCase()}</Text>
          </View>
        ))}
      </XStack>
      <YStack marginLeft={68} gap={2}>
        <Text fontFamily="$body" fontSize={13} color="#e8e0d2">{r.hues}</Text>
        <Text fontFamily="$body" fontSize={13} lineHeight={18} color="#c9bfae">{r.words}</Text>
        {r.also ? <Text fontFamily="$body" fontSize={12} color="#a39a8a">{WORDS.also(r.also)}</Text> : null}
        {r.accidental ? <Text fontFamily="$mono" fontSize={10} letterSpacing={1} color="#e2bd62">{WORDS.accidental}</Text> : null}
      </YStack>
    </YStack>
  );
}

export function PaletteWindow({ name, national, rows, onClose }: { name: string; national: number; rows: PaletteRow[]; onClose: () => void }) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <YStack flex={1} backgroundColor="rgba(20,16,12,0.9)" alignItems="center" justifyContent="center" padding={16}>
        <YStack width="100%" maxWidth={460} backgroundColor="#2f2a26" borderRadius={10} padding={16} gap={4}
                role="dialog" aria-label={WORDS.open(name)}>
          <Eyebrow>{WORDS.title}</Eyebrow>
          <Text fontFamily="$body" fontSize={18} fontWeight="600" color="#fbfaf6" marginBottom={6}>{`No. ${String(national).padStart(3, "0")} ${name}`}</Text>
          {rows.map((r) => <Row key={r.category} r={r} />)}
          <XStack justifyContent="flex-end" marginTop={8}><Action label={WORDS.close} onPress={onClose} ink="#e2bd62" /></XStack>
        </YStack>
      </YStack>
    </Modal>
  );
}

/** The rows for an entry, in the app's chosen colours; null for a daemon with no key. */
export const paletteFor = (national: number, types: string[] | undefined, hemisphere?: "north" | "south") =>
  daemonPalette(national, types ?? [], PALETTE, hemisphere ?? "north");
