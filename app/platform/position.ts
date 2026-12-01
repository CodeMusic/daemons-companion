// C-676 (the user, 2026-12-01): where this device is, for a daemon LEFT AT A PLACE -- to leave one here, and to find what
// is left near. The site asks the browser (navigator.geolocation, which asks the person first). This build of the app
// has no location module (expo-location is a native module: it waits on a TestFlight build), so on the phone this says
// it cannot tell and the page takes a latitude and a longitude typed in. A place is only ever sent in a request's body,
// to the hub, and only when the person asks. Every word DRAFT.
export type Position = { lat: number; lon: number; metres: number };

type Geo = { getCurrentPosition: (ok: (p: { coords: { latitude: number; longitude: number; accuracy: number } }) => void, no: (e: { message?: string }) => void,
                                  o?: { enableHighAccuracy?: boolean; timeout?: number; maximumAge?: number }) => void };
const geo = (): Geo | null => ((globalThis.navigator as unknown as { geolocation?: Geo } | undefined)?.geolocation ?? null);

/** can this device say where it is */
export const canTellPosition = () => geo() !== null;
/** where this device is now, as near as it can say; null when it cannot (or the person said no) */
export function positionNow(ms = 15_000): Promise<Position | null> {
  const g = geo();
  if (!g) return Promise.resolve(null);
  return new Promise((done) => {
    try {
      g.getCurrentPosition((p) => done({ lat: p.coords.latitude, lon: p.coords.longitude, metres: Math.round(p.coords.accuracy) }), () => done(null),
                           { enableHighAccuracy: true, timeout: ms, maximumAge: 30_000 });
    } catch { done(null); }
  });
}
/** a place typed by a person, "43.6532, -79.3832" */
export function positionSaid(text: string): Position | null {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(text);
  if (!m) return null;
  const lat = Number(m[1]), lon = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0) ? { lat, lon, metres: 0 } : null;
}
