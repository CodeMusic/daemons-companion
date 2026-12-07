// C-648: THE HOARD's site (the user, 2026-11-30): the household's gallery, signed into directly with a passkey.
//   THE WAY IN   a passkey; the first time, the one-time code a keeper gave (THE ENGINE ROOM, THE HOARD, MEMBERS).
//                On a page that is not secure (plain http at home) a passkey cannot be made, so the hub's pairing code.
//   THE GALLERY  everything this person may read: ALL, MINE, SHARED, MADE (the creations) and the QUEUE.
//   ONE THING    looked at whole; the versions made of it as tabs, swiped through; the SPELLS that can be cast on it,
//                each a name with what it does on hover (or after its dash on a narrow screen); download; delete.
//   WEAVE        several pictures picked, cast as one.
//   A FRIEND     (C-613) someone from outside the household, invited with a member's invite code: they type it once with
//                their name and make a passkey; signed in, a gallery of only what is shared with them.
// The page holds nothing of anyone's: it asks the hub, with this browser's own key. Every word DRAFT.
const NAME = "THE AETHER";           // the containing site (the user's choice, 2026-11-30): THE HOARD, FIND MY DAEMON, FRIENDS
const PART = "THE HOARD";            // this part of it: the household's files
const KEY = "hoard.key";
const keyNow = () => { try { return localStorage.getItem(KEY) || localStorage.getItem("engine-room.key"); } catch { return null; } };
const keep = (k) => { try { k ? localStorage.setItem(KEY, k) : localStorage.removeItem(KEY); } catch { /* a private window */ } };
const FKEY = "aether.friend";        // C-613: a friend's own sign-in -- never a paired key
const friendNow = () => { try { return localStorage.getItem(FKEY); } catch { return null; } };
const keepFriend = (k) => { try { k ? localStorage.setItem(FKEY, k) : localStorage.removeItem(FKEY); } catch { /* a private window */ } };

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

class Out extends Error {}
async function api(path, body, raw) {
  const headers = {}, k = keyNow();
  if (k) headers.authorization = `Bearer ${k}`;
  if (body !== undefined && !raw) headers["content-type"] = "application/json";
  let r;
  try { r = await fetch(path, body === undefined ? { headers } : { method: "POST", headers, body: raw ? body : JSON.stringify(body) }); }
  catch { throw new Error("the hub is not answering"); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 || (r.status === 403 && /paired key|pair this/.test(j.error ?? ""))) throw new Out(j.error ?? "sign in");
  if (!r.ok) throw new Error(j.error ?? `the hub said ${r.status}`);
  return j;
}
let toastTimer = 0;
function toast(t) { const el = $("toast"); el.textContent = t; el.classList.add("on"); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("on"), 4200); }

// ---- what things look like ----
const looksOf = (mime = "") => mime.startsWith("image/") ? "image" : mime.startsWith("video/") ? "video" : mime.startsWith("audio/") ? "audio"
  : mime.startsWith("text/") || /json|markdown|xml/.test(mime) ? "text" : "other";
const GLYPH = { image: "▣", video: "▶", audio: "♪", text: "¶", other: "◇" };
const size = (n) => n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;
const when = (ms) => new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
const SHARE = { me: "only you", household: "the household", friend: "a friend" };

const S = { me: null, files: [], spells: [], jobs: [], tab: "all", kind: "all", picking: null, hoard: null, look: null, seen: new Set() };

