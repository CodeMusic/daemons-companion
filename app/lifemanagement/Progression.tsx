// C-622 (the user, 2026-11-29, by multiple choice): PROGRESSION on JOURNEY -- the journey as a game. THE JOURNEY on top:
// a level and its rank from every ARETE earned, the bar to the next, the days in a row; then the MAIN QUESTS (each goal,
// its milestones as chapters along a path), the SIDE QUESTS (every other space you keep something in, each a questline)
// and THE LOG of what was finished lately. Read from what is kept; nothing here pays (progression.ts). Every word DRAFT.
import { Text, XStack, YStack } from "../shared/pad/controls";
import { useApi } from "../platform/useApi";
import { Card, Eyebrow, Pending, Small, whenSaid } from "../shared/ui/ui";
import type { MainQuest, Progression, SideQuest } from "../../server/src/lifemanagement/progression";

export const PROGRESSION_WORDS = {   // DRAFT, every one
  journey: "THE JOURNEY", level: (n: number) => `LEVEL ${n}`, toNext: (into: number, need: number) => `${into} / ${need} ARETE to the next level`,
  streak: (n: number) => (n ? `🔥 ${n} day${n === 1 ? "" : "s"} in a row` : "Finish something today to begin a run of days"),
  best: (n: number) => `best: ${n}`,
  counts: (c: Progression["counts"]) => `${c.mainDone} main quest${c.mainDone === 1 ? "" : "s"} complete · ${c.mainOpen} under way · ${c.steps} steps taken · ${c.side} side quests done`,
  main: "MAIN QUESTS", mainHint: "Your goals. Each milestone is a chapter of the quest.",
  noMain: "No main quest yet: set a goal in GOALS and it begins here.",
  side: "SIDE QUESTS", sideHint: "Everything else you keep: your journals, your forms in MINE, RESEARCH, RECIPES, LEARNING, your lists.",
  noSide: "No side quests yet. Write in a journal, cook a recipe, tick a list -- each becomes a questline.",
  log: "THE LOG", noLog: "What you finish shows here, with what it earned.",
  states: { current: "★ CURRENT", open: "UNDER WAY", done: "✓ COMPLETE", aside: "SET ASIDE" } as Record<MainQuest["state"], string>,
  steps: (d: number, n: number) => `${d} of ${n} steps`, loose: "steps", arete: (n: number) => `${n} ARETE`,
  done: (d: number, n: number) => `${d} of ${n} done`, begun: "begun", ended: "ended",
};
const W = PROGRESSION_WORDS;

function Bar({ value, of, ink, height = 8 }: { value: number; of: number; ink: string; height?: number }) {
  const pc = of > 0 ? Math.max(0, Math.min(1, value / of)) : 0;
  return (
    <YStack height={height} borderRadius={height / 2} backgroundColor="$color4" overflow="hidden">
      <YStack height={height} width={`${pc * 100}%`} backgroundColor={ink} borderRadius={height / 2} />
    </YStack>
  );
}

