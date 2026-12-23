// C-803: MESSAGES -- everything the daemon has said in its bubbles, newest first: the symbols (a tap sounds their chord
// again), what they mean, and the words of an announcement or a speech, heard again where the voice is on this phone.
// Every word DRAFT.
import { Pressable } from "../shared/pad/native";
import { Text, XStack, YStack } from "../shared/pad/controls";
import { bubbleVoice, type Heard } from "../platform/bubbles";
import { useApi } from "../platform/useApi";
import { Card, Small, whenSaid } from "../shared/ui/ui";
import { chimeBubble, sayBubble } from "./Bubble";

const KIND: Record<Heard["kind"], string> = { wish: "A WISH", need: "A NEED", lonely: "MISSING YOU", announce: "AN ANNOUNCEMENT", speak: "IT SAID", dream: "A DREAM" };

export function MessagesScreen({ ink }: { ink: string }) {
  const [got, , error] = useApi<{ heard: Heard[] }>("/api/daemon/bubbles");
  if (error) return <Small color="$color8">{error}</Small>;
  if (!got) return null;
  const heard = got.heard;
  return (
    <YStack gap={10}>
      <Small>{"What it has said to you in its bubbles. Tap the symbols to hear their chord again.  DRAFT"}</Small>
      {heard.length ? heard.map((b) => {
        const voice = !!b.text && !!bubbleVoice(b.id);
        return (
          <Card key={b.id} borderLeftWidth={4} borderLeftColor={b.kind === "need" || b.kind === "lonely" ? "$color8" : "$color9"}>
            <XStack justifyContent="space-between" alignItems="center">
              <Text fontFamily="$mono" fontSize={11} letterSpacing={1.5} color="$color10">{KIND[b.kind] ?? "IT SAID"}</Text>
              <Small color="$color10">{whenSaid(b.seen)}</Small>
            </XStack>
            <Pressable onPress={() => chimeBubble(b)} accessibilityRole="button" accessibilityLabel={`Hear ${b.meaning}`}>
              <Text fontSize={30} lineHeight={38}>{b.emoji.join(" ")}</Text>
            </Pressable>
            <Small>{b.meaning}</Small>
            {b.text ? <Text fontSize={15} lineHeight={21} color="$color12">{`“${b.text}”`}</Text> : null}
            {voice ? <Text fontFamily="$mono" fontSize={12} letterSpacing={1} fontWeight="700" color={ink} role="button"
                           onPress={() => sayBubble(b.id)}>{"▶ HEAR IT AGAIN"}</Text> : null}
            {b.closed ? <Small color="$color10">{"closed"}</Small> : null}
          </Card>
        );
      }) : <Card><Small>{"Nothing yet. Every so often it looks up and says something; it will be kept here.  DRAFT"}</Small></Card>}
    </YStack>
  );
}
