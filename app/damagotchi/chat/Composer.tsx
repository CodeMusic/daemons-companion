// C-795: the box a message is written in. What is in it is the conversation's draft, kept until it is sent. Every word DRAFT.
import { useEffect, useRef } from "react";
import { ActivityIndicator, Platform, useWindowDimensions } from "react-native";
import { TextInput } from "../../shared/pad/native";
import { Text, XStack, YStack } from "../../shared/pad/controls";
import { ON_PHONE } from "../../platform/net";
import { GROWS_TO } from "../../shared/ui/chatSize";
import { saidBy } from "../../state/chatWords";
import { Mic, Round } from "./parts";
import { useColours } from "./useRoom";
import { useDictation } from "./useDictation";

const WEB = Platform.OS === "web", TALLEST = 130;
type Props = { name: string; draft: string; busy: boolean; hint: string; bottom: number; onType: (words: string) => void; onAdd: (words: string) => void; onSend: () => void };

export function Composer({ name, draft, busy, hint, bottom, onType, onAdd, onSend }: Props) {
  const c = useColours();
  const fontScale = Math.min(useWindowDimensions().fontScale, GROWS_TO);
  const box = useRef<TextInput>(null);
  useEffect(() => {                                        // the site's grows with its words, as the phone's does by itself
    const el = WEB ? (box.current as unknown as HTMLTextAreaElement | null) : null;
    if (el) { el.style.height = "auto"; el.style.height = `${Math.min(TALLEST, el.scrollHeight + 2)}px`; el.style.overflowY = el.scrollHeight + 2 > TALLEST ? "auto" : "hidden"; }
  }, [draft]);
  const send = () => { if (draft.trim() && !busy) onSend(); };
  const row = (mic: React.ReactNode) => (
    <XStack alignItems="flex-end" gap={10} width="100%" maxWidth={760} alignSelf="center">
      <TextInput ref={box} multiline {...(WEB ? { rows: 1 } : {}) as object} value={draft} onChangeText={onType} maxFontSizeMultiplier={GROWS_TO}
                 placeholder={fontScale > 1.1 ? "Message" : hint} placeholderTextColor={c.soft}
                 accessibilityLabel={saidBy("Message", `to ${name}`)} selectionColor={c.tint}
                 onKeyPress={WEB ? (e) => {                // Return sends on the site; with Shift, a new line
                   const k = e.nativeEvent as unknown as KeyboardEvent;
                   if (k.key === "Enter" && !k.shiftKey && !k.isComposing) { e.preventDefault(); send(); }
                 } : undefined}
                 style={[{ flex: 1, maxHeight: TALLEST * Math.max(1, Math.min(fontScale, 1.5)), backgroundColor: c.card, color: c.text, fontSize: 17, borderRadius: 20, borderWidth: 1, borderColor: c.line,
                           paddingHorizontal: 14, paddingTop: 9, paddingBottom: 9 },
                         WEB ? ({ outlineStyle: "none", lineHeight: 22, resize: "none", fontFamily: "inherit" } as object) : null,
                         !draft && !WEB ? { height: Math.ceil(22 * fontScale) + 20 } : null]} />{/* emptied, iOS leaves it as tall as it was */}
      {mic}
      <Round label="Send" off={!draft.trim() || busy} onPress={send}><Text fontSize={18} fontWeight="700" color={c.onTint} allowFontScaling={false}>↑</Text></Round>
    </XStack>
  );
  return (
    <YStack paddingHorizontal={12} paddingTop={8} paddingBottom={8 + bottom} backgroundColor={c.page} borderTopWidth={1} borderTopColor={c.line}>
      {ON_PHONE ? <WithMic draft={draft} onAdd={onAdd}>{row}</WithMic> : row(null)}
    </YStack>
  );
}

// only on a phone: the recorder is a hook, and the site has none
function WithMic({ draft, onAdd, children }: { draft: string; onAdd: (words: string) => void; children: (mic: React.ReactNode) => React.ReactNode }) {
  const c = useColours(), { state, why, press, clear } = useDictation(onAdd);
  useEffect(clear, [draft, clear]);                        // typed on, or sent: why it could not be dictated has been read
  return (<>
    {why || state ? <Text fontSize={13} lineHeight={18} color={c.soft} paddingHorizontal={14} paddingBottom={6} accessibilityLiveRegion="polite">
      {state === "listening" ? "Listening. Tap again when you have said it." : state === "starting" ? "Starting. Tap again to cancel." : state ? "…" : why}</Text> : null}
    {children(
      <Round plain label={state === "listening" ? "Stop dictating" : state === "starting" ? "Cancel dictating" : "Dictate"} off={state === "hearing"} onPress={press}>
        {state === "hearing" || state === "starting" ? <ActivityIndicator size="small" color={c.tint} />
          : state === "listening" ? <YStack width={13} height={13} borderRadius={3} backgroundColor={c.tint} />
          : <Mic />}
      </Round>)}
  </>);
}
