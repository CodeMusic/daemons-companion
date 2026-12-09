// C-795: words copied. Null on the site and in an older build.
import { requireOptionalNativeModule } from "expo-modules-core";

type Copy = { copy(text: string): Promise<void> };
export default requireOptionalNativeModule<Copy>("DaemonsCopy");