// ---- THE WAY IN ----
function drawGate(why = "") {
  $("who").innerHTML = "";
  const passkeys = window.isSecureContext && !!window.PublicKeyCredential;
  $("main").innerHTML = `<div class="gate">
    <h1>${esc(NAME)}</h1><p>The household's own things, kept at home: ${esc(PART)}, and what is made of it.</p>
    ${passkeys ? `
    <div class="card"><h2>SIGN IN</h2>
      <button class="btn gold big" id="inkey">SIGN IN WITH YOUR PASSKEY</button>
      <div class="note" id="innote"></div></div>
    <div class="card"><h2>FIRST TIME HERE?</h2>
      <p class="dim" style="margin:0 0 10px;font-size:13px">Type the code a keeper of the household gave you. You'll make a passkey for this device (Face ID, Touch ID or a security key), and that's how you sign in after.</p>
      <form class="row" id="codeform"><input class="text mono" id="code" autocomplete="one-time-code" autocapitalize="characters"
        placeholder="EIGHT LETTERS" aria-label="your code" required><button class="btn">GO</button></form>
      <div class="note" id="codenote"></div></div>
    <div class="card"><h2>INVITED BY A FRIEND?</h2>
      <p class="dim" style="margin:0 0 10px;font-size:13px">Type the invite code your friend gave you and your name as they'll see it. You'll make a passkey for this device, and that's how you sign in after -- with the SIGN IN above.</p>
      <form class="row" id="friendform"><input class="text mono" id="fcode" autocomplete="one-time-code" autocapitalize="characters"
        placeholder="THE INVITE CODE" aria-label="the invite code" required><input class="text" id="fname" maxlength="40" placeholder="your name" aria-label="your name" required><button class="btn">GO</button></form>
      <div class="note" id="friendnote"></div></div>` : `
    <div class="card"><h2>PAIR THIS BROWSER</h2>
      <p class="dim" style="margin:0 0 10px;font-size:13px">This address isn't secure, so a passkey can't be made here. Use the household's own address to sign in with a passkey, or pair with a code from THE ENGINE ROOM or a paired phone.</p>
      <form class="row" id="pairform"><input class="text mono" id="pcode" inputmode="numeric" autocomplete="one-time-code" placeholder="the pairing code" aria-label="pairing code" required><button class="btn">PAIR</button></form>
      <div class="note" id="pairnote"></div></div>`}
    <p class="faint" style="font-size:12px;margin-top:18px">${esc(why)}</p></div>`;
  if (passkeys) {
    $("inkey").onclick = () => signIn().catch((e) => { $("innote").textContent = e.name === "NotAllowedError" ? "No passkey was chosen." : e.message; });
    $("codeform").onsubmit = (ev) => { ev.preventDefault(); firstTime($("code").value).catch((e) => { $("codenote").textContent = e.name === "NotAllowedError" ? "No passkey was made." : e.message; }); };
    $("friendform").onsubmit = (ev) => { ev.preventDefault(); friendFirst($("fcode").value, $("fname").value).catch((e) => { $("friendnote").textContent = e.name === "NotAllowedError" ? "No passkey was made." : e.message; }); };
  } else {
    $("pairform").onsubmit = async (ev) => {
      ev.preventDefault();
      try {
        const r = await fetch("/api/pair", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: $("pcode").value.trim(), name: `${NAME} in a browser` }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.token) throw new Error(j.error ?? "that did not pair");
        keep(j.token); start();
      } catch (e) { $("pairnote").textContent = e.message; }
    };
  }
}
async function signIn() {
  const q = await api("/api/hoard-signin/ask", {});
  const c = await navigator.credentials.get({ publicKey: { challenge: unb64(q.challenge), rpId: q.rpId, userVerification: "preferred", timeout: 120000 } });
  const r = c.response;
  const j = await api("/api/hoard-signin/in", { challenge: q.challenge, credential: { credentialId: b64(c.rawId), clientDataJSON: b64(r.clientDataJSON),
    authenticatorData: b64(r.authenticatorData), signature: b64(r.signature) } });
  if (j.friend) { keep(null); keepFriend(j.token); } else { keepFriend(null); keep(j.token); }   // C-613: a friend's passkey
  start();
}
async function firstTime(code) {
  const q = await api("/api/hoard-signin/code", { code });
  const c = await navigator.credentials.create({ publicKey: {
    challenge: unb64(q.challenge), rp: q.rp, user: { id: unb64(q.user.id), name: q.user.name, displayName: q.user.name },
    pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
    authenticatorSelection: { residentKey: "required", userVerification: "preferred" }, attestation: "none", timeout: 120000,
    excludeCredentials: (q.exclude ?? []).map((id) => ({ type: "public-key", id: unb64(id) })) } });
  const j = await api("/api/hoard-signin/made", { challenge: q.challenge, credential: { clientDataJSON: b64(c.response.clientDataJSON), attestationObject: b64(c.response.attestationObject) } });
  keep(j.token); toast(`Welcome, ${j.name}. This device signs you in now.`); start();
}
// ---- C-613: a friend from outside ----
async function friendApi(path, body) {
  const headers = { "content-type": "application/json" }, k = friendNow();
  if (k) headers["x-aether-friend"] = k;
  let r;
  try { r = await fetch(path, body === undefined ? { headers } : { method: "POST", headers, body: JSON.stringify(body) }); }
  catch { throw new Error("the hub is not answering"); }
  if (body === undefined && r.ok && path.endsWith("/file")) return r;   // a file, whatever it is (a .json too)
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) throw new Out(j.error ?? "sign in");
  if (!r.ok) throw new Error(j.error ?? `the hub said ${r.status}`);
  return j;
}
async function friendFirst(code, name) {
  const q = await friendApi("/api/aether-friend/code", { code, name });
  const c = await navigator.credentials.create({ publicKey: {
    challenge: unb64(q.challenge), rp: q.rp, user: { id: unb64(q.user.id), name: q.user.name, displayName: q.user.name },
    pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
    authenticatorSelection: { residentKey: "required", userVerification: "preferred" }, attestation: "none", timeout: 120000 } });
  const j = await friendApi("/api/aether-friend/made", { challenge: q.challenge, credential: { clientDataJSON: b64(c.response.clientDataJSON), attestationObject: b64(c.response.attestationObject) } });
  keep(null); keepFriend(j.token); toast(`Welcome, ${j.name}. You're ${q.of}'s friend here now.`); start();
}
// Their gallery: each thing a tile, looked at in place. Every byte is asked for with the friend's own sign-in and held
// only in this page (no address a revoked friend could keep). A ONCE-ONLY file is never shown, only downloaded: looking
// at it would be the one download. A tile loads its picture when it comes into sight; a film or a song only when opened.
const FRIEND_TILE_MOST = 12e6, FRIEND_LOOK_MOST = 300e6;
const F = { me: null, files: [], urls: new Map(), look: null, seen: null };
function friendForget() { F.seen?.disconnect(); F.seen = null; for (const u of F.urls.values()) u.then(URL.revokeObjectURL, () => {}); F.urls.clear(); F.files = []; F.look = null; $("look").hidden = true; $("look").innerHTML = ""; document.body.style.overflow = ""; }
/** one file's own address in this page, asked for once */
function friendUrl(f) {
  if (!F.urls.has(f.id)) {
    const u = friendApi(`/api/aether-friend/files/${f.id}/file`).then((r) => r.blob()).then((b) => URL.createObjectURL(new Blob([b], { type: f.mime })));
    u.catch(() => F.urls.delete(f.id));
    F.urls.set(f.id, u);
  }
  return F.urls.get(f.id);
}
const friendShows = (f) => !f.sealed && !f.once && f.size <= FRIEND_LOOK_MOST && looksOf(f.mime) !== "other";
const friendFacts = (f) => `from ${f.ownerName} · ${f.sealed ? `a time capsule: it opens ${when(f.opensAt)}` : `${size(f.size)}${f.once ? " · it can be downloaded once" : ""}${f.until ? ` · shared until ${when(f.until)}` : ""}`}`;
function friendTile(f) {
  const face = `<div class="face"><b>${f.sealed ? "✉" : GLYPH[looksOf(f.mime)]}</b><span>${esc(f.name)}</span></div>`;
  const pic = friendShows(f) && looksOf(f.mime) === "image" && f.size <= FRIEND_TILE_MOST;
  return `<button class="tile" data-id="${f.id}"${pic ? " data-pic" : ""} title="${esc(f.name)}">${face}
    ${f.sealed ? `<span class="badge">OPENS ${esc(when(f.opensAt).toUpperCase())}</span>` : f.once ? `<span class="badge">ONCE</span>` : ""}</button>`;
}
async function friendGet(f) {
  try {
    const kept = !f.once && F.urls.get(f.id), url = kept ? await kept
      : URL.createObjectURL(await (await friendApi(`/api/aether-friend/files/${f.id}/file`)).blob());
    const a = document.createElement("a"); a.href = url; a.download = f.name; document.body.append(a); a.click(); a.remove();
    if (!kept) setTimeout(() => URL.revokeObjectURL(url), 60000);
    if (f.once) { friendLook(null); setTimeout(friendStart, 500); }
  } catch (e) { friendSaid(e); }
}
/** a refusal while looking: signed out (or the friendship ended) goes back to the way in; anything else is said */
function friendSaid(e) { if (e instanceof Out) { friendForget(); keepFriend(null); return drawGate("That sign-in has ended."); } toast(e.message); }
async function friendLook(id) {
  const el = $("look"), f = F.files.find((x) => x.id === id);
  F.look = f ? id : null;
  el.hidden = !f; document.body.style.overflow = f ? "hidden" : "";
  if (!f) { el.innerHTML = ""; return; }
  const l = looksOf(f.mime), shows = friendShows(f);
  el.innerHTML = `<div class="lhead"><button class="btn small" id="lclose" aria-label="close">✕</button><span class="lname">${esc(f.name)}</span>
      ${f.sealed ? "" : `<button class="btn small gold" id="lget">DOWNLOAD</button>`}</div>
    <div class="stage" id="stage"><div id="fstage" style="display:contents"><p class="dim">${f.sealed ? `It opens ${when(f.opensAt)}.` : f.once ? "This can be downloaded once, so it isn't shown here."
      : shows ? "Opening…" : f.size > FRIEND_LOOK_MOST ? "This is too big to show here: download it." : `${GLYPH.other} Download it to open it.`}</p></div>
      <button class="nav prev" id="lprev" aria-label="previous">‹</button><button class="nav next" id="lnext" aria-label="next">›</button></div>
    <div class="lfoot"><div class="facts">${esc(friendFacts(f))}</div></div>`;
  const step = (by) => { const i = F.files.findIndex((x) => x.id === id); friendLook(F.files[(i + by + F.files.length) % F.files.length].id); };
  $("lclose").onclick = () => friendLook(null);
  $("lget") && ($("lget").onclick = () => friendGet(f));
  $("lprev").onclick = () => step(-1); $("lnext").onclick = () => step(1);
  let x0 = null;
  $("stage").ontouchstart = (e) => { x0 = e.touches[0].clientX; };
  $("stage").ontouchend = (e) => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) >= 50) step(dx < 0 ? 1 : -1); };
  if (!shows) return;
  try {
    const url = await friendUrl(f), words = l === "text" ? (await (await fetch(url)).text()).slice(0, 200000) : "";
    if (F.look !== id) return;                                  // they have gone on to another
    $("fstage").innerHTML = l === "image" ? `<img src="${url}" alt="${esc(f.name)}">` : l === "video" ? `<video src="${url}" controls autoplay playsinline></video>`
      : l === "audio" ? `<audio src="${url}" controls autoplay></audio>` : `<pre>${esc(words)}</pre>`;
  } catch (e) { if (F.look === id) friendSaid(e); }
}
async function friendStart() {
  try {
    const me = await friendApi("/api/aether-friend");
    if (!me.signedIn) { keepFriend(null); return drawGate("That sign-in has ended."); }
    friendForget(); F.me = me;
    $("who").innerHTML = `<span>${esc(me.name)}</span><button class="btn small" id="out">SIGN OUT</button>`;
    $("out").onclick = async () => { try { await friendApi("/api/aether-friend/out", {}); } catch { /* */ } friendForget(); keepFriend(null); drawGate("Signed out."); };
    F.files = (await friendApi("/api/aether-friend/files")).files.sort((a, b) => b.added - a.added);
    $("main").innerHTML = `<div class="bar"><div class="tabs"><span class="tab on">SHARED WITH YOU<span class="n">${F.files.length}</span></span></div><span class="grow"></span>
      <button class="btn small bad" id="leave" title="End this friendship: nothing shared opens for you after">END THE FRIENDSHIP</button></div>
      ${F.files.length ? `<div class="grid">${F.files.map(friendTile).join("")}</div>` : `<div class="empty">Nothing is shared with you yet. When ${esc(me.of)} shares something, it appears here.</div>`}`;
    document.querySelectorAll(".tile").forEach((t) => t.onclick = () => friendLook(t.dataset.id));
    const show = async (t) => {
      const f = F.files.find((x) => x.id === t.dataset.id);
      try { const url = await friendUrl(f), img = new Image(); img.alt = ""; img.onload = () => t.querySelector(".face")?.replaceWith(img); img.src = url; } catch { /* its name stays */ }
    };
    F.seen = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { F.seen?.unobserve(e.target); show(e.target); } }, { rootMargin: "200px" });
    document.querySelectorAll("[data-pic]").forEach((t) => F.seen.observe(t));
    $("leave").onclick = async () => {
      if (!confirm(`End your friendship with ${me.of}? Nothing they share opens for you after, and your passkey signs you in no more.`)) return;
      try { await friendApi("/api/aether-friend/leave", {}); } catch (e) { return toast(e.message); }
      friendForget(); keepFriend(null); drawGate("The friendship has ended.");
    };
  } catch (e) {
    if (e instanceof Out) { friendForget(); keepFriend(null); return drawGate(); }
    $("main").innerHTML = `<p class="pad dim">${esc(e.message)}</p>`;
  }
}

