// C-696: Tamagui's controls, as the app uses them. Import these from here, not from "tamagui": on a handheld each one with
// something to press can be reached with the buttons, and everywhere else they are Tamagui's own, unchanged.
import * as T from "tamagui";
import { pressable, scrollable, typable } from "./join";

export const YStack = pressable(T.YStack);
export const XStack = pressable(T.XStack);
export const Text = pressable(T.Text);
export const Button = pressable(T.Button);
export const Input = typable(T.Input);
export const TextArea = typable(T.TextArea);
export const ScrollView = scrollable(T.ScrollView);
