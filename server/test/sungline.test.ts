// C-491: a line singing together in THE BOOK OF QUOTATIONS -- GET /api/sung?line=1 asks the singing door for each verse in
// its own form's voice and the chorus in the line's last form's; without `line`, the last form sings them all, as C-710 has
// it. A stand-in door; no save, and never the user's own.
import { afterAll, beforeAll, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { createServer, type Server } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { SONGS } from "../src/damagotchi/ownsong.js";
import { sungId, sungParts } from "../src/machine/sungverses.js";
import { voiceRecipe } from "../src/psyche/voices.js";
import speciesJson from "../data/species.json" with { type: "json" };

const SPECIES = speciesJson as unknown as Record<string, { types: string[]; category: string }>;
const LAST = Object.keys(SONGS.chorus ?? {}).find((f) => (SONGS.songs[f] ?? []).length === 3)!, LINE = SONGS.songs[LAST];
const dir = mkdtempSync(join(tmpdir(), "sungline-")), store = new Store(":memory:");
const door = createServer((req, res) => {
  req.resume();
  if (req.url?.endsWith(".m4a")) return void res.end("the voice");
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify(req.url?.endsWith("/make") ? { job: "j" } : { state: "done", seconds: 1 }));
});
const listen = (s: Server) => new Promise<string>((r) => s.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${(s.address() as AddressInfo).port}`)));
let server: Server, base = "";
beforeAll(async () => {
  for (const f of LINE) store.setSetting(`voice.recipe.${f}`, `VOICE-${f}`);
  store.setSetting("sing.url", await listen(door));
  server = makeServer({ ...DEFAULTS, database: join(dir, "c.db"), savePath: join(dir, "none.sav") }, store);
  base = await listen(server);
});
afterAll(() => { server.close(); door.close(); rmSync(dir, { recursive: true, force: true }); });

type List = { singer: boolean; parts: { part: string; words: string; sung: { id: string; state: string } | null }[] };
const list = async (q: string) => await (await fetch(`${base}/api/sung?species=${LAST}${q}`)).json() as List;

it("asks for each verse in its own form's voice, and the chorus in its last form's", async () => {
  const l = await list("&line=1");
  expect(l.singer).toBe(true);
  expect(l.parts.map((p) => p.part[0]).join("")).toBe("fcfcf");
  // a sung part's id is hashed from its notes, its words and the voice it is sung in: so the id says who sings it
  const inVoice = (i: number, f: string) => sungId(sungParts(LAST)[i], voiceRecipe({ ...SPECIES[f], species: Number(f) }, null, `VOICE-${f}`));
  expect(l.parts.map((p) => p.sung!.id)).toEqual([LINE[0], LAST, LINE[1], LAST, LINE[2]].map((f, i) => inVoice(i, f)));
});
it("shares its last form's own parts with that form's song, and keeps the earlier verses apart", async () => {
  const together = await list("&line=1"), alone = await list("");
  const same = together.parts.map((p, i) => p.sung!.id === alone.parts[i].sung!.id);
  expect(same).toEqual([false, true, false, true, true]);
});
