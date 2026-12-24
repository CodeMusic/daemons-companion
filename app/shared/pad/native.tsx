// C-696: React Native's own controls, for the buttons as controls.tsx is for Tamagui's. A Modal is its own window on
// Android, so the pad is asked to listen there too, and B closes it as Android's BACK does.
import { forwardRef, type ComponentProps } from "react";
import * as RN from "react-native";
import PAD from "../../modules/daemons-pad";
import { PAD_READY } from "../../state/padmode";
import { PadScope, pressable, scrollable, typable } from "./join";

export const Pressable = pressable(RN.Pressable);
export type Pressable = RN.View;
export const TextInput = typable(RN.TextInput);
export type TextInput = RN.TextInput;
export const ScrollView = scrollable(RN.ScrollView);
export type ScrollView = RN.ScrollView;

const PadModal = forwardRef<any, ComponentProps<typeof RN.Modal>>(({ children, ...p }, ref) => (
  <RN.Modal {...p} ref={ref} onShow={(e) => { PAD?.listenToWindows?.(); p.onShow?.(e); }}>
    {p.visible === false ? null : <PadScope back={p.onRequestClose ? () => p.onRequestClose!(undefined as any) : undefined}>{children}</PadScope>}
  </RN.Modal>
));
PadModal.displayName = "Pad(Modal)";
export const Modal = (PAD_READY ? PadModal : RN.Modal) as typeof RN.Modal;
