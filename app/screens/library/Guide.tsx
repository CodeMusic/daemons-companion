// THE PROGRAMMER'S GUIDE TO THE HUMAN MIND, and asking it. (C-753: out of Library.tsx.)
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import { fileBase64 } from "../../platform/files";
import { useState } from "react";
import { Image, Linking } from "react-native";
import { Button, Text, XStack, YStack } from "../../shared/pad/controls";
import { BOOK, GUIDE_COVER, SCREEN } from "../../state/data";
import { ON_PHONE } from "../../platform/net";
import { meshTalk } from "../../platform/mesh";   // C-307
import { GuideBookT, Spoken } from "../../state/types";
import { Entry, linkLabel, PIXELATED, Small } from "../../shared/ui/ui";
import { useVoice } from "../../shared/ui/useVoice";   // C-209
import { ReadAloud } from "../../shared/ui/readAloud";   // C-208
import { Listen } from "../../shared/ui/bookAudio";   // C-277
import { usePlace } from "../../state/place";   // C-309: the open book and its page outlive a refresh
import { SpokenPara } from "../../shared/ui/spoken";   // C-309: the paragraph being said

// the GUIDE as the game's reader keeps it: the cover, then CONTENTS (each part, its chapters), then a chapter on one page
// with the next and the last a tap away
// the GUIDE's title set over its cover as the game set it: two small lines, the last two words large, above the cyan rules
// (y 50 of 160); the author at the foot (y 148, clear of the art) -- at the cover's 2x
function CoverTitle({ title, author }: { title: string; author: string }) {
  const words = title.split(" "), big = words.slice(-2).join(" "), rest = words.slice(0, -2);
  let cut = 1, best = Infinity;                        // the small lines split as evenly as the words allow
  for (let k = 1; k < rest.length; k++) {
    const d = Math.abs(rest.slice(0, k).join(" ").length - rest.slice(k).join(" ").length);
    if (d < best) { best = d; cut = k; }
  }
  const line = { allowFontScaling: false, position: "absolute" as const, left: 0, right: 0, textAlign: "center" as const, fontFamily: "$mono" as const, color: "#f3f4f6" };
  return (<>
    <Text {...line} top={10} fontSize={13} lineHeight={16} letterSpacing={1} fontWeight="700">{rest.slice(0, cut).join(" ")}</Text>
    <Text {...line} top={27} fontSize={13} lineHeight={16} letterSpacing={1} fontWeight="700">{rest.slice(cut).join(" ")}</Text>
    <Text {...line} top={50} fontSize={29} lineHeight={34} letterSpacing={2} fontWeight="800">{big}</Text>
    <Text {...line} top={296} fontSize={12} letterSpacing={1} fontWeight="700">{author}</Text>{/* clear of the art (the user, 2026-10-19) */}
  </>);
}
// C-209: ASK THE GUIDE -- a question typed, or held and spoken, answered by the GUIDE from its own pages (on the hub's
// module; the hub says so when it cannot), and said aloud. Every word is DRAFT.
function AskGuide() {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const speak = useVoice();
  const [q, setQ] = useState("");
  const [state, setState] = useState<"" | "listening" | "thinking">("");
  const [said, setSaid] = useState<Spoken | null>(null);
  // C-307: through THE MIND -- heard on the phone where it can, answered by the hub (its pages are there) in the GUIDE's ring
  const ask = async (b: { text?: string; recording?: string }) => {
    setState("thinking");
    try {
      const uri = b.recording;
      const r = await meshTalk({ kind: "guide", name: "THE GUIDE", text: b.text, recording: uri,
                                 audioBase64: uri ? () => fileBase64(uri) : undefined, audioMime: "audio/mp4" });
      setSaid(r); setState("");
      const v = await r.voice;
      if (v?.stream) speak({ stream: v.stream }); else if (v?.audioBase64) speak(v.audioBase64);   // C-317
    }
    catch (e) { setSaid({ error: (e as Error).message }); } finally { setState(""); }
  };
  const typed = () => { const t = q.trim(); if (t && !state) { setSaid({ heard: t }); setQ(""); ask({ text: t }); } };
  const start = async () => {
    const ok = await requestRecordingPermissionsAsync();
    if (!ok.granted) { setSaid({ error: "The microphone is off for this app (Settings, then DAEMONS)." }); return; }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync(); recorder.record(); setState("listening");
  };
  const stop = async () => {
    if (state !== "listening") return;
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    if (!recorder.uri) { setState(""); return; }
    ask({ recording: recorder.uri });
  };
  const mono = { fontFamily: "$mono" as const, letterSpacing: 2 };
  return (
    <YStack backgroundColor={BOOK.page} borderColor={BOOK.edge} borderWidth={1} borderRadius={4} padding={16} gap={8}>
      <Text {...mono} fontSize={12} color={BOOK.cyan}>ASK THE GUIDE</Text>
      <Small color={BOOK.faint}>Ask it anything; it answers from its own pages.  DRAFT</Small>
      <XStack gap={8} alignItems="center" flexWrap="wrap">
        <Entry value={q} onChange={setQ} onSubmit={typed} placeholder="What do you want to know?" limit={120} />
        <Button size="$3" onPress={typed} disabled={!!state || !q.trim()} backgroundColor={BOOK.cyan}>
          <Text {...mono} fontSize={12} color={BOOK.page}>ASK</Text>
        </Button>
      </XStack>
      {ON_PHONE ? (
        <Button onPressIn={start} onPressOut={stop} disabled={state === "thinking"} borderColor={BOOK.cyan}
                backgroundColor={state === "listening" ? BOOK.cyan : BOOK.page}>
          <Text {...mono} fontSize={12} color={state === "listening" ? BOOK.page : BOOK.cyan}>
            {state === "listening" ? "LISTENING…" : state === "thinking" ? "LOOKING THROUGH ITS PAGES…" : "HOLD TO ASK ALOUD"}
          </Text>
        </Button>
      ) : state === "thinking" ? <Small color={BOOK.faint}>Looking through its pages…</Small> : null}
      {said?.heard ? <Small color={BOOK.faint}>{`“${said.heard}”`}</Small> : null}
      {said?.answer ? <Text fontSize={16} lineHeight={24} color={BOOK.ink}>{said.answer}</Text> : null}
      {said?.error ? <Small color={BOOK.faint}>{said.error}</Small> : null}
    </YStack>
  );
}

