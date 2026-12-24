// TALK: hold to speak to it, and it answers in its voice. (C-753: out of Daemon.tsx; C-684: the talk itself is useTalk.tsx.)
import { Button, Text } from "../shared/pad/controls";
import { Action, Card, Eyebrow, Small } from "../shared/ui/ui";
import type { Talk } from "./useTalk";

// C-66: push to talk -- hold TALK, say something, let go. The companion hears it (speech to text on the user's own
// server), the daemon answers as itself, and the INDEX voice says it.
export function TalkCard({ ink, talk: { name, state, said, trail, heard, speak, start, stop } }: { ink: string; talk: Talk }) {
  return (
    <Card borderLeftWidth={6} borderLeftColor="$color9">
      <Eyebrow>{`TALK WITH ${name}`}</Eyebrow>
      <Button onPressIn={start} onPressOut={stop} backgroundColor={state === "listening" ? "$color9" : "$color3"}
              borderColor="$color9" disabled={state === "thinking"}>
        <Text color={state === "listening" ? ink : "$color12"} fontFamily="$mono" letterSpacing={1.5}>
          {state === "listening" ? "LISTENING…" : state === "thinking" ? "THINKING…" : "HOLD TO TALK"}
        </Text>
      </Button>
      {state === "" && !said ? <Small color="$color10">{`Or hold ${name} itself.`}</Small> : null}{/* C-684, DRAFT */}
      {said?.heard ? <Small color="$color10">{`“${said.heard}”`}</Small> : null}
      {said?.answer ? <Text fontSize={16} lineHeight={24} color="$color12">{said.answer}</Text> : null}
      {said?.answer && trail ? <Small color="$color8">{trail}</Small> : null}{/* C-307, DRAFT */}
      {heard && state === "" ? <Action label="HEAR IT AGAIN" ink={ink} onPress={() => speak(heard)} /> : null}{/* DRAFT */}
      {said?.error ? <Small color="$color8">{said.error}</Small> : null}
    </Card>
  );
}