export function ProgressionSection({ ink }: { ink: string }) {
  const [p, , err] = useApi<Progression>("/api/progression");
  if (!p) return err ? <Small color="$color9">{err}</Small> : <Pending title={W.journey} height={[160, 220]} />;
  return (
    <YStack gap={14}>
      <Card gap={8} borderLeftWidth={6} borderLeftColor={ink}>
        <Eyebrow>{W.journey}</Eyebrow>
        <XStack alignItems="baseline" gap={10} flexWrap="wrap">
          <Text fontFamily="$mono" fontSize={26} fontWeight="700" color="$color12">{W.level(p.level)}</Text>
          <Text fontFamily="$mono" fontSize={14} letterSpacing={2} color="$color10">{p.rank}</Text>
        </XStack>
        <Bar value={p.into} of={p.need} ink={ink} height={12} />
        <Small color="$color10">{W.toNext(p.into, p.need)}</Small>
        <XStack gap={10} flexWrap="wrap" alignItems="center">
          <Text fontSize={14} color="$color12">{W.streak(p.streak)}</Text>
          {p.best > p.streak ? <Small color="$color8">{W.best(p.best)}</Small> : null}
        </XStack>
        <Small color="$color10">{W.counts(p.counts)}</Small>
      </Card>

      <YStack gap={8}>
        <Eyebrow>{W.main}</Eyebrow>
        <Small color="$color10">{W.mainHint}</Small>
        {p.main.length ? p.main.map((m) => <MainCard key={m.id} m={m} ink={ink} />) : <Small color="$color10">{W.noMain}</Small>}
      </YStack>

      <YStack gap={8}>
        <Eyebrow>{W.side}</Eyebrow>
        <Small color="$color10">{W.sideHint}</Small>
        {p.side.length ? <Card gap={10}>{p.side.map((s) => <SideRow key={s.space} s={s} ink={ink} />)}</Card> : <Small color="$color10">{W.noSide}</Small>}
      </YStack>

      <YStack gap={8}>
        <Eyebrow>{W.log}</Eyebrow>
        {p.log.length ? (
          <Card gap={0}>
            {p.log.map((l, i) => (
              <XStack key={i} gap={10} paddingVertical={7} alignItems="center" borderBottomWidth={i < p.log.length - 1 ? 1 : 0} borderBottomColor="$color4">
                <Text fontFamily="$mono" fontSize={12} fontWeight="700" color={l.main ? ink : "$color10"} width={44}>{`+${l.points}`}</Text>
                <YStack flex={1}>
                  <Text fontSize={14} color="$color12" numberOfLines={1}>{l.title}</Text>
                  <Small color="$color8">{`${l.main ? "★ " : ""}${l.quest}${l.quest ? " · " : ""}${whenSaid(l.at)}`}</Small>
                </YStack>
              </XStack>
            ))}
          </Card>
        ) : <Small color="$color10">{W.noLog}</Small>}
      </YStack>
    </YStack>
  );
}

function MainCard({ m, ink }: { m: MainQuest; ink: string }) {
  const live = m.state === "current" || m.state === "open";
  return (
    <Card gap={8} opacity={m.state === "aside" ? 0.6 : 1} borderLeftWidth={m.state === "current" ? 6 : 0} borderLeftColor={ink}>
      <XStack gap={8} alignItems="center" flexWrap="wrap">
        <Text flex={1} fontSize={16} fontWeight="700" color="$color12">{m.title}</Text>
        <Text fontFamily="$mono" fontSize={11} letterSpacing={1} color={m.state === "done" ? ink : "$color10"}>{W.states[m.state]}</Text>
      </XStack>
      <Bar value={m.done} of={m.of} ink={live ? ink : "$color8"} />
      <Small color="$color10">{W.steps(m.done, m.of)}</Small>
      {m.chapters.length ? (
        <YStack gap={0} paddingLeft={4}>
          {m.chapters.map((c, i) => (
            <XStack key={i} gap={10} alignItems="stretch">
              <YStack width={16} alignItems="center">
                <YStack width={2} flex={1} backgroundColor={i === 0 ? "transparent" : "$color6"} />
                <Text fontSize={14} lineHeight={16} color={c.finished ? ink : "$color8"}>{c.finished ? "●" : "○"}</Text>
                <YStack width={2} flex={1} backgroundColor={i === m.chapters.length - 1 ? "transparent" : "$color6"} />
              </YStack>
              <XStack flex={1} paddingVertical={5} gap={8} alignItems="center">
                <Text flex={1} fontSize={14} color={c.finished ? "$color12" : "$color11"}>{c.title || W.loose}</Text>
                <Text fontFamily="$mono" fontSize={11} color="$color9">{`${c.done}/${c.of}`}</Text>
              </XStack>
            </XStack>
          ))}
        </YStack>
      ) : null}
      <Small color="$color8">{`${W.begun} ${whenSaid(m.begun)}${m.ended ? ` · ${W.ended} ${whenSaid(m.ended)}` : ""}`}</Small>
    </Card>
  );
}

function SideRow({ s, ink }: { s: SideQuest; ink: string }) {
  return (
    <YStack gap={4}>
      <XStack gap={8} alignItems="center">
        <Text flex={1} fontSize={14} fontWeight="600" color="$color12" numberOfLines={1}>{s.title}</Text>
        {s.arete ? <Text fontFamily="$mono" fontSize={11} color={ink}>{W.arete(s.arete)}</Text> : null}
      </XStack>
      <Bar value={s.done} of={s.of} ink={ink} height={6} />
      <Small color="$color8">{`${W.done(s.done, s.of)}${s.last ? ` · ${whenSaid(s.last)}` : ""}`}</Small>
    </YStack>
  );
}
