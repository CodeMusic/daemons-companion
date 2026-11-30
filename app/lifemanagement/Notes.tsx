// C-631 (the user, 2026-11-29, by multiple choice): NOTES on JOURNEY, beside the JOURNAL -- your own notes and lists
// (shopping, packing, things to do), kept clearly apart from the game's NOTEBOOK. Written here and synced to every phone
// as the journals are; brought in from the phone (a text file picked, or words pasted); and, on the hub, each one you
// choose KEPT IN THE HOARD as a text file of your own. C-629: a note is written in WORDS or EMOJI ALONE (Tongue.tsx).
// server/src/lifemanagement/notes.ts keeps the rules. Every word DRAFT.
import { useState } from "react";
import { Platform, TextInput } from "react-native";
import { Text, XStack, YStack } from "tamagui";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { api, ALONE } from "../platform/net";
import { useApi } from "../platform/useApi";
import { Action, Card, Entry, Eyebrow, Small, whenSaid } from "../shared/ui/ui";
import { EmojiPad, EmojiText, TongueSwitch, TONGUE_WORDS } from "./Tongue";
import type { NoteView as Note, Sort } from "../../server/src/lifemanagement/notes";
import type { Tongue } from "../../server/src/lifemanagement/tongues";

type View = { notes: Note[]; note?: Note | null; limits?: { title: number; body: number }; hoard?: string; made?: number };

export const NOTES_WORDS = {   // DRAFT, every one
  eyebrow: "YOUR NOTES",
  about: "Your own notes and lists: shopping, packing, what to remember. Yours, not the game's -- the daemon's NOTEBOOK stays with the game.",
  newNote: "NEW NOTE", newList: "NEW LIST", bringIn: "BRING IN FROM THE PHONE",
  none: "Nothing here yet. A note is anything you want to put down; a list is lines to tick.",
  title: "a title (if you like)", body: "Write it down…", listBody: "One thing a line:\nmilk\nbread\neggs",
  save: "Save", cancel: "Cancel", edit: "Edit", remove: "Remove", removeSure: "Remove this note?", back: "‹ All notes",
  pin: "☆ PIN", unpin: "★ PINNED", inHoard: "☑ KEPT IN THE HOARD", notInHoard: "☐ KEEP IN THE HOARD",
  hoardHint: "A copy as a text file in THE HOARD, yours alone until you share it; written again whenever the note changes.",
  fromPhone: "FROM THE PHONE", list: "LIST", done: "DONE", ticked: (d: number, n: number) => `· ${d}/${n}`,
  edited: "edited",
  bring: { title: "BRING IN FROM THE PHONE", pick: "PICK TEXT FILES", paste: "or paste what you copied",
           pasteHint: "Copy a note from anywhere on the phone (Notes, a message, a page), then paste it here.", keep: "Bring it in",
           files: "Text files (.txt, .md) from Files: a note exported from the phone's Notes comes in as it was written.",
           came: (n: number) => `${n} note${n === 1 ? "" : "s"} brought in.`, reading: "Reading…" },
};
const W = NOTES_WORDS;
const paper = { color: "#1b1d22", fontSize: 16, paddingHorizontal: 12 } as const;

// a picked file's text: the browser's File on the site, the file on disk in the app
async function textOf(a: DocumentPicker.DocumentPickerAsset): Promise<string> {
  const web = (a as unknown as { file?: Blob }).file;
  if (Platform.OS === "web" && web) return await web.text();
  return await (new File(a.uri) as unknown as { text(): Promise<string> }).text();
}

export function NotesSection({ ink }: { ink: string }) {
  const [view, setView, err] = useApi<View>("/api/notes");
  const [open, setOpen] = useState<number | null>(null), [making, setMaking] = useState<Sort | null>(null), [bringing, setBringing] = useState(false);
  const [said, setSaid] = useState("");
  const got = (v: View | null) => { if (v) { setView({ notes: v.notes, limits: v.limits ?? view?.limits }); setSaid(v.hoard ?? (v.made ? W.bring.came(v.made) : "")); } };
  const notes = view?.notes ?? [];
  const note = open == null ? null : notes.find((n) => n.id === open) ?? null;

  if (note) return <NotePage n={note} ink={ink} said={said} onView={got} onBack={() => { setOpen(null); setSaid(""); }} />;
  return (
    <YStack gap={12}>
      <Card gap={8}>
        <Eyebrow>{W.eyebrow}</Eyebrow>
        <Small color="$color10">{W.about}</Small>
        {making ? <NoteForm sort={making} ink={ink} onDone={(v) => { setMaking(null); got(v); if (v?.note) setOpen(v.note.id); }} />
          : bringing ? <BringIn ink={ink} onDone={(v) => { setBringing(false); got(v); }} />
          : (
          <XStack gap={8} flexWrap="wrap">
            <Action label={W.newNote} ink={ink} onPress={() => setMaking("note")} />
            <Action label={W.newList} ink={ink} onPress={() => setMaking("list")} />
            <Action label={W.bringIn} onPress={() => setBringing(true)} />
          </XStack>
        )}
        {said ? <Small color="$color9">{said}</Small> : null}
        {err && !view ? <Small color="$color9">{err}</Small> : null}
      </Card>
      {view && !notes.length ? <Small color="$color10">{W.none}</Small> : null}
      {notes.map((n) => <NoteRow key={n.id} n={n} onOpen={() => { setSaid(""); setOpen(n.id); }} />)}
    </YStack>
  );
}