export function GuideBook({ g }: { g: GuideBookT }) {
  const flat = (g.sections ?? []).flatMap((sec) => sec.entries.map((e) => ({ sec, e })));
  const [at, setTo] = usePlace<number | null>("library.guide.at", null);   // C-309
  const setAt = (to: number | null) => { setTo(to); SCREEN.scroller?.scrollTo?.({ y: 0, animated: false }); };
  const mono = { fontFamily: "$mono" as const, letterSpacing: 2 };
  if (at !== null && flat[at]) {
    const { sec, e } = flat[at];
    const turn = (label: string, to: number | null) => (
      <Text {...mono} fontSize={12} color={to === null ? BOOK.edge : BOOK.cyan} cursor={to === null ? "default" : "pointer"} role="button"
            onPress={() => to !== null && setAt(to)}>{label}</Text>
    );
    return (
      <YStack backgroundColor={BOOK.page} borderColor={BOOK.edge} borderWidth={1} borderRadius={4} padding={18} gap={12}>
        <Text {...mono} fontSize={11} color={BOOK.faint}>{sec.label.toUpperCase() === sec.heading.toUpperCase() ? sec.label : `${sec.label} · ${sec.heading.toUpperCase()}`}</Text>
        <Text fontSize={20} lineHeight={27} fontWeight="700" color={BOOK.ink}>{e.title}</Text>
        <YStack height={2} backgroundColor={BOOK.cyan} width={48} />
        <ReadAloud id={`guide-${at}`} paragraphs={[e.title, ...e.paragraphs]} ink={BOOK.cyan} voice="book:guide" />
        {e.paragraphs.map((p, i) => <SpokenPara key={i} id={`guide-${at}`} i={i + 1}><Text fontSize={16} lineHeight={25} color={BOOK.ink}>{p}</Text></SpokenPara>)}
        {/* the game ends the book on a QR code; here, the link it opens */}
        {e.link ? (
          <Text {...mono} fontSize={13} color={BOOK.cyan} cursor="pointer" role="link" marginTop={4}
                onPress={() => { Linking.openURL(e.link!).catch(() => {}); }}>{`${linkLabel(e.link).toUpperCase()} ›`}</Text>
        ) : null}
        <XStack justifyContent="space-between" marginTop={8} paddingTop={12} borderTopWidth={1} borderColor={BOOK.edge}>
          {turn("‹ BACK", at > 0 ? at - 1 : null)}
          <Text {...mono} fontSize={12} color={BOOK.cyan} cursor="pointer" role="button" onPress={() => setAt(null)}>CONTENTS</Text>
          {turn("NEXT ›", at < flat.length - 1 ? at + 1 : null)}
        </XStack>
        <Text {...mono} fontSize={10} color={BOOK.faint} textAlign="center">{`${at + 1} / ${flat.length}`}</Text>
      </YStack>
    );
  }
  let n = 0;
  return (
    <YStack backgroundColor={BOOK.boards} borderRadius={4} padding={14} gap={14}>
      {/* the book itself, cut out of the game's 240x160 screen (x 54..185), at a whole multiple so its pixels stay square; the
          art carries no lettering (the game's font is Nintendo's), so the title and author are set here in our own type */}
      <YStack width={132 * 2} height={160 * 2} overflow="hidden" alignSelf="center" borderRadius={2} position="relative">
        <Image source={GUIDE_COVER} style={{ width: 240 * 2, height: 160 * 2, marginLeft: -54 * 2, ...PIXELATED }}
               resizeMode="stretch" accessibilityLabel={g.title ?? "the GUIDE"} />
        <CoverTitle title={g.title ?? ""} author={g.author ?? ""} />
      </YStack>
      <Listen which="guide" />
      <AskGuide />
      <YStack backgroundColor={BOOK.page} borderColor={BOOK.edge} borderWidth={1} borderRadius={4} padding={16} gap={4}>
        <Text {...mono} fontSize={12} color={BOOK.cyan}>CONTENTS</Text>
        {(g.sections ?? []).map((sec) => (
          <YStack key={sec.key} marginTop={10} gap={2}>
            <Text {...mono} fontSize={10} color={BOOK.faint}>{sec.label}</Text>
            <Text fontSize={15} fontWeight="700" color={BOOK.ink} marginBottom={4}>{sec.heading}</Text>
            {sec.entries.map((e) => {
              const i = n++;
              return (
                <XStack key={e.short} gap={10} paddingVertical={6} borderTopWidth={1} borderColor={BOOK.edge} cursor="pointer" role="button"
                        onPress={() => setAt(i)}>
                  <Text {...mono} fontSize={12} color={BOOK.cyan} flex={1}>{e.short}</Text>
                  <Text fontSize={14} color={BOOK.faint}>›</Text>
                </XStack>
              );
            })}
          </YStack>
        ))}
      </YStack>
    </YStack>
  );
}
