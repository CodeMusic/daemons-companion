// C-818: is the Tiiny well -- what the hub makes of the gate's reading, and how THE HUB card says it
import { describe, expect, it } from "vitest";
import { tiinyIn } from "../src/machine/tiiny.js";
import { KEEP } from "../src/machine/tiinykeep.js";
import { needsLook, readWell, wellSaid, type TiinyReading } from "../src/machine/tiinyhealth.js";

const settings = (o: Record<string, string>) => (k: string) => o[k] ?? null;
const at = tiinyIn(settings({ "tiiny.url": "http://seer.test:4000/v1", "tiiny.key": "k", "tiiny.stream": "http://seer.test:4001/v1" }))!;
const NOW = Date.parse("2026-12-21T12:00:20Z");
const good: TiinyReading = { at: "2026-12-21T12:00:00Z", tempC: 57, memFreeMB: 24302, upS: 54022, rootFreeMB: 3916, dataFreeMB: 656856, failed: [],
                             loaded: [{ id: KEEP[2], npu: 8 }] };
const answers = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("C-818: is the Tiiny well", () => {
  it("needs a look only past a line, each named", () => {
    expect(needsLook(good)).toEqual([]);
    expect(needsLook({ ...good, tempC: 84, memFreeMB: 2048, rootFreeMB: 1024, dataFreeMB: 51_200 })).toEqual([]);
    expect(needsLook({ ...good, tempC: 85 })).toEqual(["it is hot"]);
    expect(needsLook({ ...good, memFreeMB: 2047 })).toEqual(["memory is short"]);
    expect(needsLook({ ...good, rootFreeMB: 1023 })).toEqual(["its system disk is nearly full"]);
    expect(needsLook({ ...good, dataFreeMB: 51_199 })).toEqual(["its data disk is nearly full"]);
    expect(needsLook({ ...good, failed: ["kb.service"] })).toEqual(["a service failed: kb.service"]);
  });
  it("asks the gate with the key, and names the kept models that are not loaded", async () => {
    let url = "", key: unknown;
    const f = (async (u: string, o?: RequestInit) => { url = u; key = (o?.headers as Record<string, string>).Authorization; return new Response(JSON.stringify(good)); }) as unknown as typeof fetch;
    const w = await readWell(at, KEEP, f);
    expect([url, key]).toEqual(["http://seer.test:4001/tiiny/health", "Bearer k"]);
    expect(w).toEqual({ reading: good, missing: [KEEP[0], KEEP[1], KEEP[3]] });
  });
  it("has no reading when the gate has none, answers badly or is away; nothing at all without a gate", async () => {
    const none = { reading: null, missing: [] };
    expect(await readWell(at, KEEP, answers({ error: "no reading" }, 502))).toEqual(none);
    expect(await readWell(at, KEEP, answers({ ...good, tempC: "warm" }))).toEqual(none);
    expect(await readWell(at, KEEP, answers(null))).toEqual(none);
    expect(await readWell(at, KEEP, (async () => { throw new Error("away"); }) as unknown as typeof fetch)).toEqual(none);
    expect(await readWell({ ...at, stream: undefined }, KEEP, answers(good))).toBeNull();
  });
  it("does not call a model missing when what is loaded is unknown", async () => {
    expect((await readWell(at, KEEP, answers({ ...good, loaded: null })))!.missing).toEqual([]);
  });
  it("says it in a line, and the rest under it", () => {
    expect(wellSaid({ reading: good, missing: [KEEP[0], KEEP[1], KEEP[3]] }, NOW)).toEqual({ look: false,
      line: "Well · 57°C · 24 GB memory free · up 15 h",
      more: ["Loaded: voice (8%)", "Not loaded: thinking, hearing, music", "Disk: system 3.8 GB free, data 641 GB free", "Read 20 seconds ago"] });
    const bad = wellSaid({ reading: { ...good, tempC: 91, loaded: [], upS: 300_000 }, missing: [] }, NOW);
    expect(bad).toMatchObject({ look: true, line: "Needs a look: it is hot · 91°C · 24 GB memory free · up 3 days" });
    expect(bad.more[0]).toBe("Loaded: nothing");
    expect(wellSaid({ reading: { ...good, loaded: null }, missing: [] }, NOW).more[0]).toBe("Loaded: not known");
  });
  it("never says an old reading is current", () => {
    expect(wellSaid({ reading: null, missing: [] }, NOW)).toEqual({ look: null, line: "No reading of how it is", more: [] });
    expect(wellSaid({ reading: good, missing: [] }, NOW + 4 * 60_000)).toEqual({ look: null, line: "No reading of how it is", more: ["Last read 4 minutes ago"] });
  });
});
