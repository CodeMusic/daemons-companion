// C-696: a companion to look at and to press, with a made-up save -- never a real one: writes a save and a config into a
// folder, for `COMPANION_CONFIG=<folder>/config.json npx tsx src/main.ts`. The Android build's own check uses it (android.yml).
//   npx tsx test/scratch_companion.ts <folder> [<site folder>] [--open]      (--open: answers the network, as a phone needs)
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { buildSave } from "./build_save.js";

const args = process.argv.slice(2).filter((a) => !a.startsWith("--")), at = resolve(args[0] ?? "scratch-companion");
mkdirSync(at, { recursive: true });
const otId = 0x110007, mon = (personality: number, species: number, nickname: string, level: number, away = false) =>
  ({ personality, otId, species, nickname, level, exp: level ** 3, hp: 40, maxHP: 40, moves: [33, 45], away });
writeFileSync(join(at, "scratch.sav"), buildSave({ player: "ROVER", trainerId: otId, slots: [
  { counter: 4, party: [mon(1001, 1, "FERN", 14, true), mon(1002, 4, "EMBER", 12), mon(1003, 7, "RILL", 11)] }, { counter: 3, party: [] }] }));
writeFileSync(join(at, "config.json"), JSON.stringify({ host: process.argv.includes("--open") ? "0.0.0.0" : "127.0.0.1", port: 4730, edition: "CONTENT",
  savePath: join(at, "scratch.sav"), watchSave: false, database: join(at, "scratch.sqlite"), ...(args[1] ? { siteDir: resolve(args[1]) } : {}),
  ai: { enabled: false, baseUrl: "http://localhost:4000/v1", model: "", apiKeyEnv: null } }, null, 2));
console.log(join(at, "config.json"));
