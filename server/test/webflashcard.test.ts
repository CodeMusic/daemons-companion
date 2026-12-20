// C-475: IN THIS BROWSER, as THE ENGINE ROOM draws it -- what it says where a board cannot be reached, and its buttons
import { afterEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error -- the page's own script, plain JavaScript
import { flash } from "../admin/flash.js";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const made = (hub: unknown = { https: "engine.example", never: true }) =>
  flash({ esc, key: () => null, builds: [["t-embed", "T-Embed (any)"]], redraw() {}, api: async () => { if (!hub) throw new Error("not found"); return hub; } });

describe("IN THIS BROWSER (C-475)", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("points a page on plain http to the HTTPS one", async () => {
    vi.stubGlobal("navigator", {}); vi.stubGlobal("isSecureContext", false);
    expect(await made().card()).toContain('href="https://engine.example/admin/#devices"');
  });
  it("says which browsers can, in one that cannot", async () => {
    vi.stubGlobal("navigator", {}); vi.stubGlobal("isSecureContext", true);
    const card = await made().card();
    expect(card).toMatch(/Chrome or Edge/); expect(card).not.toContain("data-act");
  });
  it("offers to connect a board, and draws nothing for a hub from before this", async () => {
    vi.stubGlobal("navigator", { serial: {} }); vi.stubGlobal("window", { addEventListener() {} });
    const f = made();
    expect(await f.card()).toContain('data-act="webconnect"');
    expect(Object.keys(f.acts)).toEqual(["webconnect", "webname", "webflash", "webclear"]);
    expect(await made(null).card()).toBe("");
  });
});
