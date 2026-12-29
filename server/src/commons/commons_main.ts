// THE COMMONS, on its own machine (roverbyteseer, the tailnet only for now): npm run commons (Node 22+).
// COMMONS_DB names its database (default commons.sqlite in server/, beside src/), COMMONS_PORT its port (4750), COMMONS_HOST
// where it listens -- on roverbyteseer, its tailnet address only (hub/commons.sh), so neither the internet nor the house's
// own network reaches it.
//   approve a home, on that machine:  hub/commons.sh homes   then   hub/commons.sh approve h1
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { makeCommons } from "./commons_api.js";
import { accountsConfigFromEnv, eraseIdle } from "./accounts_api.js";
import { Store } from "../shared/db.js";
import { reach } from "./commons.js";
import { llmThinker, llmTalker } from "../machine/llmtalker.js";
import { recover as recoverDialogues, setDialogueThinker } from "../damagotchi/dialogue.js";
import { meetOnTheirOwn, setMeetTalker } from "../together.js";

const db = process.env.COMMONS_DB || fileURLToPath(new URL("../../commons.sqlite", import.meta.url));
const port = Number(process.env.COMMONS_PORT || 4750), host = process.env.COMMONS_HOST || "0.0.0.0";
// C-220: meetings' lines from a model -- COMMONS_LLM_URL (an OpenAI-compatible endpoint), COMMONS_LLM_MODEL and
// COMMONS_LLM_KEY from the environment, never from a file here; unset, every line is written. Friends' daemons out
// together meet on their own each quarter hour, one pair a turn, as at home.
const store = new Store(db);
const llm = process.env.COMMONS_LLM_URL, model = process.env.COMMONS_LLM_MODEL;
if (llm && model) setMeetTalker(llmTalker(llm, model, process.env.COMMONS_LLM_KEY ?? ""));
// C-471: DAEMONS IN DIALOGUE between friends' homes, held here -- each line and INTEGRATE's write-up from the same
// endpoint; unset, a talk begun here stops at once and says no mind is answering. Talks a restart cut short, settled.
recoverDialogues(store, "the commons restarted");                                  // DRAFT
if (llm && model) setDialogueThinker(llmThinker(llm, model, process.env.COMMONS_LLM_KEY ?? ""));
setInterval(() => { meetOnTheirOwn(store, reach(store)).catch(() => {}); }, 15 * 60 * 1000).unref();
// C-226: ACCOUNTS beside it -- ACCOUNTS_APPLE_AUD / ACCOUNTS_GOOGLE_AUD (the app's ids with each provider, comma lists),
// ACCOUNTS_RP_ID and ACCOUNTS_ORIGINS (the passkeys' site and pages); unset, sign-in and passkeys say they are not set up
const accounts = accountsConfigFromEnv(process.env);
// C-226 piece 5: an account nobody has used for two years is erased -- looked for at start and once a day
const sweep = () => { const n = eraseIdle(store); if (n) console.log(`THE COMMONS erased ${n} account(s) unused for two years`); };
sweep(); setInterval(sweep, 24 * 60 * 60 * 1000).unref();
// C-358: COMMUNITY's creations, kept beside the database
const creationsDir = join(dirname(db), "commons-creations");
makeCommons(store, accounts, { creationsDir }).listen(port, host, () =>
  console.log(`THE COMMONS on http://${host}:${port}  (database ${db}; meetings' lines ${llm && model ? `from ${model}` : "written"})`));
// C-226 piece 5: COMMONS_PUBLIC_PORT, the public listener (docs/OPENING.md), where nothing is the keeper's and every address
// has a budget. Unset, nothing public listens. C-278: COMMONS_PUBLIC_HOST and COMMONS_PUBLIC_PROXY (a comma list) for the
// Mac mini's Apache, the only machine then let in; with neither, loopback only, for a Cloudflare Tunnel.
const pub = Number(process.env.COMMONS_PUBLIC_PORT || 0);
const pubProxies = (process.env.COMMONS_PUBLIC_PROXY ?? "").split(",").map((x) => x.trim()).filter(Boolean);
const pubHost = process.env.COMMONS_PUBLIC_HOST || "127.0.0.1";
if (pubHost !== "127.0.0.1" && !pubProxies.length) throw new Error("COMMONS_PUBLIC_HOST beyond loopback needs COMMONS_PUBLIC_PROXY");
if (pub) makeCommons(store, accounts, { public: true, proxies: pubProxies, creationsDir }).listen(pub, pubHost, () =>
  console.log(`THE COMMONS, public, on http://${pubHost}:${pub} (${pubProxies.length ? `for ${pubProxies.join(", ")} only` : "for cloudflared only"})`));
