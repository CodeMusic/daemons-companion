// C-696: a thing dragged with a finger (a slider), moved a step at a time with left and right while it has the focus.
import type { ReactNode } from "react";
import { View } from "react-native";
import { PAD_READY } from "../../state/padmode";
import { ringStyle, useJoin } from "./join";

type Props = { label: string; by: (step: 1 | -1) => void; children: ReactNode };
function Held({ label, by, children }: Props) {
  const { node, ringed } = useJoin(true, () => ({ adjust: by }), () => label);
  return <View ref={node as any} collapsable={false} style={[{ flex: 1, borderRadius: 6 }, ringed ? ringStyle() : null]}>{children}</View>;
}
export const Adjust: (p: Props) => ReactNode = PAD_READY ? Held : ({ children }) => children;
