// C-795: a conversation's messages, the end of them kept in view while the reader is there. Every word DRAFT.
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { Keyboard, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { ScrollView } from "../../shared/pad/native";
import { Text, YStack } from "../../shared/pad/controls";
import type { Room } from "../../state/chatRoom";
import { dayHeads, heardAs } from "../../state/chatWords";
import { Said } from "./Bubble";
import { WordKey } from "./parts";
import { useColours } from "./useRoom";

const NEAR = 40;                       // this close to the end is at it

type Props = { room: Room; place: (face: ReactNode) => ReactNode; onEarlier: () => void; onAgain: (turn: string) => void; onEdit: (turn: string) => void };

export function Messages({ room: { who, turns, thinking, more, reading, noEarlier }, place, onEarlier, onAgain, onEdit }: Props) {
  const c = useColours();
  const list = useRef<ScrollView>(null);
  const follow = useFollow(list);
  const heads = useMemo(() => dayHeads(turns), [turns]);
  useEffect(() => { if (thinking) follow.begin(); }, [thinking, follow]);   // something was said: go to it
  return (
    <ScrollView ref={list} style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 18, width: "100%", maxWidth: 760, alignSelf: "center" }}
                keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled" scrollEventThrottle={16}
                maintainVisibleContentPosition={{ minIndexForVisible: 1 }} {...follow.props}>
      <YStack alignItems="center">
        {more && noEarlier ? <Text fontSize={14} lineHeight={19} color={c.soft} textAlign="center" accessibilityLiveRegion="polite" accessibilityLabel={heardAs(noEarlier)}>{noEarlier}</Text> : null}
        {more ? <WordKey label={reading ? "…" : "Show earlier messages"} off={reading} onPress={() => { follow.end(); onEarlier(); }} /> : null}
      </YStack>
      {turns.map((t, i) => (
        <YStack key={t.turn} gap={14}>
          {heads[i] ? <Text role="heading" fontSize={13} color={c.soft} textAlign="center">{heads[i]}</Text> : null}
          <Said turn={t} daemon={who.daemon} species={who.species} name={who.nickname} thinking={thinking === t.turn} out={who.out} place={place} onAgain={onAgain} onEdit={onEdit} />
        </YStack>
      ))}
    </ScrollView>
  );
}

// the end kept in view as messages come and the keyboard rises; a reader who has scrolled back up is left alone
function useFollow(list: React.RefObject<ScrollView | null>) {
  const at = useRef({ following: true, dragging: false, y: 0 }).current;
  const follow = useMemo(() => {
    const go = () => { if (at.following && !at.dragging) list.current?.scrollToEnd({ animated: false }); };
    const released = () => { at.dragging = false; };
    return {
      begin: () => { at.following = true; go(); },
      end: () => { at.following = false; },
      go,
      props: {
        onContentSizeChange: go, onLayout: go,
        onScrollBeginDrag: () => { at.dragging = true; },
        onScrollEndDrag: released,
        onScrollToTop: () => { at.following = false; },
        onScroll: ({ nativeEvent: { contentOffset: { y }, contentSize, layoutMeasurement } }: NativeSyntheticEvent<NativeScrollEvent>) => {
          if (y + layoutMeasurement.height >= contentSize.height - NEAR) at.following = true;
          else if (y < at.y) at.following = false;                   // moved up: only a reader does that
          at.y = y;
        },
      },
    };
  }, [at, list]);
  useEffect(() => {
    const up = Keyboard.addListener("keyboardDidShow", follow.go);   // onLayout alone is told before there is room to scroll
    return () => up.remove();
  }, [follow]);
  return follow;
}
