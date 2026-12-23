// The page the game plays in, on the phone: the emulator, the controller drawn under it, and a few words to and from the
// app (C-753: out of screens/game/Game.tsx, which speaks to it).
const CDN = "https://cdn.emulatorjs.org/4.2.3/data/";       // the playground's EmulatorJS, the same version

// C-263: the controller, drawn under the game while it plays -- each button with what it is in the game (A, B, L, R,
// START, SELECT); the Pocket Taco's own shape, its M buttons the shoulders
const TACO = `<svg viewBox="0 0 400 190" xmlns="http://www.w3.org/2000/svg" font-family="ui-monospace,Menlo,monospace" font-weight="700">
<rect x="4" y="26" width="392" height="160" rx="46" fill="#1b1e26" stroke="#3a3f4a" stroke-width="3"/>
<rect x="34" y="8" width="70" height="26" rx="10" fill="#2a2e38" stroke="#3a3f4a" stroke-width="2"/><text x="69" y="26" fill="#c9ccd3" font-size="14" text-anchor="middle">L</text>
<rect x="296" y="8" width="70" height="26" rx="10" fill="#2a2e38" stroke="#3a3f4a" stroke-width="2"/><text x="331" y="26" fill="#c9ccd3" font-size="14" text-anchor="middle">R</text>
<path d="M68 72h26v26h26v26h-26v26h-26v-26h-26v-26h26z" fill="#3a3f4a"/>
<g fill="#3a3f4a"><circle cx="320" cy="72" r="17"/><circle cx="288" cy="104" r="17"/><circle cx="352" cy="104" r="17"/><circle cx="320" cy="136" r="17"/></g>
<g fill="#c9ccd3" font-size="14" text-anchor="middle"><text x="320" y="77">R</text><text x="288" y="109">L</text><text x="352" y="109">B</text><text x="320" y="141">A</text></g>
<g fill="#2a2e38" stroke="#3a3f4a" stroke-width="2"><rect x="150" y="140" width="40" height="14" rx="7"/><rect x="210" y="140" width="40" height="14" rx="7"/></g>
<g fill="#8b90a0" font-size="9" text-anchor="middle"><text x="170" y="170">SELECT</text><text x="230" y="170">START</text></g>
</svg>`;

