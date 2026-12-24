// The STREAM. (C-753: out of Library.tsx.)
import { Text, XStack, YStack } from "../../shared/pad/controls";
import { lessonParas, MARKS } from "../../state/data";
import { Profile } from "../../state/types";
import { Card, Eyebrow, Para, Points, Small } from "../../shared/ui/ui";
import { useApi } from "../../platform/useApi";
import { usePlace } from "../../state/place";   // C-309: the open book and its page outlive a refresh

// C-156: STREAM -- every lesson the save has opened, a MARK's (its BENCHMARK) and a ROOT's (its understanding), read as the
// MARK and ROOT pages read them: the first box leading, the rest as points. DRAFT.
export function StreamBook() {
  const [p] = useApi<Profile>("/api/profile");
  const [open, setOpen] = usePlace<string | null>("library.stream.open", null);
  if (!p) return <Small>Reading your save…</Small>;
  const items = [
    ...MARKS.marks.map((m, i) => ({ id: `m${i}`, held: !!p.marks?.[i], title: m.title.toUpperCase(), from: `the BENCHMARK in ${m.found}`, paras: lessonParas(m.lesson, m.title) })),
    ...MARKS.understandings.map((u, i) => ({ id: `u${i}`, held: !!p.roots?.[i], title: u.name, from: null, paras: lessonParas(u.lesson, u.name) })),   // where it was found: no longer published (the user, 2026-10-24)
  ].filter((x) => x.held && x.paras.length);
  return (
    <Card>
      <Eyebrow>STREAM</Eyebrow>
      {!items.length ? <Small>Each MARK and each ROOT opens a lesson; they are kept here.</Small> : items.map((x) => (
        <YStack key={x.id} borderTopWidth={1} borderColor="$color5" paddingVertical={10} gap={6}>
          <XStack onPress={() => setOpen(open === x.id ? null : x.id)} justifyContent="space-between" alignItems="center" cursor="pointer">
            <YStack flex={1}>
              <Text fontFamily="$mono" fontSize={15} fontWeight="700" letterSpacing={1} color="$color12">{x.title}</Text>
              {x.from ? <Small>{x.from}</Small> : null}
            </YStack>
            <Text fontSize={18} color="$color10">{open === x.id ? "−" : "+"}</Text>
          </XStack>
          {open === x.id ? (
            <YStack gap={8}>
              <Para lead>{x.paras[0]}</Para>
              {x.paras.length > 1 ? <Points lines={x.paras.slice(1)} /> : null}
            </YStack>
          ) : null}
        </YStack>
      ))}
    </Card>
  );
}
