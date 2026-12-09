// C-795: words copied. On the phone by modules/daemons-copy (the words can be selected where a build has none); on the
// site by the browser -- whose clipboard is not there over plain http, so by the older way then.
import { Platform } from "react-native";
import COPIER from "../modules/daemons-copy";

export const canCopy = () => Platform.OS === "web" || !!COPIER;
export async function copyWords(words: string): Promise<void> {
  if (Platform.OS !== "web") return COPIER?.copy(words);
  try { await navigator.clipboard.writeText(words); return; } catch { /* the older way */ }
  const t = document.createElement("textarea");
  t.value = words; t.style.position = "fixed"; t.style.opacity = "0";
  document.body.appendChild(t); t.select();
  const ok = document.execCommand("copy");
  t.remove();
  if (!ok) throw new Error("It could not be copied.");   // DRAFT
}
