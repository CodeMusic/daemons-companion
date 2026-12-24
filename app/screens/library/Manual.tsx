// LIBRARY > THE PLAYER'S MANUAL (C-233, the user, 2026-10-28: "In the iOS app and in the iPad in the library section, we
// should feature the user Manuel so you can bring up the PDF and read it from the app"): DAEMONS' own manual, fetched from
// DAEMONS as published now (app/state/manual.ts) and read here -- on the iPhone and iPad in the app's own page, scrolled and
// pinched as any PDF is, with SHARE to keep it in Books or Files; on the site, in the page. DRAFT. Its companion book,
// PLAYING TOGETHER (2026-10-31), is read the same way. Each one recorded is heard here too, LISTEN above the page
// (DAEMONS T-543: every book on the shelf has its own voice).
import { sharePdf } from "../../platform/files";
import { createElement, useEffect, useState } from "react";
import { Platform, useWindowDimensions } from "react-native";
import { WebView } from "react-native-webview";
import { XStack, YStack } from "../../shared/pad/controls";
import { freshManual, keptManual, manualDir, type Manual, type Which } from "../../state/manual";
import { ON_PHONE } from "../../platform/net";
import { Action, Card, Eyebrow, Small } from "../../shared/ui/ui";
import { Listen, type Recorded } from "../../shared/ui/bookAudio";
import { PdfPages } from "../../shared/ui/pdfPages";
import { BOOK } from "../../shared/ui/bookPdf";   // C-752: each book's words, with the PDF HOW TO PLAY reads

// the recording each book is heard in (DAEMONS docs/books/audio); the TEXTBOOK's is CALLOW SCHOOL's own (Library.tsx)
const HEARD: Partial<Record<Which, Recorded>> = { player: "manual", quick: "quick", companion: "companion", social: "social",
  tiiny: "tiiny", word: "word", watch: "watch", glass: "glass", cardputer: "cardputer", kodedot: "kodedot", retroid: "retroid",
  site: "site", embodied: "embodied", streambook: "streambook", sung: "sung" };
// what the shelf says of it: the release it was made for, once one is kept
export const manualAbout = (w: Which = "player") => {
  const r = keptManual(w)?.release;
  return `${BOOK[w].about}${r ? ` For v${r}.` : ""}`;   // DRAFT
};

export function ManualBook({ which = "player" }: { which?: Which }) {
  const B = BOOK[which];
  const { height } = useWindowDimensions();
  const [m, setM] = useState<Manual | null>(() => keptManual(which));
  const [error, setError] = useState("");
  const [newer, setNewer] = useState(false);
  useEffect(() => {
    const had = keptManual(which);
    freshManual(which).then((f) => { setM(f); setError(""); setNewer(!!had && f.etag !== had.etag); })
      .catch((e) => setError((e as Error).message));
  }, [which]);
  const share = () => sharePdf(m!.uri, B.title);
  const tab = () => { window.open(m!.uri, "_blank"); };
  return (
    <YStack gap={14}>
      <Card>
        <Eyebrow>{B.title}</Eyebrow>
        {!m && !error ? <Small>Fetching the manual from DAEMONS…</Small> : null}{/* DRAFT */}
        {m ? <Small>{`${B.says}${m.release ? `, for v${m.release}` : ""}.`                // DRAFT
          + (newer ? " A newer one came down." : ON_PHONE ? " Kept on this device; a newer one comes down when it is out." : "")}</Small> : null}
        {error ? <Small color="$color9">{m ? `${error} This is the one kept here.` : error}</Small> : null}
        {m ? (
          <XStack gap={8}>
            {Platform.OS === "web" ? <Action label="Open in a tab" onPress={tab} /> : <Action label="Share" onPress={share} />}
          </XStack>
        ) : null}
      </Card>
      {HEARD[which] ? <Listen which={HEARD[which]!} /> : null}
      {m ? (
        <YStack height={Math.max(440, height - 210)} borderWidth={1} borderColor="$color6" borderRadius={4} overflow="hidden"
                backgroundColor="#525659">
          {Platform.OS === "web"
            ? createElement("iframe", { src: m.uri, title: B.title, style: { width: "100%", height: "100%", border: 0 } })
            : Platform.OS === "android" ? <PdfPages key={m.etag ?? m.at} uri={m.uri} />   // C-696: its web view draws no PDF
            : <WebView key={m.etag ?? m.at} source={{ uri: m.uri }} originWhitelist={["*"]} allowingReadAccessToURL={manualDir().uri}
                       allowFileAccess style={{ flex: 1, backgroundColor: "#525659" }} />}
        </YStack>
      ) : null}
    </YStack>
  );
}
