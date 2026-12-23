// C-55: the handheld's link, carried by the phone over Bluetooth -- on the phone, the app does what usb_bridge.py does
// at the desk. The board speaks the same lines either way (STATE, TICK, CMD, RESULT ...; firmware/esp32/src/link.cpp):
// the phone hands the companion's state and the site's commands down, and the board's ticks, results and routines up.
//
// Pairing is the board's own: PAIR MY PHONE (WHISPER) shows a code, and the first time the app listens to the link iOS
// asks for it. The handheld's id is kept, and the app goes back to it whenever it opens -- iOS waits for the board to
// come into range on its own, so a link lost on a walk comes back by itself.
//
// Away from the companion, nothing is lost: the board's last state is handed back to it so it stays linked, and what
// it did (a step ticked, a routine run) waits on the phone and goes up, in order, when the companion answers again.
import { PermissionsAndroid, Platform } from "react-native";
import { BleManager, Device, State, Subscription } from "react-native-ble-plx";
import * as SecureStore from "expo-secure-store";
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { voiceFile } from "./voiceFile";
import { answerWatch, type Carried, type WatchAnswer } from "./watchTalk";   // C-197
import { sayHere } from "./mind";

const KEEP = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };   // C-57: readable in a locked pocket

const SERVICE = "DAE00001-5C0D-4E5A-8C0D-E0C0DEC0DE00";
const RX = "DAE00002-5C0D-4E5A-8C0D-E0C0DEC0DE00";   // the phone writes here
const TX = "DAE00003-5C0D-4E5A-8C0D-E0C0DEC0DE00";   // the board notifies here
const STATE_MS = 5000, COMMANDS_MS = 1500, LIST_MS = 60000, SELF_MS = 10 * 60000;
// C-197: a board waits 150 s for a talk (talk.cpp overPhone): the hub is asked for 140 of them, and the phone begins only
// with time left to hear it and think (endpoint.ts alone may take 30 s)
const BOARD_MS = 150000, HUB_MS = 140000, HERE_MS = 45000;

export type Api = <T>(path: string, body?: unknown) => Promise<T>;
export type Handheld = {
  phase: "none" | "looking" | "pairing" | "linked" | "lost";
  name: string;            // what the board calls itself
  companion: boolean;      // the companion answered the last time it was asked
  waiting: number;         // things the board did that wait for the companion
  note: string;
};

// C-82: the daemon's answer to a talk the board carried here, said on the phone's own speaker (the board shows the words).
let voice: AudioPlayer | null = null;
async function sayOnPhone(mp3Base64: string) {
  const f = voiceFile("handheld-voice", mp3Base64);
  await setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  voice?.remove();
  voice = createAudioPlayer({ uri: f.uri });
  voice.play();
}

const utf8 = new TextEncoder(), text = new TextDecoder();
const toB64 = (s: string) => { let b = ""; for (const c of utf8.encode(s)) b += String.fromCharCode(c); return btoa(b); };
const fromB64 = (s: string) => text.decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));

// C-696: iOS asks for Bluetooth by itself the first time; Android waits to be asked
async function askAndroid() {
  const P = PermissionsAndroid.PERMISSIONS;
  const want = Number(Platform.Version) >= 31 ? [P.BLUETOOTH_SCAN, P.BLUETOOTH_CONNECT] : [P.ACCESS_FINE_LOCATION];
  const said = await PermissionsAndroid.requestMultiple(want);
  if (want.some((w) => said[w] !== PermissionsAndroid.RESULTS.GRANTED)) throw new Error("The app may not use Bluetooth. Allow it in Settings, Apps, DAEMONS, Permissions.");   // DRAFT
}

class Link {
  private ble: BleManager | null = null;
  private device: Device | null = null;
  private subs: Subscription[] = [];
  private timers: ReturnType<typeof setInterval>[] = [];
  private heard = "";
  private writing: Promise<unknown> = Promise.resolve();
  private lastState: string | null = null;
  private queue: { path: string; body: unknown }[] = [];
  private api: Api | null = null;
  private id: string | null = null;
  private away: () => boolean = () => false;              // C-56: reaching the companion through n8n
  private stateAt = 0; private commandsAt = 0;
  private listeners = new Set<(h: Handheld) => void>();
  now: Handheld = { phase: "none", name: "", companion: true, waiting: 0, note: "" };