function Tag({ label, tone = "$color10" }: { label: string; tone?: string }) {
  return (
    <YStack paddingHorizontal={6} paddingVertical={1} borderRadius={4} borderWidth={1} borderColor="$color6">
      <Text fontFamily="$mono" fontSize={10} letterSpacing={1} color={tone}>{label}</Text>
    </YStack>
  );
}

function NoteRow({ n, onOpen }: { n: Note; onOpen: () => void }) {
  const ticked = n.lines.filter((l) => l.done).length;
  // an untitled note's first line is its name: the rest is shown under it, never the first line twice
  const rest = n.title ? n.body : n.body.split("\n").filter((l) => l.trim()).slice(1).join("\n");
  return (
    <Card gap={5} cursor="pointer" role="button" onPress={onOpen} opacity={n.done ? 0.65 : 1}>
      <XStack gap={6} alignItems="center" flexWrap="wrap">
        {n.pinned ? <Text fontSize={14} color="$color9">★</Text> : null}
        <Text flex={1} fontSize={15} fontWeight="600" color="$color12" numberOfLines={1}>{n.tongue === "emoji" && !n.title ? "" : n.shown}</Text>
        {n.sort === "list" ? <Tag label={n.done ? W.done : `${W.list} ${W.ticked(ticked, n.lines.length)}`} /> : null}
        {n.from === "phone" ? <Tag label={W.fromPhone} /> : null}
        {n.inHoard ? <Tag label="HOARD" tone="$color9" /> : null}
      </XStack>
      {n.tongue === "emoji" ? <EmojiText text={n.body} size={20} most={8} />
        : n.sort === "list" ? <Small color="$color10">{n.lines.filter((l) => !l.done).slice(0, 4).map((l) => l.text).join(" · ")}</Small>
        : rest ? <Text fontSize={14} lineHeight={20} color="$color11" numberOfLines={3}>{rest}</Text> : null}
      <Small color="$color8">{whenSaid(n.edited ?? n.at)}</Small>
    </Card>
  );
}

function NotePage({ n, ink, said, onView, onBack }: { n: Note; ink: string; said: string; onView: (v: View | null) => void; onBack: () => void }) {
  const [editing, setEditing] = useState(false), [sure, setSure] = useState(false), [err, setErr] = useState("");
  const post = async (path: string, b: Record<string, unknown>) => {
    setErr("");
    try { const v = await api<View>(path, { id: n.id, ...b }); onView(v); return v; } catch (e) { setErr((e as Error).message); return null; }
  };
  return (
    <YStack gap={12}>
      <Text fontFamily="$mono" fontSize={12} color="$color10" cursor="pointer" onPress={onBack}>{W.back}</Text>
      <Card gap={10}>
        {editing ? <NoteForm sort={n.sort} n={n} ink={ink} onDone={(v) => { setEditing(false); onView(v); }} /> : (
          <>
            <XStack gap={6} alignItems="center" flexWrap="wrap">
              <Text flex={1} fontSize={18} fontWeight="700" color="$color12">{n.title || (n.tongue === "emoji" ? "" : n.shown)}</Text>
              {n.from === "phone" ? <Tag label={W.fromPhone} /> : null}
              <Tag label={TONGUE_WORDS[n.tongue]} />
            </XStack>
            {n.sort === "list" ? (
              <YStack gap={2}>
                {n.lines.map((l, i) => (
                  <XStack key={i} gap={10} alignItems="center" paddingVertical={7} cursor="pointer" role="checkbox" aria-checked={l.done}
                          borderBottomWidth={1} borderBottomColor="$color4" onPress={() => post("/api/notes/tick", { line: i })}>
                    <Text fontSize={18} color={l.done ? "$color9" : "$color10"}>{l.done ? "☑" : "☐"}</Text>
                    {n.tongue === "emoji" ? <EmojiText text={l.text} size={20} />
                      : <Text flex={1} fontSize={15} color={l.done ? "$color9" : "$color12"} textDecorationLine={l.done ? "line-through" : "none"}>{l.text}</Text>}
                  </XStack>
                ))}
              </YStack>
            ) : n.tongue === "emoji" ? <EmojiText text={n.body} /> : <Text fontSize={15} lineHeight={23} color="$color12">{n.body}</Text>}
            {n.reading ? <Small color="$color8">{TONGUE_WORDS.ideas(n.reading.ideas, n.reading.words)}</Small> : null}
            <Small color="$color8">{`${whenSaid(n.at)}${n.edited ? ` · ${W.edited} ${whenSaid(n.edited)}` : ""}`}</Small>
          </>
        )}
      </Card>
      {!editing ? (
        <XStack gap={8} flexWrap="wrap" alignItems="center">
          <Action label={W.edit} ink={ink} onPress={() => setEditing(true)} />
          <Action label={n.pinned ? W.unpin : W.pin} onPress={() => post("/api/notes", { pinned: !n.pinned })} />
          {!ALONE ? <Action label={n.inHoard ? W.inHoard : W.notInHoard} onPress={() => post("/api/notes", { inHoard: !n.inHoard })} /> : null}
          <Text fontFamily="$mono" fontSize={12} color={sure ? "$color9" : "$color10"} cursor="pointer"
                onPress={async () => { if (!sure) return setSure(true); if (await post("/api/notes/remove", {})) onBack(); }}>{sure ? W.removeSure : W.remove}</Text>
        </XStack>
      ) : null}
      {!editing && !ALONE ? <Small color="$color8">{W.hoardHint}</Small> : null}
      {said ? <Small color="$color9">{said}</Small> : null}
      {err ? <Small color="$color9">{err}</Small> : null}
    </YStack>
  );
}

