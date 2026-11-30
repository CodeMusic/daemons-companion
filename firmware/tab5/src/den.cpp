// C-113: the daemon's den on the Tab5 -- its type's place, as the widget (app/targets/widget/Den.swift) and the boards
// (firmware/esp32/src/den.cpp) draw it from the same description (server/src/damagotchi/dens.ts, `daemon.den` in the state).
// LVGL 9.2 cannot mirror an image, and the daemon faces the way it walks, so the den and the daemon are drawn here into
// a picture of our own: the den once, then a frame every tick with the sprite (decoded by LVGL's lodepng) walking it.
#include <Arduino.h>
#include <lvgl.h>
#include <esp_heap_caps.h>
// LVGL's own lodepng (LV_USE_LODEPNG); its header drags C++'s <string> inside extern "C", so the one call is declared here.
// C-582: LVGL 9.2 changed what it gives back -- `out` is an lv_draw_buf_t (its pixels in ->data, RGBA, stride 4w), not
// the pixels. Read as pixels, the buffer's own header and what lay after it were drawn: scattered colours, a star, DEADLOCK.
extern "C" unsigned lodepng_decode32(unsigned char **out, unsigned *w, unsigned *h, const unsigned char *in, size_t insize);
#include "den.h"
#include "store.h"
#include "net.h"     // C-312: the clock and the aurora's facts
#include "sound.h"   // C-582: TRAIN's song
#include "../../common/tunes.h"   // C-582: how long each care's phrase plays

