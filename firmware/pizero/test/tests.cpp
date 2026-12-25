// C-379: the checks that need no device -- SHA-1 and CRC32 against their published vectors, and BPS against patches
// written by DAEMONS' own encoder (tools/bps.py create, 2026-11-15): one with SourceRead, SourceCopy and TargetRead,
// and one TargetCopy made by hand (bps.py never writes one, but the format has it and a patch could). Each of the
// three CRCs is shown to refuse. `ctest` runs it; it prints what failed and returns non-zero.
#include <cmath>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

#include <cstdlib>
#include <unistd.h>
#include <filesystem>

#include "../src/game/savepoint.h"
#include "game/places.h"
#include "paths.h"
#include "game/bps.h"
#include "game/hash.h"
#include "kit/policy.h"
#include "kit/stackflow.h"
#include "sys.h"
#include "touch.h"
#include "lettergrid.h"
#include "wifi.h"
#include "common/rollcall.h"
#include "caps/mesh.h"
#include "caps/sx1262.h"
#include "caps/sdr.h"
#include "rooms.h"
#include "front.h"
#include "levels.h"
#include "hands.h"
#include "hat.h"
#include "common/say.h"

// patch: 576 bytes; target sha1 571603f8103cd9791fc11f5957a81c1d6944eaac, size 8692
static const uint8_t PATCH[] = {
  0x42, 0x50, 0x53, 0x31, 0x00, 0xbf, 0x74, 0xc2, 0x80, 0x0c, 0x82, 0x1d, 0x80, 0x44, 0x41, 0x45, 0x4d, 0x4f, 0x4e, 0x53,
  0x2c, 0x20, 0x73, 0x61, 0x69, 0x64, 0x20, 0x44, 0x41, 0x59, 0x2d, 0x6d, 0x6f, 0x6e, 0x73, 0x2e, 0x20, 0x41, 0x20, 0x70,
  0x61, 0x74, 0x63, 0x68, 0x27, 0x73, 0x20, 0x6f, 0x77, 0x6e, 0x20, 0x77, 0x6f, 0x2c, 0xd8, 0x5e, 0x91, 0x60, 0xdc, 0x3c,
  0x0e, 0x80, 0x4d, 0x8e, 0x23, 0xda, 0x2a, 0x8d, 0x7b, 0xcf, 0xf6, 0x61, 0x09, 0xff, 0x4b, 0x1c, 0xc7, 0x97, 0xa2, 0x2b,
  0x9c, 0x85, 0xa4, 0x2e, 0x4d, 0xbc, 0x3b, 0xa1, 0x8f, 0xb4, 0x79, 0xaf, 0x92, 0x8e, 0x60, 0x48, 0x5d, 0x07, 0x63, 0x70,
  0x30, 0xca, 0xa7, 0x92, 0xca, 0xf4, 0x59, 0x70, 0xf5, 0xae, 0x53, 0x8f, 0xd5, 0x06, 0x61, 0x69, 0x68, 0x61, 0x9e, 0xfd,
  0x5b, 0xe6, 0x9d, 0x67, 0xb3, 0xb2, 0xcd, 0x06, 0xd5, 0x09, 0x09, 0x27, 0x70, 0xab, 0x6e, 0xe2, 0xe1, 0x8a, 0xf5, 0x7a,
  0xaa, 0x93, 0x33, 0x48, 0x9a, 0x2e, 0xf1, 0x8a, 0x25, 0x8e, 0xf6, 0x11, 0x2f, 0x6f, 0x3c, 0xb9, 0xc2, 0x15, 0xe1, 0x06,
  0xb4, 0xea, 0xe0, 0xbb, 0x44, 0xd6, 0xf3, 0x94, 0x26, 0xbe, 0x2c, 0xa6, 0xfc, 0xcd, 0xd3, 0x5c, 0xc7, 0x8b, 0x77, 0xfe,
  0x7e, 0xfa, 0x26, 0x7b, 0x46, 0x53, 0xb3, 0xfc, 0x70, 0xb3, 0x99, 0x53, 0xf0, 0xe2, 0x0b, 0x9a, 0x9e, 0xd8, 0xf6, 0x68,
  0xfc, 0xbd, 0xf5, 0x4a, 0x55, 0x4a, 0xc5, 0xd7, 0x4d, 0xc1, 0x9d, 0x10, 0xe8, 0xb1, 0xd5, 0xbd, 0xbe, 0xfa, 0xdf, 0x88,
  0xc8, 0xc3, 0xa6, 0x11, 0xbc, 0xe4, 0x10, 0xa1, 0x31, 0x5c, 0x83, 0xd0, 0x36, 0x0e, 0xd8, 0x46, 0x02, 0x30, 0x63, 0x65,
  0xed, 0x51, 0x6c, 0xde, 0x72, 0xbc, 0x17, 0xb9, 0x0d, 0xd2, 0x88, 0x52, 0x90, 0x73, 0x1e, 0x54, 0x1a, 0x0f, 0x62, 0xfd,
  0xa6, 0x2c, 0x96, 0x33, 0x41, 0x94, 0xcf, 0x8c, 0x24, 0x06, 0x95, 0x95, 0x78, 0xad, 0xf4, 0x9f, 0x4a, 0x14, 0xfc, 0xd8,
  0x4c, 0x62, 0x14, 0xfa, 0x4e, 0x91, 0x82, 0x5e, 0x80, 0xd7, 0x9f, 0x22, 0x1a, 0xfe, 0x61, 0x2b, 0x0e, 0xd2, 0xff, 0x9e,
  0x30, 0xc5, 0x6c, 0x2e, 0xb4, 0x87, 0x99, 0x5b, 0x1a, 0x3d, 0x9e, 0xdb, 0x15, 0x7e, 0x43, 0x19, 0xfa, 0x94, 0x99, 0xec,
  0x13, 0xe2, 0x05, 0xa9, 0xf1, 0x20, 0xb2, 0x32, 0xea, 0x06, 0x79, 0x36, 0xde, 0x62, 0x72, 0xa7, 0xbe, 0x2f, 0x9c, 0x83,
  0x2d, 0xf0, 0xc8, 0xb3, 0x1b, 0xce, 0x4a, 0xa2, 0xb6, 0xbf, 0xcf, 0x95, 0x9f, 0xba, 0x6d, 0x7f, 0xab, 0x2e, 0x98, 0x5d,
  0xe3, 0xbb, 0x60, 0x7c, 0x9a, 0x2f, 0x47, 0xa0, 0xcf, 0xd3, 0x3f, 0x8f, 0x79, 0xb4, 0x77, 0xfb, 0xb9, 0x66, 0xdc, 0xf5,
  0x3d, 0x7a, 0x80, 0xe5, 0xf5, 0xe2, 0x20, 0x4a, 0xb3, 0x6c, 0x62, 0xb5, 0xf3, 0x88, 0x28, 0xbb, 0x30, 0x4d, 0x1a, 0x99,
  0xec, 0x33, 0x26, 0xed, 0x75, 0xbc, 0x2d, 0xa2, 0x6a, 0x11, 0x5d, 0x16, 0xf3, 0xa3, 0x76, 0x4c, 0xad, 0x25, 0x1c, 0xcb,
  0x55, 0xfc, 0x90, 0x46, 0x5f, 0x92, 0x2e, 0x76, 0xf0, 0xc6, 0x8e, 0x90, 0xb1, 0xc3, 0x66, 0x16, 0xbb, 0x77, 0xe8, 0xa5,
  0x13, 0xb8, 0xa8, 0x43, 0xe1, 0x74, 0xc1, 0x1e, 0xce, 0x38, 0xd0, 0x9e, 0x5c, 0xe7, 0xd9, 0x0f, 0x99, 0x6d, 0x2b, 0x9a,
  0x57, 0x63, 0xa3, 0xa5, 0xf3, 0x32, 0x33, 0x53, 0xec, 0x3e, 0xe6, 0x33, 0xd4, 0xc6, 0xa4, 0xa0, 0xc3, 0x0a, 0xa2, 0xed,
  0xfc, 0x1e, 0x46, 0x76, 0x8d, 0x02, 0xdc, 0x92, 0xd6, 0x73, 0xbf, 0x5c, 0xf9, 0x5e, 0x8a, 0xb8, 0x3d, 0xd7, 0x12, 0x19,
  0x9b, 0x93, 0x93, 0xa4, 0x11, 0xe7, 0x42, 0x57, 0xe2, 0xcf, 0x43, 0x97, 0xb5, 0x26, 0x00, 0x17, 0x35, 0xd5, 0xd2, 0xf0,
  0x63, 0x17, 0xc3, 0xf9, 0xe5, 0x26, 0x8b, 0x07, 0x4c, 0x36, 0x12, 0x9b, 0x82, 0x30, 0xb8, 0x72, 0xb8, 0x91, 0x22, 0x93,
  0xdd, 0xf2, 0xb1, 0xfd, 0xf1, 0xdd, 0x03, 0x01, 0x8a, 0x7f, 0x68, 0x57, 0x1b, 0xe7, 0xcd, 0x6c, 0xe4, 0x28, 0x87, 0x68,
  0x03, 0xf5, 0xde, 0xd8, 0xad, 0x33, 0x85, 0xd4, 0x58, 0x13, 0xa0, 0x53, 0x35, 0x91, 0x69, 0x65,
};

