// C-795: CHAT's small keys, in the conversation's own colours. Each is at least 44 points to a finger.
import type { ReactNode } from "react";
import { ActivityIndicator, PixelRatio, Platform, View } from "react-native";
import { Pressable } from "../../shared/pad/native";
import { type TextProps } from "tamagui";
import { Text, XStack, YStack } from "../../shared/pad/controls";
import { GROWS_TO, lastLineRoom } from "../../shared/ui/chatSize";
import { useColours } from "./useRoom";

const ROOM = lastLineRoom(Platform.OS, PixelRatio.get());
/** a message's words: as large as they are read, and every line of them drawn */
export const Words = (p: TextProps) => <Text maxFontSizeMultiplier={GROWS_TO} paddingBottom={ROOM} {...p} />;

type KeyProps = { label: string; name?: string; off?: boolean; onPress: () => void };
/** a word to press */
export function WordKey({ label, name = label, off, onPress }: KeyProps) {
  const { tint } = useColours();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ disabled: !!off }} disabled={off} hitSlop={6} onPress={onPress}
               style={({ pressed }) => ({ minHeight: 32, minWidth: 44, justifyContent: "center", opacity: pressed || off ? 0.5 : 1 })}>
      <Text fontSize={15} color={tint}>{label}</Text>
    </Pressable>
  );
}

/** a round one: the box's send, its microphone */
export function Round({ label, off, plain, onPress, children }: { label: string; off?: boolean; plain?: boolean; onPress: () => void; children: ReactNode }) {
  const c = useColours();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!off }} disabled={off} hitSlop={4} onPress={onPress}
               style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, marginBottom: 2, alignItems: "center", justifyContent: "center",
                                          backgroundColor: plain ? c.card : c.tint, opacity: pressed || off ? 0.4 : 1 })}>
      {children}
    </Pressable>
  );
}

/** ♪ Sing; again, and it stops */
export function SingKey({ name, doing, onPress }: { name: string; doing: "making" | "sounding" | null; onPress: () => void }) {
  const c = useColours();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={doing ? "Stop singing" : `Hear ${name} sing`} accessibilityState={{ busy: doing === "making" }}
               hitSlop={6} onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}>
      <XStack alignItems="center" justifyContent="center" gap={4} minHeight={36} paddingLeft={10} paddingRight={14} borderRadius={18} backgroundColor={c.page} borderWidth={1} borderColor={c.line}>
        <YStack width={20} height={22} alignItems="center" justifyContent="center">
          {doing === "making" ? <ActivityIndicator size="small" color={c.tint} />
            : doing ? <YStack width={12} height={12} borderRadius={2} backgroundColor={c.tint} />
            : <Text fontSize={19} lineHeight={22} color={c.tint} allowFontScaling={false}>♪</Text>}
        </YStack>
        <Text fontSize={15} fontWeight="600" color={c.text} maxFontSizeMultiplier={1.15}>{doing ? "Stop" : "Sing"}</Text>{/* DRAFT */}
      </XStack>
    </Pressable>
  );
}

/** a loudspeaker, beside what it says; again, and it stops */
export function SpeakKey({ doing, onPress }: { doing: "making" | "sounding" | null; onPress: () => void }) {
  const { tint } = useColours();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={doing ? "Stop speaking" : "Speak"} accessibilityState={{ busy: doing === "making" }} hitSlop={4} onPress={onPress}
               style={({ pressed }) => ({ width: 36, height: 40, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 })}>
      {doing === "making" ? <ActivityIndicator size="small" color={tint} />
        : doing ? <YStack width={14} height={14} borderRadius={3} backgroundColor={tint} />
        : (
          <View style={{ width: 24, height: 20 }}>
            <View style={{ position: "absolute", left: 1, top: 6, width: 6, height: 8, borderRadius: 1, backgroundColor: tint }} />
            <View style={{ position: "absolute", left: 4, top: 2, width: 0, height: 0, borderTopWidth: 8, borderBottomWidth: 8, borderRightWidth: 8,
                           borderTopColor: "transparent", borderBottomColor: "transparent", borderRightColor: tint }} />
            <Wave left={8} top={5.5} size={9} colour={tint} /><Wave left={6} top={2} size={16} colour={tint} />
          </View>
        )}
    </Pressable>
  );
}
/** a microphone */
export function Mic() {
  const { tint } = useColours();
  return (
    <View style={{ width: 16, height: 20 }}>
      <View style={{ position: "absolute", left: 4.5, top: 0, width: 7, height: 12, borderRadius: 3.5, backgroundColor: tint }} />
      <View style={{ position: "absolute", left: 1.5, top: 6, width: 13, height: 9, borderWidth: 1.75, borderTopWidth: 0, borderColor: tint, borderBottomLeftRadius: 6.5, borderBottomRightRadius: 6.5 }} />
      <View style={{ position: "absolute", left: 7.125, top: 14.5, width: 1.75, height: 4, backgroundColor: tint }} />
      <View style={{ position: "absolute", left: 4, top: 18, width: 8, height: 1.75, borderRadius: 1, backgroundColor: tint }} />
    </View>
  );
}
const Wave = ({ left, top, size, colour }: { left: number; top: number; size: number; colour: string }) =>
  <View style={{ position: "absolute", left, top, width: size, height: size, borderRadius: size / 2, borderWidth: 1.75, borderColor: "transparent", borderRightColor: colour }} />;