namespace {

struct Stage {
  int w = 0, h = 0, floorY = 0, scale = 4;
  uint16_t *bg = nullptr, *frame = nullptr;     // the den alone, and the den with the daemon in it
  lv_draw_buf_t *spriteBuf = nullptr;            // C-582: what lodepng gives
  uint8_t *sprite = nullptr; unsigned sw = 0, sh = 0;   // RGBA: spriteBuf's pixels
  bool asleep = false;
  // C-119: its expression (server/src/damagotchi/expressions.ts) -- the picture comes already shaded; the pose, the eyes and the mark
  // are drawn here. top/bottom/right: the sprite's own extent, for the squash and for where the mark goes.
  bool still = false, shake = false; float bob = 1, squash = 1, girth = 1; int dy = 0;   // C-266: girth, as it has been cared for
  struct Patch { int x, y, w, h; uint16_t c; } patch[16]; int patches = 0;
  bool marked = false; uint8_t ink8[8] = {}, white8[8] = {}; uint16_t markC = 0;
  int top = 0, bottom = 63, right = 63;
  lv_image_dsc_t dsc = {};
  lv_obj_t *img = nullptr;
  lv_timer_t *timer = nullptr;
  uint16_t ink = 0;                             // the den's glow, for the z
};

uint32_t rgbOf(const char *h) { return h && strlen(h) == 7 ? (uint32_t)strtol(h + 1, nullptr, 16) : 0x67625a; }
uint16_t c565(uint32_t c) { return ((c >> 8) & 0xF800) | ((c >> 5) & 0x07E0) | ((c >> 3) & 0x001F); }
uint32_t mixRgb(uint32_t a, uint32_t b, float k) {
  auto ch = [&](int s) { return (uint32_t)(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k) & 255; };
  return ch(16) << 16 | ch(8) << 8 | ch(0);
}

// A few shapes into an RGB565 buffer, clipped to it (and to `clipH` rows: the motif stays above the floor).
struct Pen {
  uint16_t *px; int w, h, clipH;
  void dot(int x, int y, uint16_t c) { if (x >= 0 && y >= 0 && x < w && y < clipH) px[y * w + x] = c; }
  void disc(float cx, float cy, float r, uint16_t c) {
    int r0 = (int)ceilf(r);
    for (int y = -r0; y <= r0; y++) for (int x = -r0; x <= r0; x++) if (x * x + y * y <= r * r + 0.5f) dot((int)cx + x, (int)cy + y, c);
  }
  void line(float x0, float y0, float x1, float y1, float lw, uint16_t c) {
    float dx = x1 - x0, dy = y1 - y0; int n = (int)max(fabsf(dx), fabsf(dy)) + 1;
    for (int i = 0; i <= n; i++) { float t = (float)i / n; if (lw <= 1.2f) dot((int)(x0 + dx * t), (int)(y0 + dy * t), c); else disc(x0 + dx * t, y0 + dy * t, lw / 2, c); }
  }
  void ellipse(float cx, float cy, float rx, float ry, uint16_t c, bool fill, float lw = 1) {
    if (fill) { for (int y = (int)-ry; y <= (int)ry; y++) { float k = sqrtf(max(0.f, 1 - (y * y) / (ry * ry))) * rx; for (int x = (int)-k; x <= (int)k; x++) dot((int)cx + x, (int)cy + y, c); } return; }
    int n = (int)(6 * max(rx, ry)) + 12; float px0 = cx + rx, py0 = cy;
    for (int i = 1; i <= n; i++) { float a = 2 * PI * i / n, x = cx + cosf(a) * rx, y = cy + sinf(a) * ry; line(px0, py0, x, y, lw, c); px0 = x; py0 = y; }
  }
  void diamond(float x, float y, float a, uint16_t c) {
    for (int j = (int)-a; j <= (int)a; j++) { float k = (a - fabsf(j)) * 0.6f; for (int i = (int)-k; i <= (int)k; i++) dot((int)x + i, (int)y + j, c); }
  }
};

struct Scatter {
  uint32_t s;
  explicit Scatter(const char *seed) : s(2166136261u) { for (const char *p = seed; p && *p; p++) s = (s ^ (uint8_t)*p) * 16777619u; }
  float next() { s = s * 1664525u + 1013904223u; return (s >> 8) / 16777216.0f; }
};

// The den: the wall over its deep, the motif faint across it, the floor -- as Den.swift draws it.
void paintDen(Stage &s, JsonObject den) {
  const char *motif = den["motif"] | "nest";
  uint32_t wall = rgbOf(den["wall"] | "#67625a"), deep = rgbOf(den["deep"] | "#3b3832"), glow = rgbOf(den["glow"] | "#e4ded3");
  uint32_t floorC = rgbOf(den["floor"] | "#2b2924");
  int w = s.w, h = s.h, fy = s.floorY;
  for (int y = 0; y < fy; y++) { uint16_t c = c565(mixRgb(wall, deep, (float)y / fy)); for (int x = 0; x < w; x++) s.bg[y * w + x] = c; }
  uint16_t ink = c565(mixRgb(mixRgb(wall, deep, 0.5f), glow, 0.24f));
  s.ink = c565(glow);
  Pen p{ s.bg, w, h, fy };
  Scatter r(motif);
  float u = min(w, h) / 40.0f;
  String m = motif;
  if (m == "waves") {
    for (int row = 0; row < 4; row++) { float y = fy - row * 6 * u - 3 * u, py = y;
      for (int x = 2; x <= w; x += 2) { float ny = y + sinf(x / (5 * u) + row) * 1.6f * u; p.line(x - 2, py, x, ny, max(1.f, u * (1.2f - row * 0.2f)), ink); py = ny; } }
  } else if (m == "grass") {
    for (int i = 0, n = (int)(w / (2.2f * u)); i < n; i++) { float x = r.next() * w, t = (3 + r.next() * 6) * u, lean = (r.next() - 0.5f) * 3 * u; p.line(x, fy, x + lean, fy - t, max(1.f, u * 0.7f), ink); }
  } else if (m == "strata") {
    for (int i = 0; i < 5; i++) { float y = fy - i * 4.5f * u, py = y - sinf(i * 1.7f) * u;
      for (int x = 6; x <= w; x += 6) { float ny = y - sinf(x / (13 * u) + i * 1.7f) * u; p.line(x - 6, py, x, ny, u * (1.6f - i * 0.25f), ink); py = ny; } }
  } else if (m == "cairn") {
    float sw = 9 * u, y = fy, x = w * 0.84f;
    for (int i = 0; i < 5; i++) { float sh = sw * 0.45f; p.ellipse(x, y - sh / 2, sw / 2, sh / 2, ink, true); y -= sh * 0.9f; sw *= 0.78f; }
  } else if (m == "specks") {
    for (int i = 0; i < 70; i++) { float x = r.next() * w, y = r.next() * fy; p.disc(x, y, (0.5f + r.next()) * u / 2, ink); }
  } else if (m == "rings") {
    for (int i = 1; i <= 6; i++) p.ellipse(w / 2.f, fy * 0.55f, i * 5 * u, i * 5 * u, ink, false, u * 0.6f);
  } else if (m == "embers") {
    for (int i = 0; i < 40; i++) { float y = fy * (1 - powf(r.next(), 0.6f)); float x = r.next() * w; p.disc(x, y, (0.4f + 1.2f * y / fy) * u / 2, ink); }
  } else if (m == "drips") {
    for (int i = 0, n = (int)(w / (4 * u)); i < n; i++) { float x = r.next() * w, l = (3 + r.next() * 12) * u; p.line(x, 0, x, l, u * 0.9f, ink); p.disc(x, l, u, ink); }
  } else if (m == "carrier") {
    for (int k = 0; k < 2; k++) { float f = k ? 0.5f : 1, a = k ? 2 : 4, py = fy * 0.45f;
      for (int x = 2; x <= w; x += 2) { float ny = fy * 0.45f + sinf(x / (4 * u) * f) * a * u; p.line(x - 2, py, x, ny, u * 0.8f * f + 0.5f, ink); py = ny; } }
  } else if (m == "grid") {
    for (float x = 0; x <= w; x += 6 * u) p.line(x, 0, x, fy, 1, ink);
    for (float y = 0; y <= fy; y += 6 * u) p.line(0, y, w, y, 1, ink);
  } else if (m == "plates") {
    for (float x = 0; x <= w; x += 12 * u) { p.line(x, 0, x, fy, u * 0.8f, ink);
      for (float y = 3 * u; y < fy; y += 9 * u) { p.disc(x + 2.2f * u, y, 0.7f * u, ink); p.disc(x + 9.8f * u, y, 0.7f * u, ink); } }
  } else if (m == "flecks") {
    for (int i = 0; i < 26; i++) { float x = r.next() * w, y = r.next() * fy, a = (0.8f + r.next()) * u;
      for (int k = 0; k < 3; k++) { float t = k * PI / 3; p.line(x - cosf(t) * a, y - sinf(t) * a, x + cosf(t) * a, y + sinf(t) * a, 1, ink); } }
  } else if (m == "facets") {
    for (int i = 0; i < 18; i++) { float x = r.next() * w, y = r.next() * fy, a = (1 + r.next() * 1.6f) * u; p.diamond(x, y, a, ink); }
  } else if (m == "box") {
    for (int i = 1; i <= 3; i++) { float k = i * 3.5f * u; p.line(k, k, w - k, k, u * 0.5f, ink); p.line(k, k, k, fy, u * 0.5f, ink); p.line(w - k, k, w - k, fy, u * 0.5f, ink); }
  } else if (m == "fog") {
    uint16_t faint = c565(mixRgb(mixRgb(wall, deep, 0.5f), glow, 0.12f));
    for (int i = 0; i < 8; i++) { float x = r.next() * w, y = r.next() * fy, a = (6 + r.next() * 10) * u; p.ellipse(x, y, a, a / 2, faint, true); }
  } else if (m == "streaks") {
    for (int i = 0; i < 14; i++) { float x = r.next() * w, y = r.next() * fy, l = (6 + r.next() * 14) * u; p.line(x, y, x + l, y - l * 0.35f, u * 0.6f, ink); }
  } else {                                     // CONTENT, the nest: somewhere soft, and nothing else asked of it
    for (int i = 0; i < 3; i++) { float a = (14 - i * 3) * u; p.ellipse(w / 2.f, fy, a, a * 0.22f, ink, false, u * 0.8f); }
  }
  uint16_t fl = c565(floorC), edge = c565(mixRgb(floorC, glow, 0.25f));
  for (int y = fy; y < h; y++) for (int x = 0; x < w; x++) s.bg[y * w + x] = y == fy ? edge : fl;
}

// A frame: the den, its shadow, and the daemon where the walk has it -- mirrored when it goes right.
// C-312 (the user, 2026-11-10, by multiple choice: "Breathing top bands"): THE AURORA in the den's night sky, as the
// app's den draws it -- the den's rule to the bit (server/src/psyche/aurora.ts, the cartridge's daemons_aurora.c): the book
// mended, 20:00 to 5:00, one night in three from the date; six bands of a sixteenth of the sky, the edition's line (red
// over green under the conjugate light), breathing with the sixteen-second breath on the clock. Blended into the frame
// over the den, under the daemon.
int auroraDay(int y, int m, int d) {
  static const int before[12] = { 0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334 };
  int yy = (y - 2000) & 0xFFFF, days = yy * 365 + (yy + 3) / 4 + before[(m - 1) % 12] + d - 1;
  if (m > 2 && yy % 4 == 0) days++;
  return days & 0xFFFF;
}
bool auroraLight(int n) {
  uint32_t x = ((uint32_t)(n & 0xFFFF) * 40503u) % 65536u;
  x ^= x >> 7; x = (x * 40503u) % 65536u;
  return (x >> 8) % 3 == 0;
}
bool aurora(Stage &s) {   // true when it is drawn: then the frame keeps moving, asleep or not, so the light breathes
  bool both = false, context = false; struct tm t;
  if (!auroraFacts(both, context) || !localTime(t) || !(t.tm_hour >= 20 || t.tm_hour < 5)) return false;
  int day = auroraDay(t.tm_year + 1900, t.tm_mon + 1, t.tm_mday), minute = t.tm_hour * 60 + t.tm_min;
  if (!auroraLight((minute < 12 * 60 ? day - 1 : day) & 0xFFFF)) return false;
  static const uint8_t RED[6] = { 255, 160, 64, 16, 0, 0 }, GREEN[6] = { 96, 255, 160, 48, 16, 0 }, BOTH[6] = { 255, 255, 176, 64, 16, 0 };
  const uint8_t *bands = both ? BOTH : context ? GREEN : RED;
  uint32_t secs = (uint32_t)((t.tm_hour * 60 + t.tm_min) * 60 + t.tm_sec);
  float breath = (1 - cosf(2 * PI * ((secs * 1000u + millis() % 1000u) % 16000u) / 16000.0f)) / 2;
  int b = (int)roundf(breath * 255), bh = max(1, s.floorY / 16);
  for (int i = 0; i < 6; i++) {
    if (!bands[i]) continue;
    int w8 = ((72 + b * 96 / 255) * bands[i]) / 255;                     // out of 256, aurora.ts auroraWeight
    uint32_t line = (both ? i < 1 : !context) ? 0xF7394A : 0x52F77B;
    for (int y = i * bh; y < min(s.h, (i + 1) * bh); y++) for (int x = 0; x < s.w; x++) {
      uint16_t &px = s.frame[y * s.w + x];
      uint32_t under = ((px & 0xF800) << 8) | ((px & 0x07E0) << 5) | ((px & 0x001F) << 3);
      px = c565(mixRgb(under, line, w8 / 256.0f));
    }
  }
  return true;
}

// ---- C-582: what the den shows over the daemon ------------------------------------------------------------------
// A PROVISION's four frames, rows of letters, as the app draws them (Provision.tsx; DRAFT, the user kept this look 2026-11-05)
const char *const FRUIT[12] = { "......s.....", "......sll...", "...rrrsrr...", "..rrrrrrrr..", ".rhhrrrrrrr.", ".rhrrrrrrrr.",
  ".rrrrrrrrrr.", ".rrrrrrrrrr.", ".rrrrrrrrrd.", "..rrrrrrdd..", "...rrrrdd...", "....rr.rr..." };
const char *const TWO_BITES[12] = { "......s.....", "......sll...", "...rrrsrr...", "..rrrrrrrf..", ".rhhrrrrf...", ".rhrrrrf....",
  ".rrrrrrf....", ".rrrrrrrf...", ".rrrrrrrrf..", "..rrrrrrdf..", "...rrrrdd...", "....rr.rr..." };
const char *const CORE[12] = { "......s.....", "......sll...", "....rrsr....", "....frrf....", ".....frf....", ".....frf....",
  ".....frf....", ".....frf....", "....frrrf...", "...frrrrdf..", "...rrrrdd...", "....rr.rr..." };
const char *const CRUMBS[12] = { "............", "............", "............", "............", "............", "............",
  "............", "............", "............", "............", "............", "..f....f..f." };
uint16_t provisionInk(char c) {
  switch (c) {
    case 'r': return c565(0xd8443c); case 'h': return c565(0xf39486); case 'd': return c565(0xa8302b);
    case 's': return c565(0x6b4a2b); case 'l': return c565(0x5cae4a); case 'f': return c565(0xf4e3b0);
    case 'g': return c565(0xe1f0fa); case 'w': return c565(0x4fa3e0); case 'b': return c565(0xbfe3fa);
  }
  return 0;
}
char glassAt(int level, int x, int y) {          // a small glass, its water a third lower each stage ('b' its surface)
  if (y == 11) return x == 0 || x == 9 ? '.' : 'g';
  if (x == 0 || x == 9) return 'g';
  if (y == 0) return '.';
  if (y < 11 - level) return '.';
  return y == 11 - level ? (x == 1 || x == 8 ? 'b' : 'w') : 'w';
}

struct Show {
  int care = -1; uint32_t careAt = 0, careMs = 1100;
  struct Sung { uint8_t midi; uint16_t ms; bool right; uint32_t rgb; uint32_t at; int8_t dx; } notes[48]; int count = 0;
  char bits[16][20] = {}; int bitCount = 0; uint32_t backAt = 0, endAt = 0;
} show;
lv_timer_t *liveTimer = nullptr;                 // the stage on the page now, woken when a song comes while it rests
const uint32_t RISE_MS = 1500, BACK_EACH_MS = 170, BACK_MS = 1300;

uint32_t phraseMs(int what) {
  const CareTune &t = TUNE_CARE[constrain(what, 0, 3)]; uint32_t ms = 0;
  for (int i = 0; i < t.n; i++) ms += t.notes[i].ms;
  return ms ? ms : 1100;
}
bool showing(uint32_t ms) {
  bool served = show.care >= 0 && ms - show.careAt < max((uint32_t)300, show.careMs / 3) * 3 + 650;
  return served || (show.endAt && (int32_t)(show.endAt - ms) > 0);
}

// 0 and 1, three wide and five tall, for the error carried back
void digit(Pen &p, int x, int y, char d, int px, uint16_t c) {
  static const uint8_t ZERO[5] = { 7, 5, 5, 5, 7 }, ONE[5] = { 2, 6, 2, 2, 7 };
  const uint8_t *g = d == '1' ? ONE : ZERO;
  for (int r = 0; r < 5; r++) for (int k = 0; k < 3; k++) if (g[r] & (4 >> k))
    for (int b = 0; b < px; b++) for (int a = 0; a < px; a++) p.dot(x + k * px + a, y + r * px + b, c);
}

void drawShow(Stage &s, Pen &p, int ax, int ay, int side, uint32_t ms) {
  if (show.care >= 0) {                          // the PROVISION, on the floor at the left, a stage each third of the phrase
    uint32_t step = max((uint32_t)300, show.careMs / 3), e = ms - show.careAt;
    if (e < step * 3 + 650) {
      int stage = min(3, (int)(e / step)), px = s.scale + 1, x0 = s.w / 12, y0 = s.floorY - 12 * px + px;
      const char *const *rows = stage == 0 ? FRUIT : stage == 1 ? TWO_BITES : stage == 2 ? CORE : CRUMBS;
      int level = 9 - 3 * stage;
      for (int y = 0; y < 12; y++) for (int x = 0; x < (show.care == 0 ? 12 : 10); x++) {
        char c = show.care == 0 ? rows[y][x] : glassAt(level, x, y);
        uint16_t col = c == '.' ? 0 : provisionInk(c);
        if (!col) continue;
        for (int b = 0; b < px; b++) for (int a = 0; a < px; a++) p.dot(x0 + x * px + a, y0 + y * px + b, col);
      }
    } else show.care = -1;
  }
  if (!show.count && !show.bitCount) return;
  int cx = ax + side / 2, cy = ay + side / 2, u = max(2, s.scale / 2);
  for (int i = 0; i < show.count; i++) {         // the notes it sang, rising in the colour of each pitch -- a wrong one shaking
    const auto &n = show.notes[i];
    if ((int32_t)(ms - n.at) < 0 || ms - n.at > RISE_MS) continue;
    float k = (ms - n.at) / (float)RISE_MS;
    int x = cx + n.dx * u / 2 + (int)(5 * u * sinf(k * 6.0f)) + (n.right ? 0 : ((ms / 60) % 2 ? u : -u));
    int y0 = cy - side / 4, y = y0 - (int)(k * max(40, y0 - 8 * u));   // to the top of the den, never past it
    uint16_t c = c565(n.rgb);
    p.ellipse(x, y, 2.5f * u, 2.0f * u, c, true);                       // the head
    p.line(x + 2 * u, y, x + 2 * u, y - 7 * u, max(1.f, u / 2.f), c);   // the stem
    p.line(x + 2 * u, y - 7 * u, x + 4.5f * u, y - 4.5f * u, max(1.f, u / 2.f), c);   // the flag
    if (!n.right) { p.disc(x - 4 * u, y - u, u / 2.f, c); p.disc(x + 4 * u, y + u, u / 2.f, c); p.disc(x - 2 * u, y + 3 * u, u / 2.f, c); }   // its static
  }
  if (show.backAt && show.bitCount && (int32_t)(ms - show.backAt) >= 0) {   // the error carried back, from all round into it
    int r0 = max(s.w, s.h) / 2; uint16_t green = c565(0x52F77B);
    for (int i = 0; i < show.bitCount; i++) {
      int32_t e = (int32_t)(ms - show.backAt) - i * (int32_t)BACK_EACH_MS;
      if (e < 0 || e > (int32_t)BACK_MS) continue;
      float k = e / (float)BACK_MS, a = i * 2.39996f, rr = r0 * (1 - k) + 6 * k;
      int len = strlen(show.bits[i]), gx = cx + (int)(rr * cosf(a)) - len * 2 * u, gy = cy + (int)(rr * sinf(a)) - 5 * u / 2;
      for (int j = 0; j < len; j++) digit(p, gx + j * 4 * u, gy, show.bits[i][j], u, green);
    }
  }
}

void tick(lv_timer_t *t) {
  Stage &s = *(Stage *)lv_timer_get_user_data(t);
  uint32_t ms = millis();
  float walk = s.still ? 0.5f : 0.5f + 0.5f * sinf(ms / 5200.0f);
  bool right = !s.still && cosf(ms / 5200.0f) > 0;
  int bob = s.still ? 0 : (int)roundf(4 * s.bob * sinf(ms / 420.0f));
  int side = 64 * s.scale, ax = (int)((s.w - side) * walk) + (s.shake ? ((ms / 70) % 2 ? s.scale : -s.scale) : 0);
  int ay = s.floorY - side + 4 * s.scale + bob;
  memcpy(s.frame, s.bg, s.w * s.h * 2);
  const bool lit = aurora(s);                    // C-312: a night of light, over the den and under the daemon
  Pen p{ s.frame, s.w, s.h, s.h };
  p.ellipse(ax + side / 2.f, s.floorY + 3, side / 4.f, s.scale * 2.5f, 0x0000, true);   // its shadow
  if (s.sprite) {
    int k = s.scale;
    for (unsigned j = 0; j < s.sh; j++) for (unsigned i = 0; i < s.sw; i++) {
      const uint8_t *q = s.sprite + 4 * (j * s.sw + i);
      if (q[3] < 128) continue;
      uint16_t c = ((q[0] & 0xF8) << 8) | ((q[1] & 0xFC) << 3) | (q[2] >> 3);
      for (int n = 0; n < s.patches; n++) {    // C-119: its eyes, as it feels (the later patch wins: the line over the fill)
        const auto &e = s.patch[n];
        if ((int)i >= e.x && (int)i < e.x + e.w && (int)j >= e.y && (int)j < e.y + e.h) c = e.c;
      }
      auto rowOf = [&](int jj) { return s.bottom - (int)roundf((s.bottom - jj) * s.squash) + s.dy; };   // lowered, squashed toward its feet
      int row = rowOf((int)j), tall = max(1, rowOf((int)j + 1) - row);   // stretched, a row reaches down to the next: no gap
      auto colOf = [&](int ii) { return (int)s.sw / 2 + (int)roundf((ii - (int)s.sw / 2) * s.girth); };   // C-266: widened about its middle
      int col = colOf((int)i), wide = max(1, colOf((int)i + 1) - col);
      int x = ax + (right ? (int)s.sw - col - wide : col) * k, y = ay + row * k;
      for (int b = 0; b < k * tall; b++) for (int a = 0; a < k * wide; a++) p.dot(x + a, y + b, c);
    }
  }
  drawShow(s, p, ax, ay, side, ms);            // C-582: the care seen
  if (s.marked) {                              // C-119: its mark above its head, at the back (never mirrored)
    int px = max(2, (s.scale * 3 + 2) / 4);
    int mx = right ? ax + (63 - (s.right - 2)) * s.scale - 8 * px : ax + (s.right - 2) * s.scale;
    int my = ay + (s.top + s.dy) * s.scale - 8 * px - 6;
    for (int r = 0; r < 8; r++) for (int c = 0; c < 8; c++) {
      uint16_t col = (s.ink8[r] & (0x80 >> c)) ? s.markC : (s.white8[r] & (0x80 >> c)) ? 0xFFFF : 0;
      if (!col) continue;
      for (int b = 0; b < px; b++) for (int a = 0; a < px; a++) p.dot(mx + c * px + a, my + r * px + b, col);
    }
  } else if (s.asleep) {                       // a z, and a smaller one: drawn, as the board's has no font here
    for (int n = 0; n < 2; n++) {
      float z = (n ? 10 : 16) * s.scale / 4.0f, zx = ax + side - 30 + n * 26, zy = ay + 10 - n * 22;
      p.line(zx, zy, zx + z, zy, 3, s.ink); p.line(zx + z, zy, zx, zy + z, 3, s.ink); p.line(zx, zy + z, zx + z, zy + z, 3, s.ink);
    }
  }
  lv_image_cache_drop(&s.dsc);
  lv_obj_invalidate(s.img);
  if (s.still && !s.shake && !lit && !showing(ms)) lv_timer_pause(t);   // asleep it stays put: one frame is enough (C-312: but the light breathes)
}

void gone(lv_event_t *e) {
  Stage *s = (Stage *)lv_event_get_user_data(e);
  if (s->timer) { if (liveTimer == s->timer) liveTimer = nullptr; lv_timer_delete(s->timer); }
  lv_image_cache_drop(&s->dsc);
  heap_caps_free(s->bg); heap_caps_free(s->frame);
  if (s->spriteBuf) lv_draw_buf_destroy(s->spriteBuf);
  delete s;
}

}  // namespace

