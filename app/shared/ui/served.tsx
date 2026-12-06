// C-302: what the daemon is given, drawn standing in its den and eaten or drunk in four stages over the care's phrase,
// then gone (C-752: out of damagotchi/Provision.tsx, so the den, denStage.tsx, draws it from here; each PROVISION's
// frames and what each care gives stay there).
import { useEffect, useRef, useState } from "react";
import { Animated, View } from "react-native";

export type Provision = { id: string; kind: "food" | "drink"; name: string; frames: string[][]; ink: Record<string, string> };

export type Serving = { provision: Provision; at: number; ms: number };

function Frame({ rows, ink, px }: { rows: string[]; ink: Record<string, string>; px: number }) {
  return (
    <View style={{ width: rows[0].length * px, height: rows.length * px }}>
      {rows.flatMap((row, y) => [...row].map((c, x) => c === "." || !ink[c] ? null :
        <View key={`${x}-${y}`} style={{ position: "absolute", left: x * px, top: y * px, width: px + 0.3, height: px + 0.3, backgroundColor: ink[c] }} />))}
    </View>
  );
}

// Drawn standing on the den's floor at its bottom-left: full, then each stage a third of the phrase later, empty as it
// ends; empty a moment, then it fades and is gone.
export function Served({ serving, px, style }: { serving: Serving | null; px: number; style: object }) {
  const [stage, setStage] = useState(-1);
  const fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!serving) { setStage(-1); return; }
    fade.setValue(1); setStage(0);
    const step = Math.max(300, serving.ms / 3), t = [1, 2, 3].map((i) => setTimeout(() => setStage(i), step * i));
    const gone = setTimeout(() => Animated.timing(fade, { toValue: 0, duration: 350, useNativeDriver: true }).start(({ finished }) => { if (finished) setStage(-1); }),
                            step * 3 + 650);
    return () => { t.forEach(clearTimeout); clearTimeout(gone); };
  }, [serving, fade]);
  if (!serving || stage < 0) return null;
  const p = serving.provision;
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", opacity: fade }, style]} accessibilityLabel={p.name}>
      <Frame rows={p.frames[Math.min(3, stage)]} ink={p.ink} px={px} />
    </Animated.View>
  );
}
