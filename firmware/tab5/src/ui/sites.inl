// Part of ui.cpp (C-708): THE SITES, on PLACES. Included by ui.cpp in order -- not a file of its own.
// The user, 2026-12-01: "all the public sites (applicable ones) should be accessible from the tab5 ... or simply use the
// api". The Tab5 has no browser, so each public site is a card: OPEN HERE where the Tab5 can show it itself (the front
// door's books are the LIBRARY; EUDAIMONIA's public board through the hub, /api/sites/board), and its QR code to open the
// whole site on a phone. Sites that need a passkey or the house's password (THE AETHER, the playground, THE ENGINE ROOM)
// are QR only. The tailnet's and this Mac's pages, n8n's webhooks and the private claude.ai pages are not here. Every
// word DRAFT.
struct Site { const char *name, *url, *about; int here; };   // here: 0 QR only, 1 the LIBRARY, 2 EUDAIMONIA's board
static const Site SITES[] = {
  { "THE FRONT DOOR", "https://daemons.codemusic.ca/", "The public home page and its LIBRARY of books.", 1 },
  { "EUDAIMONIA", "https://dashboard.daemons.codemusic.ca/", "The dashboard: what waits on you, the lanes at work, PRAXIS and ARETE.", 2 },
  { "THE AETHER", "https://aether.daemons.codemusic.ca/hoard/", "The household's cloud: THE HOARD's gallery. Signed in with a passkey.", 0 },
  { "DOWNDRIFT", "https://downdrift.daemons.codemusic.ca/", "Make a drift, give it music, save it to the hub.", 0 },
  { "THE TICKETS", "https://projects.daemons.codemusic.ca/", "Every ticket: DAEMONS, THE COMPANION, EUDAIMONIA, EMBODIED.", 0 },
  { "THE PLAYGROUND", "https://play.daemons.codemusic.ca/", "The game in a browser, behind the house's password.", 0 },
  { "THE ENGINE ROOM", "https://engine.daemons.codemusic.ca/admin/", "The hub's own room, from outside, behind its password.", 0 },
};
static const int SITE_COUNT = sizeof SITES / sizeof *SITES;

static void tapSiteQr(lv_event_t *e) {
  const Site &s = SITES[(int)(long)lv_event_get_user_data(e)];
  lv_obj_t *o = openOverlay();
  button(o, "CLOSE", closeOverlay, nullptr, false);
  label(o, s.name, &lv_font_montserrat_40, INK, LV_PCT(100));
  label(o, s.url, &lv_font_montserrat_20, QUIET, LV_PCT(100));
  label(o, s.about, &lv_font_montserrat_20, INK, LV_PCT(100));
  qrFor(o, s.url, lv_color_black(), lv_color_white());
}
// EUDAIMONIA's board, as the site's front page has it: each project's counts, what waits on you, and each lane at work
static void drawBoard(lv_obj_t *box, JsonDocument &d) {
  JsonObject b = d["board"];
  if (b.isNull()) { label(box, String("EUDAIMONIA did not answer with its board") + (d["error"].isNull() ? "." : String(": ") + (const char *)d["error"]),
                          &lv_font_montserrat_20, QUIET, LV_PCT(100)); return; }   // DRAFT
  lv_obj_t *c = card(box);
  label(c, "THE PROJECTS", &lv_font_montserrat_20, QUIET);
  for (JsonObject p : b["projects"].as<JsonArray>())
    label(c, String((const char *)(p["name"] | "")) + "   " + String((int)(p["open"] | 0)) + " open, " + String((int)(p["working"] | 0)) +
             " at work, " + String((int)(p["closed"] | 0)) + " closed", &lv_font_montserrat_20, INK, LV_PCT(100));
  JsonArray waiting = b["waiting"].as<JsonArray>();
  lv_obj_t *w = card(box);
  label(w, "WAITING ON YOU  -  " + String(waiting.size()), &lv_font_montserrat_20, DAY);
  for (JsonObject t : waiting)
    label(w, String((const char *)(t["id"] | "")) + "  " + (const char *)(t["title"] | ""), &lv_font_montserrat_20, INK, LV_PCT(100));
  if (!waiting.size()) label(w, "Nothing waits on you.", &lv_font_montserrat_20, QUIET);
  label(w, "Answer them on a phone: the QR on EUDAIMONIA's card.", &lv_font_montserrat_16, QUIET, LV_PCT(100));
  for (JsonObject l : b["lanes"].as<JsonArray>()) {
    JsonArray working = l["working"].as<JsonArray>();
    if (!working.size()) continue;
    lv_obj_t *lc = card(box);
    String lane = l["lane"] | ""; lane.toUpperCase();
    label(lc, lane + "  -  " + String(working.size()) + " at work", &lv_font_montserrat_20, QUIET);
    int n = 0;
    for (JsonObject t : working) {
      if (n++ == 4) { label(lc, "and " + String(working.size() - 4) + " more", &lv_font_montserrat_16, QUIET); break; }
      label(lc, String((const char *)(t["id"] | "")) + "  " + (const char *)(t["title"] | ""), &lv_font_montserrat_20, INK, LV_PCT(100));
    }
  }
}
static void tapSiteHere(lv_event_t *e) {
  const Site &s = SITES[(int)(long)lv_event_get_user_data(e)];
  if (s.here == 1) { closeOverlay(); lv_tabview_set_active(tabs, P_LIBRARY, LV_ANIM_OFF); lv_obj_send_event(tabs, LV_EVENT_VALUE_CHANGED, nullptr); return; }
  if (s.here == 2) openWatched("EUDAIMONIA", "/api/sites/board", drawBoard);   // through the hub: at home the house does not loop the public name back in
}
static void drawSites(lv_obj_t *p) {
  lv_obj_t *c = card(p);
  label(c, "THE SITES", &lv_font_montserrat_20, QUIET);
  label(c, "DAEMONS on the web. OPEN HERE where the Tab5 can show it; the QR opens the whole site on a phone.", &lv_font_montserrat_16, QUIET, LV_PCT(100));
  for (int i = 0; i < SITE_COUNT; i++) {
    lv_obj_t *r = row(c);
    lv_obj_set_flex_align(r, LV_FLEX_ALIGN_SPACE_BETWEEN, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
    lv_obj_t *t = column(r, displayPortrait() ? 380 : 520);
    label(t, SITES[i].name, &lv_font_montserrat_28, INK, LV_PCT(100));
    label(t, SITES[i].about, &lv_font_montserrat_16, QUIET, LV_PCT(100));
    lv_obj_t *bs = row(r);
    lv_obj_set_width(bs, LV_SIZE_CONTENT);
    if (SITES[i].here) button(bs, "OPEN HERE", tapSiteHere, (void *)(long)i);
    button(bs, "QR", tapSiteQr, (void *)(long)i, false);
  }
}
