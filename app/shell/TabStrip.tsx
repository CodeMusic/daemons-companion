// The companion's tabs, under its header. (C-288: out of App.tsx.) Too many for the width, they scroll, and a › shows
// there are more and takes you to them, and goes once the last is in view.
// C-674: with THE AETHER there are eight on a phone. Rather than one fixed small size, the strip measures itself and sets
// its type to fit every tab across the width -- the gap first, then the letters' spacing, then the size, never below a
// size still easy to read -- and only past that does it scroll. Each tab keeps the room its word needs and the rest is
// shared out evenly between them, so a phone's row breathes the way six did.
import { useRef, useState } from "react";
import { ScrollView, Text, XStack, YStack } from "../shared/pad/controls";
import { SHOWN_TABS, TABS } from "../state/types";

export function TabStrip({ tab, setTab, tabs = SHOWN_TABS }: { tab: (typeof TABS)[number]; setTab: (t: (typeof TABS)[number]) => void;
                                                                tabs?: readonly (typeof TABS)[number][] }) {
  const strip = useRef<any>(null);
  const size = useRef({ seen: 0, whole: 0, at: 0 });
  const [more, setMore] = useState(false);
  const [seen, setSeen] = useState(0);                       // the strip's own width (C-156: a phone's, the tabs share it)
  const narrow = seen > 0 && seen < 560;
  // C-674: the size that fits: a mono letter is about 0.6 of its size wide, plus its spacing
  const label = (t: (typeof TABS)[number]) => (t === "dev" ? "</>" : t.toUpperCase());
  const letters = tabs.reduce((n, t) => n + label(t).length, 0), gaps = Math.max(1, tabs.length - 1);
  const fit = (() => {
    if (!narrow) return { size: 12, spacing: 1.5, gap: 20 };
    for (const [spacing, gap] of [[0.8, 14], [0.6, 10], [0.4, 8], [0.2, 6]] as const) {
      const px = ((seen - gaps * gap) / letters - spacing) / 0.6;
      if (px >= 10.5) return { size: Math.min(12, Math.floor(px * 2) / 2), spacing, gap };
    }
    return { size: 10, spacing: 0.2, gap: 6 };                 // past this it scrolls, and the › says so
  })();
  const measure = () => { const z = size.current; setMore(z.whole - z.seen - z.at > 4); };
  return (
    <YStack position="relative">
      <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} scrollEventThrottle={32}
                  contentContainerStyle={narrow ? { flexGrow: 1 } : undefined}
                  onLayout={(e: any) => { size.current.seen = e.nativeEvent.layout.width; setSeen(size.current.seen); measure(); }}
                  onContentSizeChange={(w: number) => { size.current.whole = w; measure(); }}
                  onScroll={(e: any) => { size.current.at = e.nativeEvent.contentOffset.x; measure(); }}>
        <XStack gap={fit.gap} marginTop={12} paddingRight={more ? 28 : 0} role="tablist"
                flexGrow={narrow ? 1 : 0} justifyContent={narrow ? "space-between" : "flex-start"}>
          {tabs.map((t) => (
            <YStack key={t} paddingTop={10} paddingBottom={4} cursor="pointer" role="tab" aria-selected={tab === t} alignItems="center" onPress={() => setTab(t)}>
              <Text fontFamily="$mono" fontSize={fit.size} letterSpacing={fit.spacing} fontWeight={tab === t ? "700" : "400"} numberOfLines={1}
                    color={tab === t ? "$color12" : "$color10"}>{label(t)}</Text>
              {/* the open tab's mark: a short rounded bar under its word, rather than a rule its whole width */}
              <YStack marginTop={6} height={3} borderRadius={2} alignSelf="stretch" marginHorizontal={narrow ? 2 : 0}
                      backgroundColor={tab === t ? "$color9" : "transparent"} />
            </YStack>
          ))}
        </XStack>
      </ScrollView>
      {more ? (
        <YStack position="absolute" right={0} top={12} bottom={3} width={32} alignItems="flex-end" justifyContent="center"
                backgroundColor="$color1" cursor="pointer" role="button" aria-label="more tabs"
                onPress={() => strip.current?.scrollToEnd?.({ animated: true })}>
          <Text fontSize={20} lineHeight={20} color="$color9">›</Text>
        </YStack>
      ) : null}
    </YStack>
  );
}
