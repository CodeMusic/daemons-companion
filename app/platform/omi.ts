// C-697 (the user, 2026-11-28: "wheither it is an existing daemon device, your phone, an omni ai buildboard or the
// official one, I'd like to integrate into the DAEMONS network"): THE EARS -- an Omi pendant over Bluetooth, on the app's
// one Bluetooth manager (the handheld's, platform/handheld.ts). Link it, read its codec and battery, and while a meeting
// is recorded keep every packet its microphone sends; at the end the packets go to the hub whole, as a capture, down the
// phone recording's road (platform/meetings.ts, POST /api/meeting/import?from=omi), and wait on the phone when it cannot
// be reached. The audio goes from the pendant to the phone to the hub: never to Omi's cloud. The wire protocol is
// server/src/shared/omi.ts. Phone only: loaded lazily (Meetings.tsx), never by the site. Every word DRAFT.
//
// Recording is begun and ended here, by the player: the pendant streams whenever it is linked, and nothing is kept
// outside RECORD ... STOP. A link that drops mid-meeting is chased, and what was heard before it is kept.
import type { BleManager, Device, Subscription } from "react-native-ble-plx";
import { File, Paths } from "expo-file-system";
import { HANDHELD } from "./net";
import { fromBase64 } from "../../server/src/shared/pulsetto";
import { AUDIO_CODEC, AUDIO_DATA, AUDIO_SERVICE, BATTERY_LEVEL, BATTERY_SERVICE, CAPTURE_MUTE, NAME, SETTINGS_SERVICE, Reassembler, captureOf, isCodec, type Codec } from "../../server/src/shared/omi";
import { sendOrKeep } from "./meetings";

export type OmiNow = { phase: "off" | "looking" | "linked" | "lost"; name: string; battery: number | null; codec: Codec | null;
                       recording: boolean; since: number; heard: number; muted: boolean; note: string };
const SCAN_MS = 12000, CHASE_MS = 5000;
const MUTED = "The Omi is muted, so it hears nothing. Double-tap it to let it hear, then RECORD.";   // DRAFT

class Omi {
  now: OmiNow = { phase: "off", name: "", battery: null, codec: null, recording: false, since: 0, heard: 0, muted: false, note: "" };
  private device: Device | null = null;
  private subs: Subscription[] = [];
  private letGo = false;
  private taking: Reassembler | null = null;                 // the meeting being kept, while RECORD is on
  private listeners = new Set<(o: OmiNow) => void>();

  watch(fn: (o: OmiNow) => void) { this.listeners.add(fn); fn(this.now); return () => { this.listeners.delete(fn); }; }
  private set(p: Partial<OmiNow>) { this.now = { ...this.now, ...p }; this.listeners.forEach((f) => f(this.now)); }
  private ble(): Promise<BleManager> {
    if (!HANDHELD) return Promise.reject(new Error("An Omi links in the phone app."));   // DRAFT
    return HANDHELD.bluetooth();
  }

  /** LINK: the first Omi heard in twelve seconds (by its name, or the audio service it advertises). */
  async link() {
    if (this.device || this.now.phase === "looking") return;
    this.letGo = false;
    let ble: BleManager;
    try { ble = await this.ble(); } catch (e) { return this.set({ phase: "off", note: (e as Error).message }); }
    this.set({ phase: "looking", note: "Looking for an Omi. Wake it and keep it close." });   // DRAFT
    await new Promise<void>((done) => {
      const stop = setTimeout(() => { ble.stopDeviceScan(); if (!this.device) this.set({ phase: "off", note: "No Omi heard. Is it on and charged, and not linked to Omi's own app?" }); done(); }, SCAN_MS);   // DRAFT
      ble.startDeviceScan(null, null, (error, found) => {
        if (error) { clearTimeout(stop); ble.stopDeviceScan(); this.set({ phase: "off", note: `Bluetooth: ${error.message}` }); return done(); }
        const named = (found?.name ?? found?.localName ?? "").startsWith(NAME);
        const serves = found?.serviceUUIDs?.some((u) => u.toLowerCase() === AUDIO_SERVICE);
        if (!found || (!named && !serves)) return;
        clearTimeout(stop); ble.stopDeviceScan();
        this.open(ble, found.id).then(() => done());
      });
    });
  }

