// LISTEN, HUSH and SING: the control every voice and song is started and stopped with (C-752: out of shared/pages/Index.tsx,
// so the book recordings and a daemon's own song no longer import a page for it).
import { View } from "react-native";
import { Spinner } from "tamagui";
import { Text, XStack, YStack } from "../pad/controls";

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
