// C-475: IN THIS BROWSER (DRAFT) -- a board plugged into the computer this page is open on, flashed over Web Serial with
// Espressif's own esptool-js (vendor/), no HANDS and no PlatformIO. In order: the board is asked what it is (its HELLO);
// its chip, MAC and flash are read; it is started again; the hub says what may be written to it (server/src/site/boards.ts,
// hub/boards.py's rules); and only a YES writes it. Each piece is checked in the flash by its MD5, and the board's own
// settings are never written over. Every word DRAFT.
const USB_OWN = 0x303a;                                // Espressif's: the chip's own USB, not a serial bridge's
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const HELLO = /HELLO daemons-companion (\S+)[ \r\n]/;

// `serial` is navigator.serial; `load` brings esptool-js; `ask` is the hub's API; `build` its bytes; `draw` redraws the
// card at each step, and `moved` its bar as it writes
export function flasher({ serial, load, ask, build, draw, moved = () => {}, pause = sleep }) {
  const s = { step: "idle", say: "", port: null, board: null, offer: null, choose: null, done: 0, error: null };
  const to = (step, say, more = {}) => { Object.assign(s, { step, say, ...more }); draw(); };
  const info = (p) => p.getInfo?.() ?? {};

  // a chip on its own USB can leave and come back when it restarts, as another SerialPort: the same maker and product
  async function opened(open) {
    for (let i = 0; ; i++) {
      try { return await open(s.port); }
      catch (e) {
        if (i >= 12) throw new Error(`the board's port did not open: ${e.message} -- is something else (the bridge) using it?`);
        await pause(500);
        const a = info(s.port), same = (await serial.getPorts()).filter((p) => info(p).usbVendorId === a.usbVendorId && info(p).usbProductId === a.usbProductId);
        if (same.length === 1) s.port = same[0];       // with two alike, only the one chosen is tried
      }
    }
  }

  async function hello(ms) {
    await opened((p) => p.open({ baudRate: 115200 }));
    const port = s.port;
    // behind a serial bridge DTR and RTS are the chip's boot and reset pins: both let go (firmware/esp32/boardport.py)
    if (info(port).usbVendorId !== USB_OWN) await port.setSignals({ dataTerminalReady: false, requestToSend: false }).catch(() => {});
    const reader = port.readable.getReader(), text = new TextDecoder();
    let got = "", late = false;
    const timer = setTimeout(() => { late = true; reader.cancel().catch(() => {}); }, ms);
    try {
      while (!late) {
        const { value, done } = await reader.read();
        if (value) got = (got + text.decode(value, { stream: true })).slice(-4096);
        const m = got.match(HELLO);
        if (m) return m[1];
        if (done) break;
      }
    } catch { /* unplugged, or restarting: it said nothing */ }
    finally { clearTimeout(timer); await reader.cancel().catch(() => {}); reader.releaseLock(); await port.close().catch(() => {}); }
    return null;
  }

  // one esptool session: the chip in its bootloader, `work` done, the chip started again whatever happened
  async function session(baudrate, work) {
    const { ESPLoader, Transport } = await load();
    let transport, loader;
    await opened(async (p) => {                         // proved free first: ESPLoader's own failure does not say why
      await p.open({ baudRate: 115200 }); await p.close();
    });
    try {
      transport = new Transport(s.port, false);
      loader = new ESPLoader({ transport, baudrate, romBaudrate: 115200 });
      await loader.main();
      const board = { mac: await loader.chip.readMac(loader), chip: loader.chip.CHIP_NAME, flash: parseInt(await loader.detectFlashSize() ?? "0", 10),
                      native: info(s.port).usbVendorId === USB_OWN };
      return await work(loader, board);
    } finally {
      if (loader?.chip) await restart(loader, transport).catch(() => {});
      await transport?.disconnect().catch(() => {});
    }
  }
  // esptool-js's hard reset only lets RTS go; and an S3 on its own USB can be left waiting for a download, so its flag is
  // cleared and its watchdog restarts it (firmware/esp32/s3reset.py: the same registers, the same values)
  async function restart(loader, transport) {
    if (loader.chip.CHIP_NAME === "ESP32-S3" && info(s.port).usbVendorId === USB_OWN) {
      const RTC = 0x60008000;
      await loader.writeReg(0x6000812c, 0, 0x1);
      await loader.writeReg(RTC + 0xb0, 0x50d83aa1);
      await loader.writeReg(RTC + 0x9c, 2000);
      await loader.writeReg(RTC + 0x98, ((1 << 31) | (5 << 28) | (1 << 8) | 2) >>> 0);
      await loader.writeReg(RTC + 0xb0, 0);
      await pause(500);
    } else {
      await transport.setDTR(false); await transport.setRTS(true); await pause(100); await transport.setRTS(false);
    }
  }

  async function decide(env) {
    const d = await ask("boards/ask", { board: s.board, env });
    if (d.env) return to("offer", "", { offer: d, choose: null });
    if (d.choose?.length) return to("choose", d.error, { choose: d.choose });
    to("failed", "", { error: d.error, offer: null, choose: null });
  }
  const guarded = async (work) => {
    try { await work(); }
    catch (e) { to("failed", "", { error: e?.message ?? String(e), offer: null, choose: null }); }
  };

  return {
    state: s,
    busy: () => ["hello", "read", "write", "after"].includes(s.step),
    // the browser's own list of ports opens only from a press, so it is asked for before anything else
    async connect() {
      if (this.busy()) return;
      let port;
      try { port = await serial.requestPort(); } catch { return; }       // the list closed with nothing chosen
      Object.assign(s, { port, board: null, offer: null, choose: null, error: null, done: 0 });
      return guarded(async () => {
        to("hello", "Asking the board what it is…");
        const said = await hello(8000);
        to("read", `It says ${said ?? "nothing"}. Reading its chip…`);
        s.board = { ...await session(115200, async (_, b) => b), said };
        await decide(null);
      });
    },
    name: (env) => guarded(() => decide(env)),
    async flash() {
      if (s.step !== "offer") return;
      const { env, build: b } = s.offer, { mac } = s.board;
      return guarded(async () => {
        to("write", "Fetching the build from the hub…", { done: 0 });
        const bytes = await build("boards/build", { board: s.board, env });
        const sha = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((x) => x.toString(16).padStart(2, "0")).join("");
        if (sha !== b.sha256) throw new Error("the build is not the one offered (a newer one may be out) -- nothing was written; connect it again");
        const files = []; let from = 0;
        for (const p of b.parts) { files.push({ address: p.at, data: bytes.slice(from, from + p.size) }); from += p.size; }
        to("write", "Connecting…");
        await session(b.baud, async (loader, now) => {
          if (now.mac !== mac) throw new Error("another board answered -- nothing was written");
          let i = 0; const before = b.parts.map((_, n) => b.parts.slice(0, n).reduce((t, p) => t + p.size, 0));
          to("write", "Writing. Leave it plugged in, and this page open.");
          await loader.writeFlash({ fileArray: files, flashSize: "keep", flashMode: "keep", flashFreq: "keep", eraseAll: false, compress: true,
            calculateMD5Hash: () => b.parts[i++].md5,                     // asked once a piece, in order
            reportProgress: (n, written, total) => { s.done = (before[n] + b.parts[n].size * (written / total)) / b.size; moved(s.done); } });
        });
        to("after", "Written and checked. Waiting for it to say hello…", { done: 1 });
        const said = await hello(20000);
        await ask("boards/flashed", { board: { ...s.board, said: said ?? s.board.said }, env });
        to("done", said ? `${said} is running the new build.` : "Written and checked, but it has not said hello yet -- press its RST button once.", { offer: null });
      });
    },
    clear() { if (!this.busy()) to("idle", "", { port: null, board: null, offer: null, choose: null, error: null }); },
  };
}

