// C-566, C-707 (the user, 2026-12-01: "daemon version of CLI and most other apps/settings should be in the launcher"):
// THE LITANY -- the board's terminal as a page of its own, a door on THE THRESHOLD: a shell on a pty, drawn in the
// program's font and colours, each command an INCANTATION. It is a plain terminal (TERM=dumb): lines, the carriage's
// return, backspace and tabs; colours and cursor moves are read past, so a full-screen program (an editor) is not for
// here. ESC goes back to the front and the shell keeps running; `exit` ends it, and the next visit starts another.
// Ctrl with a letter sends that control (Ctrl C stops a command). Every word DRAFT.
#include <fcntl.h>
#include <signal.h>
#include <sys/ioctl.h>
#include <sys/wait.h>
#include <termios.h>
#include <unistd.h>
#if defined(__APPLE__)
#include <util.h>
#else
#include <pty.h>
#endif

#include <cstdlib>
#include <string>
#include <vector>

#include "app.h"
#include "apps.h"
#include "canvas.h"
#include "hal/hal.h"
#include "hub/hub.h"
#include "pages/parts.h"

namespace {
const uint16_t SOFT = 0xC639, DIM = 0x8432;
const int KEEP = 400;   // lines kept to look back on

struct Litany : Page {
  int fd = -1;
  pid_t pid = -1;
  std::vector<std::string> lines{ "" };
  int col = 0;
  int esc = 0;          // 0 none, 1 after ESC, 2 in CSI, 3 in OSC
  bool ctrl = false, dirty = true;
  std::string said;     // why the shell did not start

  static int cols() { return std::max(20, (hal::W - 12) / 6); }
  static int rows() { return std::max(4, (lay::foot(156) - 22) / 9); }

  void start() {
    struct winsize ws{};
    ws.ws_col = (unsigned short)cols();
    ws.ws_row = (unsigned short)rows();
    pid = forkpty(&fd, nullptr, nullptr, &ws);
    if (pid < 0) { said = "NO TERMINAL COULD BE OPENED HERE"; fd = -1; return; }   // DRAFT
    if (pid == 0) {
      setenv("TERM", "dumb", 1);
      setenv("PS1", "\\W INCANT> ", 1);   // DRAFT: C-566's INCANTATION
      if (const char *h = getenv("HOME")) if (chdir(h) != 0) {}
      execl("/bin/bash", "bash", "--norc", "--noprofile", "-i", (char *)nullptr);
      execl("/bin/sh", "sh", "-i", (char *)nullptr);
      _exit(127);
    }
    fcntl(fd, F_SETFL, fcntl(fd, F_GETFL) | O_NONBLOCK);
    lines = { "THE LITANY: each line an INCANTATION. ESC: back, the shell kept. exit: end it." };   // DRAFT
    lines.emplace_back();
    col = 0;
  }
  void ended() {
    if (fd >= 0) close(fd);
    fd = -1;
    if (pid > 0) waitpid(pid, nullptr, WNOHANG);
    pid = -1;
  }
  void enter() override {
    ctrl = false;
    dirty = true;
    if (pid > 0 && waitpid(pid, nullptr, WNOHANG) == pid) { pid = -1; ended(); }
    if (fd < 0) start();
  }
  void put(char c) {
    std::string &l = lines.back();
    if ((int)l.size() <= col) l.resize(col, ' ');
    if (col < (int)l.size()) l[col] = c; else l.push_back(c);
    if (++col >= cols()) { lines.emplace_back(); col = 0; }
  }
  void feed(unsigned char c) {
    if (esc == 1) { esc = c == '[' ? 2 : c == ']' ? 3 : 0; return; }
    if (esc == 2) {
      if (c >= 0x40 && c <= 0x7e) {
        esc = 0;
        if (c == 'K' && col < (int)lines.back().size()) lines.back().resize(col);   // erase to the line's end
      }
      return;
    }
    if (esc == 3) { if (c == 7 || c == '\\') esc = 0; return; }
    if (c == 27) { esc = 1; return; }
    if (c == '\n') { lines.emplace_back(); col = 0; }
    else if (c == '\r') col = 0;
    else if (c == '\b') { if (col > 0) col--; }
    else if (c == '\t') { do put(' '); while (col % 8); }
    else if (c >= 0x80 && c < 0xC0) {}   // the rest of a letter this font has not
    else if (c >= 0xC0) put('?');
    else if (c >= 0x20) put((char)c);
    if ((int)lines.size() > KEEP) lines.erase(lines.begin(), lines.begin() + ((int)lines.size() - KEEP));
  }
  void tick() override {
    if (fd < 0) return;
    unsigned char buf[1024];
    for (;;) {
      const ssize_t n = read(fd, buf, sizeof buf);
      if (n > 0) { for (ssize_t i = 0; i < n; i++) feed(buf[i]); dirty = true; continue; }
      if (n == 0 || (n < 0 && errno != EAGAIN && errno != EINTR)) {   // the shell has ended
        ended();
        lines.emplace_back("THE LITANY IS ENDED. ESC: BACK. ENTER: ANOTHER.");   // DRAFT
        lines.emplace_back();
        col = 0;
        dirty = true;
      }
      break;
    }
  }
  void send(const std::string &s) { if (fd >= 0 && write(fd, s.data(), s.size()) < 0) {} }
  void key(const KeyEvent &e) override {
    if (e.key == Key::Ctrl) { ctrl = e.down; return; }
    if (!e.down) return;
    if (e.key == Key::Esc) { goHome(); return; }
    if (fd < 0) { if (e.key == Key::Enter) start(); dirty = true; return; }
    if (ctrl && e.ch) { const char c = (char)(e.ch & 0x1f); send(std::string(1, c)); return; }
    switch (e.key) {
      case Key::Enter: send("\r"); break;
      case Key::Backspace: send("\x7f"); break;
      case Key::Tab: send("\t"); break;
      default: if (e.ch) send(std::string(1, e.ch)); break;
    }
  }
  bool letters() override { return fd >= 0; }
  bool changed() override { if (!dirty) return false; dirty = false; return true; }
  void draw() override {
    HubView v = hub::view();
    const uint16_t day = hex(v.menu, rgb(0x5b, 0x6b, 0x8c));
    canvas.fillScreen(rgb(0x10, 0x12, 0x18));
    drawBand("THE LITANY", day);                                                       // DRAFT
    canvas.setFont(&fonts::Font0);
    canvas.setTextSize(1);
    if (!said.empty()) { canvas.setTextColor(SOFT); canvas.setCursor(6, 24); canvas.print(said.c_str()); return; }
    const int n = rows(), first = std::max(0, (int)lines.size() - n);
    for (int i = first; i < (int)lines.size(); i++) {
      const int y = 22 + (i - first) * 9;
      const std::string &l = lines[i];
      const bool prompt = l.find(" INCANT> ") != std::string::npos;
      canvas.setTextColor(i == 0 && first == 0 ? DIM : prompt ? day : SOFT);
      canvas.setCursor(6, y);
      canvas.print(l.substr(0, cols()).c_str());
    }
    if (fd >= 0) {   // the cursor, a block where the next letter lands
      const int y = 22 + ((int)lines.size() - 1 - first) * 9;
      canvas.fillRect(6 + col * 6, y, 5, 8, day);
    }
    canvas.setTextColor(DIM);
    canvas.setCursor(6, lay::foot(158));
    canvas.print(hint("ESC: BACK (IT KEEPS RUNNING)   CTRL C: STOP A COMMAND"));          // DRAFT
  }
};
}  // namespace

Page *litanyPage() { static Litany p; return &p; }