static const char *TARGET_SHA1 = "571603f8103cd9791fc11f5957a81c1d6944eaac";
static const size_t TARGET_SIZE = 8692;
static const uint8_t TARGET_COPY[] = {
  0x42, 0x50, 0x53, 0x31, 0x80, 0x88, 0x80, 0x85, 0x61, 0x62, 0x97, 0x80, 0x00, 0x00, 0x00, 0x00, 0xe8, 0x0f, 0x83, 0x52,
  0x3e, 0xea, 0xa1, 0xfe,
};


static int failed = 0;
#define CHECK(what, ok) do { if (!(ok)) { printf("FAILED: %s\n", what); failed++; } else printf("ok: %s\n", what); } while (0)

static Bytes xorshift(size_t n, uint32_t x) {   // the same bytes make_vectors drew
  Bytes out;
  for (size_t i = 0; i < n; i++) { x ^= x << 13; x ^= x >> 17; x ^= x << 5; out.push_back((uint8_t)x); }
  return out;
}
template <typename F> static bool refuses(F f) { try { f(); } catch (const PatchError &) { return true; } return false; }

int main() {
  {  // C-514: the SX1262's numbers for THE MESH, listening only
    CHECK("sx1262: 915 MHz is RadioLib's word", sx1262::freqWord(915.0) == 0x39300000u);
    uint8_t s[2];
    sx1262::syncBytes(0x12, s);
    CHECK("sx1262: sync word 0x12 is 0x14 0x24", s[0] == 0x14 && s[1] == 0x24);
    uint8_t im[2];
    CHECK("sx1262: 915 has an image calibration", sx1262::imageBand(915.0, im) && im[0] == 0xE1 && im[1] == 0xE9);
    CHECK("sx1262: 868 is never tuned", !sx1262::imageBand(868.0, im));
    uint8_t frame[26] = { 'D', 'A', 3, 2 }, other[26] = { 'M', 'T', 3 };
    CHECK("sx1262: a DAEMONS frame's kind is read", sx1262::daemonsKind(frame, 26) == 3);
    CHECK("sx1262: anything else is not read", sx1262::daemonsKind(other, 26) == 0 && sx1262::daemonsKind(frame, 10) == 0);
    // rtl_power's own lines: two rows of bins, read as one band's loudness
    sdr::Loudness l = sdr::parseSweep("2026-11-30, 12:00:00, 902000000, 915000000, 100000.00, 8, -40.5, -38.0, -12.25\n"
                                      "2026-11-30, 12:00:00, 915000000, 928000000, 100000.00, 8, -41.0, nan, -39.0\n");
    CHECK("sdr: a sweep's loudest bin", l.ok && l.bins == 5 && l.peakDb == -12.25);
    CHECK("sdr: a sweep's mean", l.ok && std::abs(l.meanDb - (-40.5 - 38.0 - 12.25 - 41.0 - 39.0) / 5) < 1e-9);
    CHECK("sdr: nothing read is not a sweep", !sdr::parseSweep("").ok);
    // C-649: ROOMS's file, one "NAME = command" a line
    auto rs = rooms::parse("# the user's rooms\nTHE LITANY = foot --title \"THE LITANY\"\n\n  Files=pcmanfm  \nno equals here\n = nothing\n");
    CHECK("rooms: two rooms read", rs.size() == 2);
    // C-707: the launcher's own entries as rooms that wait -- a program of the screen's, never ours or a terminal's
    rooms::Room dr;
    CHECK("rooms: a launcher's entry", rooms::parseDesktop("[Desktop Entry]\nName=Files\nExec=/usr/share/APPLaunch/bin/M5CardputerZero-Files\nTerminal=false\nType=Application\n", "files.desktop", dr) &&
                                         dr.name == "Files" && dr.waits && dr.dir == "/usr/share/APPLaunch");
    CHECK("rooms: ours are doors already", !rooms::parseDesktop("[Desktop Entry]\nName=DAEMONS\nExec=/x\n", "daemons-talk.desktop", dr));
    CHECK("rooms: a terminal's entry is not one", !rooms::parseDesktop("[Desktop Entry]\nName=Vim\nExec=vim\nTerminal=true\n", "vim.desktop", dr));
    CHECK("rooms: a template is not one", !rooms::parseDesktop("[Desktop Entry]\nName=Vim\nExec=vim\n", "vim.desktop.temple", dr));
    // C-707: BOOT INTO and AFTER AN APP, as THE SANCTUM writes them; nothing kept is THE THRESHOLD both ways
    front::Settings fs = front::parse("boot = launcher\nafter = threshold\n");
    CHECK("front: the settings read", !fs.bootThreshold && fs.afterThreshold);
    CHECK("front: nothing kept is the front", front::parse("").bootThreshold && front::parse("").afterThreshold);
    CHECK("front: written as read", front::parse(front::text(fs)).bootThreshold == fs.bootThreshold && !front::parse(front::text(fs)).bootThreshold);
    // C-650: SOUND, as PipeWire's wpctl and ALSA's amixer print it
    levels::Level w = levels::fromWpctl("Volume: 0.45\n"), m = levels::fromWpctl("Volume: 0.30 [MUTED]\n");
    CHECK("levels: wpctl's volume", w.percent == 45 && !w.muted && m.percent == 30 && m.muted);
    levels::Level a = levels::fromAmixer("Simple mixer control 'Master',0\n  Mono: Playback 39 [61%] [-12.75dB] [on]\n");
    CHECK("levels: amixer's volume", a.percent == 61 && !a.muted);
    {  // C-462: HANDS's match -- the words name an action; a room by its name; nothing named is no hand at all
      using hands::Action; using hands::Gate;
      const std::vector<Action> acts = {
        { "volume.up", "", Gate::Go, "louder volume up sound loud" }, { "volume.down", "", Gate::Go, "softer quieter volume down quiet" },
        { "daemons.again", "", Gate::Ask, "restart again reload daemons" }, { "page.power", "", Gate::Go, "power off shutdown shut reboot" },
        { "room.open", "", Gate::Go, "open run launch start", true }, { "tell.cell", "", Gate::Go, "battery cell charge charged left" } };
      const std::vector<std::string> rs = { "THE BROWSER", "THE LITANY", "FILES" };
      auto pick = [&](const char *s) { hands::Choice c = hands::selectFrom(s, acts, rs); return c.found ? c.action.id + (c.arg.empty() ? "" : ":" + c.arg) : std::string("-"); };
      CHECK("hands: volume up is louder", pick("turn the volume up") == "volume.up");
      CHECK("hands: quieter please", pick("quieter please") == "volume.down");
      CHECK("hands: restart daemons asks", pick("restart daemons") == "daemons.again" && hands::selectFrom("restart daemons", acts, rs).action.gate == Gate::Ask);
      CHECK("hands: a room by its name", pick("open the browser") == "room.open:THE BROWSER" && pick("files") == "room.open:FILES");
      CHECK("hands: how much battery is left", pick("how much battery is left") == "tell.cell");
      CHECK("hands: nothing named is no hand", pick("delete everything") == "-" && pick("") == "-");
    }
    CHECK("levels: nothing read is not known", levels::fromWpctl("").percent == -1 && levels::fromAmixer("x").percent == -1);
    CHECK("rooms: a name and its command", rs.size() == 2 && rs[0].name == "THE LITANY" && rs[0].command == "foot --title \"THE LITANY\"" && rs[1].name == "Files" && rs[1].command == "pcmanfm");
  }
  {  // C-512: touch as keys -- a tap ENTER, a hold ESC, a swipe an arrow; and a screen's calibration line
    auto keys = [](touch::Gestures &g) { std::vector<Key> k; KeyEvent e; while (g.next(e)) if (e.down) k.push_back(e.key); return k; };
    auto one = [](Key k) { return std::vector<Key>{k}; };
    touch::Gestures g;
    g.report(2000, 2000, true, 0); g.report(2010, 2005, true, 100); g.report(2010, 2005, false, 150);
    CHECK("touch: a tap is ENTER", keys(g) == one(Key::Enter));
    g.report(500, 2000, true, 0); g.report(3500, 2100, true, 200); g.report(3500, 2100, false, 250);
    CHECK("touch: a swipe across is RIGHT", keys(g) == one(Key::Right));
    g.report(2000, 3500, true, 0); g.report(2000, 500, false, 200);
    CHECK("touch: a swipe up is UP", keys(g) == one(Key::Up));
    g.report(2000, 2000, true, 0); g.report(2000, 2000, true, 700);
    CHECK("touch: a hold is ESC before the finger lifts", keys(g) == one(Key::Esc));
    g.report(2000, 2000, false, 900);
    CHECK("touch: and lifting after a hold says nothing more", keys(g).empty());
    touch::Cal c;
    CHECK("touch: a calibration line", touch::parse("200 3900 300 3800 1 1 0", c) && c.minX == 200 && c.swapXY && c.invX && !c.invY);
    touch::Gestures s(c);
    s.report(2000, 3800, true, 0); s.report(2000, 300, false, 200);   // raw Y falls: swapped, that is across; inverted, rightward
    CHECK("touch: swapped and inverted axes", keys(s) == one(Key::Right));
    CHECK("touch: a span of nothing is refused", !touch::parse("5 5 0 100", c));
  }
  const char *abc = "abc";
  CHECK("sha1 of abc", sha1Hex((const uint8_t *)abc, 3) == "a9993e364706816aba3e25717850c26c9cd0d89d");
  CHECK("sha1 of nothing", sha1Hex(nullptr, 0) == "da39a3ee5e6b4b0d3255bfef95601890afd80709");
  std::string m(1000000, 'a');
  CHECK("sha1 of a million a's", sha1Hex((const uint8_t *)m.data(), m.size()) == "34aa973cd4c4daa4f61eeb2bdbad27316534016f");
  std::string l = "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq";   // 56 bytes: the padding's second block
  CHECK("sha1 across the padding's edge", sha1Hex((const uint8_t *)l.data(), l.size()) == "84983e441c3bd26ebaae4aa1f95129e5e54670f1");
  CHECK("crc32 of 123456789", crc32((const uint8_t *)"123456789", 9) == 0xCBF43926u);

  const Bytes source = xorshift(8192, 2463534242u), patch(PATCH, PATCH + sizeof PATCH);
  Bytes made;
  bool threw = refuses([&] { made = applyBps(source, patch); });
  CHECK("bps applies bps.py's patch", !threw && made.size() == TARGET_SIZE && sha1Hex(made) == TARGET_SHA1);

  Bytes tc(TARGET_COPY, TARGET_COPY + sizeof TARGET_COPY), out;
  threw = refuses([&] { out = applyBps(Bytes(), tc); });
  CHECK("bps TargetCopy overlapping", !threw && std::string(out.begin(), out.end()) == "abababab");

  Bytes damaged = patch;
  damaged[40] ^= 1;
  CHECK("bps refuses a damaged patch", refuses([&] { applyBps(source, damaged); }));
  Bytes other = source;
  other[5] ^= 1;
  CHECK("bps refuses a ROM it was not made for", refuses([&] { applyBps(other, patch); }));
  CHECK("bps refuses what is not a patch", refuses([&] { applyBps(source, Bytes(20, 0)); }));
  Bytes shortSource(source.begin(), source.end() - 1);
  CHECK("bps refuses a ROM of the wrong size", refuses([&] { applyBps(shortSource, patch); }));

  // C-461: StackFlow's objects found by their braces -- split across reads, a brace inside a string, a boot line between
  {
    stackflow::Reader r;
    std::vector<std::string> got;
    const std::string a = "boot text {\"a\":\"x}{\\\"\",\"b\":{\"c\":1}}\n{\"d\"";
    const std::string b = ":2}junk{\"e\":\"}\"}";
    r.feed(a.data(), a.size(), got);
    CHECK("stackflow: an object whole, a brace in a string not counted", got.size() == 1 && got[0] == "{\"a\":\"x}{\\\"\",\"b\":{\"c\":1}}");
    r.feed(b.data(), b.size(), got);
    CHECK("stackflow: an object split across reads, junk between dropped", got.size() == 3 && got[1] == "{\"d\":2}" && got[2] == "{\"e\":\"}\"}");
    CHECK("stackflow: escaped as JSON", stackflow::escape("say \"hi\"\n") == "say \\\"hi\\\"\\n");
  }
  // C-459: the charge rule -- a charger lifts it; the lower charge rules; above 40 asked, 10..40 override, below 10 refused
  {
    kit::Limits l;
    CHECK("kit: charging goes", kit::mayWake(5, true, 3, false, l) == kit::Wake::Go);
    CHECK("kit: plenty asks", kit::mayWake(80, false, -1, false, l) == kit::Wake::Ask);
    CHECK("kit: the lower charge rules", kit::mayWake(80, false, 30, false, l) == kit::Wake::Override);
    CHECK("kit: near empty refuses", kit::mayWake(9, false, 90, false, l) == kit::Wake::Refuse);
    CHECK("kit: at the line is override", kit::mayWake(40, false, -1, false, l) == kit::Wake::Override);
    l.alwaysAsk = false;
    CHECK("kit: always yes goes", kit::mayWake(70, false, -1, false, l) == kit::Wake::Go);
    CHECK("kit: always yes still refuses near empty", kit::mayWake(8, false, -1, false, l) == kit::Wake::Refuse);
  }

  // C-447: the roll call's frame -- it round-trips; another household, another version or a bit flipped is not read;
  // slots keep answers apart (and ONCE together, on purpose); the limits cannot be passed
  {
    rollcall::Frame c;
    c.kind = rollcall::CALL; c.mode = rollcall::SOME; c.call = 4242; c.from = 0x1A2B; c.index = 1; c.total = 3; c.power = -10;
    c.slots = 2; c.targets[0] = 0x2A41; c.targets[1] = 0x7C12;
    uint8_t air[rollcall::FRAME];
    rollcall::pack(c, "hub:daemons-hearth", 493000, air);
    rollcall::Frame got;
    CHECK("rollcall: round trip", rollcall::unpack(air, "hub:daemons-hearth", 493000, got) == rollcall::OK && got.call == 4242 &&
          got.from == 0x1A2B && got.power == -10 && got.targets[1] == 0x7C12 && got.index == 1);
    CHECK("rollcall: an hour either side still reads", rollcall::unpack(air, "hub:daemons-hearth", 493001, got) == rollcall::OK);
    CHECK("rollcall: two hours apart does not", rollcall::unpack(air, "hub:daemons-hearth", 493002, got) == rollcall::NOT_HOUSEHOLD);
    CHECK("rollcall: another household is not read", rollcall::unpack(air, "hub:elsewhere", 493000, got) == rollcall::NOT_HOUSEHOLD);
    air[9] ^= 1;
    CHECK("rollcall: a changed byte fails the check", rollcall::unpack(air, "hub:daemons-hearth", 493000, got) == rollcall::NOT_HOUSEHOLD);
    air[0] = 'X';
    CHECK("rollcall: no mark, not ours", rollcall::unpack(air, "hub:daemons-hearth", 493000, got) == rollcall::NOT_OURS);
    CHECK("rollcall: SOME's slots in order", rollcall::slotFor(c, 0x2A41) == 0 && rollcall::slotFor(c, 0x7C12) == 1 && rollcall::slotFor(c, 0x1111) == -1);
    c.mode = rollcall::ONCE;
    CHECK("rollcall: ALL AT ONCE shares slot 0", rollcall::slotFor(c, 0x2A41) == 0 && rollcall::slotFor(c, 0x7C12) == 0);
    c.mode = rollcall::ALL;
    CHECK("rollcall: ALL by id", rollcall::slotFor(c, 0x2A41) == 0x2A41 % rollcall::ALL_SLOTS);
    rollcall::Frame a;
    a.kind = rollcall::ANSWER; a.call = 4242; a.from = 0x2A41; a.heard = -61; a.total = 3;
    memcpy(a.name, "ADV", 3);
    rollcall::pack(a, "k", 1, air);
    CHECK("rollcall: an answer carries its name", rollcall::unpack(air, "k", 1, got) == rollcall::OK && std::string(got.name) == "ADV" && got.heard == -61);
    CHECK("rollcall: never above 0 dBm", rollcall::clampPower(10) == 0 && rollcall::clampPower(-50) == -30 && rollcall::clampPower(-10) == -10);
    int whole = (rollcall::CALL_PACKETS - 1) * rollcall::CALL_SPACING_MS + rollcall::listenMs(rollcall::ALL_SLOTS);
    CHECK("rollcall: a whole call is under a second", whole < rollcall::BURST_MAX_MS);
    CHECK("rollcall: no short id is 0", rollcall::shortId("") != 0);
  }

  // C-446: THE MESH's frame on the Zero is byte for byte the ESP32 boards' (esp32/src/lora.cpp's sendWithId)
  {
    mesh::Frame f;
    f.kind = mesh::SAY; f.hops = 2; f.from = 0xA1B2C3D4; f.species = 0x0102; f.id = 0x0304; f.to = 0; f.name = "QUILL"; f.text = "WELL MET";
    uint8_t b[mesh::FRAME_MAX];
    int n = mesh::pack(f, b);
    const uint8_t want[] = { 'D', 'A', 3, 2, 0xA1, 0xB2, 0xC3, 0xD4, 1, 2, 3, 4, 0, 0, 0, 0, 'Q', 'U', 'I', 'L', 'L', ' ', ' ', ' ', ' ', ' ' };
    CHECK("mesh: the head as the ESP32 packs it", n == 26 + 8 && memcmp(b, want, 26) == 0 && memcmp(b + 26, "WELL MET", 8) == 0);
    mesh::Frame g;
    CHECK("mesh: round trip", mesh::parse(b, n, g) && g.kind == mesh::SAY && g.from == 0xA1B2C3D4 && g.species == 0x0102 &&
          g.id == 0x0304 && g.name == "QUILL" && g.text == "WELL MET" && g.hops == 2);
    f.name = "ABCDEFGHIJKLMN"; f.text = std::string(120, 'x');
    n = mesh::pack(f, b);
    CHECK("mesh: ten letters of name, eighty of text", n == mesh::FRAME_MAX && mesh::parse(b, n, g) && g.name == "ABCDEFGHIJ" && g.text.size() == 80);
    b[1] = 'M';
    CHECK("mesh: not DA, not read", !mesh::parse(b, n, g));
    CHECK("mesh: a short frame is not read", !mesh::parse(want, 20, g));
    CHECK("mesh: never above 10 dBm", mesh::clampPower(22) == 10 && mesh::clampPower(-20) == -9 && mesh::clampPower(0) == 0);
    CHECK("mesh: 915 only (868 never)", mesh::MHZ == 915.0);
  }

  {  // C-628: the board's own network as nmcli says it, and a program run without a shell
    std::vector<std::string> f = wifi::terse("no:Guest\\: upstairs:55:WPA2");
    CHECK("wifi: a colon inside a field stays in it", f.size() == 4 && f[1] == "Guest: upstairs" && f[2] == "55");
    f = wifi::terse("yes:back\\\\slash::");
    CHECK("wifi: a backslash too, and empty fields are kept", f.size() == 4 && f[1] == "back\\slash" && f[2].empty() && f[3].empty());
    std::vector<wifi::Net> n = wifi::parseList("no:Far:20:WPA2\nno:Near:60:WPA2\nyes:Near:82:WPA2 WPA3\nno::90:WPA2\nno:Cafe:38:\nno:Far:35:WPA1\n");
    CHECK("wifi: one of each name, the hidden one left out", n.size() == 3);
    CHECK("wifi: the joined one first, at its strongest", n.size() == 3 && n[0].ssid == "Near" && n[0].joined && n[0].signal == 82 && n[0].security == "WPA2 WPA3");
    CHECK("wifi: the rest by how loud they are", n.size() == 3 && n[1].ssid == "Cafe" && n[1].open() && n[2].ssid == "Far" && n[2].signal == 35 && !n[2].open());
    CHECK("wifi: nothing heard is an empty list", wifi::parseList("").empty());
    sys::Ran r = sys::run({ "/bin/echo", "a b", "$HOME;c" }, 5);
    CHECK("sys: each argument as it is, no shell", r.code == 0 && r.out == "a b $HOME;c\n" && !r.timedOut);
    r = sys::run({ "/bin/sh", "-c", "echo out; echo err >&2; exit 3" }, 5);
    CHECK("sys: its exit status, and its errors with what it printed", r.code == 3 && r.out.find("out") != std::string::npos && r.out.find("err") != std::string::npos);
    r = sys::run({ "no-such-program-here" }, 5);
    CHECK("sys: no such program is 127, and nothing ran", r.code == 127 && r.out.empty() && !sys::has("no-such-program-here") && sys::has("sh"));
    r = sys::run({ "/bin/sleep", "20" }, 1);
    CHECK("sys: stopped at its time limit", r.timedOut && r.code == -1);
    CHECK("sys: the first line with anything on it", sys::firstLine("\n  \n  Error: no  \nmore\n") == "Error: no" && sys::firstLine("").empty());
    CHECK("wifi: a refusal for want of a passphrase is read as one", wifi::wantsPassphrase("Connection activation failed: (7) Secrets were required, but not provided.") &&
                                                                    wifi::wantsPassphrase("Warning: password for '802-11-wireless-security.psk' not given") &&
                                                                    wifi::wantsPassphrase("802-11-wireless-security.key-mgmt: property is missing."));
    CHECK("wifi: and any other refusal is not", !wifi::wantsPassphrase("No network with SSID 'Far' found.") && !wifi::wantsPassphrase("It did not answer in time.") && !wifi::wantsPassphrase(""));
  }

  {  // C-671: LETTERS' keys -- everything a passphrase may hold can be typed, a point lands on the key drawn there
    namespace lg = lettergrid;
    bool have[128] = {};
    int keys = 0;
    for (int l = 0; l < lg::LAYERS; l++)
      for (int r = 0; r < 2; r++)
        for (int c = 0; c < lg::COLS; c++)
          if (char ch = lg::charAt(l, r, c)) { CHECK("letters: no character twice", !have[(int)ch]); have[(int)ch] = true; keys++; }
    bool all = true;
    for (int ch = 0x21; ch <= 0x7e; ch++) all = all && have[ch];
    CHECK("letters: every printable character has a key (94), and SPACE has its own", all && keys == 94 && lg::sent(lg::Cmd::Space).ch == ' ');
    KeyEvent e = lg::typed('q');
    CHECK("letters: a small letter is its key and itself", e.key == Key::Q && e.ch == 'q' && e.down);
    e = lg::typed('Q');
    CHECK("letters: a capital is the same key, typed large", e.key == Key::Q && e.ch == 'Q');
    e = lg::typed('7');
    CHECK("letters: a digit is its own key", e.key == Key::N7 && e.ch == '7');
    e = lg::typed('/');
    CHECK("letters: a mark is Key::Mark with the mark in it", e.key == Key::Mark && e.ch == '/');
    CHECK("letters: DEL, NEXT and ENTER are the keys the pages listen for", lg::sent(lg::Cmd::Del).key == Key::Backspace && lg::sent(lg::Cmd::Next).key == Key::Tab &&
                                                                         lg::sent(lg::Cmd::Enter).key == Key::Enter && !lg::sent(lg::Cmd::Enter).ch);
    lg::Geo g = lg::geo(320, 240);
    CHECK("letters: on 320x240 the panel takes the 70 rows over the first canvas's", g.h == 70 && g.y0 == 170 && g.rh == 22 && g.cw == 24);
    CHECK("letters: on 480x320 its keys are a finger's size", lg::geo(480, 320).rh == 36 && lg::geo(480, 320).cw == 36 && lg::geo(480, 320).h == 112);
    CHECK("letters: no panel where the canvas has no room (the boards with keyboards)", !lg::geo(320, 170).any() && !lg::geo(320, 180).any());
    int r = -1, c = -1;
    CHECK("letters: a point lands on its key", lg::hit(g, g.x0 + 5 * g.cw + 3, g.y0 + 2 + g.rh + 4, r, c) && r == 1 && c == 5 && lg::charAt(0, r, c) == 's');
    CHECK("letters: above the panel is no key", !lg::hit(g, 100, g.y0 - 1, r, c) && !lg::hit(g, g.x0 - 1, g.y0 + 10, r, c));
    CHECK("letters: the last row's wide keys by any of their columns", lg::wideAt(0).cmd == lg::Cmd::Shift && lg::wideAt(3).cmd == lg::Cmd::Marks && lg::wideAt(6).cmd == lg::Cmd::Space &&
                                                                    lg::wideAt(8).cmd == lg::Cmd::Del && lg::wideAt(10).cmd == lg::Cmd::Next && lg::wideAt(12).cmd == lg::Cmd::Enter);
    r = 0; c = 12;
    lg::move(Dir::Right, r, c);
    CHECK("letters: across wraps", r == 0 && c == 0);
    lg::move(Dir::Up, r, c);
    CHECK("letters: up from the first row is the last", r == 2 && c == 0);
    lg::move(Dir::Left, r, c);
    CHECK("letters: the last row moves a whole key at a time", c == 11 && lg::wideAt(c).cmd == lg::Cmd::Enter);
    CHECK("letters: the layer keys lead where they say", lg::layerAfter(lg::Cmd::Shift, 0) == 1 && lg::layerAfter(lg::Cmd::Shift, 1) == 0 && lg::layerAfter(lg::Cmd::Shift, 3) == 0 &&
                                                       lg::layerAfter(lg::Cmd::Marks, 0) == 2 && lg::layerAfter(lg::Cmd::Marks, 2) == 3 && lg::layerAfter(lg::Cmd::Marks, 3) == 2 &&
                                                       std::string(lg::label(lg::Cmd::Marks, 2)) == "#+=" && std::string(lg::label(lg::Cmd::Shift, 0)) == "ABC");
  }

  {
    Hat h;
    KeyEvent e;
    CHECK("hat: nothing pressed is no key", !h.next(e));
    h.axis(false, -1); h.axis(false, -1);
    CHECK("hat: left goes down once", h.next(e) && e.key == Key::Left && e.down && !h.next(e));
    h.axis(false, 1);
    CHECK("hat: across to the right lets go of left first", h.next(e) && e.key == Key::Left && !e.down && h.next(e) && e.key == Key::Right && e.down && !h.next(e));
    h.axis(true, 1);
    CHECK("hat: both axes at once", h.next(e) && e.key == Key::Down && e.down);
    h.letGo();
    CHECK("hat: the controller gone, both let go", h.next(e) && e.key == Key::Right && !e.down && h.next(e) && e.key == Key::Down && !e.down && !h.next(e));
  }
  CHECK("say: DAEMONS is said DAY-mons", sayable("DAEMONS, a daemon's Daemon; eudaemon!") == "Daymons, a daymon's Daymon; eudaymon!");
  CHECK("say: daemonic and the rest are left alone", sayable("daemonic caf\xc3\xa9 demo") == "daemonic caf\xc3\xa9 demo" && sayable(sayable("daemons")) == "daymons" && sayable("").empty());

  {
    auto at = [](uint32_t count, int minutes) {               // a save's section 0 in its second slot, an older one in its first
      std::vector<uint8_t> b(0x20000, 0xFF);
      for (int slot = 0; slot < 2; slot++) {
        uint8_t *s = b.data() + slot * 14 * 0x1000;
        const uint32_t n = count - 1 + slot;
        const int m = slot ? minutes : 1;
        s[0x0E] = uint8_t(m / 60); s[0x0F] = 0; s[0x10] = uint8_t(m % 60); s[0x11] = 0;
        s[0xFF4] = s[0xFF5] = 0;
        s[0xFF8] = 0x25; s[0xFF9] = 0x20; s[0xFFA] = 0x01; s[0xFFB] = 0x08;
        for (int i = 0; i < 4; i++) s[0xFFC + i] = uint8_t(n >> (8 * i));
      }
      return savePoint(b);
    };
    auto named = [&](uint8_t letter, uint8_t id) { Bytes b(0x20000, 0); for (int slot = 0; slot < 2; slot++) { uint8_t *p = b.data() + slot * 0xE000;
      p[0] = letter; p[1] = 0xFF; p[2] = uint8_t(slot + letter); p[0x0A] = id; p[0xFF8] = 0x25; p[0xFF9] = 0x20; p[0xFFA] = 0x01; p[0xFFB] = 0x08; p[0xFFC] = uint8_t(slot + 1); } return b; };
    CHECK("whose: one adventure is its trainer's name and ID", alike(named(0xBB, 7), named(0xBB, 7)) && !alike(named(0xBB, 7), named(0xBC, 7)) && !alike(named(0xBB, 7), named(0xBB, 8)));
    CHECK("whose: nothing is like nothing", !alike({}, {}) && whose({}).empty());
    CHECK("save point: the newer slot's count and play time", at(25, 66).ok && at(25, 66).count == 25 && at(25, 66).seconds == 66 * 60);
    CHECK("save point: behind by count, or by play at the same count", behind(at(23, 48), at(25, 66)) && behind(at(25, 64), at(25, 66)));
    CHECK("save point: a save gone on is not behind, nor is nothing", !behind(at(26, 70), at(25, 66)) && !behind(savePoint({}), at(25, 66)));
  }

  {   // C-837: a save for each game, once the one save has its place
    const auto home = std::filesystem::temp_directory_path() / ("zero-places-" + std::to_string(getpid()));
    setenv("DAEMONS_HOME", home.c_str(), 1);
    const Bytes one = { 1, 2, 3 }, old = { 9 }, more = { 4, 5 };
    writeFileAtomic(inData("daemons.sav"), one);
    writeTextAtomic(inData("mirror.json"), "{\"sha1\":\"x\"}\n");
    writeFileAtomic(dataSub("saves") + "/context.sav", old);        // C-395's own, from its morning
    CHECK("places: one save for every game until it is said", savePathOf("context") == inData("daemons.sav") && savePathOf("content") == inData("daemons.sav"));
    writeFileAtomic(dataSub("slots") + "/content.sav", old);        // a try stopped before its answer was written
    CHECK("places: a testing game is never followed", !settlePlace("context", "context-testing") && !placed().ok());
    CHECK("places: placed", settlePlace("context", "context") && placed().placed == "context" && placed().follow == "context");
    Bytes b;
    CHECK("places: copied to its own, whole", readFile(savePathOf("context"), b) && b == one && savePathOf("context") != inData("daemons.sav"));
    CHECK("places: a stopped try leaves nothing in another's place", !exists(savePathOf("content")));
    CHECK("places: the one save and C-395's are left as they were", readFile(inData("daemons.sav"), b) && b == one && readFile(dataSub("saves") + "/context.sav", b) && b == old);
    std::string t;
    CHECK("places: what it agreed goes with it", readText(agreedPathOf("context"), t) && t.find("x") != std::string::npos && !exists(agreedPathOf("content")));
    writeFileAtomic(savePathOf("context"), more);
    CHECK("places: following another game changes no save", settlePlace("context", "content") && placed().follow == "content" && readFile(savePathOf("context"), b) && b == more);
    CHECK("places: four paths", savePathOf("content") != savePathOf("content-testing") && savePathOf("context") != savePathOf("context-testing"));
    std::filesystem::remove_all(home);
  }

  printf(failed ? "%d FAILED\n" : "all passed\n", failed);
  return failed ? 1 : 0;
}
