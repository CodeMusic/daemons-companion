// C-863: DAEVO's people and ratings come back from THE VAULT with the recovery code alone; its pairings do not.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Backup, backupFile, restore } from "../src/backup.js";
import { partyAdd, partyHolding, partyOf } from "../src/daevo/party.js";
import { People } from "../src/daevo/people.js";
import { DAEVO_FORM, daevoSpace } from "../src/daevo/space.js";
import { Taste } from "../src/daevo/taste.js";
import { addTv, tvOfKey, tvs } from "../src/daevo/tvs.js";
import { blobsBeside } from "../src/shared/blobstore.js";
import { Store } from "../src/shared/db.js";
import { makeVault, tokenFor } from "../src/vault.js";

const dir = mkdtempSync(join(tmpdir(), "c863-"));
const vaultDir = join(dir, "vault"), TOKEN = "a-scratch-household-token";
const vault = makeVault(vaultDir);
writeFileSync(join(vaultDir, "vault.json"), JSON.stringify({ households: { scratch: { token: tokenFor(TOKEN), since: "2027-01-01T00:00:00Z" } } }));
let url = "";
beforeAll(async () => {
  await new Promise<void>((r) => vault.listen(0, "127.0.0.1", () => r()));
  url = `http://127.0.0.1:${(vault.address() as AddressInfo).port}`;
});
afterAll(() => vault.close());

const SLOW = 30_000;   // a recovery code's key is slow by design
const TV_KEY = "scratch-tv-key-0001", PHONE_KEY = "k0123456789ab", DAEMON = 101;
const database = (name: string) => { const d = join(dir, name, "companion.sqlite"); mkdirSync(dirname(d), { recursive: true }); return d; };
const shut = (s: Store) => (s.db as unknown as { close(): void }).close();

describe("DAEVO and the backup", () => {
  it("brings back the people and every rating, and no pairing, sofa, watcher or key", async () => {
    let t = Date.parse("2027-01-01T12:00:00Z");
    const hubDb = database("hub"), hub = new Store(hubDb, { now: () => (t += 1000) });
    const P = new People(hub), T = new Taste(hub), known = (m: string) => P.known(m);
    const ada = P.add("Ada"), bea = P.add("Bea");
    addTv(hub, TV_KEY, "tv-1", "Living room");
    partyAdd(hub, "tv-1", DAEMON);
    P.claim(PHONE_KEY, ada.id);
    T.setWatching("tv-1", [ada.id], known);
    T.rate(ada.id, "hoard:1", -1, null, known);
    T.rate(bea.id, "hoard:1", 3, DAEMON, known);

    const backup = new Backup(hub, blobsBeside(hubDb), backupFile(hubDb), { url, token: TOKEN });
    const code = await backup.turnOn();
    // given since the backup was turned on: the next run takes them
    T.rate(ada.id, "hoard:2", 1, null, known);
    T.rate(ada.id, "hoard:1", 2, DAEMON, known);
    P.remove(bea.id);
    expect((await backup.run()).sent).toBeGreaterThan(0);
    expect(await backup.prove()).toMatchObject({ ok: true, wrong: [] });

    const answers = (p: People, r: Taste) => ({
      list: p.list(), known: [ada.id, bea.id].map((id) => p.known(id)),
      ratings: [ada.id, bea.id].map((id) => r.ratings(id)),
      history: [ada.id, bea.id].flatMap((id) => ["hoard:1", "hoard:2"].map((title) => r.history(id, title))),
    });
    const was = answers(P, T);
    expect(was.list).toEqual([ada]);
    expect(was.known).toEqual([true, false]);
    expect(was.history.map((h) => h.map((r) => [r.step, r.by]))).toEqual([[[-1, null], [2, DAEMON]], [[1, null]], [[3, DAEMON]], []]);
    expect([tvOfKey(hub, TV_KEY)?.device, P.mine(PHONE_KEY), T.watching("tv-1"), partyOf(hub, "tv-1").daemons])
      .toEqual(["tv-1", ada.id, [ada.id], [DAEMON]]);

    const newDb = database("new");
    await restore({ database: newDb, vault: { url, token: TOKEN }, code });
    const back = new Store(newDb), P2 = new People(back), T2 = new Taste(back);
    expect(answers(P2, T2)).toEqual(was);

    expect(tvs(back)).toEqual([]);
    expect(tvOfKey(back, TV_KEY)).toBeNull();
    expect(partyOf(back, "tv-1")).toEqual({ lead: null, daemons: [] });
    expect(partyHolding(back, DAEMON)).toBeNull();
    expect(T2.watching("tv-1")).toEqual([]);
    expect(P2.mine(PHONE_KEY)).toBeNull();
    expect(back.db.prepare("SELECT COUNT(*) AS n FROM daevo_people_keys").get()).toMatchObject({ n: 0 });

    // no key is in the space, nor in any event the backup or a phone is sent
    for (const s of [hub, back]) {
      const px = s.life.px, items = px.items(daevoSpace(px, false)!);
      expect(items).toHaveLength(6);                          // two people, four ratings
      for (const held of [JSON.stringify(items), JSON.stringify(px.missing({}))]) {
        expect(held).toContain(ada.id);
        for (const key of [TV_KEY, PHONE_KEY]) expect(held).not.toContain(key);
      }
    }

    // the new hub carries on in the same space
    const den = P2.add("Den");
    T2.rate(den.id, "hoard:1", 0, null, (m) => P2.known(m));
    expect(P2.list()).toEqual([ada, den]);
    expect(back.life.px.spaces().filter((s) => s.form?.name === DAEVO_FORM.name)).toHaveLength(1);
    shut(hub); shut(back);
  }, SLOW);
});
