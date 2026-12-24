// the LIBRARY -- THE PLAYER'S MANUAL, CALLOW SCHOOL, THE GUIDE, NOTEBOOK, SONGBOOK, STREAM (C-145, C-156, C-233). (C-157: out of App.tsx.)
import { type ReactElement } from "react";
import { Text, XStack, YStack } from "../../shared/pad/controls";
import { BOOK } from "../../state/data";
import { useDark } from "../../state/look";   // C-203; T-533: useDark
import { GuideBookT, Progress } from "../../state/types";
import { Small } from "../../shared/ui/ui";
import { useApi } from "../../platform/useApi";
import { previewQuery } from "../../state/preview";
import { bookForced } from "../../state/dev";   // C-299: the mended book forced held on the </> tab
import { SubtleBook, type SubtleT } from "./Subtle";
import { HermeticBook, type HermeticT } from "../../shared/pages/Hermetic";   // C-238
import { DAWN, EudaimonBook, type EudaimonT } from "../../shared/pages/Eudaimon";   // C-297
import { Mending, UNITY, UnityBook, type UnityT } from "../../shared/pages/Unity";   // C-299
import { ORIGIN, OriginBook, type OriginT } from "./Origin";   // DAEMONS T-533
import { QuotationsBook, QuotationsCover } from "./Quotations";   // C-489
import { ShadowBook, SHADOW, type ShadowT } from "./Shadow";   // C-474
import { DAEMICOM, DaemicomBook, type DaemicomId, type DaemicomT } from "./Daemicom";   // DAEMONS T-622
import { seeMending, useMendingSeen } from "../../state/mended";   // C-299: the mending, once
import { ManualBook, manualAbout } from "./Manual";   // C-233
import { Bookcase, type CaseBook, type Shelf } from "./Bookcase";
import { StorybookScreen } from "../../damagotchi/Storybook";   // C-633
import { asVolume, DaemonDreams, DaemonDreamsCover, DreamBook, type DreamAuthor } from "./DreamBooks";   // C-483
import { MentionsBook, MentionsCover, type MentionsT } from "./Mentions";   // C-455   // C-456   // C-320: the LIBRARY as a bookcase
import { usePlace } from "../../state/place";   // C-309: the open book and its page outlive a refresh
import { BookLookProvider, LOOKS } from "../../shared/ui/bookLook";   // C-309: the book brings its look to the library
import { SchoolScreen } from "./School";
import { GuideBook } from "./Guide";
import { NotebookCard } from "./Notebook";
import { SongbookBook } from "./Songbook";
import { StreamBook } from "./Stream";
import { SharesBook } from "./Shares";

