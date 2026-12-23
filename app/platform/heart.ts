// C-562: the phone's latest heart rate, from Apple Health (a watch's), read only when TWILIGHT's MY HEART is pressed. It
// is used once, on this phone, to choose where a drift begins: never sent to the hub, never kept.
import { Platform } from "react-native";

const FRESH_MS = 30 * 60_000;   // older than this says nothing of now
export const canReadHeart = () => Platform.OS === "ios";
/** Beats a minute, or null where there is none from the last half hour (or Health was not allowed: iOS does not say which). */
export async function latestHeart(): Promise<number | null> {
  if (!canReadHeart()) return null;
  const HK = require("@kingstinct/react-native-healthkit");   // a phone's module only, as the walking goal reads it (C-48)
  if (!HK.isHealthDataAvailable()) return null;
  await HK.requestAuthorization({ toRead: ["HKQuantityTypeIdentifierHeartRate"] });
  const s = await HK.getMostRecentQuantitySample("HKQuantityTypeIdentifierHeartRate", "count/min");
  if (!s || Date.now() - new Date(s.endDate).getTime() > FRESH_MS) return null;
  return Math.round(s.quantity);
}
