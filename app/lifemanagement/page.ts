// C-298: a JOURNAL chapter's summary as one printed page -- a US Letter PDF on the phone, iPad and Mac (expo-print, then
// the share sheet: Print, Save to Files, AirDrop), and the browser's own print dialog on the site (Save as PDF there).
// Its type is sized to the words, so it stays one page however long the thinker wrote.
import { exportHtml, exportRecording, printHtml } from "../platform/print";
import { pageHtml, type Page } from "./pageHtml";
export { spanOf, type Page } from "./pageHtml";

const fileName = (p: Page) => `${p.journal} - chapter ${p.n}`.replace(/[\\/:*?"<>|]+/g, " ").trim();

// The page out of the app: a PDF to share on a device, the print dialog on the site
export const exportPage = (p: Page) => exportHtml(pageHtml(p), fileName(p), p.title);

// 2026-11-07 (the user: "the export option becomes generalized allowing u to tap it, and select either of the available
// rendering options -- PDF and if a voice has been made that option as well"): the chapter's kept voice, out of the app
// under the chapter's name -- the share sheet: Save to Files, AirDrop, Messages
export const exportVoice = (p: Page, voice: { uri: string }) => exportRecording(voice.uri, fileName(p), p.title);

// What a chapter is said as: its title, then its words
export const spokenOf = (p: Pick<Page, "title" | "body">) => `${p.title}.\n\n${p.body}`;

// Straight to a printer (AirPrint on a device; the print dialog on the site)
export const printPage = (p: Page) => printHtml(pageHtml(p));