  watch(fn: (h: Handheld) => void) { this.listeners.add(fn); fn(this.now); return () => { this.listeners.delete(fn); }; }
  private set(p: Partial<Handheld>) { this.now = { ...this.now, ...p }; this.listeners.forEach((fn) => fn(this.now)); }
  // C-57: with a restore identifier, iOS keeps the handheld's connection when it closes the app in the background,
  // and opens the app again (in the background) when the board has something to say. The app then goes back to
  // the same handheld: start() reconnects to it, which iOS answers at once because it is already connected.
  private manager() {
    return (this.ble ??= new BleManager({ restoreStateIdentifier: "daemons-companion-handheld", restoreStateFunction: () => {} }));
  }

  // C-57: back at the front -- iOS paused the timers in the background, so catch up at once rather than in five seconds
  nudge() {
    if (this.now.phase !== "linked") return;
    this.stateAt = 0; this.commandsAt = 0;
    this.sendState(); this.sendCommands();
  }

  // iOS says what state Bluetooth is in a moment after the app first asks (it starts "unknown"), and asks the user's
  // permission the first time: wait for it to be on before scanning or connecting.
  // C-15: the meeting listen (beacon.ts) uses the same Bluetooth -- never while a pairing is scanning
  bluetooth(): Promise<BleManager> {
    if (this.now.phase === "looking") return Promise.reject(new Error("pairing is scanning"));
    return this.ready();
  }

  private async ready(): Promise<BleManager> {
    if (Platform.OS === "android") await askAndroid();       // C-696
    const ble = this.manager();
    return new Promise((ok, fail) => {
      const give = setTimeout(() => { sub.remove(); fail(new Error("Bluetooth did not start. Try again in a moment.")); }, 15000);
      const sub = ble.onStateChange((s) => {
        const why = s === State.PoweredOff ? "Bluetooth is off. Turn it on in Control Center, then try again."
          : s === State.Unauthorized ? "The app may not use Bluetooth. Allow it in Settings, DAEMONS companion, Bluetooth."
          : s === State.Unsupported ? "This phone has no Bluetooth the app can use." : null;
        if (s === State.PoweredOn) { clearTimeout(give); sub.remove(); ok(ble); }
        else if (why) { clearTimeout(give); sub.remove(); fail(new Error(why)); }
      }, true);
    });
  }

  // When the app opens: back to the handheld it paired with, if there is one.
  async start(api: Api, away?: () => boolean) {
    this.api = api;
    if (away) this.away = away;
    const saved = await SecureStore.getItemAsync("handheld");
    const waiting = await SecureStore.getItemAsync("handheld-waiting");
    this.deviceId = await SecureStore.getItemAsync("handheld-id");      // the board's own name, kept from its last HELLO
    if (waiting) { this.queue = JSON.parse(waiting); this.set({ waiting: this.queue.length }); }
    if (saved && this.now.phase === "none") this.connect(saved, false);
  }

  // PAIR THE HANDHELD: find a board showing the link's service, connect, and listen -- which makes iOS ask for the code.
  // target (C-176, the board tapped to the phone, "t-watch-ultra-f351d4"): that board first -- the one whose name carries
  // its id's tail; after a few seconds with none, the first board showing the service, as before.
  async pair(target?: string) {
    await this.forget(false);
    await this.unknown();                                 // another board may answer: nothing of the last one carried over
    let ble: BleManager;
    try { ble = await this.ready(); } catch (e) { return this.set({ phase: "none", note: (e as Error).message }); }
    this.set({ phase: "looking", note: target ? "Linking with the watch you tapped -- keep it close." : "Looking for the handheld. On it, open ROUTINES, WHISPER, PAIR MY PHONE." });   // DRAFT
    const tail = target?.match(/([0-9a-f]{6})$/)?.[1], since = Date.now();
    await new Promise<void>((done) => {
      const stop = setTimeout(() => { ble.stopDeviceScan(); this.set({ phase: "none", note: "No handheld nearby. Is PAIR MY PHONE open on it?" }); done(); }, 60000);
      ble.startDeviceScan([SERVICE], null, (error, found) => {
        if (error) { clearTimeout(stop); ble.stopDeviceScan(); this.set({ phase: "none", note: `Bluetooth: ${error.message}` }); return done(); }
        if (!found) return;
        const named = `${found.name ?? ""} ${found.localName ?? ""}`.toLowerCase();
        if (tail && !named.includes(tail) && Date.now() - since < 6000) return;   // not the one tapped: wait for it a moment
        clearTimeout(stop); ble.stopDeviceScan();
        this.connect(found.id, true).then(done);
      });
    });
  }