  private async open(ble: BleManager, id: string): Promise<boolean> {
    try {
      const d = await ble.connectToDevice(id, { requestMTU: 247 });   // a packet in one notification, as Omi's own app asks
      await d.discoverAllServicesAndCharacteristics();
      this.drop();
      this.device = d;
      const codecByte = fromBase64((await d.readCharacteristicForService(AUDIO_SERVICE, AUDIO_CODEC)).value ?? "")[0];
      if (codecByte === undefined || !isCodec(codecByte)) throw new Error(`it speaks a codec this does not know (${codecByte ?? "none"})`);   // DRAFT
      this.subs.push(ble.onDeviceDisconnected(d.id, () => this.lost()));
      this.subs.push(d.monitorCharacteristicForService(AUDIO_SERVICE, AUDIO_DATA, (err, ch) => {
        if (err || !ch?.value || !this.taking) return;
        this.taking.push(fromBase64(ch.value));
        if (this.taking.frames.length % 100 === 0) this.set({ heard: this.taking.frames.length });
      }));
      try {
        const b = await d.readCharacteristicForService(BATTERY_SERVICE, BATTERY_LEVEL);
        this.set({ battery: fromBase64(b.value ?? "")[0] ?? null });
        this.subs.push(d.monitorCharacteristicForService(BATTERY_SERVICE, BATTERY_LEVEL, (err, ch) => {
          if (!err && ch?.value) this.set({ battery: fromBase64(ch.value)[0] ?? null });
        }));
      } catch { /* older firmware: no battery to read */ }
      const muted = await this.mutedOn(d);
      this.set({ phase: "linked", name: d.name ?? "OMI", codec: codecByte, muted, note: muted ? MUTED : "" });
      return true;
    } catch (e) {
      this.set({ phase: this.now.recording ? "lost" : "off", note: `It would not link: ${(e as Error).message}` });   // DRAFT
      return false;
    }
  }

  // the CV1's capture mute, kept by the pendant across links: read, never written (the wearer's own choice, undone by a
  // double-tap). A DevKit, or older firmware, has none: not muted.
  private async mutedOn(d: Device): Promise<boolean> {
    try { return fromBase64((await d.readCharacteristicForService(SETTINGS_SERVICE, CAPTURE_MUTE)).value ?? "")[0] === 1; }
    catch { return false; }
  }

  /** RECORD: keep what the pendant hears from now until STOP. */
  async record() {
    if (!this.device || this.now.recording) return;
    const muted = await this.mutedOn(this.device);
    this.taking = new Reassembler();
    this.set({ recording: true, since: Date.now(), heard: 0, muted, note: muted ? MUTED : "" });
  }
  /** STOP: the meeting sent to the hub (or kept on the phone to send later); `keep` false lets it go unsent. */
  async stop(keep: boolean): Promise<{ id: number | null; why?: string } | null> {
    const taken = this.taking, began = this.now.since, codec = this.now.codec;
    this.taking = null;
    this.set({ recording: false });
    if (!keep || !taken || codec === null) return null;
    if (!taken.frames.length) { this.set({ note: this.now.muted ? MUTED : "Nothing was heard from the Omi." }); return null; }   // DRAFT
    const file = new File(Paths.cache, `omi-${began}.omic`);
    if (file.exists) file.delete();
    file.create(); file.write(captureOf(codec, taken.frames));
    return sendOrKeep({ uri: file.uri, from: "omi", at: began });
  }

  /** UNLINK: stop listening and let it go (a meeting being kept is sent first). */
  async unlink() {
    this.letGo = true;
    if (this.now.recording) await this.stop(true).catch(() => null);
    const d = this.device;
    this.drop(); this.device = null;
    if (d) await d.cancelConnection().catch(() => {});
    this.set({ phase: "off", battery: null, codec: null, note: "" });
  }
  private drop() {
    this.subs.forEach((s) => { try { s.remove(); } catch { /* gone */ } });
    this.subs = [];
  }
  // dropped: what was heard is kept; while a meeting is recorded it is chased every few seconds until it is back or let go
  private lost() {
    const id = this.device?.id;
    this.drop(); this.device = null;
    if (this.letGo || !id) return this.set({ phase: "off" });
    this.set({ phase: "lost", note: this.now.recording ? "The Omi dropped. What it heard is kept; looking for it again…" : "The Omi dropped." });   // DRAFT
    if (!this.now.recording) return;
    const again = async () => {
      if (this.letGo || this.device || !this.now.recording) return;
      try { const ble = await this.ble(); if (await this.open(ble, id)) return; } catch { /* not yet */ }
      setTimeout(again, CHASE_MS);
    };
    setTimeout(again, CHASE_MS);
  }
}

export const omi = new Omi();
