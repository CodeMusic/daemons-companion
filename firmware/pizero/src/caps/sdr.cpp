// C-514: LISTEN, receive only -- see sdr.h.
#include "caps/sdr.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <sstream>

namespace sdr {

Loudness parseSweep(const std::string &csv) {
  Loudness l;
  double sum = 0, peak = -1e9;
  std::istringstream lines(csv);
  std::string line;
  while (std::getline(lines, line)) {
    std::istringstream cells(line);
    std::string cell;
    int col = 0;
    while (std::getline(cells, cell, ',')) {
      if (col++ < 6) continue;   // date, time, Hz low, Hz high, Hz step, samples
      char *end = nullptr;
      double db = strtod(cell.c_str(), &end);
      if (end == cell.c_str() || !std::isfinite(db)) continue;
      sum += db;
      peak = std::max(peak, db);
      l.bins++;
    }
  }
  if (!l.bins) { l.why = "no sweep read"; return l; }
  l.ok = true;
  l.peakDb = peak;
  l.meanDb = sum / l.bins;
  return l;
}

Loudness sweep(int loMhz, int hiMhz) {
  Loudness l;
#ifdef __linux__
  if (loMhz < 24 || hiMhz > 1700 || loMhz >= hiMhz) { l.why = "out of the RTL-SDR's range"; return l; }
  if (std::system("command -v rtl_power >/dev/null 2>&1") != 0) { l.why = "rtl_power is not installed (apt install rtl-sdr)"; return l; }
  char cmd[160];
  // -1: a single sweep; -i 1: a second's integration; bins of 100 kHz; to stdout. Numbers only, made here.
  snprintf(cmd, sizeof cmd, "rtl_power -f %dM:%dM:100k -i 1 -1 - 2>/dev/null", loMhz, hiMhz);
  FILE *p = popen(cmd, "r");
  if (!p) { l.why = "rtl_power did not start"; return l; }
  std::string out;
  char buf[4096];
  size_t n;
  while ((n = fread(buf, 1, sizeof buf, p)) > 0) out.append(buf, n);
  if (pclose(p) != 0 && out.empty()) { l.why = "no RTL-SDR answered (is the AIO's SDR powered?)"; return l; }
  return parseSweep(out);
#else
  (void)loMhz; (void)hiMhz;
  l.why = "no RTL-SDR on this side";
  return l;
#endif
}

}  // namespace sdr