// The page: the emulator, and a few words to and from the app
export const PAGE = `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<style>html,body{margin:0;height:100%;background:#0f1115;overflow:hidden}#game{width:100%;height:100%}
body.pad #game{height:50%}#taco{display:none}
body.pad #taco{display:flex;height:50%;flex-direction:column;align-items:center;justify-content:center;gap:12px;
  color:#8b90a0;font:11px ui-monospace,Menlo,monospace;letter-spacing:1px;text-align:center}
#taco svg{width:min(86%,420px);height:auto}
body.own #game{height:100%}body.own #taco{display:none}</style></head>
<body><div id="game"></div><div id="taco">${TACO}<div>THE CONTROLLER PLAYS THE GAME · DRAFT</div></div><script>
const ctxs = []; const AC = window.AudioContext || window.webkitAudioContext;   // every sound context, to wake on a touch
if (AC) { const W = function (...a) { const c = new AC(...a); ctxs.push(c); return c; }; W.prototype = AC.prototype;
  window.AudioContext = W; window.webkitAudioContext = W; }
let muted = false;                                         // C-260: put away beside the companion, and muted while so
const wake = () => { if (!muted) ctxs.forEach((c) => { if (c.state !== "running") c.resume().catch(() => {}); }); };
["touchstart", "touchend", "mousedown", "keydown"].forEach((e) => document.addEventListener(e, wake, true));
const say = (m) => window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(m));
// C-257: what EmulatorJS warns of reaches the app, so a failed start says why (C-268: in DEVELOPER MODE's LOGS) -- the
// message as well as where, since WebKit's stack names only the place
["warn", "error"].forEach((k) => { const o = console[k].bind(console); console[k] = (...a) => { o(...a);
  const t = a.map((x) => x && x.stack ? (x.message ? x.message + " @ " : "") + x.stack : String(x)).join(" "); say({ kind: "log", text: t.slice(0, 600) }); }; });
// C-268: the app's web view has no MediaRecorder, and EmulatorJS's settings menu asks it which video it can record before
// the game is shown -- the start threw there ("Failed to start game", a moment, until C-257's rescue drew it). Recording is
// never offered here; the question is answered "none"
if (typeof window.MediaRecorder === "undefined") window.MediaRecorder = { isTypeSupported: () => false };
// and whatever else in that menu this web view cannot do: the menu goes short of it, and the game still starts (the error
// kept, in LOGS)
let EJSclass;
Object.defineProperty(window, "EmulatorJS", { configurable: true, get: () => EJSclass, set: (C) => { EJSclass = C;
  try { const menu = C.prototype.setupSettingsMenu;
    C.prototype.setupSettingsMenu = function () { try { return menu.apply(this, arguments); }
      catch (e) { console.warn("EmulatorJS's settings menu stopped short: " + (e && e.message), e); if (!this.settings) this.settings = {}; } };
  } catch (e) {} } });
const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
const g = () => window.EJS_emulator && window.EJS_emulator.gameManager;
let last = "";
// C-261: the save as it lands -- the game's save memory read each second, and a save taken once it has held still for
// two (the game writes its sectors over a second or so; a read in the middle of that is never taken)
let seen = null, still = 0;
const same = (a, b) => { if (!a || !b || a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
setInterval(() => { try { const E = window.EJS_emulator, b = !E || E.paused || !g() ? null : g().getSaveFile(); if (!b || !b.length) return;
  if (!same(b, seen)) { seen = b.slice(); still = 0; return; }
  if (++still !== 2) return;
  const s = b64(b); if (s !== last) { last = s; say({ kind: "save", b64: s, why: "saved" }); } } catch (e) {} }, 1000);
window.takeSave = (why) => { try { const b = g() && g().getSaveFile(); if (!b || !b.length) return; const s = b64(b);
  if (s !== last || why === "leave") { last = s; say({ kind: "save", b64: s, why }); } } catch (e) { say({ kind: "error", text: String(e) }); } };
const writeSave = (s) => { const m = g(), p = m.getSaveFilePath(); let dir = "";
  for (const part of p.split("/").slice(0, -1).filter(Boolean)) { dir += "/" + part; if (!m.FS.analyzePath(dir).exists) m.FS.mkdir(dir); }
  if (m.FS.analyzePath(p).exists) m.FS.unlink(p); m.FS.writeFile(p, unb64(s)); m.loadSaveFiles(); last = s; seen = unb64(s); still = 0; };
window.putSave = (s) => { try { writeSave(s); g().restart(); } catch (e) { say({ kind: "error", text: String(e) }); } };
window.putFlash = (s) => { try { writeSave(s); } catch (e) { say({ kind: "error", text: String(e) }); } };
// C-261: SYNC into the running game -- the game as mGBA keeps it, out to the app, and back with SYNC's bytes in it
// C-493: the screen as the emulator draws it, for the hub's IN PLAY -- only while it runs (a paused core never answers)
window.takeFrame = (id) => { const E = window.EJS_emulator, m = g();
  if (!E || E.paused || !m || !m.screenshot) return say({ kind: "frame", id, error: "not running" });
  let done = false; const t = setTimeout(() => { if (!done) { done = true; say({ kind: "frame", id, error: "no screenshot" }); } }, 2000);
  try { Promise.resolve(m.screenshot()).then((u8) => { if (done) return; done = true; clearTimeout(t); say({ kind: "frame", id, b64: b64(u8), type: "image/png" }); },
    (e) => { if (!done) { done = true; clearTimeout(t); say({ kind: "frame", id, error: String(e) }); } }); }
  catch (e) { done = true; clearTimeout(t); say({ kind: "frame", id, error: String(e) }); } };
window.snapshot = (id) => { try { say({ kind: "state", id, b64: b64(g().getState()) }); } catch (e) { say({ kind: "state", id, error: String(e) }); } };
window.restore = (id, st, s) => { try { g().loadState(unb64(st)); writeSave(s); say({ kind: "restored", id, ok: true }); }
  catch (e) { say({ kind: "restored", id, ok: false, error: String(e) }); } };
// C-265: whether the app wants the game running. Back from another Space, the background or the lock screen, a game the
// app still wants running plays again, and a button held down when the touch was lost is let go -- before this, the
// screen's buttons could stop moving anything until the game was left and started again
let want = false;
const release = () => { for (let i = 0; i < 16; i++) { try { g().simulateInput(0, i, 0); } catch (e) {} } };
const back = () => { const E = window.EJS_emulator; wake(); if (want && E && E.started && E.paused) { try { E.play(); } catch (e) {} } };
window.pauseGame = () => { want = false; try { window.takeSave("leave"); window.EJS_emulator.pause(); } catch (e) {} };
window.playGame = () => { want = true; try { window.EJS_emulator.play(); } catch (e) {} };
document.addEventListener("visibilitychange", () => { if (document.hidden) release(); else back(); });
window.addEventListener("pageshow", back); window.addEventListener("focus", back);
window.addEventListener("blur", release);
["touchstart", "mousedown"].forEach((e) => document.addEventListener(e, back, true));
let volume = null;
window.muteGame = (on) => { const E = window.EJS_emulator; muted = on;
  try { if (on) { if (volume === null) volume = E.volume; E.setVolume(0); } else { E.setVolume(volume ?? 0.5); volume = null; } }
  catch (e) { ctxs.forEach((c) => { try { on ? c.suspend() : c.resume(); } catch (x) {} }); }
  if (!on) wake(); };
window.EJS_player = "#game"; window.EJS_core = "gba"; window.EJS_gameUrl = "daemons.gba"; window.EJS_gameName = "daemons";
window.EJS_pathtodata = "${CDN}"; window.EJS_startOnLoaded = true; window.EJS_backgroundColor = "#0f1115";
window.EJS_Buttons = { netplay: false, exitEmulation: false, saveState: false, loadState: false, screenRecord: false };
// the on-screen controls wherever there is a touch screen: EmulatorJS draws them only for a phone it knows, and an iPad
// says it is a Mac (the user, 2026-10-28: "on the ipad ... there was no on screen controls")
const touchy = navigator.maxTouchPoints > 1;
window.EJS_defaultOptions = touchy ? { webgl2Enabled: "enabled", "virtual-gamepad": "enabled" } : { webgl2Enabled: "enabled" };
// C-234: a controller held (the GameSir Pocket Taco clips over the phone's lower half): the game in the top half, the
// screen's own controls hidden; taken off, back as before. C-263: the app reads the controller (GameController) and hands
// its buttons in -- a web view's Gamepad API never hears it -- and CONTROLLER above the game chooses it by hand
let tacoOn = false, nativePad = false;
const pads = () => !nativePad && Array.from((navigator.getGamepads && navigator.getGamepads()) || []).some((x) => x && x.connected);
window.setTaco = (on) => { tacoOn = on; layout(); };
window.setOwnPad = (on) => { document.body.classList.toggle("own", on); if (on) tacoOn = true; layout(); };   // C-696: the buttons are the device's own: no controller drawn, and the game on the whole screen
window.padInput = (b, v) => { try { g().simulateInput(0, b, v); } catch (e) {} };
window.useNativePad = () => { nativePad = true;                       // the app reads it: the page never reads it twice
  try { Object.defineProperty(navigator, "getGamepads", { value: () => [], configurable: true }); } catch (e) {} };
const layout = () => { const held = tacoOn || pads(); document.body.classList.toggle("pad", held);
  try { window.EJS_emulator.changeSettingOption("virtual-gamepad", held || !touchy ? "disabled" : "enabled"); } catch (e) {}
  try { window.EJS_emulator.handleResize(); } catch (e) {}
  say({ kind: "pad", held }); };
window.addEventListener("gamepadconnected", layout); window.addEventListener("gamepaddisconnected", layout);
// C-257: a page EmulatorJS's settings cannot be kept by (the Mac's web view refuses file:// storage) keeps none, rather
// than its start throwing on the read
window.EJS_disableLocalStorage = (() => { try { localStorage.setItem("ejs-probe", "1"); localStorage.removeItem("ejs-probe"); return false; } catch (e) { return true; } })();
let begun = false;
// A on X and B on Z, as mGBA and the emulators the user plays on have them (the user, 2026-11-01: "I like A to be X and B
// to be Z"); EmulatorJS's own are the other way round. Its defaults (for RESET) and the keys it has (its own, or kept
// from before) swapped once, while they are still its old ones -- a key the player set by hand later is never undone.
const abSwap = () => { const E = window.EJS_emulator, c = E && E.controls && E.controls[0], d = E && E.defaultControllers && E.defaultControllers[0];
  if (d && d[0] && d[8] && d[0].value === "x" && d[8].value === "z") { d[0].value = "z"; d[8].value = "x"; }
  let done = false; try { done = localStorage.getItem("daemons-ab") === "x"; } catch (e) {}
  if (done || !c || !c[0] || !c[8] || c[0].value !== 88 || c[8].value !== 90) return;   // 88 x, 90 z, once looked up
  c[0].value = 90; c[8].value = 88;
  try { E.checkGamepadInputs(); } catch (e) {} try { E.saveSettings(); } catch (e) {}
  try { localStorage.setItem("daemons-ab", "x"); } catch (e) {} };
const begin = () => { if (begun) return; begun = true; say({ kind: "started" });
  try { abSwap(); } catch (e) {} try { speed(); } catch (e) {} try { layout(); } catch (e) {} };
window.EJS_onGameStart = () => begin();
// C-257: EmulatorJS's start can throw after the core is already running (the music plays) -- then it shows "Failed to
// start game", never draws the game and never says it started. Frames moving mean it did: its last steps are done here.
const rescue = setInterval(() => { const E = window.EJS_emulator; let f = 0;
  try { f = Number(g().getFrameNum()) || 0; } catch (e) {}
  if (begun) { clearInterval(rescue); return; }
  if (f < 30 || !E || E.started) return;
  clearInterval(rescue);
  const steps = [() => { if (E.textElem) { E.textElem.remove(); E.textElem = null; } },
    () => { E.game.classList.remove("ejs_game"); E.game.classList.add("ejs_canvas_parent"); if (!E.canvas.parentNode) E.game.appendChild(E.canvas); },
    () => { E.failedToStart = false; E.started = true; E.paused = false; },
    () => { if (E.touch) E.virtualGamepad.style.display = ""; }, () => E.handleResize(), () => E.menu.open()];
  steps.forEach((s) => { try { s(); } catch (e) {} });
  say({ kind: "rescued" }); begin(); }, 1000);
// How fast it runs: frames drawn a second (the screen's pace; Low Power Mode holds it at 30) and frames the core ran
const speed = () => { let drawn = 0, t0 = performance.now(), f0 = null;
  const tick = () => { drawn++; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  setInterval(() => { const t = performance.now(), s = (t - t0) / 1000; let f = null;
    try { f = g().getFrameNum(); } catch (e) {}
    say({ kind: "speed", drawn: Math.round(drawn / s), ran: f !== null && f0 !== null ? Math.round((f - f0) / s) : null,
          sound: ctxs.map((c) => c.state).join(",") });
    drawn = 0; t0 = t; f0 = f; back();
    // C-263: the screen's own controls kept where they belong -- a start that stopped short of showing them left the
    // iPad with none (C-235, C-257)
    try { const E = window.EJS_emulator; if (touchy && !document.body.classList.contains("pad") && E.virtualGamepad.style.display === "none" && !E.virtualGamepad.style.opacity)
      E.changeSettingOption("virtual-gamepad", "enabled"); } catch (e) {} }, 3000); };
window.onerror = (m) => say({ kind: "error", text: String(m) });
const s = document.createElement("script"); s.src = "${CDN}loader.js"; document.body.appendChild(s);
</script></body></html>`;
