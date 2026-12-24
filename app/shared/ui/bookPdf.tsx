// C-264: a book of the shelf read as a PDF in whatever room it is given (C-752: out of screens/library/Manual.tsx, so
// HOW TO PLAY's reader no longer reaches into the LIBRARY's folder), with each book's words, which the shelf reads too.
import { createElement, useEffect, useState } from "react";
import { Platform } from "react-native";
import { WebView } from "react-native-webview";
import { YStack } from "../pad/controls";
import { freshManual, keptManual, manualDir, type Manual, type Which } from "../../state/manual";
import { PdfPages } from "./pdfPages";   // C-696
import { Small } from "./ui";

// Each book's words
export const BOOK: Record<Which, { title: string; about: string; says: string }> = {
  player: { title: "THE PLAYER'S MANUAL", about: "Every way to play DAEMONS, and how it all works.", says: "How to play DAEMONS, every way there is" },   // DRAFT
  quick:  { title: "QUICK START", about: "What DAEMONS is, and how to play it, step by step.", says: "DAEMONS, quickly: what it is, and how to play it" },   // DRAFT
  social: { title: "PLAYING TOGETHER", about: "Trading, loans and gifts, OUT TOGETHER, friends, dreams and THE COMMONS.",                         // DRAFT
            says: "DAEMONS with other players: trading, loans, gifts, meetings and friends' homes" },                                               // DRAFT
  tiiny:  { title: "A BIGGER MIND", about: "Setting up a Tiiny Pocket for the companion: the computer, the network and the hub.",                  // DRAFT
            says: "Setting up the Tiiny Pocket for the DAEMONS companion" },                                                                        // DRAFT
  micro:  { title: "MICRO-START", about: "DAEMONS in five pages.", says: "DAEMONS in five pages" },                                          // DRAFT (C-264)
  word:   { title: "THE OLD WORD", about: "How the Greek daimon branched, and why it is said DAY-mons.",                                       // DRAFT (C-274)
            says: "How daimon branched, and why it is said DAY-mons" },                                                                     // DRAFT (C-274)
  textbook: { title: "PRINCIPLES OF MIND", about: "CALLOW SCHOOL's TEXTBOOK in full: the seven floors, taught.",                  // DRAFT (C-276)
              says: "CALLOW SCHOOL's TEXTBOOK in full, the seven floors taught as a university textbook" },                     // DRAFT (C-276)
  companion: { title: "THE COMPANION", about: "Everything the companion does: your daemon AWAY, the days, the house's mind, the devices.",   // DRAFT (C-321)
               says: "The DAEMONS companion: the app, the site, the hub and the devices" },                                       // DRAFT (C-321)
  watch: { title: "THE WATCH", about: "Your daemon on your wrist: the T-Watch Ultra and the T-Watch S3.",                    // DRAFT (C-326)
           says: "The DAEMONS companion on a watch: the T-Watch Ultra and the T-Watch S3" },                                // DRAFT (C-326)
  glass: { title: "THE GLASSES", about: "Your daemon before your eye: the T-Glass.",                                           // DRAFT (C-262)
           says: "The DAEMONS companion on glasses: the LilyGO T-Glass" },                                                    // DRAFT (C-262)
  cardputer: { title: "THE CARDPUTERS", about: "Your daemon under your fingers: the Cardputer, the ADV and the Zero.",   // DRAFT (C-393)
               says: "The DAEMONS companion and game on M5Stack's Cardputers, and their caps" },                         // DRAFT (C-393)
  kodedot: { title: "THE KODE DOT", about: "Every routine in your pocket: the Kode Dot.",                                    // DRAFT (C-442)
             says: "The DAEMONS companion on Kode's Kode Dot: the den, its care, and every routine" },                     // DRAFT (C-442)
  retroid: { title: "RETROID POCKET 5+", about: "The game and the companion in your two hands, on an Android handheld: a Christmas manual.",   // DRAFT (C-834)
             says: "DAEMONS on the Retroid Pocket 5 and other Android handhelds: the game and the companion in one app" },   // DRAFT (C-834)
  // C-549 (DAEMONS T-617): the first DESIGN on the shelf -- a daemon in a robot body, for the user's review; nothing in it is built
  embodied: { title: "EMBODIED", about: "A daemon in a robot body: the design, for review. Nothing in it is built yet.",   // DRAFT (C-549)
              says: "DAEMONS EMBODIED, the design: a daemon carried into a robot body" },                                 // DRAFT (C-549)
  // DAEMONS: EUDAIMONIA, the web site's manual -- named THE SITE (the user's pick), never "THE EUDAIMON...", so it is not
  // taken for the game's dawn half (the user, 2026-11-22: "people do not conflate this EUDAIMONIA book with The Daemon Layer")
  site: { title: "THE SITE", about: "EUDAIMONIA, the web site: PRAXIS and ARETE, its tickets, spaces and points. Not a book of the game.",   // DRAFT
          says: "The manual of EUDAIMONIA, the web site: its tickets, its spaces and ARETE" },                                    // DRAFT
  // the STREAM in full, as PRINCIPLES OF MIND is the TEXTBOOK in full; the app's own STREAM book holds only what a save has opened
  streambook: { title: "THE STREAM", about: "Lectures of the MARKS and the ROOTS: every lesson, taught in full.",   // DRAFT
                says: "The STREAM's lessons, each taught in full as a lecture" },                                   // DRAFT
  sung: { title: "SUNG INTO BEING", about: "A book of enchantments: every daemon's song, its words, its notes, and what it does.",   // DRAFT
          says: "Every daemon's song by its key: the words, the notes, and what the song does" },                                   // DRAFT
};

// C-264: a book read in whatever room it is given -- HOW TO PLAY's reader over the game panel -- fetched and kept as the
// shelf's are; the page fills it and follows its size
export function BookPdf({ which }: { which: Which }) {
  const [m, setM] = useState<Manual | null>(() => keptManual(which));
  const [error, setError] = useState("");
  useEffect(() => {
    setM(keptManual(which)); setError("");
    freshManual(which).then((f) => { setM(f); setError(""); }).catch((e) => setError((e as Error).message));
  }, [which]);
  if (!m) return <YStack flex={1} alignItems="center" justifyContent="center" padding={20}>
    <Small color={error ? "#f2a2a2" : "#c9ccd3"}>{error || "Fetching it from DAEMONS…"}</Small></YStack>;   // DRAFT
  return Platform.OS === "web"
    ? createElement("iframe", { src: m.uri, title: BOOK[which].title, style: { flex: 1, width: "100%", height: "100%", border: 0, background: "#525659" } })
    : Platform.OS === "android" ? <PdfPages key={m.etag ?? m.at} uri={m.uri} />   // C-696
    : <WebView key={m.etag ?? m.at} source={{ uri: m.uri }} originWhitelist={["*"]} allowingReadAccessToURL={manualDir().uri}
               allowFileAccess style={{ flex: 1, backgroundColor: "#525659" }} />;
}
