// C-678 (the user, 2026-12-01): BACK UP THIS PHONE, in THE HOARD's FILES. A switch, off until its owner turns it on; the
// phone's photos go into their own hoard, kept to them, each kept once -- and only while the phone is home and charging
// (platform/backup.ts). This build cannot read the photo library yet (expo-media-library waits on a TestFlight build), so
// the card says so plainly and nothing is sent. The site says only a phone backs itself up. Every word DRAFT.
import { useEffect, useState } from "react";
import { Choice, Card, Eyebrow, Small, whenSaid } from "../../shared/ui/ui";
import { backupLast, backupMay, backUpNow, photoSource } from "../../platform/backup";
import { ON_PHONE } from "../../platform/net";
import { setHoardKept, useHoardKept } from "../../state/hoard";

export function BackupCard({ ink, onSent }: { ink: string; onSent: () => void }) {
  const kept = useHoardKept();
  const [why, setWhy] = useState(""), [last, setLast] = useState(backupLast());
  useEffect(() => {
    let gone = false;
    const tick = async () => {
      const may = await backupMay();
      if (gone) return;
      setWhy(may.ok ? "" : may.why);
      if (may.ok && photoSource()) { const r = await backUpNow(); if (!gone) { setLast(r); if (r.sent) onSent(); } }
    };
    void tick();
    const t = setInterval(tick, 60_000);
    return () => { gone = true; clearInterval(t); };
  }, [kept.backup, onSent]);
  if (!ON_PHONE) return null;   // only a phone backs itself up
  return (
    <Card>
      <Eyebrow>{"BACK UP THIS PHONE · DRAFT"}</Eyebrow>
      <Choice<boolean> value={kept.backup} ink={ink} onPick={(backup) => setHoardKept({ backup })} options={[[false, "OFF"], [true, "ON"]]} />
      <Small color="$color10">Your photos go into your own hoard, kept to you. Each is kept once. It runs only while this phone is home and charging.</Small>
      {kept.backup && !photoSource() ? <Small color="$color8">This build cannot read your photos yet. The next TestFlight build brings it; the switch is kept until then.</Small> : null}
      {kept.backup && photoSource() && why ? <Small color="$color10">{`Not now: ${why}.`}</Small> : null}
      {last.at ? <Small color="$color10">{`Last ${whenSaid(new Date(last.at).toISOString())}: ${last.sent} sent, ${last.same} kept already${last.failed ? `, ${last.failed} to try again` : ""}.`}</Small> : null}
    </Card>
  );
}
