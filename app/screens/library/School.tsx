// The SCHOOL: its floors, the practice paper and the DIPLOMA. (C-753: out of Library.tsx.)
import { useState } from "react";
import { Button, Text, XStack, YStack } from "../../shared/pad/controls";
import { letterOf, reflow, SCHOOL } from "../../state/data";
import { Profile, Progress, SchoolData } from "../../state/types";
import { Action, Card, Eyebrow, Small } from "../../shared/ui/ui";
import { useApi } from "../../platform/useApi";
import { ManualBook } from "./Manual";   // C-233
import { Listen } from "../../shared/ui/bookAudio";   // C-277
import { usePlace } from "../../state/place";   // C-309: the open book and its page outlive a refresh

// T-218's certificate as the game draws it (DAEMONS src/school_exam.c DrawDiploma): the school's own paper and ink on the
// GBA's black, its 224-pixel windows centred in 240 by 160 -- the game's own words, the player's name and the best mark
const GBA = (r: number, g: number, b: number) => `rgb(${[r, g, b].map((x) => Math.round(x * 255 / 31)).join(",")})`;
const PAPER = GBA(29, 28, 25), INK = GBA(3, 3, 4), FAINT = GBA(23, 22, 19);
function Diploma({ name, best, grade }: { name: string; best: number | null; grade: string }) {
  const line = (t: string, size = 14, weight: "400" | "700" = "400", color = INK) =>
    <Text fontFamily="$mono" fontSize={size} fontWeight={weight} color={color} textAlign="center">{t}</Text>;
  return (
    <YStack width="100%" aspectRatio={240 / 160} backgroundColor="#000" padding="3.3%" marginTop={6} borderRadius={4}>
      <YStack flex={1} backgroundColor={PAPER} borderRadius={2} paddingVertical="4%" justifyContent="space-between" alignItems="center">
        {line("CALLOW SCHOOL", 15, "700")}
        <YStack alignItems="center" gap={4}>
          {line("This is to certify that")}
          {line(name || "you", 17, "700")}
          {line("sat the paper, all seven parts,")}
          {line("and passed it.")}
        </YStack>
        <YStack alignItems="center" gap={2}>
          {best !== null ? line(`MARK  ${best}   ${grade}`, 15, "700") : null}
          {line("A  PUT IT AWAY", 11, "400", FAINT)}
        </YStack>
      </YStack>
    </YStack>
  );
}

export function Floor({ f, reached }: { f: SchoolData["floors"][number]; reached: boolean }) {
  const [open, setOpen] = usePlace(`library.school.floor.${f.floor}`, false);
  return (
    <YStack borderTopWidth={1} borderColor="$color5" paddingVertical={10} gap={6} opacity={reached ? 1 : 0.45}>
      <XStack onPress={() => reached && setOpen((o) => !o)} justifyContent="space-between" alignItems="center" cursor={reached ? "pointer" : "default"}>
        <Text fontFamily="$mono" fontSize={15} fontWeight="700" letterSpacing={1} color="$color12">{`${f.floor}  ${f.subject}`}</Text>
        <Text fontSize={18} color="$color10">{reached ? (open ? "−" : "+") : ""}</Text>
      </XStack>
      {!reached ? <Small>Not yet stood on.</Small> : null}
      {open ? (
        <YStack gap={8}>
          {reflow(f.syllabus).map((l, i) => <Small key={`s${i}`}>{l}</Small>)}
          {f.board.map((b) => (
            <YStack key={b.topic} backgroundColor="$color2" borderRadius={4} padding={10} gap={4}>
              <Text fontFamily="$mono" fontSize={13} fontWeight="700" letterSpacing={1} color="$color12">{b.topic}</Text>
              {reflow(b.text).map((l, i) => <Text key={i} fontSize={15} lineHeight={22} color="$color12">{l}</Text>)}
            </YStack>
          ))}
        </YStack>
      ) : null}
    </YStack>
  );
}