async function signOut() {
  try { await api("/api/hoard-signin/out", {}); } catch { /* forgotten here either way */ }
  keep(null); try { localStorage.removeItem("engine-room.key"); } catch { /* */ }
  drawGate("Signed out.");
}

// ---- the gallery ----
const originals = () => S.files.filter((f) => f.kind === "file");
const versionsOf = (f) => {
  const root = f.kind !== "file" && f.of ? S.files.find((x) => x.id === f.of) ?? null : f;
  const made = S.files.filter((x) => x.kind !== "file" && root && x.of === root.id).sort((a, b) => a.added - b.added);
  return root ? [root, ...made] : [f];
};
const spellOf = (kind) => S.spells.find((s) => s.kind === kind)?.name ?? kind.toUpperCase();
function shownList() {
  const k = (f) => S.kind === "all" || looksOf(f.mime) === S.kind;
  if (S.tab === "made") return S.files.filter((f) => f.kind !== "file" && k(f));
  return originals().filter((f) => k(f) && (S.tab === "all" || (S.tab === "mine") === f.mine));
}
function tile(f) {
  const l = looksOf(f.mime), n = S.files.filter((x) => x.kind !== "file" && x.of === f.id).length, picked = S.picking?.has(f.id);
  const face = f.door && l === "image" ? `<img src="${esc(f.door)}" alt="" loading="lazy" decoding="async">`
    : f.door && l === "video" ? `<video src="${esc(f.door)}#t=0.5" muted preload="metadata" playsinline></video>`
    : `<div class="face"><b>${GLYPH[l]}</b><span>${esc(f.name)}</span></div>`;
  return `<button class="tile${picked ? " picked" : ""}" data-id="${f.id}" title="${esc(f.name)}">${face}
    ${f.kind !== "file" ? `<span class="badge">${esc(spellOf(f.kind))}</span>` : ""}
    ${n ? `<span class="vers" title="${n} version${n === 1 ? "" : "s"} made of it">+${n}</span>` : ""}
    ${S.picking ? `<span class="pick"></span>` : ""}</button>`;
}
function draw() {
  const busy = S.jobs.filter((j) => j.state === "waiting" || j.state === "making").length;
  const count = { all: originals().length, mine: originals().filter((f) => f.mine).length, shared: originals().filter((f) => !f.mine).length,
                  made: S.files.filter((f) => f.kind !== "file").length };
  const tabs = [["all", "ALL"], ["mine", "MINE"], ["shared", "SHARED"], ["made", "MADE"], ["queue", "QUEUE"]].map(([t, label]) =>
    `<button class="tab${S.tab === t ? " on" : ""}" data-tab="${t}">${label}<span class="n">${t === "queue" ? (busy || "") : count[t]}</span></button>`).join("");
  const kinds = [["all", "EVERY KIND"], ["image", "PICTURES"], ["video", "FILMS"], ["audio", "SOUND"], ["text", "WORDS"]];
  const weave = S.spells.find((s) => s.many);
  const top = `<div class="bar"><div class="tabs">${tabs}</div><span class="grow"></span>
    ${S.tab === "queue" ? "" : `<select class="btn small" id="kind" aria-label="kind">${kinds.map(([k, l]) => `<option value="${k}"${S.kind === k ? " selected" : ""}>${l}</option>`).join("")}</select>`}
    ${weave && S.tab !== "queue" ? (S.picking
      ? `<button class="btn small gold" id="weavego" ${S.picking.size ? "" : "disabled"} title="${esc(weave.what)}">${esc(weave.name)} ${S.picking.size || ""}</button><button class="btn small" id="weaveoff">CANCEL</button>`
      : `<button class="btn small" id="weaveon" title="${esc(weave.what)}">${esc(weave.name)}…</button>`) : ""}
    <label class="btn small gold" title="Put files in ${esc(NAME)}">PUT IN<input type="file" id="put" multiple hidden></label></div>
    ${S.hoard ? `<div class="used">${size(S.hoard.used)} kept${S.hoard.capacity ? ` of ${size(S.hoard.capacity)}` : ""}</div>` : ""}`;
  if (S.tab === "queue") { $("main").innerHTML = top + drawQueue(); wire(); return; }
  const list = shownList();
  $("main").innerHTML = top + (list.length ? `<div class="grid">${list.map(tile).join("")}</div>`
    : `<div class="empty">${S.tab === "made" ? "Nothing has been made yet. Open something and cast a spell on it." : "Nothing here yet. PUT IN a picture, a film, a song or some words."}</div>`);
  wire();
}
function drawQueue() {
  if (!S.jobs.length) return `<div class="empty">Nothing is being made. What you cast appears here until it's done.</div>`;
  const row = (j) => `<div class="job"><div class="what"><b>${esc(j.title)}</b>
      <div class="step">${esc(spellOf(j.kind))} · ${j.mine ? "" : `${esc(j.by || "someone")}'s · `}${esc(j.state === "failed" ? j.error ?? "it could not be made" : j.step || j.stage || "")}</div>
      ${j.state === "making" ? `<div class="meter"><i style="width:${Math.round((j.progress || 0) * 100)}%"></i></div>` : ""}</div>
    <span class="state ${j.state}">${j.state.toUpperCase()}</span>
    ${j.mine && (j.state === "waiting" || j.state === "making") ? `<button class="btn small" data-stop="${j.id}">STOP</button>` : ""}
    ${j.mine && (j.state === "failed" || j.state === "stopped") ? `<button class="btn small" data-again="${j.id}">AGAIN</button>` : ""}
    ${j.mine && j.state === "done" && j.result ? `<button class="btn small gold" data-open="${j.result}">OPEN</button>` : ""}</div>`;
  const now = S.jobs.filter((j) => j.state === "waiting" || j.state === "making"), done = S.jobs.filter((j) => !now.includes(j));
  return `<div class="queue">${now.length ? `<div class="qhead">IN PROGRESS</div>${now.map(row).join("")}` : ""}
    ${done.length ? `<div class="qhead">FINISHED</div>${done.map(row).join("")}` : ""}</div>`;
}
function wire() {
  document.querySelectorAll("[data-tab]").forEach((b) => b.onclick = () => { S.tab = b.dataset.tab; if (S.tab === "queue") S.picking = null; draw(); });
  $("kind") && ($("kind").onchange = (e) => { S.kind = e.target.value; draw(); });
  $("weaveon") && ($("weaveon").onclick = () => { S.picking = new Set(); S.kind = "image"; if (S.tab === "made") S.tab = "all"; draw(); toast("Pick the pictures, in order."); });
  $("weaveoff") && ($("weaveoff").onclick = () => { S.picking = null; draw(); });
  $("weavego") && ($("weavego").onclick = () => weave());
  $("put") && ($("put").onchange = (e) => putIn([...e.target.files]));
  document.querySelectorAll(".tile").forEach((t) => t.onclick = () => {
    const id = t.dataset.id;
    if (S.picking) { S.picking.has(id) ? S.picking.delete(id) : S.picking.add(id); draw(); return; }
    look(id);
  });
  document.querySelectorAll("[data-stop]").forEach((b) => b.onclick = () => act(`/api/hoard/jobs/${b.dataset.stop}/stop`));
  document.querySelectorAll("[data-again]").forEach((b) => b.onclick = () => act(`/api/hoard/jobs/${b.dataset.again}/again`));
  document.querySelectorAll("[data-open]").forEach((b) => b.onclick = () => look(b.dataset.open));
}
async function act(path) { try { await api(path, {}); await refresh(); } catch (e) { toast(e.message); } }

// ---- looking at one thing, its versions, its spells ----
function look(id) {
  const f = S.files.find((x) => x.id === id);
  if (!f) { toast("That isn't here any more."); return; }
  S.look = { id, cast: null };
  drawLook();
}
function drawLook() {
  const el = $("look");
  if (!S.look) { el.hidden = true; el.innerHTML = ""; document.body.style.overflow = ""; return; }
  const f = S.files.find((x) => x.id === S.look.id);
  if (!f) { S.look = null; drawLook(); return; }
  const vs = versionsOf(f), l = looksOf(f.mime), d = f.door;
  const stage = !d ? `<p class="dim">${f.once && !f.mine ? "This can be downloaded once, so it isn't shown here." : "No machine that holds this is here right now."}</p>`
    : l === "image" ? `<img src="${esc(d)}" alt="${esc(f.name)}">`
    : l === "video" ? `<video src="${esc(d)}" controls autoplay playsinline></video>`
    : l === "audio" ? `<audio src="${esc(d)}" controls autoplay></audio>`
    : l === "text" ? `<pre id="words">…</pre>` : `<p class="dim">${GLYPH.other} ${esc(f.name)}</p>`;
  const can = S.spells.filter((s) => !s.many && (s.takes.includes(l) || (f.kind !== "file" && s.takes.includes("creation"))));
  const c = S.look.cast;
  el.innerHTML = `<div class="lhead"><button class="btn small" id="lclose" aria-label="close">✕</button>
      <span class="lname">${esc(f.name)}</span>
      ${d ? `<a class="btn small" href="${esc(d)}" download="${esc(f.name)}">DOWNLOAD</a>` : ""}
      ${f.mine ? `<button class="btn small bad" id="ldel">DELETE</button>` : ""}</div>
    ${vs.length > 1 ? `<div class="versions">${vs.map((v, i) => `<button class="tab${v.id === f.id ? " on" : ""}" data-v="${v.id}">${i === 0 ? "ORIGINAL" : esc(spellOf(v.kind))}</button>`).join("")}</div>` : ""}
    <div class="stage" id="stage">${stage}
      <button class="nav prev" id="lprev" aria-label="previous">‹</button><button class="nav next" id="lnext" aria-label="next">›</button></div>
    <div class="lfoot">
      <div class="facts">${esc(f.kind === "file" ? "" : `made by ${spellOf(f.kind)} · `)}${esc(f.ownerName || "")} · ${when(f.added)} · ${size(f.size)} · for ${esc(SHARE[f.share] ?? f.share)}</div>
      ${can.length ? `<div class="spells"><span class="label">CAST</span>${can.map((s) => `<button class="spell" data-cast="${s.kind}" title="${esc(s.what)}">${esc(s.name)}<span class="dash"> — ${esc(s.what)}</span></button>`).join("")}</div>` : ""}
      ${c ? `<form class="castform" id="castform"><input class="text" id="castwords" maxlength="600" ${c.asks === "question" ? "required" : ""}
          placeholder="${c.asks === "question" ? "What do you want to ask it?" : "What should it say? (leave empty and it decides)"}">
          <button class="btn gold">${esc(c.name)}</button></form>` : ""}
    </div>`;
  el.hidden = false; document.body.style.overflow = "hidden";
  if (l === "text" && d) fetch(d).then((r) => r.text()).then((t) => { const w = $("words"); if (w) w.textContent = t.slice(0, 200000); }).catch(() => {});
  $("lclose").onclick = () => { S.look = null; drawLook(); };
  $("ldel") && ($("ldel").onclick = async () => {
    if (!confirm(`Delete "${f.name}" from ${NAME}? It waits in RECENTLY DELETED for thirty days.`)) return;
    try { await api(`/api/hoard/files/${f.id}/remove`, {}); S.look = null; drawLook(); await refresh(); toast("Deleted."); } catch (e) { toast(e.message); }
  });
  el.querySelectorAll("[data-v]").forEach((b) => b.onclick = () => { S.look = { id: b.dataset.v, cast: null }; drawLook(); });
  el.querySelectorAll("[data-cast]").forEach((b) => b.onclick = () => {
    const s = S.spells.find((x) => x.kind === b.dataset.cast);
    if (s.asks === "nothing") return cast(s, f, "");
    S.look.cast = s; drawLook(); $("castwords")?.focus();
  });
  $("castform") && ($("castform").onsubmit = (ev) => { ev.preventDefault(); cast(c, f, $("castwords").value.trim()); });
  const step = (by) => { const list = shownList(), root = vs[0], i = list.findIndex((x) => x.id === root.id || x.id === f.id);
    if (i >= 0 && list.length) look(list[(i + by + list.length) % list.length].id); };
  $("lprev").onclick = () => step(-1); $("lnext").onclick = () => step(1);
  // a swipe across the stage goes through the versions
  let x0 = null;
  $("stage").ontouchstart = (e) => { x0 = e.touches[0].clientX; };
  $("stage").ontouchend = (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) < 50 || vs.length < 2) return;
    const i = vs.findIndex((v) => v.id === f.id), next = vs[(i + (dx < 0 ? 1 : -1) + vs.length) % vs.length];
    S.look = { id: next.id, cast: null }; drawLook();
  };
}
document.addEventListener("keydown", (e) => {
  if (!(S.look || F.look) || /INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? "")) return;
  if (e.key === "Escape") { if (F.look) friendLook(null); else { S.look = null; drawLook(); } }
  if (e.key === "ArrowLeft") $("lprev")?.click();
  if (e.key === "ArrowRight") $("lnext")?.click();
});
async function cast(s, f, words) {
  const body = s.kind === "answer" ? { kind: "answer", of: f.id, text: words } : s.kind === "magic" ? { kind: "magic", of: f.id, words } : { kind: s.kind, of: f.id };
  try {
    await api("/api/hoard/make", body);
    S.look.cast = null; drawLook();
    toast(`${s.name} is cast. It works in the background: it appears beside the original when it's done, and in the QUEUE until then.`);
    await refresh();
  } catch (e) { toast(e.message); }
}
async function weave() {
  const s = S.spells.find((x) => x.many), scenes = [...S.picking].map((of) => ({ of }));
  const go = (music) => api("/api/hoard/make", { kind: s.kind, scenes, music });
  try {
    await go("under").catch((e) => { if (/music/.test(e.message)) return go("none"); throw e; });
    S.picking = null; S.tab = "queue"; await refresh();
    toast(`${s.name} is cast on ${scenes.length} picture${scenes.length === 1 ? "" : "s"}.`);
  } catch (e) { toast(e.message); }
}

