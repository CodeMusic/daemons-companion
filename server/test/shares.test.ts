import { describe, expect, it } from "vitest";
import { nameOf, sharesOf } from "../src/game/save/shares.js";

// C-589: CONTENT SHARES -- every QR code the game's pages end on, each once, named from its address
describe("CONTENT SHARES (C-589)", () => {
  it("names a share from its address, gracefully", () => {
    expect(nameOf("https://soundcloud.com/codemusai/06-crystal-clear-or-crystal")).toMatchObject({ name: "CRYSTAL CLEAR OR CRYSTAL", kind: "song", where: "SoundCloud" });
    expect(nameOf("https://soundcloud.com/codemusai/08-slumbering-s-t-a-r-r").name).toBe("SLUMBERING STARR");
    expect(nameOf("https://soundcloud.com/codemusai/14-25-desperate-shadows").name).toBe("DESPERATE SHADOWS");
    expect(nameOf("https://soundcloud.com/codemusai/10-1001-fatal-error").name).toBe("1001 FATAL ERROR");   // a title's number stays
    expect(nameOf("https://soundcloud.com/codemusai/17-tys-redemption-part1").name).toBe("TYS REDEMPTION PART 1");
    expect(nameOf("https://seeingsharpca.wordpress.com/2025/09/05/%f0%9f%95%8a%ef%b8%8f-the-folds-of-awareness/")).toMatchObject({ name: "THE FOLDS OF AWARENESS", kind: "post" });
    expect(nameOf("https://github.com/CodeMusic/DAEMONS/blob/main/docs/guide.md")).toMatchObject({ name: "GUIDE", kind: "text" });
    expect(nameOf("https://open.spotify.com/episode/1BvPzmV46drWhhePPiZvk1")).toMatchObject({ name: "AN EPISODE ON SPOTIFY", kind: "episode" });
    expect(nameOf("not a url")).toMatchObject({ ok: false, kind: "link" });
    expect(nameOf("https://example.org/%E0%A4%A")).toMatchObject({ ok: true, where: "example.org" });   // a broken escape is not an error
  });

  it("lists each address once, naming only the pages found", () => {
    const none = sharesOf(() => false), all = sharesOf(() => true);
    expect(none.length).toBe(all.length);
    expect(new Set(all.map((s) => s.url)).size).toBe(all.length);
    expect(none.every((s) => s.found.length === 0 && s.unfound > 0)).toBe(true);
    expect(all.every((s) => s.unfound === 0 && s.found.length > 0)).toBe(true);
    expect(all.find((s) => s.book === "GUIDE")?.found).toEqual(["THE GUIDE"]);
    expect(all.some((s) => s.name === "SLUMBERING STARR")).toBe(true);
  });
});
