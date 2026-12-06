#!/usr/bin/env python3
# BRAIN: none -- a keyed door that sings a verse in a daemon's own voice
"""A daemon's verse SUNG in its own voice -- companion C-710 (the user, 2026-12-01, by multiple choice on DAEMONS T-614:
"ideally rendered ahead like at night time ... but if something hasn't been rendered ahead it should still be able to
render it on demand"; the voice heard and kept 2026-12-05, "Good, carry on"). Part of the local cloud: seer/bindSeer.sh
installs it (seer/singing/install.sh), beside the sleep door.

The hub sends one part of a song -- a form's verse or a chorus run, as songs.json holds it: its notes [midi, beats], its
bpm, how long a note may ring, its words [word, the note its first syllable is sung on] -- and the daemon's voice recipe
(the companion's voiceRecipe, C-251). This door answers with the VOICE ALONE, starting on the part's first note, for the
phone to play in time over the song it already plays:

    POST /v1/sing/make   {recipe, bpm, ring?, notes [[midi, beats], ...], sung [[word, first], ...]}   -> {job}
    GET  /v1/sing/job/<job>                                                -> {state: queued|making|done|failed, seconds}
    GET  /v1/sing/file/<job>.m4a                                           -> the voice, AAC
    DELETE /v1/sing/file/<job>                                             -> gone (the hub keeps its own copy)

The method is DAEMONS tools/gensung.py's own-voice take (T-614: on its notes 92% / 100% / 75% for ROVERCUB, TANGENT,
PENPHIN), made here with numpy and the rubberband program alone (no librosa):
  1. the recipe made to SING (singing_recipe: what makes a voice unpitched turned clear, "sings ... in tune" said last)
     and the verse said ONCE to the Tiiny's voice design through LiteLLM (`tiiny-voice`), its words a pause apart -- a
     voice-design model makes the voice afresh on every call, so one call keeps it one voice
  2. cut at its pauses into words (cut_words), each word into as many syllables as notes it is set to (cut); a line
     said without pauses is cut at its quietest valleys instead (cut_line)
  3. each syllable's own pitch found (yin), moved to its note's nearest octave and stretched to the note's sounding
     length (rubberband, formants kept), then held flat on the note slice by slice (tune)
  4. laid on its note's onset; the whole voice set to a steady level and written as AAC (ffmpeg)
One part at a time (the Tiiny speaks one line at a time). A finished file nobody fetched is deleted after six hours.

Keys: whatever key LiteLLM itself takes, checked by asking LiteLLM (as the sleep door does), and used for the Tiiny's
voice too. Never printed. Every word DRAFT.

    python3 singing.py          # port 4003, LiteLLM at 127.0.0.1:4000
    python3 singing.py --try IN.json OUT.m4a     # one part sung, no server (IN: the POST body; LITELLM_KEY in the env)
"""
import glob, hashlib, hmac, http.client, io, json, os, re, shutil, struct, subprocess, sys, tempfile, threading, time
import urllib.parse, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np

PORT = int(os.environ.get("SINGING_PORT", "4003"))
LITELLM = os.environ.get("SINGING_LITELLM", "http://127.0.0.1:4000")
VOICE_MODEL = os.environ.get("SINGING_VOICE_MODEL", "tiiny-voice")
OUT = os.path.expanduser(os.environ.get("SINGING_OUT", "~/daemons-singing/out"))
FFMPEG = shutil.which("ffmpeg") or "/opt/homebrew/bin/ffmpeg"
RUBBERBAND = shutil.which("rubberband") or "/opt/homebrew/bin/rubberband"
KEEP_UNFETCHED_S = 6 * 3600
KEEP_KEY_S = 600
MOST_BODY = 16 * 1024
VOICE_LEVEL = 0.85
WORD = re.compile(r"[^\w'.,;:!?’-]", re.U)
RECIPE_BAD = re.compile(r"[^\w ,.;:'()!?-]", re.U)

seen = {}             # sha256 of a key LiteLLM took -> when
jobs = {}             # our job -> {state, at, error?, seconds?}
lock = threading.Lock()
one_at_a_time = threading.Lock()