  async forget(clear = true) {
    this.drop();
    if (this.device) await this.device.cancelConnection().catch(() => {});
    this.device = null;
    if (clear) { await this.unknown(); await SecureStore.deleteItemAsync("handheld"); this.set({ phase: "none", name: "", note: "Forgotten. On the handheld, WHISPER, FORGET MY PHONES finishes it." }); }
  }

  // the board not yet known: its name, and the state last fetched for it, are forgotten until it says HELLO
  private async unknown() {
    this.deviceId = null; this.lastState = null; this.stateAt = 0;
    await SecureStore.deleteItemAsync("handheld-id").catch(() => {});
  }

  private drop() { this.subs.forEach((s) => s.remove()); this.subs = []; this.timers.forEach(clearInterval); this.timers = []; this.heard = ""; }

  private async connect(id: string, pairing: boolean) {
    try {
      const ble = await this.ready();
      this.set({ phase: pairing ? "pairing" : "lost", note: pairing ? "When iOS asks, type the code the handheld shows." : "Waiting for the handheld to come into range." });
      // no timeout: iOS keeps the connection pending until the board is near again
      const d = await ble.connectToDevice(id, { requestMTU: 247 });
      await d.discoverAllServicesAndCharacteristics();
      this.device = d;
      this.drop();
      this.subs.push(d.onDisconnected(() => { this.drop(); this.set({ phase: "lost", note: "The handheld went out of range. It links again by itself." }); this.connect(id, false); }));
      // the first listen is what makes iOS pair: the link's notes need an encrypted, authenticated connection
      this.subs.push(d.monitorCharacteristicForService(SERVICE, TX, (error, c) => {
        if (error) { if (pairing) this.set({ phase: "none", note: "The handheld was not paired: was the code right? Try again." }); return; }
        if (c?.value) this.hear(fromB64(c.value));
      }));
      this.id = id;
      this.set({ name: d.name ?? "DAEMONS companion" });
      this.say("LIST");                                   // its answer is the first proof the link is paired (hear)
      await this.sendState();
      this.timers.push(setInterval(() => this.sendState(), STATE_MS));
      this.timers.push(setInterval(() => this.sendCommands(), COMMANDS_MS));
      this.timers.push(setInterval(() => this.say("LIST"), LIST_MS));
    } catch (e) {
      this.set({ phase: pairing ? "none" : "lost", note: (e as Error).message });
    }
  }

  // One line down to the board, in pieces the connection carries, in order.
  private say(line: string) {
    const d = this.device;
    if (!d) return;
    const all = line + "\n", piece = Math.max(20, (d.mtu ?? 23) - 3);
    this.writing = this.writing.then(async () => {
      for (let at = 0; at < all.length; at += piece)
        await d.writeCharacteristicWithResponseForService(SERVICE, RX, toB64(all.slice(at, at + piece)));
    }).catch(() => {});
  }

  private hear(chunk: string) {
    if (this.now.phase !== "linked" && this.id) {         // the board answered: paired, and kept
      SecureStore.setItemAsync("handheld", this.id, KEEP).catch(() => {});
      this.set({ phase: "linked", note: "" });
    }
    this.heard += chunk;
    let at: number;
    while ((at = this.heard.indexOf("\n")) >= 0) {
      const line = this.heard.slice(0, at).trim();
      this.heard = this.heard.slice(at + 1);
      if (line) this.handle(line).catch(() => {});
    }
  }

