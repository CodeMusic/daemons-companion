// The NOTEBOOK: its pages, and the songs written on them. (C-753: out of Library.tsx.)
import { Linking } from "react-native";
import { Text, XStack, YStack } from "../../shared/pad/controls";
import { pitch } from "../../state/data";
import { useSubtleInk } from "../../state/look";   // C-203; T-533: useDark
import { Notebook } from "../../state/types";
import { Action, Card, Eyebrow, linkLabel, Small } from "../../shared/ui/ui";
import { useApi } from "../../platform/useApi";
import { ReadAloud } from "../../shared/ui/readAloud";   // C-208
import { usePlace } from "../../state/place";   // C-309: the open book and its page outlive a refresh

export function SongStaff({ keyName, notes, colours, outline }: { keyName: string; notes: string[]; colours?: string[]; outline?: string }) {
  const ps = notes.map(pitch).filter(Boolean) as NonNullable<ReturnType<typeof pitch>>[];
  const GAP = 10, HEAD = 12, COL = 26, LEFT = 18;
  const lo = Math.min(0, ...ps.map((p) => p.step)), hi = Math.max(8, ...ps.map((p) => p.step));
  const yOf = (step: number) => (hi - step) * (GAP / 2) + HEAD / 2;
  const colour = (pc: number) => colours?.[pc] ?? "$color12";
  const keyP = pitch(keyName + "4");
  return (
    <YStack gap={6} marginTop={4}>
      <XStack alignItems="center" gap={8}>
        <YStack width={12} height={12} borderRadius={6} backgroundColor={keyP ? colour(keyP.pc) : "$color9"} />
        <Text fontFamily="$mono" fontSize={12} letterSpacing={1.5} color="$color11">{`IN ${keyName.replace("b", "♭")}`}</Text>
      </XStack>
      <YStack height={yOf(lo) + HEAD} width={LEFT + ps.length * COL + 8} position="relative">
        {[0, 2, 4, 6, 8].map((st) => <YStack key={st} position="absolute" left={0} right={0} top={yOf(st)} height={1} backgroundColor="$color8" />)}
        {ps.map((p, i) => {
          const x = LEFT + i * COL, ledgers: number[] = [];
          for (let st = -2; st >= p.step; st -= 2) ledgers.push(st);
          for (let st = 10; st <= p.step; st += 2) ledgers.push(st);
          return (
            <YStack key={i}>
              {ledgers.map((st) => <YStack key={st} position="absolute" left={x - 4} width={HEAD + 8} top={yOf(st)} height={1} backgroundColor="$color8" />)}
              {p.acc ? <Text allowFontScaling={false} position="absolute" left={x - 11} top={yOf(p.step) - 9} fontSize={13} color="$color11">{p.acc}</Text> : null}
              <YStack position="absolute" left={x} top={yOf(p.step) - HEAD / 2} width={HEAD} height={HEAD - 2} borderRadius={HEAD / 2}
                      backgroundColor={colour(p.pc)} borderWidth={1} borderColor={outline ?? "#1d2026"} />
            </YStack>
          );
        })}
      </YStack>
    </YStack>
  );
}

// C-125: a NOTEBOOK page, tapped open to read. The game wraps its lines to its text box and re-flows them on a page,
// so a single line break is a space here and a blank line a new paragraph.
export function NotebookPage({ page, colours, outline, open: startOpen = false }: { page: Notebook["sections"][number]["pages"][number]; colours?: string[]; outline?: string; open?: boolean }) {
  const [open, setOpen] = usePlace(`library.notebook.${page.title}`, startOpen);   // C-309
  return (
    <YStack borderTopWidth={1} borderColor="$color5" paddingVertical={10} gap={6}>
      <XStack onPress={() => setOpen((o) => !o)} justifyContent="space-between" alignItems="center" gap={10} cursor="pointer">
        <YStack flex={1}>
          <XStack alignItems="center" gap={8}>
            {/* T-403: not yet read in the game -- the game's own NOTEBOOK marks it the same way until it is opened there */}
            {page.unread ? <YStack width={8} height={8} borderRadius={4} backgroundColor="$color9" aria-label="not yet read" /> : null}
            <Text fontFamily="$mono" fontSize={15} fontWeight="700" letterSpacing={1} color="$color12">{page.title}</Text>
          </XStack>
          {page.about ? <Small>{page.about}</Small> : null}
          {open && page.place ? <Small color="$color10">{`Found in ${page.place}.`}</Small> : null}
        </YStack>
        <Text fontSize={18} color="$color10">{open ? "−" : "+"}</Text>
      </XStack>
      {open ? (page.kind === "reads" && page.text ? <ReadsLog text={page.text} />   // C-203: THE LOG, a line a row, in the book's purple
        : page.text
        ? page.text.split(/\n\n+/).map((par, i) => <Text key={i} fontSize={15} lineHeight={22} marginBottom={4} color="$color12">{par.replace(/\n/g, " ")}</Text>)
        : page.kind === "song" && page.key && page.notes?.length ? <SongStaff keyName={page.key} notes={page.notes} colours={colours} outline={outline} />
        : <Small>{page.kind === "song" ? "The game draws its notes in the key you played it in." : "Written by the game from your save each time you open it there."}</Small>) : null}
      {open && page.text && page.kind !== "reads" ? (           /* C-208: the page read aloud */
        <ReadAloud id={`page-${page.title}`} paragraphs={[page.title, ...page.text.split(/\n\n+/).map((par) => par.replace(/\n/g, " "))]} voice="book:notebook" />
      ) : null}
      {/* T-402: the page ends on a QR code in the game; here, the song or post it opens (DRAFT) */}
      {open && page.link ? <Action label={linkLabel(page.link)} onPress={() => { Linking.openURL(page.link!).catch(() => {}); }} /> : null}
    </YStack>
  );
}

function ReadsLog({ text }: { text: string }) {
  const ink = useSubtleInk();
  return <YStack gap={2}>{text.split("\n").map((l, i) => <Text key={i} fontSize={15} lineHeight={22} color={ink}>{l}</Text>)}</YStack>;
}

export function NotebookCard({ skip }: { skip?: string } = {}) {
  const [n] = useApi<Notebook>("/api/notebook");
  if (!n) return null;
  return (
    <Card>
      <Eyebrow>NOTEBOOK</Eyebrow>
      {!n.held ? <Small>Not carried yet.</Small>
        : !n.sections.length ? <Small>Nothing filed in it yet.</Small>
        : n.sections.filter((s) => s.name !== skip).map((s) => (
            <YStack key={s.name} marginTop={10}>
              <Text fontFamily="$mono" fontSize={12} letterSpacing={2} color="$color10">{s.name}</Text>
              {s.pages.map((pg, i) => <NotebookPage key={`${s.name}-${i}`} page={pg} colours={n.keyColours} outline={n.outline} />)}
            </YStack>
          ))}
    </Card>
  );
}