# --- the recipe made to sing (gensung.py's, T-614) ---------------------------------------------------------------------
SINGING_SWAPS = [("a breathy voice", "a clear voice"), ("breathy", "clear"), ("a little breathless with eagerness", "bright with eagerness"),
                 ("has a little laugh hidden in its voice", "smiles as it sings"), ("rasps softly at the end of phrases",
                 "softens at the end of phrases"), ("slightly husky", "warm"), ("hushed", "soft"), ("muffled", "soft")]
SINGS = " It sings these words softly and in tune, a clear voiced tone, each vowel held."


def singing_recipe(recipe):
    r = re.sub(r"\s*It is an? [^.]*creature\.", "", recipe)
    r = r.replace(" Not a human adult: a small living creature.", "")
    for a, b in SINGING_SWAPS:
        r = r.replace(a, b)
    return r.strip() + SINGS


def sayable(text):
    """DAEMONS is said DAY-mons: respelled before any voice hears it (the companion's sayable())."""
    return re.sub(r"(?i)daemon", lambda m: "Daymon" if m.group(0)[0].isupper() else "daymon", text)


# --- sound in and out --------------------------------------------------------------------------------------------------
def read_wav(data):
    """A WAV's samples as mono float32 and its rate: PCM 16/24/32-bit or float 32-bit."""
    if data[:4] != b"RIFF" or data[8:12] != b"WAVE":
        raise ValueError("not a WAV")
    i, fmt, raw = 12, None, None
    while i + 8 <= len(data):
        cid, n = data[i:i + 4], struct.unpack("<I", data[i + 4:i + 8])[0]
        body = data[i + 8:i + 8 + n]
        if cid == b"fmt ":
            fmt = list(struct.unpack("<HHIIHH", body[:16]))
            if fmt[0] == 0xFFFE and len(body) >= 26:              # WAVE_FORMAT_EXTENSIBLE: its subformat says which
                fmt[0] = struct.unpack("<H", body[24:26])[0]
        elif cid == b"data":
            raw = body
        i += 8 + n + (n & 1)
    if not fmt or raw is None:
        raise ValueError("a WAV with no samples")
    tag, ch, sr, _, _, bits = fmt
    if tag == 3 and bits == 32:
        y = np.frombuffer(raw[:len(raw) // 4 * 4], dtype="<f4").astype(np.float32)
    elif bits == 16:
        y = np.frombuffer(raw[:len(raw) // 2 * 2], dtype="<i2").astype(np.float32) / 32768
    elif bits == 32:
        y = np.frombuffer(raw[:len(raw) // 4 * 4], dtype="<i4").astype(np.float32) / 2147483648
    elif bits == 24:
        b = np.frombuffer(raw[:len(raw) // 3 * 3], dtype=np.uint8).reshape(-1, 3)
        y = ((b[:, 0].astype(np.int32) | (b[:, 1].astype(np.int32) << 8) | (b[:, 2].astype(np.int32) << 16)) << 8 >> 8).astype(np.float32) / 8388608
    else:
        raise ValueError("a WAV of %d-bit samples" % bits)
    if ch > 1:
        y = y[: len(y) // ch * ch].reshape(-1, ch).mean(axis=1)
    return y, sr


def write_wav(path, y, sr):
    pcm = (np.clip(y, -1, 1) * 32767).astype("<i2").tobytes()
    with open(path, "wb") as f:
        f.write(b"RIFF" + struct.pack("<I", 36 + len(pcm)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, sr, sr * 2, 2, 16)
                + b"data" + struct.pack("<I", len(pcm)) + pcm)


# --- the voice ---------------------------------------------------------------------------------------------------------
def say(text, recipe, bearer):
    u = urllib.parse.urlsplit(LITELLM)
    body = json.dumps({"model": VOICE_MODEL, "input": sayable(text), "voice": "default", "response_format": "wav",
                       "instructions": singing_recipe(sayable(recipe))}).encode()
    for tries in (1, 2):                                       # the Tiiny may be busy with another's line: once more
        try:
            c = http.client.HTTPConnection(u.hostname, u.port or 80, timeout=420)
            c.request("POST", "/v1/audio/speech", body=body,
                      headers={"content-type": "application/json", "Authorization": "Bearer " + bearer})
            r = c.getresponse()
            data = r.read()
            c.close()
            if r.status != 200:
                raise RuntimeError("the voice answered %d" % r.status)
            return read_wav(data)
        except (OSError, RuntimeError):
            if tries == 2:
                raise


# --- cutting a line into syllables (gensung.py's, T-614) ---------------------------------------------------------------
def envelope(y, sr):
    hop = sr // 100
    return np.array([np.sqrt(np.mean(y[i:i + hop] ** 2)) for i in range(0, max(1, len(y) - hop), hop)]), hop


def trim(y, sr, top_db=35):
    env, hop = envelope(y, sr)
    if not len(env) or env.max() <= 0:
        return y
    on = np.nonzero(env > env.max() * 10 ** (-top_db / 20))[0]
    t = y[on[0] * hop:(on[-1] + 1) * hop] if len(on) else y
    return t if len(t) > sr // 50 else y


def cut_words(y, sr, n):
    env, hop = envelope(y, sr)
    quiet = env < env.max() * 0.1
    runs, i = [], 0
    while i < len(quiet):
        if quiet[i]:
            j = i
            while j < len(quiet) and quiet[j]:
                j += 1
            if i > 0 and j < len(quiet):
                runs.append((j - i, (i + j) // 2))
            i = j
        else:
            i += 1
    if len(runs) < n - 1:
        return None
    mids = sorted(m for _, m in sorted(runs, reverse=True)[:n - 1])
    edges = [0] + [m * hop for m in mids] + [len(y)]
    return [y[a:b] for a, b in zip(edges, edges[1:])]


def cut_line(y, sr, n):
    env, hop = envelope(y, sr)
    sm = np.convolve(env, np.ones(5) / 5, mode="same")
    valleys = [i for i in range(2, len(sm) - 2) if sm[i] <= sm[i - 1] and sm[i] <= sm[i + 1]]
    chosen = []
    for i in sorted(valleys, key=lambda i: sm[i]):
        if len(chosen) == n - 1:
            break
        if all(abs(i - c) >= 7 for c in chosen) and 7 <= i <= len(sm) - 7:
            chosen.append(i)
    edges = [0] + sorted(c * hop for c in chosen) + [len(y)]
    while len(edges) - 1 < n:
        j = max(range(len(edges) - 1), key=lambda j: edges[j + 1] - edges[j])
        edges.insert(j + 1, (edges[j] + edges[j + 1]) // 2)
    return [y[a:b] for a, b in zip(edges, edges[1:])]


def cut(y, sr, n):
    if n <= 1:
        return [y]
    env, hop = envelope(y, sr)
    cuts = []
    for k in range(1, n):
        c = int(len(env) * k / n)
        lo, hi = max(1, c - 6), min(len(env) - 1, c + 6)
        cuts.append((lo + int(np.argmin(env[lo:hi]))) * hop if hi > lo else c * hop)
    edges = [0] + sorted(cuts) + [len(y)]
    pieces = [y[a:b] for a, b in zip(edges, edges[1:]) if b > a] or [y]
    while len(pieces) < n:                                     # never fewer syllables than notes
        j = max(range(len(pieces)), key=lambda j: len(pieces[j]))
        h = len(pieces[j]) // 2
        pieces[j:j + 1] = [pieces[j][:h], pieces[j][h:]]
    return pieces


# --- pitch: YIN (de Cheveigné & Kawahara, 2002), in place of librosa's pyin -------------------------------------------
def yin(seg, sr, fmin=70, fmax=500, frame=1024, threshold=0.15):
    """The segment's median pitch as a MIDI number, from its voiced frames; None when none is voiced."""
    lo, hi = int(sr / fmax), min(int(sr / fmin), frame // 2)
    if len(seg) < frame or hi <= lo + 2:
        return None
    found = []
    for a in range(0, len(seg) - frame + 1, frame // 4):
        x = seg[a:a + frame].astype(np.float64)
        if np.sqrt(np.mean(x ** 2)) < 1e-3:
            continue
        w = frame // 2
        d = np.array([np.sum((x[:w] - x[t:t + w]) ** 2) for t in range(hi + 1)])
        cum = np.cumsum(d[1:])
        cmnd = np.ones_like(d)
        cmnd[1:] = d[1:] * np.arange(1, len(d)) / np.maximum(cum, 1e-12)
        under = np.nonzero(cmnd[lo:hi] < threshold)[0]
        if not len(under):
            continue
        t = lo + under[0]
        while t + 1 < hi and cmnd[t + 1] < cmnd[t]:
            t += 1
        if 0 < t < len(cmnd) - 1:                              # parabolic interpolation between frames
            a_, b_, c_ = cmnd[t - 1], cmnd[t], cmnd[t + 1]
            den = a_ - 2 * b_ + c_
            t = t + (0.5 * (a_ - c_) / den if den else 0)
        found.append(sr / t)
    if not found:
        return None
    return float(69 + 12 * np.log2(np.median(found) / 440.0))


def rubberband(seg, sr, ratio, semis):
    with tempfile.TemporaryDirectory() as d:
        a, b = os.path.join(d, "a.wav"), os.path.join(d, "b.wav")
        write_wav(a, seg, sr)
        cmd = [RUBBERBAND, "-q", "-F", "-t", "%.4f" % ratio]
        if semis:
            cmd += ["-p", "%.3f" % semis]
        subprocess.run(cmd + [a, b], check=True, capture_output=True)
        y, _ = read_wav(open(b, "rb").read())
    return y


def nearest(semis):
    while semis > 7:
        semis -= 12
    while semis < -7:
        semis += 12
    return semis


def tune(z, sr, midi, slice_s=0.08):
    """A syllable held on its note, slice by slice (80 ms, half overlapping, under a Hann window)."""
    n = int(slice_s * sr)
    if len(z) < n * 2:
        return z
    hop, win = n // 2, np.hanning(n).astype(np.float32)
    out, norm = np.zeros(len(z) + n, dtype=np.float32), np.zeros(len(z) + n, dtype=np.float32)
    for a in range(0, len(z) - n + 1, hop):
        piece = z[a:a + n]
        mine = yin(piece, sr, frame=min(1024, n))
        if mine is not None:
            semis = nearest(midi - mine)
            if abs(semis) > 0.15:
                piece = rubberband(piece, sr, 1.0, semis)[:n]
                if len(piece) < n:
                    piece = np.pad(piece, (0, n - len(piece)))
        out[a:a + n] += piece * win
        norm[a:a + n] += win
    return (out / np.maximum(norm, 1e-3))[:len(z)]


# --- one part sung -----------------------------------------------------------------------------------------------------
def syllable_counts(sung, notes):
    """Each word's syllables: as many as notes until the next word's first (the last word: to the part's end)."""
    firsts = [f for _, f in sung] + [len(notes)]
    return [max(0, b - a) for a, b in zip(firsts, firsts[1:])]


def sing(part, bearer, speak=say):
    """The part's voice alone, as float32 at the voice's own rate, starting on its first note; and that rate."""
    notes, sung, recipe = part["notes"], part["sung"], part["recipe"]
    sec, ring = 60.0 / part["bpm"], part.get("ring", 2.5)
    onsets, t = [], 0.0
    for m, b in notes:
        onsets.append((t, min(b, ring) * sec * 0.92, m))
        t += b * sec
    counts = syllable_counts(sung, notes)
    words = [(w, f, n) for (w, f), n in zip(sung, counts) if n > 0]
    y, sr = speak(", ".join(w.strip(".,;:!?\"'“”-") for w, _, _ in words) + ".", recipe, bearer)
    y = trim(y, sr)
    wsegs = cut_words(y, sr, len(words))
    segs = []
    if wsegs is None:
        segs = cut_line(y, sr, sum(n for _, _, n in words))
    else:
        for wseg, (_, _, n) in zip(wsegs, words):
            segs += cut(trim(wseg, sr), sr, n)
    pieces, i = [], 0
    for _, first, n in words:
        for j in range(n):
            if i < len(segs):
                pieces.append((first + j, segs[i]))
            i += 1
    found = [m for m in (yin(seg, sr) for _, seg in pieces) if m is not None]
    line_midi = float(np.median(found)) if found else None
    voice = np.zeros(int((t + 2) * sr), dtype=np.float32)
    for idx, seg in pieces:
        if idx >= len(onsets) or len(seg) < sr // 100:
            continue
        at, dur, midi = onsets[idx]
        ratio = max(0.25, min(6.0, dur * sr / len(seg)))
        mine = yin(seg, sr)
        mine = line_midi if mine is None else mine
        semis = nearest(midi - mine) if mine is not None else 0.0
        z = tune(rubberband(seg, sr, ratio, semis), sr, midi)
        fade = min(len(z) // 4, sr // 100)
        if fade:
            z[:fade] *= np.linspace(0, 1, fade)
            z[-fade:] *= np.linspace(1, 0, fade)
        a = int(at * sr)
        voice[a:a + len(z)] += z[:max(0, len(voice) - a)]
    if np.abs(voice).max():
        voice = voice / np.abs(voice).max() * VOICE_LEVEL
    end = np.nonzero(np.abs(voice) > 1e-4)[0]
    voice = voice[: (end[-1] + sr // 10) if len(end) else int(t * sr)]
    return voice, sr


def to_m4a(voice, sr, dst):
    with tempfile.TemporaryDirectory() as d:
        w = os.path.join(d, "v.wav")
        write_wav(w, voice, sr)
        subprocess.run([FFMPEG, "-v", "error", "-y", "-i", w, "-c:a", "aac", "-b:a", "96k", "-ar", "44100",
                        "-movflags", "+faststart", "-f", "mp4", dst + ".part"], check=True, capture_output=True)
    os.replace(dst + ".part", dst)


# --- what the hub sends, checked ---------------------------------------------------------------------------------------
def part_of(b):
    notes = [[int(m), float(x)] for m, x, *_ in b["notes"]]
    sung = [[WORD.sub("", str(w))[:24], int(f)] for w, f in b["sung"]]
    if not (1 <= len(notes) <= 64) or not all(24 <= m <= 108 and 0 < x <= 16 for m, x in notes):
        raise ValueError("notes")
    if not (1 <= len(sung) <= 48) or not all(w and 0 <= f < len(notes) for w, f in sung) or \
            any(b_[1] <= a_[1] for a_, b_ in zip(sung, sung[1:])):
        raise ValueError("sung")
    recipe = RECIPE_BAD.sub("", str(b["recipe"]))[:1500].strip()
    if not recipe:
        raise ValueError("recipe")
    bpm = float(b["bpm"])
    if not 30 <= bpm <= 240:
        raise ValueError("bpm")
    ring = max(0.25, min(8.0, float(b.get("ring", 2.5))))
    return {"notes": notes, "sung": sung, "recipe": recipe, "bpm": bpm, "ring": ring}


# --- the door ----------------------------------------------------------------------------------------------------------
def key_ok(bearer):
    if not bearer:
        return False
    h = hashlib.sha256(bearer.encode()).hexdigest()
    now = time.time()
    for k in [k for k, t in seen.items() if now - t > KEEP_KEY_S]:
        del seen[k]
    if any(hmac.compare_digest(h, k) for k in seen):
        return True
    u = urllib.parse.urlsplit(LITELLM)
    try:
        c = http.client.HTTPConnection(u.hostname, u.port or 80, timeout=5)
        c.request("GET", "/v1/models", headers={"Authorization": "Bearer " + bearer})
        ok = c.getresponse().status == 200
        c.close()
    except OSError:
        return False
    if ok:
        seen[h] = now
    return ok


def make(job, bearer, part):
    with one_at_a_time:
        with lock:
            jobs[job]["state"] = "making"
        try:
            voice, sr = sing(part, bearer)
            to_m4a(voice, sr, os.path.join(OUT, job + ".m4a"))
            with lock:
                jobs[job].update(state="done", seconds=round(len(voice) / sr, 2), at=time.time())
        except Exception as e:                                 # the hub is told; nothing half-made is kept
            with lock:
                jobs[job].update(state="failed", error=str(e)[:200])


def sweep():
    while True:
        now = time.time()
        with lock:
            for job in [k for k, v in jobs.items() if now - v["at"] > KEEP_UNFETCHED_S]:
                try:
                    os.remove(os.path.join(OUT, job + ".m4a"))
                except OSError:
                    pass
                del jobs[job]
        for f in glob.glob(os.path.join(OUT, "*.m4a*")):
            if now - os.path.getmtime(f) > KEEP_UNFETCHED_S:
                os.remove(f)
        time.sleep(600)


class Singing(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *a):
        sys.stderr.write("%s %s\n" % (time.strftime("%Y-%m-%d %H:%M:%S"), fmt % a))

    def json(self, status, obj):
        b = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def bearer(self):
        auth = self.headers.get("authorization", "")
        return auth[7:].strip() if auth.lower().startswith("bearer ") else ""

    def keyed(self):
        if key_ok(self.bearer()):
            return True
        self.json(401, {"error": "a key LiteLLM takes"})
        return False

    def job_of(self, prefix, suffix=""):
        job = self.path.split("?")[0][len(prefix):]
        if suffix:
            if not job.endswith(suffix):
                return None
            job = job[: -len(suffix)]
        return job if re.fullmatch(r"[0-9a-f]{32}", job) and job in jobs else None

    def do_GET(self):
        p = self.path.split("?")[0].rstrip("/")
        if p == "/health":
            return self.json(200, {"error": "", "jobs": len(jobs)})
        if not self.keyed():
            return
        if p.startswith("/v1/sing/job/"):
            job = self.job_of("/v1/sing/job/")
            if not job:
                return self.json(404, {"error": "no such job"})
            return self.json(200, {k: jobs[job].get(k) for k in ("state", "error", "seconds")} | {"job": job})
        if p.startswith("/v1/sing/file/"):
            job = self.job_of("/v1/sing/file/", ".m4a")
            f = job and os.path.join(OUT, job + ".m4a")
            if not f or not os.path.exists(f):
                return self.json(404, {"error": "no such file"})
            self.send_response(200)
            self.send_header("content-type", "audio/mp4")
            self.send_header("content-length", str(os.path.getsize(f)))
            self.end_headers()
            with open(f, "rb") as fh:
                shutil.copyfileobj(fh, self.wfile)
            return
        return self.json(404, {"error": "POST /v1/sing/make, GET /v1/sing/job/<job>, GET /v1/sing/file/<job>.m4a"})

    def do_DELETE(self):
        if not self.keyed():
            return
        job = self.job_of("/v1/sing/file/")
        if not job:
            return self.json(404, {"error": "no such job"})
        with lock:
            try:
                os.remove(os.path.join(OUT, job + ".m4a"))
            except OSError:
                pass
            jobs.pop(job, None)
        return self.json(200, {"gone": job})

    def do_POST(self):
        if self.path.split("?")[0].rstrip("/") != "/v1/sing/make":
            return self.json(404, {"error": "only POST /v1/sing/make"})
        if not self.keyed():
            return
        n = int(self.headers.get("content-length") or 0)
        if n <= 0 or n > MOST_BODY:
            return self.json(413, {"error": "a body up to 16 KB"})
        try:
            part = part_of(json.loads(self.rfile.read(n)))
        except (ValueError, KeyError, TypeError) as e:
            return self.json(400, {"error": "a part: recipe, bpm, notes and sung (%s)" % e})
        job = uuid.uuid4().hex
        with lock:
            jobs[job] = {"state": "queued", "at": time.time()}
        threading.Thread(target=make, args=(job, self.bearer(), part), daemon=True).start()
        return self.json(202, {"job": job})


if __name__ == "__main__":
    if sys.argv[1:2] == ["--try"]:
        part = part_of(json.load(open(sys.argv[2])))
        voice, sr = sing(part, os.environ["LITELLM_KEY"])
        to_m4a(voice, sr, sys.argv[3])
        print("%s: %.1f s" % (sys.argv[3], len(voice) / sr))
        sys.exit(0)
    os.makedirs(OUT, exist_ok=True)
    threading.Thread(target=sweep, daemon=True).start()
    print("singing on :%d -> the voice %s at %s, out %s" % (PORT, VOICE_MODEL, LITELLM, OUT), flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Singing).serve_forever()