lv_obj_t *denStage(lv_obj_t *parent, JsonObject d, int w, int h) {
  Stage *s = new Stage();
  s->w = w; s->h = h; s->floorY = (int)(h * 0.82f);
  s->scale = max(1, min((h - 30) / 64, (w * 3 / 5) / 64));
  s->asleep = String((const char *)(d["life"]["tired"] | "awake")) == "asleep";
  s->still = s->asleep;
  JsonObject e = d["expression"];
  String look = e.isNull() ? String("awake") : String((const char *)(e["name"] | "awake"));
  if (!e.isNull()) {                           // C-119
    s->still = e["pose"]["still"] | false; s->shake = e["pose"]["shake"] | false;
    s->bob = e["pose"]["bob"] | 1.0f; s->squash = e["pose"]["squash"] | 1.0f; s->girth = e["pose"]["girth"] | 1.0f; s->dy = e["pose"]["dy"] | 0;
    for (JsonObject q : e["patch"].as<JsonArray>()) {
      if (s->patches >= 16) break;
      uint32_t rgb = ((uint32_t)(q["rgb"][0] | 0) << 16) | ((uint32_t)(q["rgb"][1] | 0) << 8) | (uint32_t)(q["rgb"][2] | 0);
      s->patch[s->patches++] = { q["x"] | 0, q["y"] | 0, q["w"] | 0, q["h"] | 0, c565(rgb) };
    }
    JsonObject m = e["mark"];
    if (!m.isNull()) {
      s->marked = true;
      s->markC = c565(((uint32_t)(m["rgb"][0] | 255) << 16) | ((uint32_t)(m["rgb"][1] | 255) << 8) | (uint32_t)(m["rgb"][2] | 255));
      for (int r = 0; r < 8; r++) {
        const char *row = m["rows"][r] | "........";
        for (int c = 0; c < 8 && row[c]; c++) { if (row[c] == '#') s->ink8[r] |= 0x80 >> c; if (row[c] == 'o') s->white8[r] |= 0x80 >> c; }
      }
    }
  }
  s->bg = (uint16_t *)heap_caps_malloc(w * h * 2, MALLOC_CAP_SPIRAM);
  s->frame = (uint16_t *)heap_caps_malloc(w * h * 2, MALLOC_CAP_SPIRAM);
  size_t n = 0;
  String plain = "p" + String((int)(d["slot"] | 0));
  uint8_t *png = look != "awake" ? loadArt(plain + "-" + look, n) : nullptr;   // C-119: in its shade, once it is kept
  if (!png) png = loadArt(plain, n);
  if (png) {
    unsigned char *out = nullptr;
    unsigned err = lodepng_decode32(&out, &s->sw, &s->sh, png, n);
    lv_draw_buf_t *buf = (lv_draw_buf_t *)out;
    if (!err && buf && buf->data && buf->header.stride == 4 * s->sw) { s->spriteBuf = buf; s->sprite = buf->data; }
    else if (buf) lv_draw_buf_destroy(buf);
    heap_caps_free(png);
  }
  if (s->sprite) {                             // its own extent: the squash keeps its feet down, the mark sits on its head
    s->top = (int)s->sh; s->bottom = 0; s->right = 0;
    for (unsigned j = 0; j < s->sh; j++) for (unsigned i = 0; i < s->sw; i++)
      if (s->sprite[4 * (j * s->sw + i) + 3] >= 128) { s->top = min(s->top, (int)j); s->bottom = max(s->bottom, (int)j); s->right = max(s->right, (int)i); }
  }
  paintDen(*s, d["den"]);
  s->dsc.header.magic = LV_IMAGE_HEADER_MAGIC;
  s->dsc.header.cf = LV_COLOR_FORMAT_RGB565;
  s->dsc.header.w = w; s->dsc.header.h = h; s->dsc.header.stride = w * 2;
  s->dsc.data = (const uint8_t *)s->frame; s->dsc.data_size = w * h * 2;
  s->img = lv_image_create(parent);
  lv_obj_set_size(s->img, w, h);
  lv_obj_set_style_radius(s->img, 12, 0); lv_obj_set_style_clip_corner(s->img, true, 0);
  lv_obj_remove_flag(s->img, LV_OBJ_FLAG_CLICKABLE);
  s->timer = lv_timer_create(tick, 90, s);
  liveTimer = s->timer;
  tick(s->timer);
  lv_image_set_src(s->img, &s->dsc);
  lv_obj_add_event_cb(s->img, gone, LV_EVENT_DELETE, s);
  return s->img;
}

