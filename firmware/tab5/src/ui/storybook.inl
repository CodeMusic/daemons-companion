// C-633 (the user, 2026-11-30): STORYBOOK on the Tab5, under the DAEMON's ROUTINES. A kind of story is chosen (or YOUR
// OWN, typed) and the daemon this Tab5 carries tells it on the hub (POST /api/story): the newest story is shown a page
// at a time, its picture above its words, the picture a small copy the network task keeps as story_<id>_<page>
// (net.cpp fetchStoryArt, /api/art?story=); NEXT asks the hub for the page after (POST /api/story/next). An older story
// is opened from the list below. The page is watched (/api/stories?brief=1, every 15 s), so a page painted on the hub appears by
// itself. Every word DRAFT.
static const char *STORY_KINDS[] = { "bedtime", "adventure", "mystery", "thriller", "fable", "funny", "eerie" };
static const char *STORY_LABELS[] = { "BEDTIME", "ADVENTURE", "MYSTERY", "THRILLER", "FABLE", "FUNNY", "EERIE" };
static int storyAt = -1;                            // the page shown; -1 follows the newest page told
static const char *STORY_NEWEST = "/api/stories?brief=1";   // the newest story whole, the others by title
static String storyPath = STORY_NEWEST;            // the newest story, or one chosen from the list

static void storyWatch(const String &path) { storyPath = path; storyAt = -1; netWatch(path); watchAgain(); }
static void storyTell(const String &kind, const String &prompt) {
  JsonDocument b = newDoc(); b["kind"] = kind; if (prompt.length()) b["prompt"] = prompt;
  String body; serializeJson(b, body);
  netSend("POST", "/api/story", body);
  storyWatch(STORY_NEWEST);
}
static void tapStoryKind(lv_event_t *e) { storyTell(STORY_KINDS[(int)(long)lv_event_get_user_data(e)], ""); }
static void storyOwnTyped(const String &t) { if (t.length()) storyTell("own", t); }
static void tapStoryOwn(lv_event_t *) { askText("What should the story be about?", "", false, false, storyOwnTyped); }
static void tapStoryPage(lv_event_t *e) { storyAt = (int)(long)lv_event_get_user_data(e); watchAgain(); }
static String storyNextId;
static void tapStoryNext(lv_event_t *) {
  if (!storyNextId.length()) return;
  netSend("POST", "/api/story/next", "{\"id\":\"" + storyNextId + "\"}");
  storyAt = -1; netWatch(storyPath); watchAgain();
}
static void tapStoryOpen(lv_event_t *e) {
  const char *id = (const char *)lv_event_get_user_data(e);
  if (id) storyWatch("/api/stories/" + String(id));
}
static void tapStoryNewest(lv_event_t *) { storyWatch(STORY_NEWEST); }

// the page's picture, kept small on the device: 256px, drawn at twice its size
static void storyPicture(lv_obj_t *parent, const String &key) {
  lv_image_dsc_t *dsc = artDsc(key);
  lv_obj_t *box = lv_obj_create(parent);
  lv_obj_set_size(box, 520, 520);
  lv_obj_set_style_bg_color(box, lv_color_hex(0xE9DFC8), 0); lv_obj_set_style_bg_opa(box, LV_OPA_COVER, 0);
  lv_obj_set_style_border_width(box, 0, 0); lv_obj_set_style_pad_all(box, 0, 0); lv_obj_set_style_radius(box, 6, 0);
  lv_obj_remove_flag(box, LV_OBJ_FLAG_SCROLLABLE); lv_obj_remove_flag(box, LV_OBJ_FLAG_CLICKABLE);
  if (!dsc) { lv_obj_t *l = lv_label_create(box); lv_label_set_text(l, "The picture is on its way..."); lv_obj_center(l); return; }   // DRAFT
  lv_obj_t *img = lv_image_create(box);
  lv_image_set_src(img, dsc);
  lv_image_set_antialias(img, true);                // a painting, not pixel art
  lv_image_set_scale(img, 512);
  lv_obj_center(img);
}

