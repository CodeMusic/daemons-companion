// C-15: the phone's meeting beacon -- iOS lets an app advertise only service UUIDs, so the beacon IS one (see
// app/platform/beacon.ts and firmware/esp32/src/meet.cpp for its form). Scanning needs no native code: react-native-ble-plx does it.
import { requireOptionalNativeModule } from "expo-modules-core";

type Beacon = { start(uuid: string): void; stop(): void };
// C-696: null on Android, which has no half of it yet: a phone there neither advertises nor listens
export default requireOptionalNativeModule<Beacon>("DaemonsBeacon");