  // C-80: the board's own name, from its HELLO, carried on every request as ?device= (the relay passes the query on)
  private deviceId: string | null = null;
  private talkParts: string[] | null = null;     // C-82: a recording arriving from the board, in base64 lines
  // The T-Watch Ultra, 2026-11-16: re-paired, it showed STARR -- the phone's own widget's daemon. Asked before the board's
  // HELLO, a path had no device=, and the app's api() named the phone's widget instead (asThisDevice). Never that: until the
  // board has said who it is, nothing is asked for it -- what it sent is kept (an Unreachable keeps it) and asked after.
  private async ask<T>(path: string, body?: unknown): Promise<T> {
    path = this.tagged(path);
    if (!/[?&]device=/.test(path)) { const e = new Error("the handheld has not said who it is yet"); e.name = "Unreachable"; throw e; }
    try { const r = await this.api!<T>(path, body); this.set({ companion: true }); return r; }
    catch (e) { this.set({ companion: false }); throw e; }
  }

  // C-181: a talk asked for, then fetched by id -- no request held open past the app's 45 s, however long the module takes;
  // the board waits up to 150 s for TALKED (the hardware lane, 2026-10-28). A companion that answers at once is taken as is.
  private async askLater<T>(path: string, body: unknown): Promise<T> {
    const until = Date.now() + HUB_MS;
    const first = await this.ask<T & { id?: string; status?: string }>(path + "?async=1", body);
    if (!first.id || first.status !== "waiting") return first;
    for (let wait = 400; Date.now() < until; wait = Math.min(wait + 200, 1500)) {
      await new Promise((ok) => setTimeout(ok, wait));
      const r = await this.ask<T & { status: string; error: string | null }>(`/api/device/talk/${first.id}`);
      if (r.status === "done") return r;
      if (r.status === "failed") return { error: r.error ?? "The answer did not come." } as T;
    }
    return { error: "The answer took too long." } as T;
  }

  private async sendState() {
    // away, n8n runs once a request: the state every half minute rather than every five seconds (docs/REMOTE.md)
    if (this.away() && Date.now() - this.stateAt < 30000) { this.sayState(); return; }
    this.stateAt = Date.now();
    try { this.lastState = JSON.stringify(await this.ask("/api/device/state?via=phone")); this.keepSelf(); await this.flush(); }
    catch { /* away from the companion: the board keeps the last state it was given */ }
    this.sayState();
  }
  // C-197: who the board's daemon is, asked for while the companion answers -- the app keeps what a GET was answered, so
  // self() has it away from home too. Again every ten minutes, and when the board carries another.
  private selfAt = 0; private selfOf = "";
  private self = async (length: "short" | "day") => {
    const path = this.tagged(`/api/self?length=${length}`);
    if (!this.deviceId) throw new Error("the handheld has not said who it is yet");
    return (await this.api!<{ text: string }>(path)).text;
  };
  private carried(): Carried { try { return JSON.parse(this.lastState ?? "null")?.daemon ?? null; } catch { return null; } }
  private keepSelf() {
    const d = this.carried(), of = `${this.deviceId} ${d?.nickname} ${d?.name}`;
    if (!d || (of === this.selfOf && Date.now() - this.selfAt < SELF_MS)) return;
    this.selfOf = of; this.selfAt = Date.now();
    Promise.all([this.self("day"), this.self("short")]).catch(() => { this.selfAt = Date.now() - SELF_MS + 60000; });   // in a minute
  }
  // The clock is the phone's own, stamped as it is sent: a state kept while the companion is away would otherwise carry
  // the hour it was fetched, and set the watch back to it every five seconds (C-71; the user, 2026-10-30)
  private sayState() {
    if (!this.lastState) return;
    const now = new Date(), s = JSON.parse(this.lastState);
    s.clock = { epoch: Math.floor(now.getTime() / 1000), offset: -now.getTimezoneOffset() };
    this.say("STATE " + JSON.stringify(s));
  }

  private async sendCommands() {
    if (this.away() && Date.now() - this.commandsAt < 10000) return;
    this.commandsAt = Date.now();
    try {
      const { commands } = await this.ask<{ commands: object[] }>("/api/device/commands?via=phone");
      commands.forEach((c) => this.say("CMD " + JSON.stringify(c)));
    } catch { /* the companion is away */ }
  }

