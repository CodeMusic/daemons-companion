#pragma once
// C-649: ROOMS -- the board's other programs, each opened full screen by the compositor DAEMONS runs under (the
// uConsole's GRIMOIRE, labwc; docs/OS.md 3). The list is the user's: ~/.config/daemons/rooms.conf, one a line,
// "NAME = command" (tools/boards/uconsole.sh writes the first four). A room is started on its own and left running;
// the compositor's way back (SUPER + ESC) brings THE THRESHOLD in front again.
#include <string>
#include <vector>

namespace rooms {

// C-707: on a board with no compositor (the Cardputer Zero) the rooms are its launcher's own programs, read from
// APPLaunch's entries (/usr/share/APPLaunch/applications/*.desktop, Terminal=false, ours left out): each is handed the
// screen and the keys and waited for, and THE THRESHOLD comes back when it closes (pages/rooms.cpp runs it).
struct Room { std::string name, command; bool waits = false; std::string dir; };

std::vector<Room> list();                        // read each time: the user may change the file
bool here();                                     // a compositor and a room, or a launcher's programs to wait for
bool open(const Room &r, std::string &why);      // started on its own (its own session), not waited for
int start(const Room &r, std::string &why);      // C-707: a room that waits -- started as this program's child: its pid, or -1

// a launcher's entry: its Name and Exec, when it is a program of the screen's own (not ours, not a terminal's)
bool parseDesktop(const std::string &text, const std::string &file, Room &out);

// "NAME = command" lines; blank lines and # comments skipped (for the check)
std::vector<Room> parse(const std::string &text);

}  // namespace rooms
