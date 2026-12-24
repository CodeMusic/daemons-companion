// C-795: a conversation with one daemon out of the game, as the Tiiny app's: it, big, until something is said; then the
// messages, in colours from its own sprite, and the box held above the keyboard. Drawn by Shell over the companion's column
// (state/chatOpen.ts): the page under it scrolls as one, and the game beside it is never covered. Every word DRAFT.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AccessibilityInfo, ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, View } from "react-native";
import { PadScope } from "../../shared/pad/join";   // C-696
import { Pressable, ScrollView } from "../../shared/pad/native";
import { initialWindowMetrics } from "react-native-safe-area-context";
import { Text, XStack, YStack } from "../../shared/pad/controls";
import { chatSound, sing, talkRing } from "../../platform/chatVoice";
import { ON_PHONE } from "../../platform/net";
import { ownVerse } from "../../platform/ownVerse";
import { canPick } from "../../platform/playerPicture";
import { chatTheme } from "../../shared/ui/chatTheme";
import { closeChat, useChatOpen } from "../../state/chatOpen";
import type { Room, Who } from "../../state/chatRoom";
import { heardAs, readOnly, saidBy, singAbout } from "../../state/chatWords";
import { useDark } from "../../state/look";
import { ChatMenu } from "./ChatMenu";
import { Composer } from "./Composer";
import { Meet } from "./Meet";
import { Messages } from "./Messages";
import { SingKey, WordKey } from "./parts";
import { useShrink } from "./Shrink";
import { ChatColours, useColours, useRoom } from "./useRoom";

const TOP = ON_PHONE ? Math.max(initialWindowMetrics?.insets.top ?? 56, 20) + 4 : 8;
const BOTTOM = ON_PHONE ? initialWindowMetrics?.insets.bottom ?? 24 : 0;

/** the one open, if one is */
export function ChatOver() {
  const open = useChatOpen();
  return open ? <Conversation key={open.who.daemon} {...open} /> : null;   // another daemon's is another: what is typed to one is never sent to another
}

