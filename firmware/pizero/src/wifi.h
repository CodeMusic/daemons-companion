#pragma once
// C-628: this board's own network, asked of NetworkManager (nmcli) as its console would -- which networks it hears,
// which it has joined, and joining one by a passphrase typed on the keys. So a board that starts in DAEMONS needs no
// console to get onto a network. Where the card has no NetworkManager it says so and does nothing. Each call runs
// nmcli and waits for it (seconds): a page calls them on a thread of its own. Every word a player reads is DRAFT.
#include <string>
#include <vector>

namespace wifi {
struct Net {
  std::string ssid, security;   // security: "WPA2", "WPA1 WPA2"...; nothing for an open one
  int signal = 0;               // 0 to 100
  bool joined = false;
  bool open() const { return security.empty() || security == "--"; }
};
struct Seen {
  bool tool = false;    // the card has nmcli
  bool radio = false;   // and a Wi-Fi device
  std::string device, joined, address, why;   // why: what stands in the way, in words ("" when nothing does)
  std::vector<Net> nets;
};

// nmcli's terse lines (-t): ':' between the fields, '\:' and '\\' inside one
std::vector<std::string> terse(const std::string &line);
// ACTIVE,SSID,SIGNAL,SECURITY lines: one of each name (its strongest), the hidden ones left out, the joined one first
// and the rest by how loud they are
std::vector<Net> parseList(const std::string &out);

Seen now();               // the device, what it has joined and its address: quick, no list
Seen look(bool rescan);   // and the networks it hears (rescan: listen afresh first, a few seconds)
// "" when joined, else why in NetworkManager's own words. An empty passphrase joins an open network, or one this card
// already keeps the passphrase of.
std::string join(const std::string &ssid, const std::string &passphrase);
// join()'s refusal read: true when NetworkManager wanted a passphrase it was not given, or was given a wrong one (its
// own words for both are "Secrets were required, but not provided"), so the page can say that plainly
bool wantsPassphrase(const std::string &why);
}
