// This phone hosting alone, and moving to or leaving a companion on a computer (C-111). (C-753: out of Settings.tsx.)
import { useState } from "react";
import { XStack, YStack } from "../../shared/pad/controls";
import { unsentNow } from "../../platform/chat";
import { ALONE, LOCAL, ON_PHONE, pairAgain, redrawWidgetNow, SERVER } from "../../platform/net";
import { Action, Card, Eyebrow, Small } from "../../shared/ui/ui";
import { leaveSaid } from "../../state/chatWords";
import { Names } from "./SavePath";

// C-350: SYSTEM -- a phone hosting on its own can pair with a companion on a computer instead
export function CompanionOnAComputerCard({ ink }: { ink: string }) {
  return (
    <Card>
      <Eyebrow>A COMPANION ON A COMPUTER</Eyebrow>
      <Small>For a handheld, talking with your daemon, or reaching it from another device, the companion runs on a computer.</Small>
      <Action label="Pair with a companion instead" onPress={() => { pairAgain(); }} ink={ink} />
    </Card>
  );
}

// C-111 (DRAFT): a phone hosting on its own keeps a copy of the save Delta shared; it takes a newer one, and gives it back
export function AloneSettings({ ink }: { ink: string }) {
  const [note, setNote] = useState("");
  const take = async () => {
    try { const n = await LOCAL!.importSave(); if (n) { setNote(`Taken: ${n}. SYNC on the DAEMON tab to bring its news across.`); redrawWidgetNow(); } }
    catch (e) { setNote((e as Error).message); }
  };
  const give = async () => { try { await LOCAL!.shareSave(); } catch (e) { setNote((e as Error).message); } };
  return (
    <YStack gap={14}>
      <Card borderLeftWidth={6} borderLeftColor={LOCAL?.hasSave() ? "$color9" : "$color5"}>
        <Eyebrow>THIS PHONE HOSTS ON ITS OWN</Eyebrow>
        <Small>{`Your ${LOCAL?.edition() ?? "DAEMONS"} save is kept on this phone, a copy of Delta's. After you play, bring the newer ` +
          "one here. After a SYNC, give it back: Save to Files, then in Delta, hold the game and Import Save File."}</Small>
        <XStack gap={8} flexWrap="wrap" marginTop={4}>
          <Action label="Take a newer save from Files" onPress={take} ink={ink} />
          <Action label="Give the save back to Delta" onPress={give} ink={ink} />
        </XStack>
        {note ? <Small>{note}</Small> : null}
      </Card>
    </YStack>
  );
}

// C-111: a phone paired with a companion can leave it -- to host the daemon on this phone alone (Delta's save through
// Files), or to pair with another. The first tap only asks; nothing on the companion is changed or lost (C-795: what has not reached it is). DRAFT words.
export function LeaveCompanionCard({ ink }: { ink: string }) {
  const [sure, setSure] = useState(false);
  if (!ON_PHONE) return null;
  return (
    <Card>
      <Eyebrow>THIS PHONE</Eyebrow>
      {!ALONE ? <Names ink={ink} /> : null}
      <Small>{`Paired with ${SERVER}. Leave it to host your daemon on this phone alone, or to pair with another companion. ` +
        `${leaveSaid(unsentNow())}; pairing back needs a new code from its site (SETTINGS, PAIR A PHONE).`}</Small>
      <XStack marginTop={4}>
        <Action label={sure ? "Tap again to leave this companion" : "Leave this companion"} ink={ink}
                onPress={() => { if (sure) pairAgain(); else { setSure(true); setTimeout(() => setSure(false), 5000); } }} />
      </XStack>
    </Card>
  );
}
