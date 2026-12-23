// C-588 (the user, 2026-11-26; their picks by multiple choice 2026-11-30): PERSPECTIVE THINKING -- the hub's background
// tasks told in order, all at once, and then the two made whole, as the night's dream already was. TASKS switches the
// group; under it each task has its own switch and a note on what it is. Off, a task is still done, told once plainly.
// One setting for the household, kept by the hub (server/src/machine/perspective.ts). Every word DRAFT.
import { useState } from "react";
import { Text, XStack, YStack } from "../../shared/pad/controls";
import { api } from "../../platform/net";
import { useApi } from "../../platform/useApi";
import { Card, Choice, Eyebrow, Small } from "../../shared/ui/ui";

type Task = "dreaming" | "symbolism" | "signs" | "memory" | "meetings" | "journal";
type PerspectiveT = { tasks: boolean; about: Record<Task, { name: string; note: string }> } & Record<Task, boolean>;

export function PerspectiveCard({ ink }: { ink?: string }) {
  const [p, setP] = useApi<PerspectiveT>("/api/perspective");
  const [err, setErr] = useState("");
  if (!p) return null;
  const set = (patch: Partial<Record<Task | "tasks", boolean>>) => {
    setP({ ...p, ...patch } as PerspectiveT);                   // at once; the hub's answer replaces it
    api<PerspectiveT>("/api/perspective", patch).then((v) => { setP(v); setErr(""); }, (e) => setErr((e as Error).message));
  };
  const onOff = (v: boolean, on: (v: boolean) => void) => <Choice<boolean> value={v} options={[[true, "ON"], [false, "OFF"]]} onPick={on} ink={ink} />;
  return (
    <Card>
      <Eyebrow>PERSPECTIVE THINKING</Eyebrow>
      <Small>Each task below is told in order, then all at once, and then the two made whole -- each correcting the other.
        Switched off, it is still done, told once and plainly. For the whole household.</Small>
      <XStack alignItems="center" justifyContent="space-between" gap={10} marginTop={6}>
        <Text fontFamily="$mono" fontSize={15} fontWeight="700" letterSpacing={1} color="$color12">TASKS</Text>
        {onOff(p.tasks, (v) => set({ tasks: v }))}
      </XStack>
      {(Object.keys(p.about) as Task[]).map((k) => (
        <YStack key={k} borderTopWidth={1} borderColor="$color5" paddingVertical={10} gap={4} opacity={p.tasks ? 1 : 0.45}>
          <XStack alignItems="center" justifyContent="space-between" gap={10}>
            <Text flex={1} fontFamily="$mono" fontSize={14} fontWeight="700" letterSpacing={1} color="$color12">{p.about[k].name}</Text>
            {onOff(p[k], (v) => set({ [k]: v }))}
          </XStack>
          <Small>{p.about[k].note}</Small>
        </YStack>
      ))}
      {err ? <Small>{`Not changed: ${err}`}</Small> : null}
    </Card>
  );
}
