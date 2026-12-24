// C-795: a daemon not yet written to: it, as big as there is room for, until something is said. Every word DRAFT.
import { useState, type RefObject } from "react";
import { useWindowDimensions, View } from "react-native";
import { ScrollView } from "../../shared/pad/native";
import { Text, YStack } from "../../shared/pad/controls";
import speciesJson from "../../../server/data/species.json";
import { GROWS_TO } from "../../shared/ui/chatSize";
import type { Who } from "../../state/chatRoom";
import { heardAs } from "../../state/chatWords";
import { sharp, Sprite } from "./Face";
import { SingKey } from "./parts";
import { useColours } from "./useRoom";

const SPECIES = speciesJson as unknown as Record<string, { name?: string; category?: string; types?: string[] }>;
const UNDER = 100, LINES = 92;         // room for what is under it, and for its words at their usual size
const LEAST = 40;                      // smaller is no picture

/** `picture` is where it is, for the chat to shrink it from */
export function Meet({ who, picture, singing, onSing }: { who: Who; picture: RefObject<View | null>; singing: "making" | "sounding" | null; onSing: (() => void) | null }) {
  const c = useColours();
  const [most, setMost] = useState<number | null>(null);
  const { fontScale } = useWindowDimensions();
  const under = UNDER + LINES * Math.min(fontScale, GROWS_TO), s = SPECIES[String(who.species)];
  const named = s?.name && s.name !== who.nickname ? `${s.name}, the ${s.category} daemon` : s?.category ? `the ${s.category} daemon` : "";
  const kind = [s?.types?.join(" / "), who.level ? `level ${who.level}` : ""].filter(Boolean).join(" · ");
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, alignItems: "center", justifyContent: "center", gap: 2, paddingHorizontal: 20, paddingVertical: 8 }}
                alwaysBounceVertical={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
                onLayout={({ nativeEvent: { layout } }) => setMost(Math.min(layout.width - 48, layout.height - under, 560))}>
      {most === null ? null : (<>
        {most >= LEAST ? <View ref={picture} collapsable={false} style={{ marginBottom: 12 }}><Sprite species={who.species} size={sharp(most)} stage={c.stage} /></View> : null}
        <Text role="heading" fontFamily="$mono" fontSize={30} lineHeight={38} fontWeight="700" letterSpacing={1} color={c.tint} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={GROWS_TO} accessibilityLabel={heardAs(who.nickname)}>{who.nickname}</Text>
        {named ? <Text fontSize={15} lineHeight={21} color={c.soft} textAlign="center" maxFontSizeMultiplier={GROWS_TO} accessibilityLabel={heardAs(named)}>{named}</Text> : null}
        <Text fontSize={15} lineHeight={21} color={c.soft} textAlign="center" maxFontSizeMultiplier={GROWS_TO} accessibilityLabel={heardAs(kind)}>{kind}</Text>
        {onSing ? <YStack marginTop={14}><SingKey name={who.nickname} doing={singing} onPress={onSing} /></YStack> : null}
      </>)}
    </ScrollView>
  );
}
