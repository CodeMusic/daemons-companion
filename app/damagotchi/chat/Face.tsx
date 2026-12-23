// C-795: who is talking -- the daemon's sprite, sharp, on its stage; the player's own picture, if they chose one.
import { memo } from "react";
import { Image, PixelRatio } from "react-native";
import { YStack } from "../../shared/pad/controls";
import { usePicture } from "../../platform/playerPicture";
import { Art } from "../../shared/ui/ui";
import { crisp } from "../../state/chatWords";
import { useColours } from "./useRoom";

export const sharp = (most: number) => crisp(most, PixelRatio.get());
export const FACE = sharp(44) < 40 ? 48 : sharp(44);   // on a screen of two dots a point (an iPad), whole pixels would be too small to know it by
export const GAP = 8;                  // between somebody and what they say

/** VoiceOver passes it by: each message says whose it is */
export const Sprite = memo(function Sprite({ species, size, stage }: { species: number; size: number; stage: string }) {
  return (
    <YStack width={size} height={size} borderRadius={Math.min(size / 5, 24)} backgroundColor={stage} overflow="hidden" aria-hidden accessibilityElementsHidden>
      {species ? <Art path={`/art/species/${species}.png`} size={size} /> : null}
    </YStack>
  );
});

export function Mine() {
  const uri = usePicture(), { line } = useColours();
  return uri ? <Image source={{ uri }} accessible={false} style={{ width: FACE, height: FACE, borderRadius: FACE / 2, backgroundColor: line }} /> : null;
}
