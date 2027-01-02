// C-855: a crash report the app sends the hub, checked and kept as one file a report, in the form DAEMONS'
// tools/crashtriage.py reads ({app, build, version, when, kind, message, stack}). Nothing is sent on and no ticket is
// opened here: crashtriage.py does that. A report can hold what a person typed, so its message and stack are never logged.
import { linkSync, mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join } from "node:path";

export const CRASH_MOST = 256 * 1024;   // the request's bytes
const LIMITS = { app: 80, bundle: 120, build: 40, version: 40, when: 40, kind: 120, id: 64, message: 8 * 1024, stack: 96 * 1024 } as const;
const NEEDED = ["app", "build", "version", "when", "kind", "stack"] as const;

export type Crash = { app: string; build: string; version: string; when: string; kind: string; message: string; stack: string; bundle?: string; id?: string };
export type Checked = { ok: true; crash: Crash } | { ok: false; error: string };

export function checkCrash(b: unknown): Checked {
  if (!b || typeof b !== "object" || Array.isArray(b)) return { ok: false, error: "a crash report is a JSON object" };   // DRAFT
  const d = b as Record<string, unknown>, out: Record<string, string> = {};
  for (const [k, most] of Object.entries(LIMITS)) {
    const v = d[k];
    if (v === undefined || v === null) continue;
    if (typeof v !== "string" && !(typeof v === "number" && (k === "build" || k === "version"))) return { ok: false, error: `${k} is not text` };   // DRAFT
    const s = String(v);
    if (s.length > most) return { ok: false, error: `${k} is too long` };   // DRAFT
    out[k] = s;
  }
  for (const k of NEEDED) if (!out[k]?.trim()) return { ok: false, error: `a crash report needs ${k}` };   // DRAFT
  if (Number.isNaN(Date.parse(out.when))) return { ok: false, error: "when is not a time" };   // DRAFT
  if (out.id !== undefined && !/^[\w.-]+$/.test(out.id)) return { ok: false, error: "id is letters, digits, dots and dashes" };   // DRAFT
  return { ok: true, crash: { message: "", ...out } as Crash };
}

/** Writes the report beside its name and links it into place, so a file is never half-written and never overwritten.
 *  Returns the file's name. */
export function keepCrash(dir: string, crash: Crash, now = new Date()): string {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  for (;;) {
    const name = `${stamp}-${randomBytes(6).toString("hex")}.json`, tmp = join(dir, `.${name}.part`);
    writeFileSync(tmp, JSON.stringify(crash, null, 1) + "\n", { flag: "wx", mode: 0o600 });
    try { linkSync(tmp, join(dir, name)); return name; }
    catch (e) { if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e; }
    finally { unlinkSync(tmp); }
  }
}

/** This machine, a private network (IPv4's three, IPv6's unique-local and link-local) or the tailnet (100.64/10). */
export function isHomeAddress(a?: string): boolean {
  if (!a) return false;
  const v4 = a.startsWith("::ffff:") ? a.slice(7) : a;
  const p = v4.split(".").map(Number);
  if (p.length === 4 && p.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
    const [x, y] = p;
    return x === 127 || x === 10 || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168) ||
      (x === 169 && y === 254) || (x === 100 && y >= 64 && y <= 127);
  }
  const s = a.toLowerCase();
  return s === "::1" || /^f[cd][0-9a-f]{2}:/.test(s) || /^fe[89ab][0-9a-f]:/.test(s);
}
