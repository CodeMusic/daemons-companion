// C-629 (the user, 2026-11-30): the two TONGUES a journal entry or a note is written in -- WORDS (an emoji sprinkled in if
// you like) or EMOJI ALONE, a vocabulary of emoji for what there are no words for yet: each idea a short run of emoji, a
// space between ideas, the odd word where it helps. Here: the switch between them, the pad of emoji offered by the
// keyboard's side (any emoji the phone's own keyboard has is welcome too), and an emoji entry shown as its ideas.
// server/src/lifemanagement/tongues.ts keeps the rules. Every word DRAFT.
import { useState } from "react";
import { Text, XStack, YStack } from "../shared/pad/controls";
import { EMOJI_ROWS, hasEmoji, ideasOf, type Tongue } from "../../server/src/lifemanagement/tongues";

export const TONGUE_WORDS = {   // DRAFT, every one
  words: "WORDS", emoji: "EMOJI ALONE",
  emojiHint: "For what you have no words for yet: a few emoji make one idea, a space starts the next. The odd word is welcome.",
  emojiPlaceholder: "🌧️🏠 😌 🫂…",
  nextIdea: "␣ NEXT IDEA", backIdea: "⌫ IDEA", newLine: "↵",
  ideas: (n: number, w: number) => `${n} idea${n === 1 ? "" : "s"}${w ? `, ${w} in words` : ""}`,
};
const W = TONGUE_WORDS;

/** WORDS or EMOJI ALONE */
export function TongueSwitch({ value, onChange }: { value: Tongue; onChange: (t: Tongue) => void }) {
  return (
    <XStack gap={6} role="radiogroup">
      {(["words", "emoji"] as Tongue[]).map((t) => (
        <YStack key={t} paddingHorizontal={12} paddingVertical={5} borderRadius={14} borderWidth={1} cursor="pointer" role="radio"
                aria-checked={value === t} borderColor={value === t ? "$color11" : "$color6"} backgroundColor={value === t ? "$color4" : "transparent"}
                onPress={() => onChange(t)}>
          <Text fontFamily="$mono" fontSize={11} letterSpacing={1.2} color={value === t ? "$color12" : "$color10"}>{W[t]}</Text>
        </YStack>
      ))}
    </XStack>
  );
}

/** the emoji by the keyboard's side: a row at a time, NEXT IDEA for the space between ideas */
export function EmojiPad({ value, onChange }: { value: string; onChange: (s: string) => void }) {
  const [row, setRow] = useState(0);
  const add = (e: string) => onChange(value + e);
  const nextIdea = () => onChange(value && !/\s$/.test(value) ? value + " " : value);
  const backIdea = () => onChange(value.replace(/[ \t]+$/, "").replace(/\S+$/, "").replace(/[ \t]+$/, (m) => (m ? " " : "")));
  return (
    <YStack gap={6} borderRadius={8} borderWidth={1} borderColor="$color5" padding={8} backgroundColor="$color2">
      <XStack gap={4} flexWrap="wrap">
        {EMOJI_ROWS.map((r, i) => (
          <Text key={r.name} fontFamily="$mono" fontSize={10} letterSpacing={1} paddingHorizontal={6} paddingVertical={3} borderRadius={4} cursor="pointer"
                color={i === row ? "$color12" : "$color9"} backgroundColor={i === row ? "$color5" : "transparent"} onPress={() => setRow(i)}>{r.name}</Text>
        ))}
      </XStack>
      <XStack gap={2} flexWrap="wrap">
        {EMOJI_ROWS[row].emoji.map((e) => (
          <YStack key={e} width={40} height={40} alignItems="center" justifyContent="center" borderRadius={6} cursor="pointer" role="button"
                  aria-label={e} hoverStyle={{ backgroundColor: "$color4" }} pressStyle={{ backgroundColor: "$color5" }} onPress={() => add(e)}>
            <Text fontSize={24}>{e}</Text>
          </YStack>
        ))}
      </XStack>
      <XStack gap={6} flexWrap="wrap">
        {[[W.nextIdea, nextIdea], [W.newLine, () => onChange(value.replace(/[ \t]+$/, "") + "\n")], [W.backIdea, backIdea]].map(([label, go]) => (
          <YStack key={label as string} paddingHorizontal={10} paddingVertical={6} borderRadius={6} borderWidth={1} borderColor="$color6" cursor="pointer"
                  role="button" onPress={go as () => void}>
            <Text fontFamily="$mono" fontSize={11} color="$color11">{label as string}</Text>
          </YStack>
        ))}
      </XStack>
    </YStack>
  );
}

/** an emoji entry as it reads: each idea set apart, large; its lines kept */
export function EmojiText({ text, size = 26, most }: { text: string; size?: number; most?: number }) {
  const lines = text.split("\n");
  let left = most ?? Infinity;
  return (
    <YStack gap={4}>
      {lines.map((l, i) => {
        if (left <= 0) return null;
        const ideas = ideasOf(l).slice(0, left);
        left -= ideas.length;
        return ideas.length ? (
          <XStack key={i} gap={size * 0.7} flexWrap="wrap" rowGap={4}>
            {ideas.map((idea, k) => <Text key={k} fontSize={hasEmoji(idea) ? size : size * 0.6} lineHeight={size * 1.3} color="$color12">{idea}</Text>)}
          </XStack>
        ) : <YStack key={i} height={size * 0.5} />;
      })}
    </YStack>
  );
}
