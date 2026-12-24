// LIBRARY > THE DAEMICOM (DAEMONS T-622 to T-625): the console's four books, on the shelf from the start (GET
// /api/daemicom), each the same open book as THE ORIGIN OF A DAEMON's (Eudaimon.tsx LayerPages). The page is pale and cool,
// the ink a deep water's, the marks copper, as the game prints them (DAEMONS tools/gensubtle.py DAEMICOM_PALETTE; the copper
// a little darker here, to read at a word's size). The covers and pictures are the game's own, the cover's title set here in
// our type where the game letters it (the game's font is FireRed's). Every word DRAFT.
import { useState } from "react";
import { Text, YStack } from "../../shared/pad/controls";
import { Art } from "../../shared/ui/ui";
import { Listen } from "../../shared/ui/bookAudio";   // its recording, in its own voice
import { TurningPicture } from "../../shared/ui/bookPicture";
import { LayerPages, type EudaimonT, type LayerPalette } from "../../shared/pages/Eudaimon";

export type DaemicomId = "lore" | "daemicom" | "familiars" | "talismans";
export type DaemicomT = Omit<EudaimonT, "held"> & { id: DaemicomId; title: string; lines: string[] };
export const DAEMICOM: LayerPalette = { page: "#EFF7EF", boards: "#102129", ink: "#18314A", faint: "#56666B", edge: "#C6CEC6",
                                        mark: "#8A4E20", lit: "#EFA54A" };
// the book on the game's cover (DAEMONS tools/daemicom_art.py): its boards at x 40..196, y 3..153, its title's two lines over the plate
const ON = { x0: 40, y0: 3, w: 157, h: 151 };
const LINE: [number, string][] = [[19, "#FFFFEF"], [32, "#EFA54A"]];

function Cover({ b }: { b: DaemicomT }) {
  const [w, setW] = useState(0);
  const s = Math.min(2, w / ON.w);
  return (
    <YStack width="100%" alignItems="center" overflow="hidden" onLayout={(ev) => setW(ev.nativeEvent.layout.width)}>
      {w ? (
        <YStack width={ON.w * s} height={ON.h * s} position="relative" overflow="hidden" borderRadius={2}>
          <YStack marginLeft={-ON.x0 * s} marginTop={-ON.y0 * s}><Art path={`/art/${b.id}/cover.png`} size={240 * s} height={160 * s} /></YStack>
          {b.lines.map((line, i) => (
            <Text key={line} allowFontScaling={false} numberOfLines={1} position="absolute" top={(LINE[i][0] - ON.y0 - 7) * s} height={12 * s}
                  left={0} right={0} textAlign="center" fontFamily="$mono" fontSize={9 * s} lineHeight={12 * s}
                  letterSpacing={0.4 * s} fontWeight="800" color={LINE[i][1]}>{line}</Text>
          ))}
        </YStack>
      ) : null}
    </YStack>
  );
}

export function DaemicomBook({ b }: { b: DaemicomT }) {
  return <LayerPages key={b.id} b={{ ...b, held: true }} P={DAEMICOM} green={DAEMICOM.mark} id={b.id} cover={<Cover b={b} />}
                     under={<Listen key={b.id} which={b.id} />}
                     picture={(e, scale) => <TurningPicture book={b.id} e={e} scale={scale} />} />;
}
