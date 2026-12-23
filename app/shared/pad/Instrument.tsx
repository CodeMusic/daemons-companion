// C-696: an instrument of eight strings or holes, played with the buttons where a finger would be drawn across it. While
// it has the focus, left and right choose a string and sound it, and A sounds it again for as long as it is held.
import { useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import { PAD_READY } from "../../state/padmode";
import { ringStyle, useJoin } from "./join";
import { Text } from "./controls";

type Props = { label: string; at: number; onSound: (d: number) => void; onHush: () => void; children: ReactNode };
function Played({ label, at, onSound, onHush, children }: Props) {
  const on = useRef(at), [shown, show] = useState(at);
  const go = (d: number) => { on.current = d; show(d); onSound(d); };
  const { node, ringed } = useJoin(true, () => ({ keys: (k, down) => {
    if (k === "left" || k === "right") { if (down) go((on.current + (k === "right" ? 1 : 7)) % 8); else onHush(); return true; }
    if (k === "a") { if (down) go(on.current); else onHush(); return true; }
    return false;
  } }), () => label);
  return (
    <View ref={node as any} collapsable={false} style={[{ borderRadius: 8 }, ringed ? ringStyle() : null]}>
      {children}
      {ringed ? <Text pointerEvents="none" position="absolute" right={8} top={6} fontFamily="$mono" fontSize={10} color="#9aa0aa">{`◂ ${shown + 1} ▸ · A sounds it · DRAFT`}</Text> : null}
    </View>
  );
}
export const Instrument: (p: Props) => ReactNode = PAD_READY ? Played : ({ children }) => children;
