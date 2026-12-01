#pragma once
// C-649: ROOMS -- the board's other programs, each opened full screen by the compositor DAEMONS runs under (the
// uConsole's GRIMOIRE, labwc; docs/OS.md 3). The list is the user's: ~/.config/daemons/rooms.conf, one a line,
// "NAME = command" (tools/boards/uconsole.sh writes the first four). A room is started on its own and left running;
// the compositor's way back (SUPER + ESC) brings THE THRESHOLD in front again.
#include <string>
#include <vector>

namespace rooms {

struct Room { std::string name, command; };

std::vector<Room> list();                        // read each time: the user may change the file
bool here();                                     // a compositor to open them in, and at least one room
bool open(const Room &r, std::string &why);      // started on its own (its own session), not waited for

// "NAME = command" lines; blank lines and # comments skipped (for the check)
std::vector<Room> parse(const std::string &text);

}  // namespace rooms
