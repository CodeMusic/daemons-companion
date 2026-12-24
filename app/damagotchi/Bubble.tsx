// C-803: THE DAEMON SPEAKS -- its bubble in the den. It pops up beside the daemon, which stops and turns to it; the
// symbols come one at a time, each on its note, then sound together as their chord. A 📣 shimmers while its words wait
// in the daemon's own voice (made on the hub and kept on this phone before it shimmers): a tap says them. A speech key
// bobs beside it when it has something to say. ✕ closes it. Every word here is DRAFT.
import { useEffect, useState } from "react";
import { Animated, Easing, Platform, StyleSheet, Text, View } from "react-native";
import { Pressable } from "../shared/pad/native";
import type { AudioPlayer } from "expo-audio";
import { bubbleVoice, closeBubble, playedBubble, type Shown } from "../platform/bubbles";
import { bubbleSoundUri, EMOJI_MS } from "../sound/bubbleSound";
import { soundLevel } from "../sound/tuneSound";
import { followVoice } from "../sound/speaking";

const NATIVE = Platform.OS !== "web";
const PAPER = "#fbf8ef", INK = "#1b1a22";

// one player for the chords and one for the voice, kept for the app's life: a bubble that goes mid-word lets it finish
let chordPlayer: AudioPlayer | null = null, voicePlayer: AudioPlayer | null = null;
// eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded only where it plays (AGENTS.md)
const make = (): AudioPlayer => (require("expo-audio") as typeof import("expo-audio")).createAudioPlayer(null);
async function playUri(which: "chord" | "voice", uri: string, level = 1) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    await (require("expo-audio") as typeof import("expo-audio")).setAudioModeAsync({ playsInSilentMode: false });
    const p = which === "chord" ? (chordPlayer ??= make()) : (voicePlayer ??= make());
    p.replace({ uri }); p.volume = level; p.play();
    if (which === "voice") followVoice(p);                 // its mouth moves while it speaks (C-213)
  } catch { /* quiet is fine */ }
}
export function sayBubble(id: string): boolean {
  const uri = bubbleVoice(id);
  if (!uri) return false;
  void playUri("voice", uri, Math.max(0.6, soundLevel()));
  playedBubble(id);
  return true;
}
export function chimeBubble(b: Pick<Shown, "id" | "notes">) {
  const level = soundLevel();
  if (!level) return;
  const uri = bubbleSoundUri(b.id, b.notes, level);
  if (uri) void playUri("chord", uri, 1);
}

/** a symbol popping in on its beat */
function Symbol({ e, i, size }: { e: string; i: number; size: number }) {
  const s = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    Animated.sequence([Animated.delay(i * EMOJI_MS + 120),
      Animated.spring(s, { toValue: 1, friction: 4, tension: 160, useNativeDriver: NATIVE })]).start();
  }, [s, i]);
  return <Animated.Text allowFontScaling={false} style={{ fontSize: size, transform: [{ scale: s }], opacity: s.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }) }}>{e}</Animated.Text>;
}

/** 📣 while its words wait: a slow glow and a lift, over and over */
function Shimmer({ size, on, onPress }: { size: number; on: boolean; onPress: () => void }) {
  const t = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    if (!on) { t.setValue(0); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(t, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }),
      Animated.timing(t, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE })]));
    loop.start();
    return () => loop.stop();
  }, [on, t]);
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={on ? "Hear the announcement" : "Read the announcement"}>
      <View>
        <Animated.View style={{ position: "absolute", left: -size * 0.25, top: -size * 0.2, width: size * 1.5, height: size * 1.5, borderRadius: size,
                                backgroundColor: "#ffd34d", opacity: t.interpolate({ inputRange: [0, 1], outputRange: [0, on ? 0.55 : 0] }),
                                transform: [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1.1] }) }] }} />
        <Animated.Text allowFontScaling={false} style={{ fontSize: size, transform: [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] }) },
                                                                                   { rotate: t.interpolate({ inputRange: [0, 1], outputRange: ["-6deg", "6deg"] }) }] }}>📣</Animated.Text>
      </View>
    </Pressable>
  );
}

