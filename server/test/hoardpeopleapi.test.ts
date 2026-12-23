// C-577: THE PEOPLE in THE HOARD's pictures, asked of the hub -- and the whole way round THE MESH: a picture put in, read
// by a node that says it has a face reader (this test is that node, speaking THE MESH's own requests), the people shown
// to whoever may read the picture, a name given. The squaring is real ffmpeg, so this runs where one is found.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { embSaid } from "../src/hoard/faces.js";
import { pngOf } from "../src/hoard/render.js";
import { FOUND_FFMPEG } from "../src/machine/voice.js";

const tmp = mkdtempSync(join(tmpdir(), "hoard-people-api-"));
const st = new Store(":memory:"), server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null }, st);
const KA = "phone-a-key-0123456789abcdef", KB = "phone-b-key-0123456789abcdef", KN = "node-key-0123456789abcdefgh";
let hub = "";
beforeAll(async () => {
  st.addPhone(KA, "Ada's phone"); st.addPhone(KB, "Ben's phone"); st.addPhone(KN, "THE MESH (seer)");
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  hub = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await fetch(`${hub}/api/engine/hoard/offer`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dir: mkdtempSync(join(tmp, "drive-")), gb: 0.01 }) });
});
afterAll(() => { server.close(); rmSync(tmp, { recursive: true, force: true }); });
const call = async (p: string, key: string | null, body?: unknown, raw?: Buffer) => {
  const r = await fetch(hub + p, { method: body !== undefined || raw ? "POST" : "GET",
    headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), "content-type": raw ? "application/octet-stream" : "application/json" },
    body: raw ? new Uint8Array(raw) : body !== undefined ? JSON.stringify(body) : undefined });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as any };
};
// a real picture: a grey square, as a PNG
const picture = (shade: number) => pngOf(new Uint8Array(32 * 32 * 3).fill(shade), 32, 32);
// this test as a node of THE MESH with a face reader: one ask for work
const node = (caps: string[]) => call("/api/mesh/take", KN, { id: "seer", name: "seer", caps, cores: 8, speed: 5, load: 0, holds: 0 });
const settle = async (until: () => Promise<boolean>) => { for (let i = 0; i < 100; i++) { if (await until()) return; await new Promise((r) => setTimeout(r, 50)); } throw new Error("it never settled"); };

describe("THE PEOPLE, asked of the hub (C-577)", () => {
  it("says there is no face reader until a node with one is here, and reads nothing", async () => {
    await call("/api/hoard/upload?name=one.png&share=household", KA, undefined, picture(90));
    expect((await call("/api/hoard/people", KA)).body).toMatchObject({ people: [], read: 0, unread: 1, able: false, reading: false });
    const no = await call("/api/hoard/people/read", KA, {});
    expect(no.status).toBe(503);
    expect(no.body.error).toMatch(/no face reader/);
  });
});

describe.skipIf(!FOUND_FFMPEG)("a picture's faces read the whole way round THE MESH (C-577)", () => {
  let id = "";
  it("a node with a reader is given the picture, squared; what it says is kept and shown as a person", async () => {
    expect((await node(["faces"])).body.job).toBeNull();                    // it is here now, with nothing to do yet
    expect((await call("/api/hoard/people", KA)).body.able).toBe(true);
    expect((await call("/api/hoard/people/read", KA, {})).body).toMatchObject({ ok: true });
    let job: any = null;
    await settle(async () => { job = (await node(["faces"])).body.job; return !!job; });
    expect(job).toMatchObject({ kind: "faces", args: [], inputs: { p0: true }, outputs: { faces: true } });
    const square = await fetch(`${hub}/api/mesh/in/${job.id}/p0`, { headers: { authorization: `Bearer ${KN}` } });
    const jpeg = Buffer.from(await square.arrayBuffer());
    expect(jpeg.subarray(0, 3).toString("hex")).toBe("ffd8ff");             // a JPEG: the square the makings use
    const emb = new Float32Array(16); emb[3] = 1;
    const said = { model: "test-reader", pictures: { p0: { faces: [{ x: 0.3, y: 0.2, w: 0.4, h: 0.5, det: 0.95, emb: embSaid(emb), mouth: { x: 0.5, y: 0.55, w: 0.12, chin: 0.1 } }] } } };
    const put = await fetch(`${hub}/api/mesh/out/${job.id}/faces?node=seer`, { method: "PUT", headers: { authorization: `Bearer ${KN}`, "content-type": "application/octet-stream" }, body: JSON.stringify(said) });
    expect(put.status).toBe(200);
    expect((await call("/api/mesh/done", KN, { id: job.id, node: "seer", ok: true })).status).toBe(200);
    let people: any;
    await settle(async () => { people = (await call("/api/hoard/people", KA)).body; return people.read === 1 && !people.reading; });
    expect(people).toMatchObject({ unread: 0, error: "" });
    expect(people.people).toHaveLength(1);
    expect(people.people[0]).toMatchObject({ label: "", count: 1, face: { x: 0.3, y: 0.2, w: 0.4, h: 0.5 } });
    expect(JSON.stringify(people)).not.toMatch(/emb/);
    id = people.people[0].id;
  });
  it("whoever may read the picture sees the person; each names them for themselves", async () => {
    expect((await call("/api/hoard/people/name", KA, { id, label: "Gran" })).status).toBe(200);
    expect((await call("/api/hoard/people", KA)).body.people[0].label).toBe("Gran");
    const bens = (await call("/api/hoard/people", KB)).body;                // the picture is shared with the household
    expect(bens.people).toHaveLength(1);
    expect(bens.people[0].label).toBe("");
    expect((await call("/api/hoard/people/name", KB, { id: "f".repeat(64) + ":0", label: "x" })).status).toBe(404);
    expect((await call("/api/hoard/people/name", KB, { id, label: "x".repeat(200) })).status).toBe(200);
    expect((await call("/api/hoard/people", KB)).body.people[0].label).toHaveLength(40);
  });
});