export function LibraryScreen() {
  type Opened = "manual" | "quick" | "companion" | "watch" | "glass" | "cardputer" | "kodedot" | "retroid" | "embodied" | "site" | "social" | "tiiny" | "word" | "streambook" | "sung" | "school" | "guide" | "subtle" | "hermetic" | "eudaimon" | "unity" | "origin" | "shadow" | "quotations" | DaemicomId | "notebook" | "songbook" | "stream" | "shares" | "storybook" | "mentions" | "daemondreams" | `dreams-${string}`;   // C-456: a DREAM-BOOK
  const [book, setBook] = usePlace<Opened | null>("library.book", null);   // C-309: kept through a refresh, and the app opened again
  const [sub] = useApi<SubtleT>(`/api/subtle${previewQuery() ? "?preview=1" : ""}`);   // T-423: THE SUBTLE LAYER, once the save holds it
  const [dreamVols] = useApi<{ authors?: DreamAuthor[] }>("/api/dreambooks");   // C-456: the DREAM-BOOKS; C-483: a book a daemon
  const [mentions] = useApi<MentionsT>("/api/mentions");   // C-455: MENTIONS FROM YOUR DAEMON
  const [her] = useApi<HermeticT>(`/api/hermetic${previewQuery() ? "?preview=1" : ""}`);   // C-238: THE HERMETIC LAYER, once found
  const [eud] = useApi<EudaimonT>(`/api/eudaimon${previewQuery() ? "?preview=1" : ""}`);   // C-297: THE EUDAIMON LAYER, the dawn half
  const [uni] = useApi<UnityT>(`/api/unity${previewQuery() ? "?preview=1" : ""}`);   // C-299: THE UNITY BOOK, the halves mended
  const [sha] = useApi<ShadowT>(`/api/shadow${previewQuery() ? "?preview=1" : ""}`);   // C-474: THE SPELL LEFT RUNNING, once the save holds it
  const [ori] = useApi<OriginT>(`/api/origin${previewQuery() ? "?preview=1" : ""}`);   // DAEMONS T-533: THE ORIGIN OF A DAEMON, as far as the save has it back
  const [dmc] = useApi<{ books?: DaemicomT[] }>("/api/daemicom");   // DAEMONS T-622: the DAEMICOM's four books
  const mended = !!uni?.held && (uni.how === "game" || bookForced("unity") === true);   // as in the game, the halves leave as the mended book comes
  const mendingSeen = useMendingSeen();                    // C-299: the first time it is found mended, the mending plays once
  const dark = useDark();                                  // T-533: THE ORIGIN OF A DAEMON's header at night, below
  const [g] = useApi<GuideBookT>("/api/guide");   // C-752
  const [pr] = useApi<Progress>("/api/progress");
  const back = <Text fontFamily="$mono" fontSize={13} letterSpacing={2} color="$color10" cursor="pointer" role="button"
                     onPress={() => setBook(null)}>‹ LIBRARY</Text>;
  // C-309: a book held in the save is opened only once the save has said so; while it is being asked again after a refresh
  // the book stays open and says so, rather than dropping to the shelf and losing the page
  const asked = { guide: g, subtle: sub, hermetic: her, eudaimon: eud, unity: uni, origin: ori, shadow: sha, lore: dmc, daemicom: dmc, familiars: dmc, talismans: dmc } as Record<string, object | null>;
  const opening = book && book in asked && !asked[book];
  if (opening) return <YStack gap={14}>{back}<Small>Opening the book where you left it…</Small></YStack>;   // DRAFT
  // C-309: the open book lends the library its look -- its ink on the way back, its glyph and name, its rule
  const open = (el: ReactElement) => {
    const l = LOOKS[book!];
    if (!l) return <YStack gap={14}>{back}{el}</YStack>;
    // T-533: THE ORIGIN OF A DAEMON's ink is the game's dark brown, lost on the night's page -- there its header is bone
    const ink = book === "origin" && dark ? ORIGIN.page : book === "shadow" && dark ? SHADOW.page : dmc?.books?.some((d) => d.id === book) && dark ? DAEMICOM.lit : l.ink;   // C-474: the night's ink too
    return (
      <BookLookProvider look={l}>
        <YStack gap={14}>
          <XStack alignItems="center" gap={10} paddingBottom={8} borderBottomWidth={2} borderBottomColor={ink}>
            <Text fontFamily="$mono" fontSize={13} letterSpacing={2} color={ink} cursor="pointer" role="button"
                  onPress={() => setBook(null)}>‹ LIBRARY</Text>
            <YStack flex={1} />
            <Text fontFamily="$mono" fontSize={11} letterSpacing={1.5} color="$color10" numberOfLines={1}
                  fontStyle={l.type.italic ? "italic" : "normal"}>{l.name}</Text>
            <Text fontSize={15} color={ink}>{l.glyph}</Text>
          </XStack>
          {el}
        </YStack>
      </BookLookProvider>
    );
  };
  if (book === "manual") return open(<ManualBook />);   // C-233
  if (book === "quick") return open(<ManualBook which="quick" />);
  if (book === "companion") return open(<ManualBook which="companion" />);   // C-321
  if (book === "watch") return open(<ManualBook which="watch" />);           // C-326
  if (book === "glass") return open(<ManualBook which="glass" />);           // C-262
  if (book === "cardputer") return open(<ManualBook which="cardputer" />);   // C-393
  if (book === "kodedot") return open(<ManualBook which="kodedot" />);       // C-442
  if (book === "retroid") return open(<ManualBook which="retroid" />);       // C-834
  if (book === "embodied") return open(<ManualBook which="embodied" />);     // C-549
  if (book === "site") return open(<ManualBook which="site" />);             // DAEMONS: THE SITE
  if (book === "social") return open(<ManualBook which="social" />);
  if (book === "tiiny") return open(<ManualBook which="tiiny" />);
  if (book === "word") return open(<ManualBook which="word" />);   // C-274
  if (book === "streambook") return open(<ManualBook which="streambook" />);
  if (book === "sung") return open(<ManualBook which="sung" />);
  if (book === "school") return open(<SchoolScreen />);
  if (book === "guide" && g?.held) return open(<GuideBook g={g} />);
  if (book === "subtle" && sub?.held) return open(<SubtleBook b={sub} />);
  if (book === "hermetic" && her?.held) return open(<HermeticBook b={her} />);   // C-238
  if (book === "eudaimon" && eud?.held) return open(<EudaimonBook b={eud} />);   // C-297
  if (book === "unity" && uni?.held) return open(<UnityBook b={uni} />);   // C-299
  if (book === "origin" && ori?.held) return open(<OriginBook b={ori} />);   // DAEMONS T-533
  if (book === "shadow" && sha?.held) return open(<ShadowBook b={sha} />);   // C-474
  const kit = dmc?.books?.find((d) => d.id === book);   // DAEMONS T-622
  if (kit) return open(<DaemicomBook b={kit} />);
  if (book === "notebook") return open(<NotebookCard skip="SONGBOOK" />);   // C-156: moved here from YOU
  if (book === "songbook") return open(<SongbookBook />);
  if (book === "quotations") return open(<QuotationsBook />);   // C-489, DRAFT
  if (book === "stream") return open(<StreamBook />);
  if (book === "shares") return open(<SharesBook />);   // C-589
  if (book === "storybook") return <YStack gap={14}>{back}<StorybookScreen ink={BOOK.boards} /></YStack>;   // C-633, DRAFT
  if (book === "mentions") return <YStack gap={14}>{back}{mentions ? <MentionsBook v={mentions} /> : <Small>Opening the book…</Small>}</YStack>;   // C-455, DRAFT
  // C-483: DAEMON DREAMS -- the shelf of dreamers inside it, and a dreamer's own book, whose way back is to that shelf
  const authors = dreamVols?.authors ?? [];
  const toDreams = <Text fontFamily="$mono" fontSize={13} letterSpacing={2} color="$color10" cursor="pointer" role="button"
                         onPress={() => setBook("daemondreams")}>‹ DAEMON DREAMS</Text>;   // DRAFT
  if (book?.startsWith("dreams-") || book === "daemondreams") {
    if (!dreamVols) return <YStack gap={14}>{back}<Small>Opening the book where you left it…</Small></YStack>;   // DRAFT
    const a = authors.find((x) => x.id === book);
    if (a) return <YStack gap={14}>{toDreams}<DreamBook key={a.id} v={asVolume(a)} /></YStack>;
    // the shelf, also for a month's volume left open before C-483 (its id is gone)
    return <YStack gap={14}>{back}<DaemonDreams authors={authors} onOpen={(id) => setBook(id as `dreams-${string}`)} /></YStack>;
  }
  // C-320: the bookcase -- a shelf per kind, each book standing by its cover. The game's books stand only once found;
  // the halves leave as the mended book comes, and the mending plays once before it stands. DRAFT
  const game: CaseBook[] = [
    ...(g?.held ? [{ id: "guide", title: "THE GUIDE", about: g.title ?? "", cloth: BOOK.boards, onPress: () => setBook("guide") }] : []),
    ...(sub?.held ? [{ id: "subtle", title: sub.title ?? "THE SUBTLE LAYER", about: sub.subtitle ?? "", cloth: "#1b0f1f", onPress: () => setBook("subtle") }] : []),
    ...(her?.held && !mended ? [{ id: "hermetic", title: her.title ?? "THE HERMETIC LAYER", about: her.subtitle ?? "SPELLCRAFT", cloth: "#1d2a24", onPress: () => setBook("hermetic") }] : []),
    ...(eud?.held && !mended ? [{ id: "eudaimon", title: eud.title ?? "THE EUDAIMON LAYER", about: eud.subtitle ?? "the dawn half", cloth: DAWN.boards, onPress: () => setBook("eudaimon"),
                                         ...((eud as { how?: string }).how === "app" ? { mark: "KEPT IN THE APP" } : {}) }] : []),   // C-314, DRAFT
    ...(uni?.held && mended && mendingSeen === true ? [{ id: "unity", title: uni.title ?? "THE UNITY BOOK", about: uni.subtitle ?? "mended", cloth: UNITY.boards, onPress: () => setBook("unity") }] : []),
    ...(ori?.held ? [{ id: "origin", title: ori.title ?? "THE ORIGIN OF A DAEMON", about: ori.subtitle || "In its own words.", cloth: ORIGIN.boards, onPress: () => setBook("origin") }] : []),   // DAEMONS T-533, DRAFT
    ...(sha?.held ? [{ id: "shadow", title: sha.title ?? "THE SPELL LEFT RUNNING", about: sha.subtitle || "A BOOK OF SHADOWS", cloth: SHADOW.boards, onPress: () => setBook("shadow") }] : []),   // C-474, DRAFT
  ];
  const s = pr?.school;
  const shelves: Shelf[] = [
    { name: "FOUND IN THE GAME", books: game, empty: "The books you find in the game will stand here." },
    { name: "MANUALS", books: [
      { id: "quick", title: "QUICK START", about: manualAbout("quick"), cloth: "#a6825a", onPress: () => setBook("quick") },
      { id: "player", title: "THE PLAYER'S MANUAL", about: manualAbout(), cloth: "#6b5aa6", onPress: () => setBook("manual") },
      { id: "companion", title: "THE COMPANION", about: manualAbout("companion"), cloth: "#a65a4f", onPress: () => setBook("companion") },   // C-321
      { id: "watch", title: "THE WATCH", about: manualAbout("watch"), cloth: "#3d4260", onPress: () => setBook("watch") },   // C-326
      { id: "glass", title: "THE GLASSES", about: manualAbout("glass"), cloth: "#4a3f6b", onPress: () => setBook("glass") },   // C-262
      { id: "cardputer", title: "THE CARDPUTERS", about: manualAbout("cardputer"), cloth: "#9a5a2e", onPress: () => setBook("cardputer") },   // C-393
      { id: "kodedot", title: "THE KODE DOT", about: manualAbout("kodedot"), cloth: "#5b6470", onPress: () => setBook("kodedot") },   // C-442
      { id: "retroid", title: "RETROID POCKET 5+", about: manualAbout("retroid"), cloth: "#8f1d26", onPress: () => setBook("retroid") },   // C-834
      { id: "social", title: "PLAYING TOGETHER", about: manualAbout("social"), cloth: "#5a7fa6", onPress: () => setBook("social") },
      { id: "tiiny", title: "A BIGGER MIND", about: manualAbout("tiiny"), cloth: "#4f8a6e", onPress: () => setBook("tiiny") },
      // DAEMONS: EUDAIMONIA, the web site's manual, on MANUALS and never FOUND IN THE GAME, in the site's own gold --
      // never the dawn half's blue -- so it is not taken for THE EUDAIMON LAYER (the user, 2026-11-22)
      { id: "site", title: "THE SITE", about: manualAbout("site"), cloth: "#5a4410", onPress: () => setBook("site") },
    ] },
    // DAEMONS T-622 to T-625: the DAEMICOM's four, here from the start, as they lie beside the console in the game. DRAFT
    ...(dmc?.books?.length ? [{ name: "THE DAEMICOM", books: dmc.books.map((d) => ({ id: d.id, title: d.title, about: d.title, cloth: DAEMICOM.boards,
      onPress: () => setBook(d.id) })) }] : []),
    { name: "HISTORY AND STUDY", books: [
      { id: "word", title: "THE OLD WORD", about: manualAbout("word"), cloth: "#8a6a4a", onPress: () => setBook("word") },
      { id: "school", title: "CALLOW SCHOOL", cloth: "#c4932f", onPress: () => setBook("school"),
        about: !s ? "The seven floors, the TEXTBOOK and the paper."
          : s.diploma ? `DIPLOMA${s.best !== null ? ` · MARK ${s.best}` : ""}`
          : s.textbook ? `The TEXTBOOK · ${s.floors.filter(Boolean).length} of ${s.floors.length} floors` : "The seven floors and the paper." },
      // the STREAM's lessons taught in full, and every daemon's song: printed books, read and heard as the manuals are. DRAFT
      { id: "streambook", title: "THE STREAM", about: manualAbout("streambook"), cloth: "#2b3a6b", onPress: () => setBook("streambook") },
      { id: "sung", title: "SUNG INTO BEING", about: manualAbout("sung"), cloth: "#10162c", onPress: () => setBook("sung") },
    ] },
    // C-549 (DAEMONS T-617; the user, 2026-11-24: the DAEMONS EMBODIED design "on the library like the others"): a shelf for
    // DESIGNS, so a design is never taken for the manual of something that exists. The shelf and its name are DRAFT: the
    // book's own question 11 asks the user whether a design has a shelf of its own
    { name: "DESIGNS", books: [
      { id: "embodied", title: "EMBODIED", about: manualAbout("embodied"), cloth: "#1f4a3a", onPress: () => setBook("embodied") },
    ] },
    // C-456, C-483: one DAEMON DREAMS book, every dreamer's own book inside it. DRAFT
    { name: "DREAM-BOOKS", empty: "Your daemons' dreams are bound here, in one book, once the first is dreamt.", books: (authors.length ? [{
      id: "daemondreams", title: "DAEMON DREAMS", cloth: "#1c1430", onPress: () => setBook("daemondreams"),
      about: `${authors.length} ${authors.length === 1 ? "dreamer" : "dreamers"} · ${authors.reduce((n, a) => n + a.count, 0)} dreams`,
      cover: (w: number, h: number) => <DaemonDreamsCover authors={authors} w={w} h={h} /> }] : [] as CaseBook[]).concat(
      // C-455: MENTIONS FROM YOUR DAEMON stands beside them, once its first letter is written. DRAFT
      mentions?.mentions.length ? [{ id: "mentions", title: mentions.book, about: `${mentions.mentions.length} ${mentions.mentions.length === 1 ? "letter" : "letters"} from your daemon`,
        cloth: "#3a3420", cover: (w: number, h: number) => <MentionsCover v={mentions} w={w} h={h} />, onPress: () => setBook("mentions") }] : []) },
    { name: "YOUR OWN PAGES", books: [
      { id: "notebook", title: "NOTEBOOK", about: "The pages you have found, read as the game keeps them.", cloth: "#7a5a2e", onPress: () => setBook("notebook") },
      { id: "songbook", title: "SONGBOOK", about: "The songs you have learned, in their colours, to hear again.", cloth: "#2d6a74", onPress: () => setBook("songbook") },
      { id: "quotations", title: "THE BOOK OF QUOTATIONS", about: "Each daemon's quotation, as far as it has sung it to you.", cloth: "#1d1a28", onPress: () => setBook("quotations"),
        cover: (w: number, h: number) => <QuotationsCover w={w} h={h} /> },   // C-489, DRAFT
      { id: "stream", title: "STREAM", about: "Every lesson a MARK or a ROOT has opened.", cloth: "#3d4f8a", onPress: () => setBook("stream") },
      { id: "shares", title: "CONTENT SHARES", about: "Every song and post the pages' QR codes open.", cloth: "#6a2d4f", onPress: () => setBook("shares") },   // C-589, DRAFT
      { id: "storybook", title: "STORYBOOK", about: "Stories your daemon tells you, a page and a picture at a time.", cloth: "#8a5a2b", onPress: () => setBook("storybook") },   // C-633, DRAFT
    ] },
  ];
  return (
    <YStack gap={14}>
      {uni?.held && mended && mendingSeen === false ? <Mending b={uni} onDone={seeMending} night={her} dawn={eud} /> : null}
      <Bookcase shelves={shelves} />
    </YStack>
  );
}
