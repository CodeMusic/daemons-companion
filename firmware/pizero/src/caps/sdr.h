#pragma once
// C-514: LISTEN -- how loud a band is, by an RTL-SDR (the uConsole AIO's RTL2832U), RECEIVE ONLY: one sweep of
// rtl_power (rtl-sdr's own tool), read as numbers. Nothing is demodulated, decoded, recorded or replayed; what is on
// the air stays unread (docs/CAPS.md). Without rtl_power installed, it says so.
#include <string>

namespace sdr {

struct Loudness { bool ok = false; double peakDb = 0, meanDb = 0; int bins = 0; std::string why; };

// rtl_power's CSV (date, time, Hz low, Hz high, Hz step, samples, then one dB value a bin), read as one band
Loudness parseSweep(const std::string &csv);

// One sweep from loMhz to hiMhz, about a second, by rtl_power on the first RTL-SDR. The numbers are fixed here; nothing
// a page or a person typed reaches the command line.
Loudness sweep(int loMhz, int hiMhz);

}  // namespace sdr
