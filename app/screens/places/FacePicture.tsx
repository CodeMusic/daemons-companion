// A watch's face, drawn small. (C-753: out of Places.tsx.)
import { Text, YStack } from "../../shared/pad/controls";
import { Carried } from "../../state/types";
import { Art } from "../../shared/ui/ui";

// C-162, C-163 (the user, 2026-10-18, through the watch's session): the face a round screen shows at home, and the season
// behind its daemon with the weather in front -- only for the boards that draw the round face (the T-Watch S3, the Dial,
// the CoreS3; the wide boards' face is another). Each face as a small picture, drawn here with the device's own daemon.
export type Face = "daemon" | "clock" | "virtue" | "together" | "orbit" | "suspend";   // C-206
export function FacePicture({ face, sky, daemon, ring }: { face: Face; sky: boolean; daemon: Carried | null | undefined; ring: string }) {
  const S = 56, seasonal = sky && (face === "daemon" || face === "clock" || face === "orbit");
  if (face === "together" || face === "suspend") return (       // C-206
    <YStack width={S} height={S} borderRadius={S} backgroundColor={face === "suspend" ? "#000" : "#16181d"} borderWidth={face === "together" ? 4 : 2}
            borderColor={face === "together" ? ring : "#333"} alignItems="center" justifyContent="center">
      <Text fontFamily="$mono" fontSize={face === "suspend" ? 13 : 10} fontWeight="800" color={face === "suspend" ? "#6e6e78" : "#f3f1ea"}>13:06</Text>
    </YStack>
  );
  return (
    <YStack position="relative" width={S} height={S} borderRadius={S} overflow="hidden" backgroundColor="#16181d" borderWidth={2}
            borderColor={ring} alignItems="center" justifyContent="center">
      {seasonal ? <YStack position="absolute" left={0} right={0} top={0} height={S} backgroundColor="#3a2318" /> : null}
      {seasonal ? <YStack position="absolute" left={-10} right={-10} bottom={-S * 0.55} height={S * 0.8} borderRadius={S} backgroundColor="#6b3a1c" /> : null}
      {face === "virtue" ? (
        <YStack alignItems="center" gap={3}>
          <Text fontFamily="$mono" fontSize={14} fontWeight="800" color="#f3f1ea">13:06</Text>
          <YStack width={32} height={3} backgroundColor="#c9c6bd" borderRadius={2} />
          <YStack width={20} height={3} backgroundColor="#7a7f88" borderRadius={2} />
        </YStack>
      ) : (<>
        {face === "daemon" ? <Text allowFontScaling={false} position="absolute" top={5} fontFamily="$mono" fontSize={9} fontWeight="800" color="#f3f1ea">13:06</Text> : null}
        <YStack marginTop={face === "daemon" ? 9 : 0}>
          {daemon ? <Art path={`/art/party/${daemon.slot}.png`} size={face === "daemon" ? 36 : 40} /> : <YStack width={24} height={24} borderRadius={24} backgroundColor="#5b6b8c" />}
        </YStack>
        {face === "clock" ? (<>
          <YStack position="absolute" width={3} height={18} backgroundColor="#f3f1ea" borderRadius={2} top={S / 2 - 2 - 18} left={S / 2 - 3.5}
                  style={{ transform: [{ translateY: 9 }, { rotate: "40deg" }, { translateY: -9 }] }} />
          <YStack position="absolute" width={3} height={12} backgroundColor="#f3f1ea" borderRadius={2} top={S / 2 - 2 - 12} left={S / 2 - 3.5}
                  style={{ transform: [{ translateY: 6 }, { rotate: "-60deg" }, { translateY: -6 }] }} />
          <YStack position="absolute" width={6} height={6} borderRadius={6} backgroundColor={ring} top={S / 2 - 5} left={S / 2 - 5} />
        </>) : null}
      </>)}
    </YStack>
  );
}