function NoteForm({ sort, n, ink, onDone }: { sort: Sort; n?: Note; ink: string; onDone: (v: View | null) => void }) {
  const lines = (x: Note) => x.lines.map((l) => `${l.done ? "[x] " : ""}${l.text}`).join("\n");
  const [title, setTitle] = useState(n?.title ?? ""), [body, setBody] = useState(n ? (n.sort === "list" ? lines(n) : n.body) : "");
  const [tongue, setTongue] = useState<Tongue>(n?.tongue ?? "words"), [said, setSaid] = useState("");
  const save = async () => {
    if (!title.trim() && !body.trim()) return onDone(null);
    try { onDone(await api<View>("/api/notes", { id: n?.id, title, body, sort, tongue })); } catch (e) { setSaid((e as Error).message); }
  };
  return (
    <YStack gap={8}>
      <Entry value={title} onChange={setTitle} onSubmit={() => {}} placeholder={W.title} limit={80} />
      <TongueSwitch value={tongue} onChange={setTongue} />
      {tongue === "emoji" ? <Small color="$color10">{TONGUE_WORDS.emojiHint}</Small> : null}
      <YStack borderRadius={8} borderWidth={1} borderColor="$color6" overflow="hidden" backgroundColor="#fbfaf6">
        <TextInput value={body} onChangeText={setBody} multiline autoFocus={!n} maxLength={20000}
                   placeholder={tongue === "emoji" ? TONGUE_WORDS.emojiPlaceholder : sort === "list" ? W.listBody : W.body} placeholderTextColor="#8a8577"
                   style={{ ...paper, minHeight: 140, paddingVertical: 10, textAlignVertical: "top", lineHeight: tongue === "emoji" ? 34 : 23,
                            fontSize: tongue === "emoji" ? 24 : 16 }} />
      </YStack>
      {tongue === "emoji" ? <EmojiPad value={body} onChange={setBody} /> : null}
      <XStack gap={8} flexWrap="wrap">
        <Action label={W.save} ink={ink} onPress={save} />
        <Action label={W.cancel} onPress={() => onDone(null)} />
      </XStack>
      {said ? <Small color="$color9">{said}</Small> : null}
    </YStack>
  );
}

function BringIn({ ink, onDone }: { ink: string; onDone: (v: View | null) => void }) {
  const [text, setText] = useState(""), [said, setSaid] = useState("");
  const send = async (notes: { name?: string; text: string }[]) => {
    try { onDone(await api<View>("/api/notes/import", { notes })); } catch (e) { setSaid((e as Error).message); }
  };
  const pick = async () => {
    try {
      const r = await DocumentPicker.getDocumentAsync({ type: ["text/*", "text/markdown", "text/plain"], copyToCacheDirectory: true, multiple: true });
      if (r.canceled || !r.assets?.length) return;
      setSaid(W.bring.reading);
      await send(await Promise.all(r.assets.map(async (a) => ({ name: a.name, text: await textOf(a) }))));
    } catch (e) { setSaid((e as Error).message); }
  };
  return (
    <YStack gap={8}>
      <Eyebrow>{W.bring.title}</Eyebrow>
      <Small color="$color10">{W.bring.files}</Small>
      <XStack gap={8} flexWrap="wrap"><Action label={W.bring.pick} ink={ink} onPress={pick} /></XStack>
      <Small color="$color10">{`${W.bring.paste}. ${W.bring.pasteHint}`}</Small>
      <YStack borderRadius={8} borderWidth={1} borderColor="$color6" overflow="hidden" backgroundColor="#fbfaf6">
        <TextInput value={text} onChangeText={setText} multiline placeholder="…" placeholderTextColor="#8a8577"
                   style={{ ...paper, minHeight: 100, paddingVertical: 10, textAlignVertical: "top", lineHeight: 23 }} />
      </YStack>
      <XStack gap={8} flexWrap="wrap">
        <Action label={W.bring.keep} ink={ink} onPress={() => (text.trim() ? send([{ text }]) : setSaid(W.none))} />
        <Action label={W.cancel} onPress={() => onDone(null)} />
      </XStack>
      {said ? <Small color="$color9">{said}</Small> : null}
    </YStack>
  );
}
