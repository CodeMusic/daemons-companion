// C-795: one photo, picked in the picker iOS provides. Null on the site and in an older build.
import { requireOptionalNativeModule } from "expo-modules-core";

/** Writes a JPEG no more than `most` pixels on its shorter side to the file at `to`. False if none was picked. */
type Photo = { pick(to: string, most: number): Promise<boolean> };
export default requireOptionalNativeModule<Photo>("DaemonsPhoto");
