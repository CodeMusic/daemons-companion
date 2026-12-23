// C-263: a game controller held on the device, read by the app (GameController) for the game -- the web view's own
// Gamepad API does not hear it. Null where the app was built without it (the site, an older build).
// C-696: on Android (the Retroid's own buttons, or a controller clipped on) it also says every button by name, for moving
// through the companion (shared/pad), and the right stick as it is pushed.
import { requireOptionalNativeModule } from "expo-modules-core";

type Sub = { remove(): void };
type Pad = {
  held(): string[];
  tryVirtual?(on: boolean): void;   // a debug build only: GameController's own on-screen pad, as if one were held
  addListener(event: "onPad", f: (e: { held: string[] }) => void): Sub;
  addListener(event: "onButton", f: (e: { b: number; v: number }) => void): Sub;
  addListener(event: "onNav", f: (e: { k: string; v: number }) => void): Sub;    // Android only, as are the rest
  addListener(event: "onStick", f: (e: { x: number; y: number }) => void): Sub;
  builtIn?(): boolean;              // a controller that is part of the device
  listenToWindows?(): void;         // a Modal opened: a window of its own, whose buttons are heard too
  fullScreen?(on: boolean): void;   // the status and navigation bars put away
};
export default requireOptionalNativeModule<Pad>("DaemonsPad");