  // What the board did, kept on the phone until the companion answers.
  // C-87: what the board reports as its whole current state (its routines, remotes, networks, battery) is kept once --
  // the latest; what it did (ticks, meetings, results) is kept every time, in order.
  private tagged(path: string) {
    return this.deviceId && !/[?&]device=/.test(path) ? path + (path.includes("?") ? "&" : "?") + "device=" + encodeURIComponent(this.deviceId) : path;
  }
  private async later(path: string, body: unknown) {
    path = this.tagged(path);                             // kept under the board that sent it, whichever is linked later
    if (/\/api\/device\/(routines|remotes|networks|battery|listen)(\?|$)/.test(path)) this.queue = this.queue.filter((q) => q.path !== path);
    this.queue.push({ path, body });
    await SecureStore.setItemAsync("handheld-waiting", JSON.stringify(this.queue), KEEP);
    this.set({ waiting: this.queue.length });
  }
  private async flush() {
    while (this.queue.length) {
      // C-87: a report the companion answers NO to is done with; only being out of reach keeps it (and the rest)
      try { await this.ask(this.queue[0].path, this.queue[0].body); }
      catch (e) { if ((e as Error)?.name === "Unreachable") throw e; }
      this.queue.shift();
      await SecureStore.setItemAsync("handheld-waiting", JSON.stringify(this.queue), KEEP);
      this.set({ waiting: this.queue.length });
    }
  }

