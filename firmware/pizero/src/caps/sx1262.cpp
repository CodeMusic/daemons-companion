// C-514: the SX1262, listening only -- see sx1262.h. Each command waits for BUSY to fall first (the chip is busy for
// a moment after every command, and a command sent while busy is lost).
#include "caps/sx1262.h"

#include <chrono>
#include <cstring>
#include <thread>

#include "paths.h"

namespace sx1262 {
namespace {
const char *GPIO_CHIP = "/dev/gpiochip0";
void sleepMs(int ms) { std::this_thread::sleep_for(std::chrono::milliseconds(ms)); }
}  // namespace

bool aioPowerAllowed() {
  std::string t;
  if (!readText(inConfig("aio.conf"), t)) return false;
  return t.find("power = on") != std::string::npos;
}

bool Chip::waitIdle(int ms) {
  if (busy.fd < 0) { sleepMs(2); return true; }   // no BUSY line held: a pause long enough for every command here
  for (int i = 0; i < ms * 10; i++) {
    int v = busy.get(w.busy);
    if (v == 0) return true;
    if (v < 0) { why = "BUSY not read (" + bus::lastError() + ")"; return false; }
    std::this_thread::sleep_for(std::chrono::microseconds(100));
  }
  why = "it stayed busy";
  return false;
}

bool Chip::cmd(const uint8_t *tx, size_t n, uint8_t *rx) {
  if (!waitIdle()) return false;
  uint8_t dummy[FRAME_MAX + 8];
  if (n > sizeof dummy) return false;
  if (!spi.transfer(tx, rx ? rx : dummy, n)) { why = "SPI: " + bus::lastError(); return false; }
  return true;
}

bool Chip::readReg(uint16_t addr, uint8_t *out, size_t n) {
  uint8_t tx[40] = { 0x1D, (uint8_t)(addr >> 8), (uint8_t)addr, 0x00 }, rx[40] = {};
  if (n + 4 > sizeof tx) return false;
  if (!cmd(tx, n + 4, rx)) return false;
  memcpy(out, rx + 4, n);
  return true;
}

bool Chip::writeReg(uint16_t addr, const uint8_t *data, size_t n) {
  uint8_t tx[40] = { 0x0D, (uint8_t)(addr >> 8), (uint8_t)addr };
  if (n + 3 > sizeof tx) return false;
  memcpy(tx + 3, data, n);
  return cmd(tx, n + 3);
}

bool Chip::find(const Wiring &wiring, std::string &name, bool powerOn) {
  close();
  w = wiring;
  why.clear();
  // The module's power, only when asked (the AIO v2 starts with it off; on a v1 there is no such line to drive)
  if (powerOn && w.power >= 0) {
    if (!outs.request(GPIO_CHIP, { (unsigned)w.power }, { 1 }, "daemons-lora-power")) { why = "its power line: " + bus::lastError(); return false; }
    sleepMs(50);
  }
  if (!spi.open(w.spi, 0, 1000000)) { why = bus::lastError(); return false; }
  if (!busy.requestInputs(GPIO_CHIP, { w.busy }, "daemons-lora-busy")) busy.close();   // without it, paced by time
  uint8_t v[16] = {};
  // asleep, its first command only wakes it: asked twice
  for (int i = 0; i < 2 && (v[0] != 'S'); i++) { memset(v, 0, sizeof v); if (!readReg(0x0320, v, sizeof v - 1)) return false; if (v[0] != 'S') sleepMs(5); }
  name.assign((const char *)v, strnlen((const char *)v, sizeof v - 1));
  if (name.rfind("SX126", 0) != 0) { why = "it did not name itself an SX126x"; return false; }
  return true;
}

bool Chip::listen(double mhz) {
  uint8_t image[2];
  if (!imageBand(mhz, image)) { why = "not one of THE MESH's bands"; return false; }
  // Its RESET, held high (running) from here: the chip has named itself, so this line is its
  std::vector<unsigned> lines{ w.reset };
  std::vector<int> values{ 1 };
  if (w.power >= 0 && outs.fd >= 0) { lines.insert(lines.begin(), (unsigned)w.power); values.insert(values.begin(), 1); }
  const bool powered = w.power >= 0 && outs.fd >= 0;
  if (!outs.request(GPIO_CHIP, lines, values, "daemons-lora")) { why = "RESET: " + bus::lastError(); return false; }
  if (powered) sleepMs(50);   // the power line was let go for an instant as the lines were taken again
  outs.set(w.reset, 0); sleepMs(2); outs.set(w.reset, 1); sleepMs(10);

  const uint32_t f = freqWord(mhz);
  uint8_t sync[2];
  syncBytes(0x12, sync);
  // TCXO: its voltage code (1.8 V 0x02, 3.0 V 0x06...) and 5 ms for it to settle, in 15.625 us steps
  const uint8_t volts = w.tcxoVolts >= 3.3 ? 0x07 : w.tcxoVolts >= 3.0 ? 0x06 : w.tcxoVolts >= 2.7 ? 0x05 : w.tcxoVolts >= 2.4 ? 0x04
                        : w.tcxoVolts >= 2.2 ? 0x03 : w.tcxoVolts >= 1.8 ? 0x02 : w.tcxoVolts >= 1.7 ? 0x01 : 0x00;
  const uint8_t steps[] = { 0x00, 0x01, 0x40 };   // 320 steps = 5 ms
  struct C { std::vector<uint8_t> b; };
  std::vector<C> seq = {
    { { 0x80, 0x00 } },                                                       // SetStandby, STDBY_RC
    { { 0x96, 0x01 } },                                                       // SetRegulatorMode: the DC-DC
  };
  if (w.tcxoVolts > 0) seq.push_back({ { 0x97, volts, steps[0], steps[1], steps[2] } });   // SetDIO3AsTcxoCtrl
  for (auto &c : std::vector<C>{
         { { 0x89, 0x7F } },                                                  // Calibrate: everything
         { { 0x9D, 0x01 } },                                                  // SetDIO2AsRfSwitchCtrl
         { { 0x8A, 0x01 } },                                                  // SetPacketType: LoRa
         { { 0x98, image[0], image[1] } },                                    // CalibrateImage for the band
         { { 0x86, (uint8_t)(f >> 24), (uint8_t)(f >> 16), (uint8_t)(f >> 8), (uint8_t)f } },   // SetRfFrequency
         { { 0x8B, (uint8_t)SF, BW_125, CR_4_5, 0x00 } },                     // SetModulationParams (no LDRO at SF9/125)
         { { 0x8C, 0x00, (uint8_t)PREAMBLE, 0x00, 0xFF, 0x01, 0x00 } },       // SetPacketParams: explicit header, CRC, IQ as is
         { { 0x8F, 0x00, 0x00 } },                                            // SetBufferBaseAddress
         { { 0x08, 0x02, 0x43, 0x02, 0x42, 0x00, 0x00, 0x00, 0x00 } },        // SetDioIrqParams: TX done, RX done, CRC error, timeout
       })
    seq.push_back(c);
  for (auto &c : seq)
    if (!cmd(c.b.data(), c.b.size())) return false;
  if (!writeReg(0x0740, sync, 2)) return false;                              // the LoRa sync word
  const uint8_t clear[] = { 0x02, 0xFF, 0xFF }, rx[] = { 0x82, 0xFF, 0xFF, 0xFF };   // ClearIrq; SetRx, continuous
  return cmd(clear, sizeof clear) && cmd(rx, sizeof rx);
}

bool Chip::heard(Heard &h) {
  uint8_t tx[4] = { 0x12, 0, 0, 0 }, rx[4] = {};
  if (!cmd(tx, 4, rx)) return false;
  const uint16_t irq = (uint16_t)(rx[2] << 8 | rx[3]);
  if (!(irq & 0x0002)) return false;                                         // nothing arrived
  h = Heard{};
  h.crcOk = !(irq & 0x0040);
  uint8_t bs[4] = { 0x13, 0, 0, 0 }, br[4] = {};                             // GetRxBufferStatus: length, start
  uint8_t ps[5] = { 0x14, 0, 0, 0, 0 }, pr[5] = {};                          // GetPacketStatus: RSSI, SNR
  if (cmd(bs, 4, br) && cmd(ps, 5, pr)) {
    h.rssi = -(int)pr[2] / 2;
    h.snr = (int8_t)pr[3] / 4;
    // Only the mark and the kind are read out of the buffer first; a DAEMONS frame is then read whole, nothing else is
    const int len = br[2];
    uint8_t rd[3 + 3] = { 0x1E, br[3], 0x00 }, got[6] = {};
    if (h.crcOk && len >= 26 && cmd(rd, sizeof rd, got)) {
      uint8_t head[26] = {};
      head[0] = got[3]; head[1] = got[4]; head[2] = got[5];
      h.kind = daemonsKind(head, 26);
      if (h.kind) {
        const int n = len < FRAME_MAX ? len : FRAME_MAX;
        uint8_t tx[FRAME_MAX + 3] = { 0x1E, br[3], 0x00 }, rx[FRAME_MAX + 3] = {};
        if (cmd(tx, n + 3, rx)) { memcpy(h.frame, rx + 3, n); h.len = n; }
      }
    }
  }
  const uint8_t clear[] = { 0x02, 0xFF, 0xFF };
  cmd(clear, sizeof clear);
  return true;
}

bool Chip::send(const uint8_t *frame, int n, int dbm, int timeoutMs) {
  why.clear();
  if (n < 1 || n > FRAME_MAX) { why = "no frame to send"; return false; }
  if (dbm < -9) dbm = -9;
  if (dbm > 22) dbm = 22;
  uint8_t wb[FRAME_MAX + 2] = { 0x0E, 0x00 };                                // WriteBuffer, from 0
  memcpy(wb + 2, frame, n);
  const uint8_t standby[] = { 0x80, 0x00 },
                pa[] = { 0x95, 0x04, 0x07, 0x00, 0x01 },                     // SetPaConfig: the SX1262's high-power PA
                txp[] = { 0x8E, (uint8_t)(int8_t)dbm, 0x04 },                // SetTxParams: the power, a 200 us ramp
                pkt[] = { 0x8C, 0x00, (uint8_t)PREAMBLE, 0x00, (uint8_t)n, 0x01, 0x00 },   // this frame's length
                clear[] = { 0x02, 0xFF, 0xFF },
                tx[] = { 0x83, 0x00, 0xFA, 0x00 };                           // SetTx, its own timeout a second (64000 x 15.625 us)
  bool ok = cmd(standby, sizeof standby) && cmd(pa, sizeof pa) && cmd(txp, sizeof txp) && cmd(pkt, sizeof pkt) &&
            cmd(wb, (size_t)n + 2) && cmd(clear, sizeof clear) && cmd(tx, sizeof tx);
  bool done = false;
  for (int i = 0; ok && i < timeoutMs / 2; i++) {
    std::this_thread::sleep_for(std::chrono::milliseconds(2));
    uint8_t q[4] = { 0x12, 0, 0, 0 }, r[4] = {};
    if (!cmd(q, 4, r)) { ok = false; break; }
    const uint16_t irq = (uint16_t)(r[2] << 8 | r[3]);
    if (irq & 0x0001) { done = true; break; }                                // TX done
    if (irq & 0x0200) { why = "the chip timed out sending"; break; }
  }
  if (ok && !done && why.empty()) why = "it was not sent in time";
  // listening again, at the length any frame may have
  const uint8_t back[] = { 0x8C, 0x00, (uint8_t)PREAMBLE, 0x00, 0xFF, 0x01, 0x00 }, rx[] = { 0x82, 0xFF, 0xFF, 0xFF };
  cmd(standby, sizeof standby);
  cmd(back, sizeof back);
  cmd(clear, sizeof clear);
  cmd(rx, sizeof rx);
  return ok && done;
}

void Chip::close() {
  if (spi.fd >= 0) { const uint8_t sleep[] = { 0x84, 0x00 }; cmd(sleep, sizeof sleep); }   // SetSleep: quiet, cold start
  spi.close();
  busy.close();
  outs.close();   // its lines let go: RESET floats (the module's pull-up keeps it running), the power line falls
}

}  // namespace sx1262
