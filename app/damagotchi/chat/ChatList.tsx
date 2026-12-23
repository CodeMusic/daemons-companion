// C-795: DAEMON > CHAT -- every daemon out of the game, to write to; and those gone home with something said, to read. Every
// word DRAFT.
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator } from "react-native";
import { Pressable } from "../../shared/pad/native";
import { Text, XStack, YStack } from "../../shared/pad/controls";
import { chatsList, type Chat } from "../../platform/chat";
import { leaving } from "../../platform/net";
import { useFresh } from "../../platform/useApi";
import { chatTheme } from "../../shared/ui/chatTheme";
import { Action, Card, Eyebrow, Small, whenSaid } from "../../shared/ui/ui";
import { closeChat, openChat, useChatOpen } from "../../state/chatOpen";
import { inOrder, lastLine, rowSaid, whyNot } from "../../state/chatWords";
import { useDark } from "../../state/look";
import { sharp, Sprite } from "./Face";

type Found = { chats: Chat[] } | "old hub" | "alone";
let last: Found | null = null;         // drawn at once when the page is opened again
leaving.add({ send: async () => {}, clear: () => { last = null; closeChat(); } });

export function ChatList({ ink }: { ink: string }) {
  const [found, setFound] = useState<Found | null>(last), [why, setWhy] = useState("");
  const fresh = useFresh(), open = useChatOpen();
  const load = useCallback(() => chatsList().then((f) => { last = f; setFound(f); setWhy(""); }, (e) => setWhy(whyNot(e, "The hub", false))), []);
  useEffect(() => { if (!open) load(); }, [load, fresh, open]);      // and again as a conversation is left
  useEffect(() => closeChat, []);                          // the page left, by whatever way: its conversation with it

  if (found === "alone") return <Card><Small>{whyNot({ code: "alone" }, "", true)}</Small></Card>;
  if (found === "old hub") return <Card><Small>{whyNot({ code: "old hub" }, "", true)}</Small></Card>;
  if (!found) return why ? <Card><Small>{why}</Small><Action label="Try again" onPress={load} ink={ink} /></Card> : <ActivityIndicator style={{ margin: 24 }} />;
  const { out, home } = inOrder(found.chats);
  return (
    <YStack gap={14}>
      {why ? <Small>{why}</Small> : null}
      {out.length ? <YStack gap={8}>{out.map((c) => <Row key={c.daemon} chat={c} />)}</YStack> : (
        <Card>
          <Eyebrow>NO DAEMON IS OUT</Eyebrow>
          <Small>Here you can write to a daemon you have brought out of the game. In the game, open a daemon's menu and choose SEND. Then close the game and SYNC, on Yours.</Small>
        </Card>
      )}
      {home.length ? (
        <YStack gap={8}>
          <Eyebrow>HOME, IN THE GAME</Eyebrow>
          {home.map((c) => <Row key={c.daemon} chat={c} />)}
        </YStack>
      ) : null}
    </YStack>
  );
}

const FACE = sharp(64);
function Row({ chat: c }: { chat: Chat }) {
  const t = chatTheme(c.species, useDark() ? "dark" : "light");
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={rowSaid(c)} onPress={() => openChat(c, !!c.last)} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
      <XStack gap={12} alignItems="center" padding={10} borderRadius={14} backgroundColor={t.page} borderWidth={1} borderColor={t.line}>
        <YStack opacity={c.out ? 1 : 0.55}><Sprite species={c.species} size={FACE} stage={t.stage} /></YStack>
        <YStack flex={1} gap={2}>
          <XStack alignItems="baseline" gap={8} flexWrap="wrap">
            <Text flexGrow={1} flexShrink={1} fontFamily="$mono" textAlign="left" fontSize={16} lineHeight={22} fontWeight="700" letterSpacing={0.5} color={t.tint}>{c.nickname}</Text>
            {c.last ? <Text fontSize={12} lineHeight={18} color={t.soft}>{whenSaid(c.last.at)}</Text> : null}
          </XStack>
          <Text textAlign="left" fontSize={15} lineHeight={21} color={c.last ? t.text : t.soft} numberOfLines={2}>{lastLine(c)}</Text>
        </YStack>
      </XStack>
    </Pressable>
  );
}