// ---- putting things in ----
async function putIn(files) {
  if (!files.length) return;
  let done = 0;
  for (const file of files) {
    toast(`Putting in ${file.name}${files.length > 1 ? ` (${done + 1} of ${files.length})` : ""}…`);
    const q = new URLSearchParams({ name: file.name, mime: file.type || "application/octet-stream", share: "household", how: "copy" });
    try { await api(`/api/hoard/upload?${q}`, file, true); done++; } catch (e) { toast(`${file.name}: ${e.message}`); }
  }
  await refresh();
  if (done) toast(`${done} put in, for the household.`);
}
document.addEventListener("dragover", (e) => { if (S.me) { e.preventDefault(); document.body.classList.add("dropping"); } });
document.addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("dropping"); });
document.addEventListener("drop", (e) => { document.body.classList.remove("dropping"); if (!S.me) return; e.preventDefault(); putIn([...e.dataTransfer.files]); });

// ---- keeping it current ----
async function refresh() {
  const [f, j, h] = await Promise.all([api("/api/hoard/files?doors=1"), api("/api/hoard/jobs").catch(() => ({ jobs: [] })), api("/api/hoard").catch(() => null)]);
  const finished = (j.jobs ?? []).filter((x) => x.state === "done" && x.mine && !S.seen.has(x.id));
  if (S.jobs.length) for (const x of finished) toast(`${x.title} -- done.`);
  for (const x of j.jobs ?? []) if (x.state === "done") S.seen.add(x.id);
  S.files = (f.files ?? []).sort((a, b) => b.added - a.added); S.jobs = j.jobs ?? []; S.hoard = h;
  if (S.look) drawLook();
  if (!S.look || S.tab === "queue") draw(); else draw();
}
let ticking = 0;
function tick() {
  clearTimeout(ticking);
  const busy = S.jobs.some((x) => x.state === "waiting" || x.state === "making");
  ticking = setTimeout(async () => { if (!document.hidden && S.me) { try { await refresh(); } catch { /* the next one */ } } tick(); }, busy ? 4000 : 30000);
}
async function start() {
  document.title = `${PART} · ${NAME}`; $("title").textContent = NAME; $("part").textContent = PART;
  if (!keyNow() && friendNow()) return friendStart();   // C-613: a friend from outside
  if (!keyNow()) return drawGate();
  try {
    const [me, sp] = await Promise.all([api("/api/hoard-signin"), api("/api/hoard/spells")]);
    if (!me.signedIn) { keep(null); return drawGate(); }
    S.me = me; S.spells = sp.spells ?? [];
    $("who").innerHTML = `<span>${esc(me.name ?? "")}</span>${me.member ? `<button class="btn small" id="another" title="A code to sign in on another device">ANOTHER DEVICE</button>` : ""}<button class="btn small" id="out">SIGN OUT</button>`;
    $("out").onclick = signOut;
    $("another") && ($("another").onclick = async () => { try { const r = await api("/api/hoard-signin/mine", {}); alert(`On your other device, open ${location.origin}/hoard/ and type this code within ${r.minutes} minutes:\n\n${r.code}`); } catch (e) { toast(e.message); } });
    await refresh(); tick();
  } catch (e) {
    if (e instanceof Out) { keep(null); return drawGate(); }
    $("main").innerHTML = `<p class="pad dim">${esc(e.message)}</p>`;
  }
}
start();