// THE ENGINE ROOM's card, and its buttons
export function flash({ api, esc, key, builds, redraw }) {
  const serial = globalThis.navigator?.serial;
  const post = (path, body) => fetch(`/api/engine/${path}`, { method: "POST", body: JSON.stringify(body),
    headers: { "content-type": "application/json", ...(key() ? { "x-daemons-key": key() } : {}) } });
  const f = serial && flasher({
    serial, load: () => import("./vendor/esptool-js.js"), draw: redraw,
    moved: (done) => { const bar = document.getElementById("webflash-bar"); if (bar) bar.value = done; },
    ask: (path, body) => api(`/api/engine/${path}`, body),
    build: async (path, body) => {
      const r = await post(path, body);
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `the hub said ${r.status}`);
      return new Uint8Array(await r.arrayBuffer());
    },
  });
  if (f) window.addEventListener("beforeunload", (e) => { if (f.busy()) e.preventDefault(); });
  const name = (env) => builds.find(([e]) => e === env)?.[1] ?? env;

  function inside(hub) {
    if (!serial) {
      const there = hub?.https ? ` <a href="https://${esc(hub.https)}/admin/#devices">${esc(hub.https)}</a>` : "";
      return globalThis.isSecureContext === false
        ? `<p class="small">A browser reaches a board only from a page on HTTPS. Open THE ENGINE ROOM at${there || " its HTTPS address"}, in Chrome or Edge on a computer.</p>`
        : `<p class="small">This browser cannot reach a board: Chrome or Edge on a computer can. Safari and phones cannot; use ON THE CABLE.</p>`;
    }
    const s = f.state, b = s.board;
    const what = b ? `<div class="small faint mono">${esc(b.mac)} · ${esc(b.chip)} · ${esc(b.flash)} MB</div>` : "";
    if (f.busy()) return `<p role="status">${esc(s.say)}</p>${what}${s.step === "write" ? `<progress id="webflash-bar" max="1" value="${s.done.toFixed(3)}" style="width:100%" aria-label="how much is written"></progress>` : ""}`;
    const again = `<button class="btn" data-act="webconnect">${s.step === "idle" ? "CONNECT A BOARD" : "ANOTHER BOARD"}</button>`;
    if (s.step === "offer") return `<p>${b.said ? `It says it is <b>${esc(b.said)}</b>.` : "It says nothing."} Write the <b>${esc(name(s.offer.env))}</b> build
        <span class="mono">${esc(s.offer.commit.slice(0, 7))}</span>? Its own settings are kept.</p>${what}
      <div class="row" style="margin-top:8px"><button class="btn danger" data-act="webflash">YES, FLASH</button><button class="btn quiet" data-act="webclear">NO</button></div>`;
    if (s.step === "choose") return `<p class="warm">${esc(s.say)}</p>${what}<p class="small">Only when you are sure: the wrong build replaces what it had.</p>
      <div class="row">${s.choose.map((e) => `<button class="btn" data-act="webname" data-env="${esc(e)}">${esc(name(e))}</button>`).join("")}<button class="btn quiet" data-act="webclear">LEAVE IT</button></div>`;
    return `${s.step === "done" ? `<p class="good" role="status">${esc(s.say)}</p>${what}` : s.step === "failed" ? `<p class="bad" role="alert">${esc(s.error)}</p>${what}<p class="small">If its screen stays dark, press its RST button once.</p>` : ""}
      <div class="row" style="margin-top:8px">${again}</div>`;
  }
  return {
    async card() {
      const hub = await api("/api/engine/boards").catch(() => null);
      if (!hub) return "";                              // a hub from before this
      return `<div class="card"><p class="eyebrow">IN THIS BROWSER</p>
        <p class="small">A board plugged into this computer. Stop anything holding its port (the bridge) first. It restarts once to be read; nothing is written until you say so.</p>
        ${inside(hub)}</div>`;
    },
    acts: {
      webconnect: () => { void f.connect(); },
      webname: (d) => f.name(d.env),
      webflash: () => { void f.flash(); },
      webclear: () => f.clear(),
    },
  };
}
