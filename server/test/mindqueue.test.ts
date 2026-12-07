// C-689: work that needs a strong mind waits in that mind's queue when it is busy, and never falls to a weak one
import { afterEach, describe, expect, it, vi } from "vitest";
import type { House } from "../src/machine/house.js";
import { MindQueue } from "../src/machine/mindqueue.js";
import { Tasks } from "../src/machine/tasks.js";
import { forgetHistory } from "../src/machine/thoughtroute.js";
import { preferTiiny } from "../src/machine/tiinyfirst.js";

const tick = () => new Promise((r) => setTimeout(r, 5));

describe("a mind's queue (C-689)", () => {
  it("gives a free mind at once, then one at a time in the order asked", async () => {
    const q = new MindQueue(), got: string[] = [];
    const a = (await q.turn("m", 1000))!;
    const b = q.turn("m", 1000).then((r) => { got.push("b"); return r!; }), c = q.turn("m", 1000).then((r) => { got.push("c"); return r!; });
    expect(await q.turn("other", 1000)).toBeTypeOf("function");        // another mind's line is its own
    await tick(); expect(got).toEqual([]);
    a(); a(); await tick(); expect(got).toEqual(["b"]);                // let go twice, it counts once
    (await b)(); await tick(); expect(got).toEqual(["b", "c"]);
    (await c)(); expect(q.busy("m")).toBe(false);
  });
  it("waits for whatever else the mind is doing", async () => {
    const q = new MindQueue(), one = q.hold("m"), two = q.hold("m"), got = vi.fn();
    void q.turn("m", 1000).then(got);
    one(); await tick(); expect(got).not.toHaveBeenCalled();
    two(); await tick(); expect(got).toHaveBeenCalled();
  });
  it("is not held back by work that began after it joined", async () => {
    const q = new MindQueue(), one = q.hold("m"), got: string[] = [];
    const a = q.turn("m", 1000).then((r) => { got.push("a"); return r!; }), b = q.turn("m", 1000).then((r) => { got.push("b"); return r!; });
    const later = q.hold("m");
    one(); await tick(); expect(got).toEqual(["a"]);                   // and still one turn at a time
    (await a)(); await tick(); expect(got).toEqual(["a", "b"]);
    (await b)(); later(); expect(q.busy("m")).toBe(false);
  });
  it("is left when it is stopped or too long, and the next moves up", async () => {
    const q = new MindQueue(), a = q.hold("m"), ctl = new AbortController();
    const stopped = q.turn("m", 1000, ctl.signal), late = q.turn("m", 5), last = q.turn("m", 1000);
    ctl.abort();
    expect(await stopped).toBeNull(); expect(await late).toBeNull();
    a(); expect(await last).toBeTypeOf("function");
    expect(await q.turn("m", 1000, ctl.signal)).toBeNull();
  });
});

