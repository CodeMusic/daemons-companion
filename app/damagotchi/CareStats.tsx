// How it has been looked after, over days (C-266), and what its meals have done (C-636). (C-753: out of Daemon.tsx.)
import { Text, XStack, YStack } from "../shared/pad/controls";
import { Life } from "../state/types";
import type { Care } from "../../server/src/damagotchi/care";   // C-266

// C-266 (the user, 2026-11-01: "in the app in the daemon companion view you can see their stats, like mood, and the
// health ones"): how it is, and how it has been looked after -- each a bar, the care's words beside it (DRAFT). Weight is
// the one with a middle: its balance is the centre, thinner to the left, heavier to the right.
const CARE_ROWS: [string, (c: Care, mood: number) => number, (n: number) => string][] = [
  ["MOOD", (_, m) => m, (n) => (n >= 72 ? "good" : n >= 55 ? "fair" : "low")],
  ["REST", (c) => c.rest, (n) => (n >= 70 ? "rested" : n >= 40 ? "tired" : "worn out")],
  ["FED", (c) => 100 - c.hunger, (n) => (n >= 80 ? "full" : n >= 50 ? "peckish" : "hungry")],
  ["WATER", (c) => 100 - c.thirst, (n) => (n >= 80 ? "watered" : n >= 50 ? "dry" : "thirsty")],
  ["COMPANY", (c) => c.companionship, (n) => (n >= 80 ? "close" : n >= 50 ? "near" : "distant")],
];
// THE MEALS (C-636): HEALTH what lasts, ENERGY what it can do now, MANA what it can make of itself -- 50 where each rests
const MEASURE_ROWS: [string, "health" | "energy" | "mana", (n: number) => string][] = [
  ["HEALTH", "health", (n) => (n >= 65 ? "strong" : n >= 40 ? "steady" : "run down")],
  ["ENERGY", "energy", (n) => (n >= 65 ? "bright" : n >= 40 ? "even" : "flagging")],
  ["MANA", "mana", (n) => (n >= 65 ? "brimming" : n >= 40 ? "kept" : "spent")],
];
// the filled part in the day's colour ($color9): ink is the text-on-colour shade, near white on a light day, and drew the
// empty part as the bar (FED 35 read as 65)
export function CareStats({ mood, care, measures }: { mood: number; care: Care; measures?: Life["measures"] }) {
  const bar = (n: number) => (
    <XStack flex={1} height={8} borderRadius={4} backgroundColor="$color4" overflow="hidden">
      <YStack width={`${Math.max(0, Math.min(100, n))}%`} backgroundColor="$color9" />
    </XStack>);
  const w = care.weight, weightWord = w <= -40 ? "thin" : w < -12 ? "lean" : w <= 12 ? "balanced" : w < 40 ? "plump" : "heavy";
  return (
    <YStack gap={4} marginTop={6} accessibilityLabel="its care">
      {CARE_ROWS.map(([label, of, word]) => { const n = of(care, mood); return (
        <XStack key={label} alignItems="center" gap={8}>
          <Text fontFamily="$mono" fontSize={10} width={62} color="$color11">{label}</Text>
          {bar(n)}
          <Text fontFamily="$mono" fontSize={10} width={64} color="$color10">{word(n)}</Text>
        </XStack>); })}
      {measures ? MEASURE_ROWS.map(([label, k, word]) => (   /* THE MEALS (C-636): beside FED and WATERED, DRAFT */
        <XStack key={label} alignItems="center" gap={8}>
          <Text fontFamily="$mono" fontSize={10} width={62} color="$color11">{label}</Text>
          {bar(measures[k])}
          <Text fontFamily="$mono" fontSize={10} width={64} color="$color10">{word(measures[k])}</Text>
        </XStack>)) : null}
      {measures?.owed.length ? <Text fontFamily="$mono" fontSize={10} color="$color10">{measures.owed.map((o) =>
        `${o.measure.toUpperCase()} ${o.amount > 0 ? "+" : ""}${o.amount} at ${new Date(o.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} (${o.food.toLowerCase()})`).join(" · ")}</Text> : null}
      <XStack alignItems="center" gap={8}>
        <Text fontFamily="$mono" fontSize={10} width={62} color="$color11">WEIGHT</Text>
        <XStack flex={1} height={8} borderRadius={4} backgroundColor="$color4" position="relative">
          <YStack position="absolute" left="50%" top={-2} bottom={-2} width={1} backgroundColor="$color9" />
          <YStack position="absolute" top={0} bottom={0} borderRadius={4} backgroundColor="$color9"
                  left={`${w < 0 ? 50 + w / 2 : 50}%`} width={`${Math.max(1, Math.abs(w) / 2)}%`} />
        </XStack>
        <Text fontFamily="$mono" fontSize={10} width={64} color="$color10">{weightWord}</Text>
      </XStack>
    </YStack>
  );
}
