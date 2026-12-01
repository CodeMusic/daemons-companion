// C-708: EUDAIMONIA's public board through the hub, for a device that cannot reach the site (the Tab5 at home)
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { createServer } from "node:http";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";

const site = createServer((req, res) => {
  if (req.url === "/api/board") { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ board: { projects: [{ ident: "daemons", open: 3 }] } })); return; }
  res.writeHead(404); res.end();
});
const hub = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null });
let hubPort = 0;
beforeAll(async () => {
  await new Promise<void>((r) => site.listen(0, "127.0.0.1", () => r()));
  process.env.DAEMONS_EUDAIMONIA_URL = `http://127.0.0.1:${(site.address() as AddressInfo).port}/`;
  await new Promise<void>((r) => hub.listen(0, "127.0.0.1", () => r()));
  hubPort = (hub.address() as AddressInfo).port;
});
afterAll(() => { hub.close(); site.close(); delete process.env.DAEMONS_EUDAIMONIA_URL; });

describe("THE SITES: EUDAIMONIA's board through the hub (C-708)", () => {
  it("passes the site's board along as it is", async () => {
    const r = await fetch(`http://127.0.0.1:${hubPort}/api/sites/board`);
    expect(r.status).toBe(200);
    expect((await r.json()).board.projects[0].open).toBe(3);
  });
  it("says why when the site does not answer", async () => {
    process.env.DAEMONS_EUDAIMONIA_URL = "http://127.0.0.1:1";
    const r = await fetch(`http://127.0.0.1:${hubPort}/api/sites/board`);
    expect(r.status).toBe(502);
    expect((await r.json()).error).toMatch(/EUDAIMONIA did not answer/);
  });
});
