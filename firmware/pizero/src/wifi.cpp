// C-628: this board's own network (wifi.h).
#include "wifi.h"

#include <algorithm>
#include <cctype>
#include <cstdlib>

#include "sys.h"

namespace wifi {
namespace {
std::vector<std::string> lines(const std::string &out) {
  std::vector<std::string> l;
  for (size_t at = 0; at < out.size();) {
    size_t end = out.find('\n', at);
    if (end == std::string::npos) end = out.size();
    if (end > at) l.push_back(out.substr(at, end - at));
    at = end + 1;
  }
  return l;
}
// NetworkManager lets a person at the board's own screen change the network; a program started at boot is not one,
// so where it refuses, sudo is tried -- only where sudo asks no password (as a Raspberry Pi's first user has it)
bool refused(std::string out) {
  for (auto &c : out) c = (char)tolower((unsigned char)c);
  return out.find("not authorized") != std::string::npos || out.find("insufficient privileges") != std::string::npos ||
         out.find("permission") != std::string::npos;
}
void device(Seen &s) {
  if (!sys::has("nmcli")) { s.why = "This card has no NetworkManager: its network is set from its console."; return; }   // DRAFT
  s.tool = true;
  sys::Ran d = sys::run({ "nmcli", "-t", "-f", "DEVICE,TYPE,STATE,CONNECTION", "device", "status" }, 10);
  if (d.code != 0) { s.why = d.out.empty() ? "NetworkManager did not answer." : sys::firstLine(d.out); return; }          // DRAFT
  std::string state;
  for (auto &l : lines(d.out)) {
    std::vector<std::string> f = terse(l);
    if (f.size() < 3 || f[1] != "wifi") continue;
    s.device = f[0];
    state = f[2];
    if (f.size() > 3 && state.rfind("connected", 0) == 0) s.joined = f[3];   // the connection's name: the network's, as a rule
    break;
  }
  if (s.device.empty()) { s.why = "This board has no Wi-Fi that NetworkManager knows."; return; }   // DRAFT
  s.radio = true;
  if (state == "unavailable") s.why = "Its Wi-Fi is switched off.";                                 // DRAFT
  if (state == "unmanaged") s.why = "NetworkManager does not look after its Wi-Fi.";                // DRAFT
  sys::Ran a = sys::run({ "nmcli", "-t", "-f", "IP4.ADDRESS", "device", "show", s.device }, 10);
  for (auto &l : lines(a.out)) {
    std::vector<std::string> f = terse(l);
    if (f.size() >= 2 && f[0].rfind("IP4.ADDRESS", 0) == 0) { s.address = f[1].substr(0, f[1].find('/')); break; }
  }
}
}  // namespace

std::vector<std::string> terse(const std::string &line) {
  std::vector<std::string> f(1);
  for (size_t i = 0; i < line.size(); i++) {
    const char c = line[i];
    if (c == '\\' && i + 1 < line.size()) f.back() += line[++i];
    else if (c == ':') f.emplace_back();
    else f.back() += c;
  }
  return f;
}

std::vector<Net> parseList(const std::string &out) {
  std::vector<Net> nets;
  for (auto &l : lines(out)) {
    std::vector<std::string> f = terse(l);
    if (f.size() < 4 || f[1].empty()) continue;   // a hidden network has no name to choose it by
    Net n;
    n.joined = f[0] == "yes";
    n.ssid = f[1];
    n.signal = std::max(0, std::min(100, atoi(f[2].c_str())));
    n.security = f[3];
    auto same = std::find_if(nets.begin(), nets.end(), [&](const Net &e) { return e.ssid == n.ssid; });
    if (same == nets.end()) { nets.push_back(n); continue; }
    if (n.signal > same->signal) { same->signal = n.signal; same->security = n.security; }
    same->joined = same->joined || n.joined;
  }
  std::stable_sort(nets.begin(), nets.end(), [](const Net &a, const Net &b) {
    if (a.joined != b.joined) return a.joined;
    return a.signal > b.signal;
  });
  return nets;
}

Seen now() {
  Seen s;
  device(s);
  return s;
}

Seen look(bool rescan) {
  Seen s;
  device(s);
  if (!s.radio) return s;
  sys::Ran l = sys::run({ "nmcli", "-t", "-f", "ACTIVE,SSID,SIGNAL,SECURITY", "device", "wifi", "list", "ifname", s.device,
                          "--rescan", rescan ? "yes" : "auto" }, 30);
  if (l.code != 0) { if (s.why.empty()) s.why = l.timedOut ? "It did not answer in time." : sys::firstLine(l.out); return s; }   // DRAFT
  s.nets = parseList(l.out);
  for (auto &n : s.nets) if (n.joined) s.joined = n.ssid;
  return s;
}

std::string join(const std::string &ssid, const std::string &passphrase) {
  std::vector<std::string> a = { "nmcli", "-w", "30", "device", "wifi", "connect", ssid };
  if (!passphrase.empty()) { a.push_back("password"); a.push_back(passphrase); }
  sys::Ran r = sys::run(a, 45);
  if (r.code != 0 && !r.timedOut && refused(r.out) && sys::run({ "sudo", "-n", "true" }, 5).code == 0) {
    a.insert(a.begin(), { "sudo", "-n" });
    r = sys::run(a, 45);
  }
  if (r.code == 0) return "";
  if (r.timedOut) return "It did not answer in time.";   // DRAFT
  std::string why = sys::firstLine(r.out);
  if (why.rfind("Error: ", 0) == 0) why = why.substr(7);
  return why.empty() ? "It was not joined." : why;       // DRAFT
}

bool wantsPassphrase(const std::string &why) {
  std::string low;
  for (char c : why) low += (char)tolower((unsigned char)c);
  for (const char *mark : { "secrets were required", "password", "802-11-wireless-security" })
    if (low.find(mark) != std::string::npos) return true;
  return false;
}
}  // namespace wifi
