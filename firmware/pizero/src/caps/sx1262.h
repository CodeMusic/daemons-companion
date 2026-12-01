#pragma once
// C-514 (and C-446's chip): the SX1262 on Linux, by spidev and the GPIO character device -- found by reading its own
// name back, then tuned to THE MESH's settings (C-72: 125 kHz, SF9, 4/5, sync word 0x12, a preamble of 12, its CRC) and
// LISTENING. Semtech's command numbers (DS_SX1261-2 13). A frame heard is read only as far as the DAEMONS mark and its
// kind; a DAEMONS frame ('D' 'A') is then read whole, anything else on the air is counted and dropped unread.
//
// C-446: send() puts one frame on the air. Only THE MESH on the Cardputer Zero's LoRa-1262 calls it (caps/mesh.cpp),
// and only where caps::mayTransmit says (915, the 868/915 antenna said to be on; 868 never); the uConsole's listening
// (--mesh-listen, C-514) never does.
#include <cstdint>
#include <string>
#include "caps/bus.h"

namespace sx1262 {

// Where a board has it. The pins are BCM numbers on /dev/gpiochip0.
struct Wiring {
  const char *spi;          // "/dev/spidev1.0"
  unsigned reset, busy;     // RESET (driven, only after the chip has named itself), BUSY (read)
  int power;                // a line that powers the module on (the AIO v2's GPIO16), or -1
  double tcxoVolts;         // DIO3 feeds the TCXO at this voltage (0: a crystal)
};
// HackerGadgets' AIO in the uConsole (their guide): SPI1 CE0, RESET 25, BUSY 24 (DIO1 26 is not needed: the IRQ
// register is read), DIO2 its RF switch, a TCXO on DIO3 (1.8 V as meshtasticd's default; seen on the device: not yet)
constexpr Wiring UCONSOLE_AIO{ "/dev/spidev1.0", 25, 24, 16, 1.8 };
// C-446: M5Stack's Cap LoRa-1262 on the Cardputer Zero's EXT header: the cap's SPI, RESET GPIO26 (the CC1101 cap's
// POWER_EN), BUSY GPIO22, DIO1 GPIO23 (not needed), DIO2 its RF switch, a 3.0 V TCXO; the antenna path is switched on
// through the PI4IOE5V6408 at I2C 0x43 (its P0), which caps::loraAntennaOn() does
constexpr Wiring CAP_LORA1262{ "/dev/spidev0.1", 26, 22, -1, 3.0 };
// Whether the AIO's power line may be driven: only when ~/.config/daemons/aio.conf says "power = on" (a v2's modules
// start off; a v1 has no such line, and GPIO16 must then be left alone)
bool aioPowerAllowed();

// THE MESH's settings, every board's (firmware/esp32/src/lora.cpp)
constexpr int SF = 9, PREAMBLE = 12;
constexpr uint8_t BW_125 = 0x04, CR_4_5 = 0x01;

// The frequency word for SetRfFrequency: f * 2^25 / 32 MHz
inline uint32_t freqWord(double mhz) { return (uint32_t)(mhz * 1048576.0 + 0.5); }
// A LoRa sync word as RadioLib writes it into registers 0x0740-0x0741 (0x12 -> 0x14 0x24, a private network's)
inline void syncBytes(uint8_t sw, uint8_t out[2]) {
  out[0] = (uint8_t)((sw & 0xF0) | 0x04);
  out[1] = (uint8_t)(((sw & 0x0F) << 4) | 0x04);
}
// The image calibration's two bytes for a band (Semtech's table, 9.2.1): 902-928 and 430-440 here
inline bool imageBand(double mhz, uint8_t out[2]) {
  if (mhz >= 902 && mhz <= 928) { out[0] = 0xE1; out[1] = 0xE9; return true; }
  if (mhz >= 430 && mhz <= 440) { out[0] = 0x6B; out[1] = 0x6F; return true; }
  return false;   // 868 is never asked for; anything else is not THE MESH's
}
// C-72's frame: 'D' 'A' kind hops ... -- its kind, or 0 when it is not a DAEMONS frame (then nothing more is read)
inline int daemonsKind(const uint8_t *b, int n) { return n >= 26 && b[0] == 'D' && b[1] == 'A' ? b[2] : 0; }

constexpr int FRAME_MAX = 106;   // C-72: a 26-byte head and up to 80 letters

struct Heard {
  int kind = 0; int rssi = 0; int snr = 0; bool crcOk = false;
  uint8_t frame[FRAME_MAX] = {}; int len = 0;   // a DAEMONS frame, whole (len 0 for anything else: never read)
};

struct Chip {
  bus::Spi spi;
  bus::Lines busy, outs;
  Wiring w{};
  std::string why;               // the last step that failed, in words

  // Asks its name (register 0x0320, "SX1261 ..." or "SX1262 ..."), driving nothing; true when it answered as an SX126x
  bool find(const Wiring &wiring, std::string &name, bool powerOn);
  // Reset, then THE MESH's settings at mhz, and listening continuously. Never transmits.
  bool listen(double mhz);
  // A frame that has arrived since the last call: true and what is known of it, else false
  bool heard(Heard &h);
  // C-446: one frame on the air at dbm (-9 to 22; the caller keeps it low), then listening again. Blocks until sent
  // (a 26-byte frame is about 0.2 s at SF9) or timeoutMs.
  bool send(const uint8_t *frame, int n, int dbm, int timeoutMs = 2000);
  void close();

 private:
  bool waitIdle(int ms = 50);
  bool cmd(const uint8_t *tx, size_t n, uint8_t *rx = nullptr);
  bool readReg(uint16_t addr, uint8_t *out, size_t n);
  bool writeReg(uint16_t addr, const uint8_t *data, size_t n);
};

}  // namespace sx1262
