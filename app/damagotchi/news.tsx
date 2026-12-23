// What has just happened, as a line at the top of the app. (C-753: out of Daemon.tsx.)
import { useEffect, useState } from "react";
import { Text, XStack } from "../shared/pad/controls";
import { castLine } from "../state/data";
import { api, ON_PHONE } from "../platform/net";
import { Cast } from "../state/types";
import { Eyebrow } from "../shared/ui/ui";

// C-154 (the user, 2026-10-18: "all devices (even if not in casino) should get the notifications (either messages, daemons
// moves, or casino)"): what another daemon says or does -- a word, an act, a JACKPOT -- shown on every tab as it arrives,
// not only on NEARBY. Asked every 15 s; the first answer only learns what is already there. A tap opens NEARBY.
const NEWS_SEEN = new Set<string>();

let newsPrimed = false;

export function useNews(onTap: () => void, ink = "#fbfaf6") {
  const [news, setNews] = useState<{ id: string; line: string } | null>(null);
  useEffect(() => {
    let gone: ReturnType<typeof setTimeout> | null = null;
    const ask = () => api<{ items: Cast[] }>("/api/broadcasts").then((r) => {
      const fresh = r.items.filter((c) => !NEWS_SEEN.has(c.id));
      fresh.forEach((c) => NEWS_SEEN.add(c.id));
      const theirs = fresh.filter((c) => !c.mine);
      if (newsPrimed && theirs.length) {
        const c = theirs[theirs.length - 1];
        setNews({ id: c.id, line: castLine(c) + (theirs.length > 1 ? `  (+${theirs.length - 1})` : "") });
        if (gone) clearTimeout(gone);
        gone = setTimeout(() => setNews(null), 7000);
      }
      newsPrimed = true;
    }).catch(() => {});
    ask();
    const t = setInterval(ask, 15000);
    return () => { clearInterval(t); if (gone) clearTimeout(gone); };
  }, []);
  const banner = news ? (
    <XStack position="absolute" left={16} right={16} top={ON_PHONE ? 122 : 112} alignItems="center" gap={10} padding={14}
            borderRadius={10} backgroundColor="$color9" maxWidth={720} alignSelf="center" cursor="pointer" role="button"
            onPress={() => { setNews(null); onTap(); }}>
      <Eyebrow color={ink}>NEARBY</Eyebrow>
      <Text flex={1} fontSize={14} fontWeight="700" color={ink}>{news.line}</Text>
    </XStack>
  ) : null;
  return banner;
}