  private async handle(line: string) {
    const [word] = line.split(" ", 1), rest = line.slice(word.length + 1);
    if (word === "TALKWAV") { this.talkParts = []; return; }
    if (word === "TW") { this.talkParts?.push(rest); return; }
    if (word === "TALKEND") {                             // C-82: the board talked away from Wi-Fi; the phone carries it
      const parts = this.talkParts; this.talkParts = null;
      if (!parts) return;
      let r: { answer?: string | null; heard?: string | null; error?: string | null; audioBase64?: string | null };
      const began = Date.now();
      try { r = await this.askLater("/api/ai/talk", { audioBase64: parts.join(""), audioMime: "audio/wav" }); }
      catch { r = { error: "The companion did not answer." }; }
      // C-197: the hub first, always; what it could not answer, this phone does
      let here: WatchAnswer | null = null;
      if (r.error && !r.answer && Date.now() - began < BOARD_MS - HERE_MS) {
        here = await answerWatch({ device: this.deviceId ?? "", parts, carried: this.carried(), self: this.self })
          .catch((e) => ({ heard: null, answer: null, error: (e as Error).message }));
        r = here;
      }
      this.say("TALKED " + JSON.stringify({ answer: r.answer ?? null, heard: r.heard ?? null, error: r.error ?? null, audio: false }));
      if (r.audioBase64) await sayOnPhone(r.audioBase64).catch(() => {});
      else if (here?.answer) sayHere(here.answer);
      return;
    }
    if (word === "ASK") {
      // C-473 (the user, 2026-11-22: "via the phone"): away, the board's own requests went through the relay, 3-9 s each,
      // and it froze on them; the phone reaches home on the tailnet at once, so it carries them. ANSWER n code [body]:
      // 0 is "not reached" (the board tries the relay), any other refusal 500, as the board needs only ok or not.
      const m = /^(\d+) (GET|POST) (\/api\/\S+)(?: (.*))?$/.exec(rest);
      if (!m) return;
      const [, n, method, path, raw] = m;
      try {
        const body = method === "POST" ? JSON.parse(raw || "{}") : undefined;
        this.say(`ANSWER ${n} 200 ${JSON.stringify((await this.ask<unknown>(path, body)) ?? {})}`);
      } catch (e) {
        this.say(`ANSWER ${n} ${(e as Error)?.name === "Unreachable" ? 0 : 500}`);
      }
      return;
    }
    if (word === "HELLO") {
      const id = rest.split(" ")[3];
      if (id && /^[a-z0-9][a-z0-9-]{2,47}$/.test(id) && id !== this.deviceId) {
        this.deviceId = id;
        await SecureStore.setItemAsync("handheld-id", id, KEEP).catch(() => {});
        // newly known: its own state and picture at once, over whatever it was shown before
        this.stateAt = 0; await this.sendState();
        try { this.say("ART " + JSON.stringify(await this.ask("/api/device/art"))); } catch { /* it asks again */ }
      }
    } else if (word === "TICK" || word === "UNTICK") {
      const step = Number(rest);
      const [path, body] = word === "TICK" ? ["/api/device/ticks", { steps: [step] }] : ["/api/device/untick", { step }];
      try {
        await this.flush();
        const r = await this.ask<{ state: object; celebrate?: string }>(path, body);
        if (r.celebrate) this.say("CELEBRATE " + r.celebrate);
        this.lastState = JSON.stringify(r.state);
        this.sayState();
      } catch {
        await this.later(path, body);
        if (word === "TICK") this.say("CELEBRATE step");    // heard now; the companion learns it when it is back
      }
    } else if (word === "ART?") {
      try { this.say("ART " + JSON.stringify(await this.ask("/api/device/art"))); } catch { /* asked again later */ }
    } else if (word === "PARTYART?") {                      // C-149: a party daemon's picture for the CASINO's reels, by its slot
      const slot = parseInt(rest, 10);                      // (the cable's usb_bridge.py answers the same; without it, drawn pieces)
      const sp = /^s(\d{1,4})$/.exec(rest.trim());         // C-158: or "s<species>", a reel's daemon seen in the game
      const path = sp ? `/api/device/art?species=${sp[1]}` : slot >= 0 && slot <= 5 ? `/api/device/art?slot=${slot}` : null;
      if (path)
        try { this.say("PARTYART " + JSON.stringify(await this.ask(path))); } catch { /* the reel keeps its piece */ }
    } else if (word === "INTERACT") {
      const [kind, ...detail] = rest.split(" ");
      try {
        await this.flush();
        const r = await this.ask<{ song?: object }>("/api/device/interact", { kind, detail: detail.join(" ") });
        if (r?.song) this.say("SONG " + JSON.stringify(r.song));   // C-479: a TRAIN, sung on the board as it knows it
        await this.sendState();
      }
      catch { await this.later("/api/device/interact", { kind, detail: detail.join(" ") }); }
    } else if (word === "LISTEN") {                         // C-15: one listen of the board's meeting radio
      const [started, devices, beacons] = rest.split(" ").map(Number);
      await this.ask("/api/device/listen", { started, devices, beacons }).catch(() => this.later("/api/device/listen", { started, devices, beacons }));
    } else if (word === "MET") {                            // C-15: a companion the board heard nearby
      const [species, peer, how, hops] = rest.split(" ");      // C-72: over LoRa, and how far; C-176: by touch (nfc)
      const met = { species, peer, ...(how ? { how } : {}), ...(hops ? { hops: Number(hops) } : {}) };
      try { await this.ask("/api/device/met", met); } catch { await this.later("/api/device/met", met); }
    } else if (word === "BATTERY") {                        // C-104: the board's charge, through the phone
      const [percent, mv, ch, full, usb] = rest.split(" ").map(Number);
      const b = { percent, mv, charging: ch === 1, full: full === 1, usb: usb === 1 };
      try { await this.ask("/api/device/battery", b); } catch { /* the next one is sent within ten minutes */ }
    } else if (word === "BEACON") {                         // C-15: the board's own tag, so it is never a meeting
      try { await this.ask("/api/device/beacon", { peer: rest }); } catch { await this.later("/api/device/beacon", { peer: rest }); }
    } else if (word === "RESULT") {
      await this.ask("/api/device/results", JSON.parse(rest)).catch(() => this.later("/api/device/results", JSON.parse(rest)));
    } else if (word === "ROUTINES" || word === "REMOTES" || word === "NETWORKS") {
      await this.ask("/api/device/" + word.toLowerCase(), JSON.parse(rest)).catch(() => this.later("/api/device/" + word.toLowerCase(), JSON.parse(rest)));
    }
  }
}

export const handheld = new Link();
