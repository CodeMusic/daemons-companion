// C-739: the site pane's ✕ -- the app put away, exactly as the phone's home button puts it away (the user, 2026-12-04: "'x'
// will just hide the app - same as if you hit the home button on your phone"). Null on the site and in an older build.
import { requireOptionalNativeModule } from "expo-modules-core";

type Hide = { hide(): void; reloadControls(): void };
export default requireOptionalNativeModule<Hide>("DaemonsHide");