function Conversation({ who: asked, begun }: { who: Who; begun: boolean }) {
  const [room, seen] = useRoom(asked, begun), { who } = seen;
  const dark = useDark(), c = chatTheme(who.species, dark ? "dark" : "light");
  const all = useRef<View>(null), big = useRef<View>(null);
  const shrink = useShrink(who.species, c.stage, all, big);
  const [menu, setMenu] = useState(false);
  const keys = useKeyboard(), bottom = keys ? 0 : BOTTOM;
  const [canSing, setCanSing] = useState(false);
  useEffect(() => { talkRing().then((r) => setCanSing(r !== "phone")); }, []);
  useEffect(() => { if (canSing && who.out) ownVerse(who.daemon, who.species).catch(() => {}); }, [canSing, who.out, who.daemon, who.species]);   // C-801: here before Sing is pressed
  useEffect(() => chatSound.stop, []);                     // left: whatever it was saying stops
  useEffect(() => { if (!who.out) chatSound.stop(); }, [who.out]);
  useAnnounced(seen);

  const on = useSyncExternalStore(chatSound.subscribe, chatSound.look, chatSound.look), song = `song:${who.daemon}`;
  const singing = on.on?.key === song ? on.on.doing : null;
  const onSing = canSing && who.out ? () => { void sing(song, who, singAbout(room.look().turns)); } : null;
  const send = () => { if (seen.is === "new") shrink.begin(() => room.send()); else room.send(); };
  const again = useCallback((t: string) => room.again(t), [room]), edit = useCallback((t: string) => room.edit(t), [room]);
  const close = () => { Keyboard.dismiss(); closeChat(); };
  const remove = async () => { await room.forget(); if (!room.look().who.out) closeChat(); };
  const canDelete = seen.turns.length > 0;

  return (
    <ChatColours.Provider value={c}><PadScope>
      <View ref={all} collapsable={false} accessibilityViewIsModal onAccessibilityEscape={menu ? () => setMenu(false) : close}
            style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 500, backgroundColor: c.page, overflow: "hidden" }}>
        {shrink.going /* under what is said, so that none of it is hidden */}
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
          <XStack alignItems="center" gap={8} paddingTop={TOP} paddingBottom={6} paddingHorizontal={12} backgroundColor={c.card} borderBottomWidth={1} borderBottomColor={c.line}>
            <Pressable onPress={close} accessibilityRole="button" accessibilityLabel={`${who.nickname}. Back to CHAT`} hitSlop={4} style={({ pressed }) => ({ flexShrink: 1, opacity: pressed ? 0.5 : 1 })}>
              <XStack alignItems="center" gap={8} minHeight={44} minWidth={44}>
                <Text fontSize={30} lineHeight={34} color={c.tint} maxFontSizeMultiplier={1.15}>‹</Text>
                <Text flexShrink={1} fontFamily="$mono" fontSize={18} fontWeight="700" letterSpacing={0.5} color={c.tint} numberOfLines={1} maxFontSizeMultiplier={1.15}>{who.nickname}</Text>
              </XStack>
            </Pressable>
            <YStack flex={1} />
            {onSing && seen.is === "talk" ? <SingKey name={who.nickname} doing={singing} onPress={onSing} /> : null}
            {canPick() || canDelete ? (
              <Pressable onPress={() => { Keyboard.dismiss(); setMenu(true); }} accessibilityRole="button" accessibilityLabel="Conversation menu" style={({ pressed }) => ({ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 })}>
                <Text fontSize={22} lineHeight={26} fontWeight="700" color={c.tint} allowFontScaling={false}>⋯</Text>
              </Pressable>
            ) : null}
          </XStack>
          {seen.is === "new" ? <Meet who={who} picture={big} singing={singing} onSing={onSing} />
            : seen.is === "talk" ? <Messages room={seen} place={shrink.place} onEarlier={() => { void room.earlier(); }} onAgain={again} onEdit={edit} />
            : (
              <YStack flex={1} alignItems="center" justifyContent="center" padding={24} gap={8}>
                {seen.is === "reading" ? <ActivityIndicator color={c.tint} accessibilityLabel="Reading the conversation" /> : (<>
                  <Text fontSize={16} lineHeight={23} color={c.text} textAlign="center">{seen.why}</Text>
                  <WordKey label="Try again" onPress={() => { void room.refresh(); }} />
                </>)}
              </YStack>
            )}
          {seen.is === "talk" && seen.why ? (              /* over the box, where it is seen: the messages are read from their end */
            <XStack alignItems="center" justifyContent="center" flexWrap="wrap" columnGap={14} paddingHorizontal={16} paddingVertical={4} backgroundColor={c.card} borderTopWidth={1} borderTopColor={c.line}>
              <Text flexShrink={1} fontSize={14} lineHeight={19} color={c.soft} textAlign="center" accessibilityLiveRegion="polite" accessibilityLabel={heardAs(seen.why)}>{seen.why}</Text>
              <WordKey label="Read again" name="Read the conversation again" onPress={() => { void room.refresh(); }} />
            </XStack>
          ) : null}
          <SongStrip song={song} />
          {who.out
            ? <Composer name={who.nickname} draft={seen.draft} busy={seen.thinking !== null} hint={seen.is === "new" ? `Say hello to ${who.nickname}` : "Message"} bottom={bottom}
                        onType={(w) => room.type(w)} onAdd={(w) => room.add(w)} onSend={send} />
            : (
              <YStack padding={16} paddingBottom={16 + bottom} backgroundColor={c.card} borderTopWidth={1} borderTopColor={c.line}>
                <Text fontSize={15} lineHeight={21} color={c.soft} textAlign="center" accessibilityLiveRegion="polite">{readOnly(who.nickname, seen.gone, seen.draft)}</Text>
              </YStack>
            )}
        </KeyboardAvoidingView>
        {menu ? <ChatMenu name={who.nickname} canDelete={canDelete} busy={seen.thinking !== null} bottom={BOTTOM} onDelete={remove} onClose={() => setMenu(false)} /> : null}
      </View>
    </PadScope></ChatColours.Provider>
  );
}

// the song's words over the box while it is sung; or why it could not be
function SongStrip({ song }: { song: string }) {
  const c = useColours(), { on, failed } = useSyncExternalStore(chatSound.subscribe, chatSound.look, chatSound.look);
  const words = on?.key === song ? on.words : null, why = failed?.key === song ? failed.why : null;
  if (!words && !why) return null;
  return (
    <ScrollView style={{ flexGrow: 0, flexShrink: 0, maxHeight: 150, backgroundColor: c.card, borderTopWidth: 1, borderTopColor: c.line }} contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 10, alignItems: "center" }}>
      <Text fontSize={why ? 15 : 17} lineHeight={why ? 21 : 25} textAlign="center" color={why ? c.soft : c.text} accessibilityLabel={heardAs(words ?? why ?? "")}>{words ?? why}</Text>
      {why ? <WordKey label="OK" onPress={chatSound.stop} /> : null}
    </ScrollView>
  );
}

function useKeyboard(): boolean {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const a = Keyboard.addListener("keyboardWillShow", () => setUp(true)), b = Keyboard.addListener("keyboardWillHide", () => setUp(false));
    return () => { a.remove(); b.remove(); };
  }, []);
  return up;
}

// VoiceOver hears the answer as it comes
function useAnnounced({ thinking, turns, who }: Room) {
  const was = useRef<string | null>(null);
  useEffect(() => {
    const done = was.current && !thinking ? turns.find((t) => t.turn === was.current) : null;
    was.current = thinking;
    if (done?.answer) AccessibilityInfo.announceForAccessibility(saidBy(who.nickname, done.answer));
  }, [thinking, turns, who.nickname]);
}
