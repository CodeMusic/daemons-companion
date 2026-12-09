// C-795: each daemon's CHAT colours, taken from its own sprite (app/tools/daemon-colours.py writes app/art/daemonColours.ts;
// app/shared/ui/chatTheme.ts derives the rest). Every word is read on what it sits on at 4.5:1, in both schemes; the
// generated file is current without Python (its hash of the sprites and the generator is re-computed here); an unknown
// daemon is plain. The app's code is imported by path, as chatturns.test.ts does.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import speciesJson from "../data/species.json" with { type: "json" };

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const app = (f: string) => import(/* @vite-ignore */ join(ROOT, "app", f)) as Promise<any>;
const { chatTheme, contrast } = await app("shared/ui/chatTheme.ts");
const { DAEMON_COLOURS, DAEMON_COLOURS_FROM } = await app("art/daemonColours.ts");

type Row = { art?: { front?: string | null } | null };
const ROWS = Object.entries(speciesJson as unknown as Record<string, Row>).filter(([k, r]) => /^\d+$/.test(k) && r && typeof r === "object");
const artOf = (r: Row) => r.art?.front ? r.art.front.split("/").pop()!.replace("_front.png", "") : null;
const spriteFile = (r: Row) => { const n = artOf(r); return n ? join(ROOT, "server", "data", "art", n + ".png") : null; };
const DRAWN = ROWS.filter(([, r]) => { const f = spriteFile(r); return f && existsSync(f); }).map(([k]) => Number(k));

const MIN = 4.5;
const SCHEMES = ["light", "dark"] as const;

describe("each daemon's colours (C-795)", () => {
  it("has a row for every daemon that has a sprite, and for no other", () => {
    expect(Object.keys(DAEMON_COLOURS).map(Number).sort((a, b) => a - b)).toEqual(DRAWN);
    expect(DRAWN.length).toBeGreaterThan(380);
  });

  it("is current: the sprites and the generator hash to what the file says", () => {
    const h = createHash("sha256");
    h.update(readFileSync(join(ROOT, "app", "tools", "daemon-colours.py")));
    h.update(readFileSync(join(ROOT, "server", "data", "streaks.json")));
    for (const [k, r] of ROWS.sort((a, b) => Number(a[0]) - Number(b[0]))) {
      const f = spriteFile(r);
      h.update(`${k}:${artOf(r) ?? ""}:`);
      if (f && existsSync(f)) h.update(readFileSync(f));
      h.update("\n");
    }
    expect(DAEMON_COLOURS_FROM, "run: python3 app/tools/daemon-colours.py --write").toBe(h.digest("hex"));
  });

  it("gives every daemon both schemes, each its own", () => {
    for (const n of DRAWN) {
      const [light, dark] = SCHEMES.map((s) => chatTheme(n, s));
      expect(light.page, `#${n}`).toMatch(/^#[0-9a-f]{6}$/);
      expect(dark.page).toMatch(/^#[0-9a-f]{6}$/);
      expect(contrast(light.page, "#ffffff")).toBeLessThan(contrast(dark.page, "#ffffff"));
    }
  });

  it("is coloured by the sprite: daemons do not all share one theme", () => {
    const pages = new Set(DRAWN.map((n) => chatTheme(n, "dark").mine));
    expect(pages.size).toBeGreaterThan(150);
  });

  it("reads every word at 4.5:1 on what it sits on, as it is drawn", () => {
    const bad: string[] = [];
    const need = (who: string, a: string, b: string, what: string) => { const c = contrast(a, b); if (c < MIN) bad.push(`${who} ${what} ${c.toFixed(2)}`); };
    for (const n of [...DRAWN, 0, -1, 9999]) for (const s of SCHEMES) {
      const t = chatTheme(n, s), who = `#${n} ${s}`;
      for (const on of [t.page, t.card]) { need(who, t.text, on, "text"); need(who, t.soft, on, "soft"); need(who, t.tint, on, "tint"); }
      need(who, t.mineText, t.mine, "mineText on mine");
      need(who, t.theirsText, t.theirs, "theirsText on theirs");
      need(who, t.onTint, t.tint, "onTint on tint");
    }
    expect(bad).toEqual([]);
  });

  it("gives an unknown daemon a plain theme, in both schemes", () => {
    for (const n of [0, -3, 99999, 1.5, NaN]) for (const s of SCHEMES) {
      const t = chatTheme(n, s);
      expect(t).toEqual(chatTheme(0, s));
      for (const k of ["page", "card", "text", "soft", "line", "stage", "tint", "onTint", "mine", "mineText", "theirs", "theirsText"]) expect(t[k]).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(chatTheme(0, "light").page).not.toBe(chatTheme(0, "dark").page);
  });
});
