// C-744: the hub's HERMES book -- who may text the Hermes agent and at what level. Synthetic handles only.
import { describe, expect, it } from "vitest";
import { Store } from "../src/shared/db.js";
import { Texts } from "../src/shared/texts.js";
import { HermesBook, ROVERBYTE } from "../src/damagotchi/hermesbook.js";

const make = () => {
  const store = new Store(":memory:"), texts = new Texts(store);
  return { store, texts, book: new HermesBook(store, texts) };
};
const OWNER = "+1 555 0100", KID = "+1 555 0101", KIDMAIL = "kid@example.com", PAL = "+1 555 0102", STRANGER = "+1 555 0199";
const CHAT = "chat-a";

describe("HermesBook", () => {
  it("joins two entries into one person, who answers at every handle", () => {
    const { book } = make();
    const a = book.addPerson("Kid (phone)", "friend", { raw: KID }), b = book.addPerson("Kid (mail)", "friend", { raw: KIDMAIL });
    book.setNotify({ raw: KIDMAIL }, false);
    book.joinPerson(a.id, b.id, "Kid");
    expect(book.people()).toHaveLength(1);
    expect(book.people()[0]).toMatchObject({ id: a.id, name: "Kid", shown: [...a.shown, ...b.shown], notifyNewDaemon: false });
    for (const h of [KID, KIDMAIL]) expect(book.who(h, CHAT)).toMatchObject({ known: true, person: { id: a.id, name: "Kid" }, pool: `person-${a.id}` });
  });

  it("joins no one across types, to themself, or to nobody", () => {
    const { book } = make();
    const a = book.addPerson("Kid", "family", { raw: KID }), b = book.addPerson("Pal", "friend", { raw: PAL });
    for (const [x, y] of [[a.id, b.id], [a.id, a.id], [a.id, "nope"], ["nope", a.id]]) expect(() => book.joinPerson(x, y)).toThrow();
    expect(book.people()).toHaveLength(2);
  });

  it("drops one handle from a person, and the person with their last (C-792)", () => {
    const { book, texts } = make();
    const a = book.addPerson("Kid", "friend", [{ raw: KID }, { raw: KIDMAIL }]);
    expect(() => book.dropHandle(a.id, texts.hash(PAL))).toThrow();
    book.dropHandle(a.id, texts.hash(KID));
    expect(book.who(KID, CHAT).known).toBe(false);
    expect(book.who(KIDMAIL, CHAT)).toMatchObject({ known: true, person: { id: a.id } });
    expect(book.people()[0].shown).toEqual([a.shown[1]]);
    book.dropHandle(a.id, texts.hash(KIDMAIL));
    expect(book.people()).toEqual([]);
  });

  it("reads a ten-digit number and its +1 form as one handle, whichever was saved", () => {
    const forms = ["5555550100", "+15555550100", "1 (555) 555-0100"];
    for (const saved of forms) for (const sent of forms) {
      const { book, texts } = make();
      texts.trust(saved);
      expect(book.who(sent, CHAT).level?.id, `${saved} / ${sent}`).toBe("owner");
      texts.trust(sent, false);
      expect(book.who(saved, CHAT).known).toBe(false);
      texts.trust(saved); texts.block(sent);
      expect(book.who(saved, CHAT).known).toBe(false);
    }
  });

  it("still knows a handle kept as it was typed, before numbers were read alike", () => {
    const { store, texts, book } = make();
    const old = texts.hashAsTyped("5555550100");
    store.setSetting("text.senders", JSON.stringify([old]));
    expect(book.who("+15555550100", CHAT).level?.id).toBe("owner");
    texts.trust("+15555550100", false);
    expect(book.who("5555550100", CHAT).known).toBe(false);
  });

  it("leaves emails, chats and other countries' numbers as they are", () => {
    const { texts } = make();
    for (const x of ["kid5555550100@example.com", "any;-;+15555550100", "+445555550100", "555010"]) expect(texts.hash(x)).toBe(texts.hashAsTyped(x));
    expect(texts.hash("+445555550100")).not.toBe(texts.hash("5555550100"));
  });

  it("starts with Owner, Family, Friend and Acquaintance", () => {
    const { book } = make(), t = book.types();
    expect(t.map((x) => x.id)).toEqual(["owner", "family", "friend", "acquaintance"]);
    expect(t.map((x) => x.tools)).toEqual(["owner", "creative", "creative", "creative"]);
    expect(t.map((x) => x.memory)).toEqual(["owner", "household", "personal", "none"]);
    expect(t.find((x) => x.id === "family")!.notifyNewDaemon).toBe(true);
  });

  it("treats TEXTING's trainer handles as the Owner", () => {
    const { book, texts } = make();
    texts.trust(OWNER);
    const w = book.who(OWNER, CHAT);
    expect(w.known).toBe(true);
    expect(w.level!.id).toBe("owner");
    expect(w.pool).toBe("owner");
  });

  it("knows a person by any of their handles", () => {
    const { book } = make();
    const two = book.addPerson("Kid", "family", [{ raw: KID }, { raw: KIDMAIL }]);
    expect(two.shown).toEqual(["…0101", "k…@example.com"]);
    expect(book.people()[0].shown).toEqual(["…0101", "k…@example.com"]);
    expect(book.who(KID, CHAT).person).toEqual({ id: two.id, name: "Kid" });
    expect(book.who(KIDMAIL, CHAT).person!.id).toBe(two.id);
    expect(book.who(KID, CHAT).level!.id).toBe("family");
    expect(book.who(KID, CHAT).pool).toBe("household");
    const q = book.addPerson("Pal", "friend", { raw: PAL });
    expect(book.who(PAL, CHAT).pool).toBe(`person-${q.id}`);
    expect(book.people().map((x) => x.handles).flat().join()).not.toContain("555");
  });

  it("keeps one request per handle and at most 20", () => {
    const { book } = make();
    const long = "x".repeat(400);
    for (let i = 0; i < 3; i++) book.hold(STRANGER, i === 0 ? long : "again");
    expect(book.requests()).toHaveLength(1);
    expect(book.requests()[0].count).toBe(3);
    expect(book.requests()[0].first).toBe("x".repeat(280));
    const b2 = make().book;
    for (let i = 0; i < 25; i++) b2.hold(`+1 555 01${String(i + 10).padStart(2, "0")}`, `hi ${i}`);
    const r = b2.requests();
    expect(r).toHaveLength(20);
    expect(r.some((x) => x.first === "hi 0")).toBe(false);
    expect(r.some((x) => x.first === "hi 24")).toBe(true);
  });

  it("drops requests after 30 days", () => {
    const { book } = make();
    book.hold(STRANGER, "old", new Date("2026-01-01T00:00:00Z"));
    book.hold(PAL, "new", new Date("2026-02-15T00:00:00Z"));
    expect(book.requests().map((x) => x.first)).toEqual(["new"]);
  });

  it("adds a person from a request and forgets the request", () => {
    const { book } = make();
    const r = book.hold(STRANGER, "hello");
    const p = book.addPerson("Pal", "friend", { hash: r.hash });
    expect(book.requests()).toHaveLength(0);
    expect(p.shown).toEqual([r.shown]);
    expect(book.who(STRANGER, CHAT).person!.id).toBe(p.id);
  });

  it("declining blocks the handle", () => {
    const { book, texts } = make();
    const r = book.hold(STRANGER, "hello");
    book.decline(r.hash);
    expect(texts.standing(STRANGER)).toBe("blocked");
    expect(book.who(STRANGER, CHAT).known).toBe(false);
    expect(book.requests()).toHaveLength(0);
    const again = book.hold(STRANGER, "hello again");          // C-745: a declined handle is never held again
    expect(again).toMatchObject({ hash: r.hash, count: 0, blocked: true });
    expect(book.requests()).toHaveLength(0);
  });

  it("gives a group the lowest level of its members", () => {
    const { book, texts } = make();
    texts.trust(OWNER);
    book.addPerson("Kid", "family", { raw: KID });
    book.addPerson("Pal", "friend", { raw: PAL });
    const g1 = book.who(OWNER, "grp", [OWNER, KID]);
    expect(g1.level!.id).toBe("family");
    expect(g1.pool).toBe("household");
    const g2 = book.who(OWNER, "grp", [OWNER, KID, PAL]);
    expect(g2.level!.id).toBe("friend");
    expect(g2.pool).toBeNull();
    const g3 = book.who(OWNER, "grp", [OWNER, STRANGER]);
    expect(g3).toMatchObject({ known: false, level: null, pool: null });
  });

  it("ranks a custom type by its tools, then its memory", () => {
    const { book } = make();
    const t = { ...book.types()[3], id: "chatter", name: "Chatter", tools: "chat" as const, memory: "none" as const };
    book.saveType(t);
    book.addPerson("Pal", "friend", { raw: PAL });
    book.addPerson("Chat", "chatter", { raw: KID });
    expect(book.who(PAL, "grp", [PAL, KID]).level!.id).toBe("chatter");
  });

  it("refuses to delete Owner or a type in use", () => {
    const { book } = make();
    expect(() => book.deleteType("owner")).toThrow();
    book.addPerson("Pal", "friend", { raw: PAL });
    expect(() => book.deleteType("friend")).toThrow();
    book.deleteType("acquaintance");
    expect(book.types().map((x) => x.id)).not.toContain("acquaintance");
  });

  it("starts every chat as RoverByte", () => {
    const { book } = make();
    expect(book.form(CHAT)).toBe(ROVERBYTE);
    book.setForm(CHAT, 25);
    expect(book.form(CHAT)).toBe(25);
    expect(book.who(KID, CHAT).form).toBe(25);
    book.setForm(CHAT, null);
    expect(book.form(CHAT)).toBe(ROVERBYTE);
  });

  it("bumps the version on every write", () => {
    const { book } = make();
    const v0 = book.version();
    const p = book.addPerson("Pal", "friend", { raw: PAL });
    const v1 = book.version(); expect(v1).toBeGreaterThan(v0);
    book.setType(p.id, "family"); const v2 = book.version(); expect(v2).toBeGreaterThan(v1);
    book.hold(STRANGER, "hi"); const v3 = book.version(); expect(v3).toBeGreaterThan(v2);
    book.setForm(CHAT, 25); const v4 = book.version(); expect(v4).toBeGreaterThan(v3);
    book.saveType({ ...book.types()[2], name: "Pal" }); const v5 = book.version(); expect(v5).toBeGreaterThan(v4);
    book.removePerson(p.id); expect(book.version()).toBeGreaterThan(v5);
  });

  it("does not let one book's saveType change the defaults of another", () => {
    const a = make().book;
    a.saveType({ ...a.types()[3], id: "extra", name: "Extra" });
    a.saveType({ ...a.types()[2], name: "Pal" });
    expect(make().book.types().map((x) => [x.id, x.name])).toEqual(
      [["owner", "Owner"], ["family", "Family"], ["friend", "Friend"], ["acquaintance", "Acquaintance"]]);
  });

  it("refuses to save Owner, or a type with bad tools or memory", () => {
    const { book } = make(), ok = book.types()[3];
    expect(() => book.saveType({ ...book.types()[0], tools: "chat" })).toThrow();
    expect(book.types()[0].tools).toBe("owner");
    expect(() => book.saveType({ ...ok, id: "x", tools: "bogus" as never })).toThrow();
    expect(() => book.saveType({ ...ok, id: "x", memory: "bogus" as never })).toThrow();
    expect(book.types().some((t) => t.id === "x")).toBe(false);
  });

  it("refuses to make anyone an Owner: that is TEXTING's trainer list, one person (final review I3)", () => {
    const { book } = make();
    expect(() => book.addPerson("Pal", "owner", { raw: PAL })).toThrow();
    expect(book.people()).toHaveLength(0);
    const p = book.addPerson("Pal", "friend", { raw: PAL });
    expect(() => book.setType(p.id, "owner")).toThrow();
    expect(book.people()[0].type).toBe("friend");
  });

  it("refuses a type whose tools or memory name a property of every object (final review I3)", () => {
    const { book } = make(), ok = book.types()[3];
    for (const bad of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
      expect(() => book.saveType({ ...ok, id: "x", tools: bad as never })).toThrow();
      expect(() => book.saveType({ ...ok, id: "x", memory: bad as never })).toThrow();
    }
    expect(book.types().some((t) => t.id === "x")).toBe(false);
  });

  it("never hands out its defaults to be changed, even when the stored value is unreadable (final review I3)", () => {
    const { book, store } = make();
    store.setSetting("hermes.types", "{not json");
    const t = book.types();
    t[0].name = "Changed"; t.pop();
    expect(make().book.types().map((x) => x.name)).toEqual(["Owner", "Family", "Friend", "Acquaintance"]);
    expect(book.types().map((x) => x.name)).toEqual(["Owner", "Family", "Friend", "Acquaintance"]);
  });

  it("does not hold a person or a trainer as a request: it says they are known (final review I4)", () => {
    const { book, texts } = make();
    texts.trust(OWNER);
    const p = book.addPerson("Pal", "friend", { raw: PAL });
    const v = book.version();
    const r = book.hold(PAL, "hi, just added");
    expect(r).toMatchObject({ hash: texts.hash(PAL), count: 0, known: true });
    expect(book.hold(OWNER, "hi")).toMatchObject({ hash: texts.hash(OWNER), count: 0, known: true });
    expect(book.requests()).toHaveLength(0);
    expect(book.version()).toBe(v);                              // nothing written
    expect(book.who(PAL, CHAT).person!.id).toBe(p.id);
    expect(book.hold(STRANGER, "hi")).not.toHaveProperty("known");
  });

  it("starts with the seven commands", () => {
    const { book } = make(), c = book.commands();
    expect(c.map((x) => x.id)).toEqual(["speak", "look", "sing", "which", "become", "back", "stopNew"]);
    expect(c.every((x) => x.on)).toBe(true);
    expect(c.find((x) => x.id === "become")).toMatchObject({ match: "starts", phrases: ["become", "switch to", "channel", "let me talk to"] });
    c[0].phrases.push("x"); c.pop();
    expect(book.commands()).toHaveLength(7);
    expect(book.commands()[0].phrases).toEqual(["speak"]);
  });

  it("has canSwitchDaemon on for every default type", () => {
    expect(make().book.types().every((t) => t.canSwitchDaemon)).toBe(true);
  });

  it("notify follows the type unless the person says", () => {
    const { book, texts } = make();
    book.addPerson("Kid", "family", { raw: KID });
    book.addPerson("Pal", "friend", { raw: PAL });
    const on = (raw: string) => book.notifyList().find((n) => n.hashes.includes(texts.hash(raw)))!.on;
    expect(on(KID)).toBe(true);
    expect(on(PAL)).toBe(false);
    const v = book.version();
    expect(book.setNotify({ raw: PAL }, true)).toBe(true);
    expect(book.version()).toBe(v + 1);
    expect(on(PAL)).toBe(true);
  });

  it("setNotify for an unknown handle is false", () => {
    const { book } = make(), v = book.version();
    expect(book.setNotify({ raw: STRANGER }, true)).toBe(false);
    expect(book.version()).toBe(v);
  });
});
