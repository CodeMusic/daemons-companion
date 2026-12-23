// C-795: one message, and its answer -- or the dots while it is thought about, or why it was not answered. Every word DRAFT.
import { memo, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Animated, Platform } from "react-native";
import { Text, XStack, YStack } from "../../shared/pad/controls";
import { chatSound, speak } from "../../platform/chatVoice";
import { canCopy, copyWords } from "../../platform/copy";
import { answeredBy, drawnAs, saidBy } from "../../state/chatWords";
import type { Turn } from "../../state/chatTurns";
import { FACE, GAP, Mine, Sprite } from "./Face";
import { SpeakKey, WordKey, Words } from "./parts";
import { useColours } from "./useRoom";
import { useCalm } from "./Shrink";

const DEVICE = Platform.OS === "ios" && Platform.isPad ? "iPad" : Platform.OS === "android" ? "handheld" : "iPhone";

type Props = {
  turn: Turn; daemon: number; species: number; name: string;
  thinking: boolean;
  out: boolean;                        // it can be heard, and a message edited or tried again
  place: (face: ReactNode) => ReactNode;   // round its face: where the big picture shrinks to
  onAgain: (turn: string) => void; onEdit: (turn: string) => void;
};

export const Said = memo(function Said({ turn: t, daemon, species, name, thinking, out, place, onAgain, onEdit }: Props) {
  const c = useColours();
  const as = drawnAs(t, thinking);
  const face = place(<Sprite species={species} size={FACE} stage={c.stage} />);
  return (
    <YStack gap={14}>
      <YStack gap={4}>
        <XStack justifyContent="flex-end" alignItems="flex-end" gap={GAP} paddingLeft={36}>
          <YStack flexShrink={1} backgroundColor={c.mine} borderRadius={18} paddingHorizontal={14} paddingVertical={9}>
            <Words fontSize={17} lineHeight={23} color={c.mineText} selectable accessibilityLabel={saidBy("You", t.said)}>{t.said}</Words>
          </YStack>
          <Mine />
        </XStack>
        {as === "failed" ? (
          <YStack alignItems="flex-end" paddingLeft={36}>
            <Words fontSize={15} lineHeight={20} color={c.soft} textAlign="right" accessibilityLiveRegion="polite">{t.why ?? "This was not answered."}</Words>
            {out ? (                                       /* at home, there is no box to edit it in */
              <XStack gap={20} flexWrap="wrap" justifyContent="flex-end">
                <WordKey label="Edit" name="Edit this message" onPress={() => onEdit(t.turn)} />
                <WordKey label="Try again" onPress={() => onAgain(t.turn)} />
              </XStack>
            ) : null}
          </YStack>
        ) : null}
      </YStack>
      {as === "dots" ? <XStack alignItems="flex-end" gap={GAP}>{face}<Dots name={name} /></XStack> : null}
      {t.answer !== null ? <Answer id={t.turn} daemon={daemon} name={name} words={t.answer} by={t.by} out={out} face={face} /> : null}
    </YStack>
  );
});

function Answer({ id, daemon, name, words, by, out, face }: { id: string; daemon: number; name: string; words: string; by?: string; out: boolean; face: ReactNode }) {
  const c = useColours();
  const on = useSyncExternalStore(chatSound.subscribe, chatSound.look, chatSound.look), key = `${daemon}:${id}`;
  const who = answeredBy(by, DEVICE), failed = on.failed?.key === key ? on.failed.why : null;
  return (
    <YStack gap={2}>
      <XStack alignItems="flex-end" gap={GAP} paddingRight={out ? 0 : 36}>
        {face}
        <YStack flexShrink={1} backgroundColor={c.theirs} borderRadius={18} paddingHorizontal={14} paddingVertical={9}>
          <Words fontSize={17} lineHeight={24} color={c.theirsText} selectable accessibilityLabel={saidBy(name, words)}>{words}</Words>
        </YStack>
        {out ? <SpeakKey doing={on.on?.key === key ? on.on.doing : null} onPress={() => { void speak(key, daemon, words); }} /> : null}
      </XStack>
      <YStack paddingLeft={FACE + GAP + 2}>
        {failed ? <Words fontSize={14} lineHeight={19} color={c.soft}>{failed}</Words> : null}
        <XStack gap={16} alignItems="center" flexWrap="wrap">
          {canCopy() ? <Copy words={words} /> : null}
          {who ? <Text fontSize={13} color={c.soft}>{who}</Text> : null}
        </XStack>
      </YStack>
    </YStack>
  );
}

function Copy({ words }: { words: string }) {
  const [done, setDone] = useState("");
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(""), 1500);
    return () => clearTimeout(t);
  }, [done]);
  return <WordKey label={done || "Copy"} onPress={() => { copyWords(words).then(() => setDone("Copied"), () => setDone("Not copied")); }} />;
}

// three dots, each in turn; still, with Reduce Motion
function Dots({ name }: { name: string }) {
  const c = useColours(), calm = useCalm();
  const at = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (calm) return;
    const go = Animated.loop(Animated.timing(at, { toValue: 1, duration: 1200, useNativeDriver: Platform.OS !== "web" }));
    go.start();
    return () => go.stop();
  }, [at, calm]);
  return (
    <XStack accessible role="img" aria-label={saidBy(name, "thinking")} gap={5} alignItems="center" height={42} paddingHorizontal={16} borderRadius={18} backgroundColor={c.theirs}>
      {[0, 1, 2].map((i) => (
        <Animated.View key={i} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.theirsText,
          opacity: calm ? 0.6 : at.interpolate({ inputRange: [0, 0.15 + i * 0.2, 0.3 + i * 0.2, 0.5 + i * 0.2, 1.01], outputRange: [0.3, 0.3, 1, 0.3, 0.3] }) }} />
      ))}
    </XStack>
  );
}