static String storyIds[6];                          // the list's ids, held while the page is drawn
static void drawStorybook(lv_obj_t *box, JsonDocument &d) {
  const char *teller = d["teller"] | (const char *)nullptr;
  bool newest = !d["others"].isNull();              // the newest, with the others listed; or one story chosen
  JsonObject s = d["story"].as<JsonObject>();
  if (newest) {
    if (!teller) label(box, "This Tab5 carries no daemon to tell a story. Choose one in PLACES.", &lv_font_montserrat_20, QUIET, LV_PCT(100));   // DRAFT
    else {
      label(box, String("Choose a kind of story, and ") + teller + " tells it -- a page and a picture at a time.", &lv_font_montserrat_20, INK, LV_PCT(100));   // DRAFT
      lv_obj_t *r = row(box);
      lv_obj_set_flex_flow(r, LV_FLEX_FLOW_ROW_WRAP);
      for (int i = 0; i < 7; i++) button(r, STORY_LABELS[i], tapStoryKind, (void *)(long)i, false);
      button(r, "YOUR OWN", tapStoryOwn, nullptr, false);
    }
  } else button(box, "< THE NEWEST STORY", tapStoryNewest, nullptr, false);   // DRAFT
  if (s.isNull()) { label(box, "No stories yet.", &lv_font_montserrat_20, QUIET); return; }   // DRAFT
  lv_obj_t *c = card(box);
  String id = (const char *)(s["id"] | ""), state = (const char *)(s["state"] | "");
  JsonArray pages = s["pages"].as<JsonArray>(), outline = s["outline"].as<JsonArray>();
  int told = pages.size(), n = outline.size() ? outline.size() : 1;
  label(c, s["title"] | "...", &lv_font_montserrat_28, INK, LV_PCT(100));
  String who = (const char *)(s["nickname"] | "");
  if (state == "planning") { label(c, who + " is thinking of a story...", &lv_font_montserrat_20, QUIET); return; }   // DRAFT
  if (state == "failed") { label(c, "This story would not come. Choose a kind to try again.", &lv_font_montserrat_20, QUIET, LV_PCT(100)); return; }   // DRAFT
  if (!told) { label(c, who + " is telling the first page...", &lv_font_montserrat_20, QUIET); return; }   // DRAFT
  int at = storyAt < 0 || storyAt >= told ? told - 1 : storyAt;
  JsonObject p = pages[at];
  String ps = (const char *)(p["state"] | "");
  label(c, "PAGE " + String(at + 1) + " OF " + String(n), &lv_font_montserrat_16, QUIET);
  if (ps == "done") storyPicture(c, "story_" + id + "_" + String(at));
  else if (ps == "painting") label(c, who + " is painting the page...", &lv_font_montserrat_20, QUIET);   // DRAFT
  else if (ps == "writing") label(c, who + " is telling the page...", &lv_font_montserrat_20, QUIET);    // DRAFT
  if (strlen(p["text"] | "")) label(c, p["text"] | "", &lv_font_montserrat_20, INK, LV_PCT(100));
  if (ps == "failed") label(c, "The page would not come this time.", &lv_font_montserrat_20, DAY, LV_PCT(100));   // DRAFT
  lv_obj_t *keys = row(c);
  if (at > 0) button(keys, "< BACK", tapStoryPage, (void *)(long)(at - 1), false);
  storyNextId = id;
  if (at < told - 1) button(keys, "NEXT >", tapStoryPage, (void *)(long)(at + 1), false);
  else if (ps == "failed") button(keys, "TRY AGAIN", tapStoryNext, nullptr, false);   // DRAFT
  else if (ps == "done" && at < n - 1) button(keys, "NEXT >", tapStoryNext, nullptr, false);
  else if (ps == "done") label(keys, "THE END", &lv_font_montserrat_20, DAY);   // DRAFT
  if (!newest) return;
  JsonArray all = d["others"].as<JsonArray>();
  if (!all.size()) return;
  label(box, "YOUR STORIES", &lv_font_montserrat_20, QUIET);   // DRAFT
  for (int i = 0; i < (int)all.size() && i < 6; i++) {
    storyIds[i] = (const char *)(all[i]["id"] | "");
    button(box, String((const char *)(all[i]["title"] | "...")) + " - " + (const char *)(all[i]["nickname"] | ""),
           tapStoryOpen, (void *)storyIds[i].c_str(), false);
  }
}
static void tapStorybook(lv_event_t *) { storyAt = -1; storyPath = STORY_NEWEST; openWatched("STORYBOOK", STORY_NEWEST, drawStorybook); }