describe("a write that needs a strong mind (C-689)", () => {
  afterEach(() => { vi.unstubAllGlobals(); forgetHistory(); });
  class Boards { get any() { return true; } async talk() { return {}; } async voice() { return null; } async transcribe() { return null; } async write() { return "weak words"; } }
  const boards = () => new Boards() as unknown as House, at = { base: "http://tiiny", key: "" } as any;
  // a Tiiny that answers only when let go, in the order asked
  const tiiny = () => {
    const asked: string[] = [], go: ((r: Response) => void)[] = [];
    vi.stubGlobal("fetch", vi.fn((_u: string, init: RequestInit) => new Promise<Response>((ok) => { asked.push(JSON.parse(String(init.body)).messages.at(-1).content); go.push(ok); })));
    return { asked, answer: (s: string, status = 200) => go.shift()!(new Response(JSON.stringify({ choices: [{ message: { content: s } }] }), { status })) };
  };
  it("waits for the busy Tiiny, says so, and is told by it", async () => {
    const t = tiiny(), h = preferTiiny(boards(), () => ({ at, model: "m" })), waits = vi.fn();
    const a = h.write("s", "one", 300, { quick: true }); await tick();
    const b = h.write("s", "a story", 300, { strong: true, waits }); await tick();
    expect(t.asked).toEqual(["one"]);
    expect(waits.mock.calls).toEqual([["the Tiiny"]]);
    t.answer("done"); await a; await tick();
    expect(waits.mock.calls).toEqual([["the Tiiny"], [null]]);
    t.answer("a fine story");
    expect(await b).toBe("a fine story");
  });
  it("holds up nothing that any mind can do", async () => {
    const t = tiiny(), h = preferTiiny(boards(), () => ({ at, model: "m" }));
    const a = h.write("s", "a story", 300, { strong: true }); await tick();
    const b = h.write("s", "a line", 300, { quick: true }); await tick();
    expect(t.asked).toEqual(["a story", "a line"]);
    t.answer("x"); t.answer("y"); expect([await a, await b]).toEqual(["x", "y"]);
  });
  it("never falls to a weak mind, and leaves the queue free after a failure", async () => {
    const t = tiiny(), h = preferTiiny(boards(), () => ({ at, model: "m" }));
    const a = h.write("s", "a story", 300, { strong: true }); await tick();
    t.answer("no", 503);
    await expect(a).rejects.toThrow("no strong mind answered");
    const waits = vi.fn(), b = h.write("s", "again", 300, { strong: true, waits }); await tick();
    t.answer("told"); expect(await b).toBe("told");
    expect(waits).not.toHaveBeenCalled();
  });
  it("is never sent to a mind that came to send words out of the house while it waited", async () => {
    let home = true;
    const desk = { e: { id: "d", name: "Desk", url: "http://10.0.0.5/v1", key: "", model: "m" }, model: "m", home: true };
    const t = tiiny(), h = preferTiiny(boards(), () => null, undefined, (homeOnly) => homeOnly && !home ? [] : [{ ...desk, home }]);
    void h.write("s", "one", 300); await tick();
    const b = h.write("s", "my own story", 300, { strong: true, private: true }); b.catch(() => {}); await tick();
    home = false; t.answer("done"); await tick();
    await expect(b).rejects.toThrow("no strong mind");
    expect(t.asked).toEqual(["one"]);
  });
  it("leaves the queue at once when stopped", async () => {
    const t = tiiny(), h = preferTiiny(boards(), () => ({ at, model: "m" })), ctl = new AbortController();
    void h.write("s", "one", 300); await tick();
    const b = h.write("s", "a story", 300, { strong: true, signal: ctl.signal }); await tick();
    ctl.abort();
    await expect(b).rejects.toThrow("stopped");
    expect(t.asked).toEqual(["one"]);
  });
  it("goes to what there is when the house has no strong mind", async () => {
    expect(await preferTiiny(boards(), () => null).write("s", "a story", 300, { strong: true })).toBe("weak words");
    const small = { e: { id: "e", name: "Desk", url: "http://10.0.0.5/v1", key: "", model: "m", probe: { ok: true, tier: "S" } as any }, model: "m", home: true };
    const t = tiiny(), p = preferTiiny(boards(), () => null, undefined, () => [small]).write("s", "a story", 300, { strong: true });
    await tick(); t.answer("small words"); expect(await p).toBe("small words");
  });
  it("takes a free mind at home before waiting, and one in the world only when home fails", async () => {
    const ep = (name: string, home: boolean) => ({ e: { id: name, name, url: home ? "http://10.0.0.5/v1" : "https://example.com/v1", key: "", model: name }, model: name, home });
    const t = tiiny(), by: string[] = [], h = preferTiiny(boards(), () => ({ at, model: "m" }), undefined, () => [ep("Cloud", false), ep("Desk", true)]);
    void h.write("s", "one", 300, { by: () => {} }); await tick();
    const b = h.write("s", "a story", 300, { strong: true, by: (m) => by.push(m) }); await tick();
    expect(by).toEqual(["Desk"]);                                      // the Tiiny is busy, Desk is not
    t.answer("x"); t.answer("no", 503); await tick();
    expect(by).toEqual(["Desk", "the Tiiny"]);
    t.answer("no", 503); await tick();
    expect(by).toEqual(["Desk", "the Tiiny", "Cloud"]);
    t.answer("told"); expect(await b).toBe("told");
  });
});

it("a task that waited is timed from when its turn came (C-689)", () => {
  let kept: string | null = null, now = new Date("2026-12-07T12:00:00Z");
  const ts = new Tasks(() => kept, (_k, v) => { kept = v; }, () => now), t = ts.open({ kind: "story", title: "x", state: "thinking" });
  ts.update(t.id, { state: "waiting", mind: "the Tiiny" });
  now = new Date("2026-12-07T12:10:00Z"); ts.update(t.id, { state: "thinking" });
  now = new Date("2026-12-07T12:11:00Z"); ts.update(t.id, { state: "done" });
  expect(ts.find(t.id)).toMatchObject({ state: "done", ms: 60_000, mind: "the Tiiny" });
});
