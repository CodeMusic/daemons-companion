// C-753: a page out of the app -- made a PDF, printed, or a kept recording handed on under a name of its own
// (lifemanagement/page.ts says what is on it)
import { File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import { Platform } from "react-native";
import { shareMp3, sharePdf, shareWav } from "./files";

// a US Letter PDF to share on a device; the browser's own print dialog on the site (Save as PDF there)
export async function exportHtml(html: string, name: string, title: string) {
  if (Platform.OS === "web") return printWeb(html);
  const { uri } = await Print.printToFileAsync({ html, width: 612, height: 792 });
  const named = uri.replace(/[^/]+\.pdf$/, `${encodeURIComponent(name)}.pdf`);
  let out = uri;
  try { const f = new File(uri); f.move(new File(decodeURIComponent(named))); out = f.uri; } catch { /* the plain name */ }
  await sharePdf(out, title);
}

export async function exportRecording(uri: string, name: string, title: string) {
  const wav = /\.wav$/i.test(uri), named = new File(Paths.cache, `${name}.${wav ? "wav" : "mp3"}`);
  if (named.exists) named.delete();
  new File(uri).copy(named);
  await (wav ? shareWav : shareMp3)(named.uri, title);
}

// straight to a printer (AirPrint on a device; the print dialog on the site)
export async function printHtml(html: string) {
  if (Platform.OS === "web") return printWeb(html);
  await Print.printAsync({ html });
}

function printWeb(html: string) {
  const f = document.createElement("iframe");
  f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(f);
  const d = f.contentDocument!;
  d.open(); d.write(html); d.close();
  setTimeout(() => { f.contentWindow?.focus(); f.contentWindow?.print(); setTimeout(() => f.remove(), 60_000); }, 250);
}
