// The companion's server, on this machine: npm start (Node 24).
import { existsSync } from "node:fs";
import { loadConfig } from "./shared/config.js";
import { makeServer, watchSave } from "./api.js";
import { Store } from "./shared/db.js";
import { takeRestored } from "./backup.js";

// C-53: whether it listens on the network is set on the site (Settings) and kept by the server; config.json is the default.
// C-169: COMPANION_CONFIG names another config file -- the DAEMONS playground runs companions of its own this way, each
// with its own port, database and save, beside the user's. A file that is not there stops it: the defaults are the
// user's own database and port.
const named = process.env.COMPANION_CONFIG || undefined;
if (named && !existsSync(named)) { console.error(`COMPANION_CONFIG names ${named}, which is not there`); process.exit(1); }
const base = loadConfig(named);
// C-672: a restore from THE VAULT asked for on the site takes the database's place as the server starts again
const restored = takeRestored(base.database);
const store = new Store(base.database);
if (restored) {
  for (const [k, v] of Object.entries(restored.carry)) store.setSetting(k, v);
  console.log(`restored from THE VAULT: ${restored.spaces} space(s), ${restored.events} event(s), ${restored.blobs} file(s); ` +
              `the database before it kept as ${restored.aside}`);
}
const cfg = { ...base, host: store.getSetting("host") ?? base.host };
if (cfg.watchSave !== false) watchSave(cfg, store);            // C-261: the save, SYNCed as it lands
const server = makeServer(cfg, store);
// C-316: a meeting recorded on the phone (up to 300 MB) may take longer than Node's five minutes to arrive over the tailnet
server.requestTimeout = 30 * 60_000;
server.listen(cfg.port, cfg.host, () =>
  console.log(`daemons-companion server on http://${cfg.host}:${cfg.port}  (edition ${cfg.edition}, AI ${cfg.ai.enabled ? "on" : "off"})` +
              (cfg.host === "127.0.0.1" ? "" : "  -- listening on the local network: no secrets go over it")));