void denCare(int what) {
  show.careAt = millis();
  if (what != 0 && what != 1) { show.care = -1; return; }
  show.care = what; show.careMs = phraseMs(what);
  if (liveTimer) lv_timer_resume(liveTimer);
}

int denTrain(const String &json) {
  JsonDocument d = newDoc();
  if (deserializeJson(d, json)) return -1;
  JsonArray n = d["notes"];
  if (n.isNull() || !n.size()) return -1;
  // after the care's own phrase (TRAINED), which began when TRAIN was tapped
  uint32_t now = millis(), at = max(now + 150, show.careAt + phraseMs(2) + 150);
  static int midi[48], len[48];
  show.count = 0;
  for (JsonArray a : n) {
    if (show.count >= 48) break;
    auto &s = show.notes[show.count];
    s.midi = (uint8_t)constrain((int)(a[0] | 60), 24, 108); s.ms = (uint16_t)constrain((int)(a[1] | 300), 60, 2000);
    s.right = (a[2] | 0) == 1; s.rgb = a[3] | 0x888888u; s.at = at; s.dx = (int8_t)((int)(esp_random() % 41) - 20);
    midi[show.count] = s.midi; len[show.count] = s.ms; at += s.ms; show.count++;
  }
  show.bitCount = 0;
  for (JsonVariant b : d["bits"].as<JsonArray>()) if (show.bitCount < 16) strlcpy(show.bits[show.bitCount++], b | "", 20);
  show.backAt = at + 250;
  show.endAt = show.backAt + (show.bitCount ? BACK_MS + BACK_EACH_MS * (show.bitCount - 1) : 0) + RISE_MS;
  for (int i = 0; i < show.count; i += 14) soundSong(midi + i, len + i, min(14, show.count - i));   // queued after TRAINED
  if (liveTimer) lv_timer_resume(liveTimer);
  return (d["counted"] | false) ? (int)roundf(100 * (float)(d["after"] | 0.0f)) : -1;
}
