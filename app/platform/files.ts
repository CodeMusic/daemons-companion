// C-753: the phone's files as a screen needs them -- one picked, one read, one handed on -- so no screen reaches
// expo-file-system, the document picker or the share sheet itself (server/test/app-layers.test.ts).
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

export type Picked = DocumentPicker.DocumentPickerAsset;

// the files picked; none when the picker is closed
export async function pickFiles(type: string | string[], multiple = false): Promise<Picked[]> {
  const r = await DocumentPicker.getDocumentAsync({ type, copyToCacheDirectory: true, multiple });
  return r.canceled ? [] : r.assets ?? [];
}

// a picked file as the browser holds it, on the site (undefined in the app, where it is a file on disk)
export const blobOf = (a: Picked): Blob | undefined => (a as { file?: Blob }).file;

export async function textOf(a: Picked): Promise<string> {
  const web = blobOf(a);
  if (Platform.OS === "web" && web) return await web.text();
  return await new File(a.uri).text();
}

export async function base64Of(a: Picked): Promise<string> {
  const web = blobOf(a);
  if (Platform.OS === "web" && web) {
    const bytes = new Uint8Array(await web.arrayBuffer());
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  return await fileBase64(a.uri);
}

// a file on disk (a recording just made) as base64
export const fileBase64 = (uri: string): Promise<string> => new File(uri).base64();

export const sharePdf = (uri: string, title: string) => Sharing.shareAsync(uri, { UTI: "com.adobe.pdf", mimeType: "application/pdf", dialogTitle: title });
export const shareMp3 = (uri: string, title: string) => Sharing.shareAsync(uri, { UTI: "public.mp3", mimeType: "audio/mpeg", dialogTitle: title });
export const shareWav = (uri: string, title: string) => Sharing.shareAsync(uri, { UTI: "com.microsoft.waveform-audio", mimeType: "audio/wav", dialogTitle: title });

// a page written beside a file this device keeps (a web view opens a file only from a page that is one): its address and
// the folder it may read. `html` is given the file's own name, as a link names it.
export function pageBeside(local: string, html: (src: string) => string): { uri: string; dir: string } | null {
  try {
    const v = new File(local), page = new File(v.parentDirectory, `${v.name}.html`);
    if (page.exists) page.delete();
    page.create(); page.write(html(encodeURIComponent(v.name)));
    return { uri: page.uri, dir: v.parentDirectory.uri };
  } catch { return null; }
}