export function PracticePaper() {
  const all = SCHOOL.paper.flatMap((s) => s.questions.map((q) => ({ ...q, section: s.section })));
  const [at, setAt] = useState<number | null>(null);
  const [picks, setPicks] = useState<Record<number, number>>({});
  const done = at !== null && at >= all.length;
  if (at === null) return (
    <Card>
      <Eyebrow>THE PAPER, TO SIT AGAIN</Eyebrow>
      <Small>{`Seven sections, ${all.length} questions, ${SCHOOL.pass_mark} to pass. Marked here; your save is never touched.`}</Small>
      <Action label="Sit the paper" onPress={() => { setPicks({}); setAt(0); }} />
    </Card>
  );
  if (done) {
    const right = all.filter((q, i) => picks[i] === q.answer).length, mark = Math.round((right * 100) / all.length);
    return (
      <Card>
        <Eyebrow>MARKED</Eyebrow>
        <Text fontSize={28} fontWeight="800" color="$color12">{`${mark}  ${letterOf(mark)}`}</Text>
        <Small>{mark >= SCHOOL.pass_mark ? "A pass." : "Not a pass, this time."}</Small>
        {all.map((q, i) => picks[i] === q.answer ? null : (
          <Small key={i}>{`${q.section}: ${q.text} -- ${q.choices[q.answer]}`}</Small>
        ))}
        <Action label="Sit it again" onPress={() => { setPicks({}); setAt(0); }} />
      </Card>
    );
  }
  const q = all[at];
  return (
    <Card>
      <Eyebrow>{`${q.section} · ${at + 1} of ${all.length}`}</Eyebrow>
      <Text fontSize={17} lineHeight={24} color="$color12">{q.text}</Text>
      <YStack gap={8} marginTop={6}>
        {q.choices.map((c, i) => (
          <Button key={i} justifyContent="flex-start" backgroundColor="$color3" borderWidth={1} borderColor="$color6"
                  onPress={() => { setPicks((p) => ({ ...p, [at]: i })); setAt(at + 1); }}>
            <Text fontSize={16} color="$color12">{`${"ABCD"[i]}  ${c}`}</Text>
          </Button>
        ))}
      </YStack>
      <XStack gap={8}>
        {at > 0 ? <Action label="Back" onPress={() => setAt(at - 1)} /> : null}
        <Action label="Stop" onPress={() => setAt(null)} />
      </XStack>
    </Card>
  );
}

export function SchoolScreen() {
  const [pr] = useApi<Progress>("/api/progress");   // C-752
  const [shown, setShown] = useState(false);       // the DIPLOMA as the game draws it
  const [p] = useApi<Profile>("/api/profile");
  const [full, setFull] = usePlace("library.school.full", false);   // C-276: PRINCIPLES OF MIND, the TEXTBOOK in full (C-309: kept)
  if (full) return (
    <YStack gap={14}>
      <Text fontFamily="$mono" fontSize={13} letterSpacing={2} color="$color10" cursor="pointer" role="button"
            onPress={() => setFull(false)}>‹ CALLOW SCHOOL</Text>
      <Listen which="textbook" />
      <ManualBook which="textbook" />
    </YStack>
  );
  if (!pr) return <Small>Reading your save…</Small>;
  const s = pr.school;
  return (
    <YStack gap={14}>
      <Card borderLeftWidth={6} borderLeftColor="$color9">
        <Eyebrow>CALLOW SCHOOL</Eyebrow>
        {s.diploma ? (
          <YStack gap={4} marginTop={4} cursor="pointer" role="button" onPress={() => setShown((o) => !o)}>
            <XStack justifyContent="space-between" alignItems="center">
              <Text fontFamily="$mono" fontSize={13} letterSpacing={2} color="$color10">DIPLOMA</Text>
              <Text fontSize={18} color="$color10">{shown ? "−" : "+"}</Text>
            </XStack>
            {shown ? <Diploma name={p?.name ?? ""} best={s.best} grade={s.grade ?? ""} /> : (<>
              <Text fontSize={15} lineHeight={22} color="$color12">{`This is to certify that ${p?.name ?? "you"} sat the paper, all seven parts, and passed it.`}</Text>
              {s.best !== null ? <Text fontFamily="$mono" fontSize={18} fontWeight="700" color="$color12">{`MARK ${s.best}  ${s.grade ?? ""}`}</Text> : null}
            </>)}
          </YStack>
        ) : <Small>{s.attempts ? `The paper sat ${s.attempts === 1 ? "once" : `${s.attempts} times`}; best ${s.best}. ${s.passMark} passes.` : "No DIPLOMA yet."}</Small>}
      </Card>
      <Card>
        <Eyebrow>{s.textbook ? "THE TEXTBOOK" : "THE FLOORS"}</Eyebrow>
        {/* the DIPLOMA held, every lesson is open: the paper is passed (the user, 2026-10-28 -- a save given the DIPLOMA
            had stood on no floor, and every lesson read "Not yet stood on") */}
        {SCHOOL.floors.map((f, i) => <Floor key={f.floor} f={f} reached={s.floors[i] || s.diploma} />)}
        {/* C-276 (the user, 2026-11-03): under the seventh board, the whole TEXTBOOK as a university one, PDF. DRAFT */}
        <XStack marginTop={6}><Action label="FULL TEXTBOOK ›" onPress={() => setFull(true)} /></XStack>
      </Card>
      <PracticePaper />
    </YStack>
  );
}