/** the bubble itself, beside the daemon (which stands in the den's left third while it speaks) */
export function SpeechBubble({ b, height, onLook, quiet = false }: { b: Shown & { ready: boolean }; height: number; onLook?: () => void; quiet?: boolean }) {
  const pop = useState(() => new Animated.Value(0))[0];
  const [words, setWords] = useState<string | null>(b.kind !== "announce" ? b.text ?? null : null);   // a speech, said: its words
  const [going, setGoing] = useState(false);
  const size = Math.round(Math.min(34, height * 0.17));
  const dream = b.kind === "dream", announce = b.kind === "announce";
  useEffect(() => {
    onLook?.();
    Animated.spring(pop, { toValue: 1, friction: 5, tension: 120, useNativeDriver: NATIVE }).start();
    if (!quiet) chimeBubble(b);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b.id]);
  const close = () => {
    setGoing(true);
    Animated.timing(pop, { toValue: 0, duration: 220, easing: Easing.in(Easing.quad), useNativeDriver: NATIVE }).start(() => closeBubble(b.id));
  };
  const tell = () => {
    if (b.text) setWords(b.text);
    if (!sayBubble(b.id)) chimeBubble(b);                // no voice: its words, read, and its chord again
  };
  const symbols = announce ? b.emoji.slice(1) : b.emoji;
  return (
    <Animated.View pointerEvents={going ? "none" : "box-none"}
                   style={{ position: "absolute", right: 10, top: 10, maxWidth: "62%", opacity: pop,
                            transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) },
                                        { translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }}>
      <View style={[styles.bubble, dream && styles.dream, { paddingVertical: size * 0.28, paddingLeft: size * 0.4, paddingRight: size * 0.9 }]}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: size * 0.22 }}>
          {announce ? <Shimmer size={size} on={b.ready} onPress={tell} /> : null}
          {symbols.map((e, i) => <Symbol key={`${b.id}-${i}`} e={e} i={i + (announce ? 1 : 0)} size={size} />)}
        </View>
        {words ? <Text style={styles.words}>{words}</Text> : null}
        <Pressable onPress={close} hitSlop={12} style={styles.x} accessibilityRole="button" accessibilityLabel="Close">
          <Text allowFontScaling={false} style={styles.xText}>✕</Text>
        </Pressable>
      </View>
      {/* the tail, toward the daemon: a point for words, small circles for a dream */}
      {dream ? (<>
        <View style={[styles.puff, { left: -6, bottom: -10, width: 12, height: 12 }]} />
        <View style={[styles.puff, { left: -16, bottom: -20, width: 7, height: 7 }]} />
      </>) : <View style={styles.tail} />}
    </Animated.View>
  );
}

/** C-803: the speech key -- it has something to say, and its voice is on this phone already: a tap and it says it */
export function SpeakKey({ b, height, onLook }: { b: Shown & { ready: boolean }; height: number; onLook?: () => void }) {
  const bob = useState(() => new Animated.Value(0))[0], ring = useState(() => new Animated.Value(0))[0], pop = useState(() => new Animated.Value(0))[0];
  const [said, setSaid] = useState(false);
  useEffect(() => {
    onLook?.();
    Animated.spring(pop, { toValue: 1, friction: 5, useNativeDriver: NATIVE }).start();
    chimeBubble({ id: b.id, notes: b.notes });
    const a = Animated.loop(Animated.sequence([
      Animated.timing(bob, { toValue: -5, duration: 700, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }),
      Animated.timing(bob, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE })]));
    const r = Animated.loop(Animated.timing(ring, { toValue: 1, duration: 1600, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE }));
    a.start(); r.start();
    return () => { a.stop(); r.stop(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b.id]);
  if (said) return <SpeechBubble b={{ ...b, kind: "wish", emoji: ["💬"] }} height={height} quiet />;
  const size = Math.round(Math.min(30, height * 0.15));
  return (
    <Animated.View style={{ position: "absolute", right: 18, top: height * 0.22, opacity: pop, transform: [{ translateY: bob }, { scale: pop }] }}>
      <Animated.View pointerEvents="none" style={[styles.ring, { opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }),
                                                              transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.7] }) }] }]} />
      <Pressable onPress={() => { if (sayBubble(b.id)) setSaid(true); }} accessibilityRole="button" accessibilityLabel="It has something to say. Hear it"
                 style={styles.key}>
        <Text allowFontScaling={false} style={{ fontSize: size }}>💬</Text>
        <Text allowFontScaling={false} style={styles.play}>▶</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bubble: { backgroundColor: PAPER, borderRadius: 18, borderWidth: 2, borderColor: INK, minWidth: 64,
            shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 4 },
  dream: { backgroundColor: "rgba(251,248,239,0.86)", borderStyle: "dashed" },
  words: { marginTop: 6, color: INK, fontSize: 13, lineHeight: 17, maxWidth: 210 },
  x: { position: "absolute", right: 5, top: 4, width: 18, height: 18, borderRadius: 9, alignItems: "center", justifyContent: "center",
       backgroundColor: "rgba(27,26,34,0.08)" },
  xText: { color: INK, fontSize: 11, fontWeight: "800", lineHeight: 13 },
  tail: { position: "absolute", left: 10, bottom: -7, width: 14, height: 14, backgroundColor: PAPER, borderLeftWidth: 2, borderBottomWidth: 2,
          borderColor: INK, transform: [{ rotate: "45deg" }] },
  puff: { position: "absolute", borderRadius: 10, backgroundColor: PAPER, borderWidth: 2, borderColor: INK },
  ring: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0, borderRadius: 24, borderWidth: 2, borderColor: "#ffd34d" },
  key: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: PAPER, borderRadius: 24, borderWidth: 2, borderColor: INK,
         paddingHorizontal: 12, paddingVertical: 6 },
  play: { color: INK, fontSize: 13, fontWeight: "800" },
});
