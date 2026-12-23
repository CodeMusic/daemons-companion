// C-795: a conversation's own menu: the player's picture, and the conversation deleted. Every word DRAFT.
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { PadScope } from "../../shared/pad/join";   // C-696
import { Pressable, ScrollView } from "../../shared/pad/native";
import { Text, YStack } from "../../shared/pad/controls";
import { canPick, dropPicture, pickPicture, usePicture } from "../../platform/playerPicture";
import { whyNot } from "../../state/chatWords";
import { useColours } from "./useRoom";

type Props = { name: string; canDelete: boolean; busy: boolean; bottom: number; onDelete: () => Promise<void>; onClose: () => void };

export function ChatMenu({ name, canDelete, busy, bottom, onDelete, onClose }: Props) {
  const c = useColours(), picture = usePicture();
  const [sure, setSure] = useState(false), [doing, setDoing] = useState(false), [why, setWhy] = useState("");
  const go = async (f: () => Promise<void>, said: (e: unknown) => string) => {
    setDoing(true); setWhy("");
    try { await f(); onClose(); } catch (e) { setWhy(said(e)); setDoing(false); }
  };
  const pick = () => go(pickPicture, () => "That picture could not be used. Choose another.");
  const remove = () => go(onDelete, (e) => `Nothing was deleted. ${whyNot(e as Error, name, false)}`);
  return (
    <PadScope back={sure || doing ? undefined : onClose}>
    <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, justifyContent: "flex-end", zIndex: 2 }} accessibilityViewIsModal onAccessibilityEscape={onClose} role="dialog" aria-modal>
      <Pressable accessibilityLabel="Close" accessibilityRole="button" onPress={doing ? undefined : onClose} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.45)" }} />
      <ScrollView style={{ flexGrow: 0, maxHeight: "80%", width: "100%", maxWidth: 560, alignSelf: "center", backgroundColor: c.page, borderTopLeftRadius: 18, borderTopRightRadius: 18 }}
                  contentContainerStyle={{ padding: 20, paddingBottom: 20 + bottom, gap: 10 }} alwaysBounceVertical={false}>
        {sure ? (<>
          <Text role="heading" fontSize={19} lineHeight={25} fontWeight="700" color={c.text}>{`Delete this conversation with ${name}?`}</Text>
          <Text fontSize={16} lineHeight={23} color={c.text}>{`It is deleted for every phone paired with the hub. What ${name} already remembers stays.`}</Text>
          {why ? <Text fontSize={15} lineHeight={21} color={c.soft} accessibilityLiveRegion="polite">{why}</Text> : null}
          <Key strong off={doing} onPress={remove}>{doing ? "Deleting…" : "Delete"}</Key>
          <Key off={doing} onPress={onClose}>Keep it</Key>
        </>) : (<>
          {canPick() ? <Key off={doing} onPress={pick}>{picture ? "Change your picture" : "Choose your picture"}</Key> : null}
          {canPick() && picture ? <Key off={doing} onPress={() => { dropPicture(); onClose(); }}>Remove your picture</Key> : null}
          {canPick() ? <Text fontSize={13} lineHeight={18} color={c.soft}>Your picture stays on this device.</Text> : null}
          {why ? <Text fontSize={15} lineHeight={21} color={c.soft} accessibilityLiveRegion="polite">{why}</Text> : null}
          {canDelete ? <Key off={busy || doing} onPress={() => setSure(true)}>Delete the conversation</Key> : null}
          <Key onPress={onClose}>Close</Key>
        </>)}
      </ScrollView>
    </View>
    </PadScope>
  );
}

function Key({ children, strong, off, onPress }: { children: ReactNode; strong?: boolean; off?: boolean; onPress: () => void }) {
  const c = useColours();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!off }} disabled={off} onPress={onPress} style={({ pressed }) => ({ opacity: pressed || off ? 0.5 : 1 })}>
      <YStack minHeight={48} justifyContent="center" alignItems="center" borderRadius={12} paddingHorizontal={14} paddingVertical={10} backgroundColor={strong ? c.tint : c.card}>
        <Text fontSize={17} lineHeight={23} fontWeight={strong ? "700" : "400"} textAlign="center" color={strong ? c.onTint : c.text}>{children}</Text>
      </YStack>
    </Pressable>
  );
}
