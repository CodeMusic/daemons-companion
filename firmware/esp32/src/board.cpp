#include <Wire.h>
#include "board.h"
#include "watch.h"

// C-67. Pins are LilyGO's own: T-Embed-CC1101 examples/utilities.h and its V1.0 schematic; T-Embed
// examples/factory/pin_config.h and schematic/T-Embed-SI4732.pdf; TTGO_TWatch_Library (t-watch-s3) src/utilities.h.
// docs/HARDWARE.md has the table and the sources.
Board board;

const String &deviceId() {
  static String id;
  if (!id.length()) {
    uint64_t mac = ESP.getEfuseMac();                      // the factory MAC, low byte first
    char tail[7]; snprintf(tail, sizeof tail, "%02x%02x%02x", (uint8_t)(mac >> 24), (uint8_t)(mac >> 32), (uint8_t)(mac >> 40));
    id = String(board.id) + "-" + tail;
  }
  return id;
}

#if defined(BOARD_TWATCH_ULTRA)

// C-173: the T-Watch Ultra (platformio.ini has the parts). Portrait, 410 wide and 502 tall, as LilyGO's own launcher.
// Its rails come from the AXP2101 (watchPower, watch.cpp, with the expander's), its buttons are the crown (the AXP2101's
// power key, as on the S3) and BOOT (0). The SPI bus on 35/33/34 is the LoRa radio's, the NFC reader's and the SD
// card's: the two not yet used are held deselected.
void boardBegin() {
  board.kind = BoardKind::TWatchUltra; board.id = "t-watch-ultra"; board.name = "T-Watch Ultra";
  // the user, 2026-10-28: "due to the rounded corners some text is cut off ... make font bigger and center the daemon":
  // the screens are the T-Watch S3's, drawn on a 240x280 canvas and shown 1.6 times larger (384x448), 12 and 26 in from
  // the glass's edges so its rounded corners cut nothing (even, as the AMOLED wants its windows)
  board.width = 240; board.height = 280; board.rotation = 0;
  board.zoom = 1.6f; board.screenX = 12; board.screenY = 26;
  board.encKey = 0;                                  // BOOT; the crown is read through the AXP2101
  board.sda = 3; board.scl = 2;
  board.i2sBclk = 9; board.i2sLrclk = 10; board.i2sDout = 11;
  board.mic = Mic::Pdm; board.micData = 18; board.micClk = 17;
  board.power = Power::PmuAXP2101;
  board.touch = true; board.lora = true; board.nfc = true;   // C-176: TOUCHSTONE on its ST25R3916 (radios.cpp)
  board.loraChip = LoraChip::SX1262; board.loraMinMhz = 850;   // the 868 MHz version (the user, 2026-10-27)
  board.loraCs = 36; board.loraRst = 47; board.loraBusy = 48; board.loraDio1 = 14;
  board.loraSck = 35; board.loraMiso = 33; board.loraMosi = 34;
  for (int cs : {4, 21}) { pinMode(cs, OUTPUT); digitalWrite(cs, HIGH); }   // the NFC reader and the SD card, not asked
  Wire.begin(board.sda, board.scl);
  watchPower();                                      // the rails, then the expander: the screen's power before the screen
}

#elif defined(BOARD_TWATCH_S3)

void boardBegin() {
  board.kind = BoardKind::TWatchS3; board.id = "t-watch-s3"; board.name = "T-Watch S3";
  board.width = 240; board.height = 240; board.rotation = 2;
  board.lcdCs = 12; board.lcdDc = 38; board.lcdSclk = 18; board.lcdMosi = 13; board.lcdBl = 45;
  // 0, not 80: the panel's RAM is 240x320 and LovyanGFX takes rotation 2's 80 rows itself (320 - 240 - offset_y), as
  // TFT_eSPI's rowstart 80 is; with 80 here the picture sat 80 rows high, the bottom third static (seen 2026-10-18)
  board.lcdPanelW = 240; board.lcdPanelH = 240; board.lcdOffsetX = 0; board.lcdOffsetY = 0;
  board.encKey = 0;                                  // BOOT; the power button is read through the AXP2101
  board.sda = 10; board.scl = 11;
  board.i2sBclk = 48; board.i2sLrclk = 15; board.i2sDout = 46;
  board.mic = Mic::Pdm; board.micData = 47; board.micClk = 44;
  board.power = Power::PmuAXP2101;
  board.ir = true; board.irTx = 2; board.lora = true; board.touch = true;   // C-150: IR out on 2, no receiver
  // C-72: the SX1262 (433, 868 or 915 MHz by the watch bought), on a bus of its own (LilyGO's utilities.h)
  board.loraChip = LoraChip::SX1262; board.loraCs = 5; board.loraRst = 8; board.loraBusy = 7; board.loraDio1 = 9;
  board.loraSck = 3; board.loraMiso = 4; board.loraMosi = 1;
  watchPower();                                      // the PMU switches every rail: on before anything else starts
}

#elif defined(BOARD_CARDPUTER)

// C-136: the M5Stack Cardputer and Cardputer ADV -- one build: an ESP32-S3FN8 (8 MB flash, no PSRAM) behind an ST7789V2,
// 135x240 turned to 240x135 (MOSI 35, SCK 36, DC 34, CS 37, RST 33, backlight 38; offsets 52/40, inverted), a keyboard,
// BOOT (0) as its one button, the battery by voltage on IO10, halved, and a WS2812 on 21. They differ in the keyboard --
// the original scans a 74HC138 matrix (cardputer.cpp), the ADV asks a TCA8418 (I2C 0x34 on SDA 8 / SCL 9) -- and in
// sound: the original's NS4168 takes I2S on 41/43/42 as it is, the ADV's ES8311 (0x18) is set up first, as the
// StickS3's is (sound.cpp). The ADV with the Cap LoRa-1262 has an SX1262 (CS 5, RST 3, BUSY 6, DIO1 4; SCK 40, MISO 39,
// MOSI 14, shared with the SD card, CS 12) whose antenna switch is a PI4IOE5V6408 (0x43) to switch on. Told apart as
// M5Stack's own libraries tell them: what answers on 8 / 9 (on the original those are the matrix's address lines, which
// a probe only wiggles). Pins from docs.m5stack.com, M5GFX, M5Unified, M5Cardputer and Meshtastic (docs/HARDWARE.md).
static bool i2cHere(uint8_t addr) { Wire.beginTransmission(addr); return Wire.endTransmission() == 0; }
static void i2cSet(uint8_t addr, uint8_t reg, uint8_t v) { Wire.beginTransmission(addr); Wire.write(reg); Wire.write(v); Wire.endTransmission(); }
void boardBegin() {
  board.width = 240; board.height = 135; board.rotation = 1;
  board.lcdCs = 37; board.lcdDc = 34; board.lcdSclk = 36; board.lcdMosi = 35; board.lcdRst = 33; board.lcdBl = 38;
  board.lcdPanelW = 135; board.lcdPanelH = 240; board.lcdOffsetX = 52; board.lcdOffsetY = 40;
  board.encKey = 0;                                            // BOOT: a tap presses, held goes back (the keys do more)
  board.keyboard = true;
  board.i2sBclk = 41; board.i2sLrclk = 43; board.i2sDout = 42;
  board.power = Power::AdcDivider; board.battAdc = 10;
  board.lights = Lights::WS2812; board.ledData = 21; board.ledCount = 1;
  board.sdCs = 12; pinMode(board.sdCs, OUTPUT); digitalWrite(board.sdCs, HIGH);
  // The ADV first: its rail on (38 also feeds its LED, and on the ADV more than the backlight), then M5GFX's own test --
  // the ADV's I2C pull-ups hold 8 and 9 high against the chip's pull-downs, where the original's matrix lines read low
  // -- and the chips asked, a few times (a probe of the original only wiggles its matrix's address lines)
  pinMode(38, OUTPUT); digitalWrite(38, HIGH); delay(60);
  pinMode(8, INPUT_PULLDOWN); pinMode(9, INPUT_PULLDOWN); delay(2);
  bool pulledUp = digitalRead(8) && digitalRead(9);
  Wire.begin(8, 9);
  bool adv = pulledUp;
  for (int i = 0; i < 3 && !adv; i++) { adv = i2cHere(0x34) || i2cHere(0x18); if (!adv) delay(20); }
  Serial.printf("boot: cardputer 8/9 %s, %s\n", pulledUp ? "pulled up" : "low", adv ? "ADV" : "the original");
  if (adv) {
    board.kind = BoardKind::CardputerAdv; board.id = "m5-cardputer-adv"; board.name = "Cardputer ADV";
    board.sda = 8; board.scl = 9;
    if (i2cHere(0x43)) {                                        // the Cap LoRa-1262: its antenna switch on (Meshtastic's writes)
      i2cSet(0x43, 0x03, 0x01); i2cSet(0x43, 0x07, 0x00); i2cSet(0x43, 0x05, 0x01);
      board.lora = true; board.loraChip = LoraChip::SX1262; board.loraMinMhz = 850;
      board.loraCs = 5; board.loraRst = 3; board.loraBusy = 6; board.loraDio1 = 4;
      board.loraSck = 40; board.loraMiso = 39; board.loraMosi = 14;
      board.gpsRx = 15; board.gpsTx = 13;
    }
  } else {
    Wire.end();                                                // 8 and 9 are the matrix's (cardputer.cpp)
    board.kind = BoardKind::Cardputer; board.id = "m5-cardputer"; board.name = "Cardputer";
  }
}

#elif defined(BOARD_TGLASS)

// C-262: the LilyGO T-Glass (V1 and V2: the same board, a different prism) -- an ESP32-S3FN4R2 (4 MB flash, 2 MB quad
// PSRAM) behind a 1.1" JD9613 AMOLED on SPI (126x294, the 126 square the prism shows: display.cpp), one capacitive
// touch button on GPIO 14 and BOOT (0), a vibration motor on 38, the battery on IO13 halved, a PCF85063A and a
// BHI260AP (I2C 9/8; the BHI on its own SPI, 33-37, enabled by 48) and a PDM microphone (5, 6). No speaker. Pins from
// LilyGO's LilyGO-T-Wristband-and-T-Glass (src/LilyGo_Wristband.h).
void boardBegin() {
  board.kind = BoardKind::TGlass; board.id = "t-glass"; board.name = "T-Glass";
  board.width = 126; board.height = 126; board.rotation = 0;
  board.sda = 9; board.scl = 8;
  board.power = Power::AdcDivider; board.battAdc = 13;
  pinMode(0, INPUT_PULLUP);                                    // BOOT, read by glass.cpp beside the touch button
  pinMode(38, OUTPUT); digitalWrite(38, LOW);                  // the motor, still
  pinMode(48, OUTPUT); digitalWrite(48, LOW);                  // the motion sensor off until something reads it
  Wire.begin(board.sda, board.scl);
}

#elif defined(BOARD_TDISPLAY_AMOLED)

// C-135: the LilyGO T-Display-S3 AMOLED 1.91 -- an ESP32-S3R8 (16 MB flash, 8 MB octal PSRAM) behind an RM67162 AMOLED,
// 240x536 on a QSPI bus (display.h), turned to 536x240. Its panel's power is GPIO 38 (V2.0; the green LED on V1.0, so
// driving it high is harmless there). Two buttons: BOOT (0) and IO21 -- unless it is the touch version, whose CST816
// (I2C 0x15 on SDA 3 / SCL 2, its interrupt on 21) takes 21. The battery by voltage on IO4, halved. No speaker, no
// microphone. Pins from LilyGO's T-Display-S3-AMOLED and LilyGo-AMOLED-Series (docs/HARDWARE.md).
#include <Preferences.h>
static bool answersAt(int sda, int scl, uint8_t addr) {
  Wire.begin(sda, scl); Wire.beginTransmission(addr); bool ok = Wire.endTransmission() == 0; Wire.end(); return ok;
}
void boardBegin() {
  board.kind = BoardKind::TDisplayAmoled; board.id = "t-display-amoled"; board.name = "T-Display-S3 AMOLED";
  board.width = 536; board.height = 240; board.rotation = 1;
  pinMode(38, OUTPUT); digitalWrite(38, HIGH);                 // the panel's power (V2.0)
  delay(20);
  board.sda = 3; board.scl = 2;
  // the touch version: its CST816 sleeps when idle and then does not answer, so it is asked a few times, and once seen
  // it is remembered (a board does not lose its touch screen)
  bool seen = false;
  for (int i = 0; i < 6 && !seen; i++) { seen = answersAt(3, 2, 0x15); if (!seen) delay(15); }
  Preferences pref; pref.begin("board", false);
  if (seen && !pref.getBool("touch", false)) pref.putBool("touch", true);
  board.touch = seen || pref.getBool("touch", false);
  pref.end();
  if (board.touch) board.encKey = 0;                           // BOOT alone: a tap presses, held goes back; the screen swipes
  else { board.encKey = 21; board.sideKey = 0; }               // 21 presses; BOOT turns, held goes back, two seconds sleeps
  board.power = Power::AdcDivider; board.battAdc = 4;
  Wire.begin(board.sda, board.scl);
}

#elif defined(BOARD_T5EPAPER)

// C-691: the LilyGO T5 E-Paper S3 Pro (H752-01) -- an ESP32-S3 (16 MB flash, 8 MB octal PSRAM) behind a 4.7" ED047TC1
// e-ink panel (960x540) on an 8-bit parallel bus, its high voltages from a TPS651851 (0x68) switched through a PCA9535
// expander (0x20) -- FastEPD's BB_PANEL_EPDIY_V7, as LilyGO's own FastEPD examples drive it (display.cpp); a GT911 touch
// screen (0x5D, INT 3, RST 9); an SX1262 LoRa radio and a microSD on one SPI bus (SCK 14, MISO 21, MOSI 13; LoRa CS 46,
// RST 1, BUSY 47, DIO1 10; SD CS 12); a GPS on 43/44 (an L76K or a MIA-M10Q; not read yet); a BQ25896 charger (0x6B) and
// a BQ27220 gauge (0x55) -- the T-Embed CC1101's pair; a PCF8563 clock (0x51); a front light (BL_EN 11); BOOT (0) and a
// second button on the expander (IO1_2; not read yet). No speaker or microphone. Everything I2C is on 39/40. The radio
// and the GPS share one 3.3 V rail, switched by the expander's IO0_0 (LORA_EN). Pins from LilyGO's T5S3-4.7-e-paper-PRO
// (docs/pinmap.md, examples/factory/main/utilities.h). The screens are drawn at 480x270 and shown twice as large
// (board.zoom): at 960x540 the companion's 16 px font would be letters 2 mm high.
static void pcaWrite(uint8_t reg, uint8_t v) { Wire.beginTransmission(0x20); Wire.write(reg); Wire.write(v); Wire.endTransmission(); }
void boardBegin() {
  board.kind = BoardKind::T5EPaper; board.id = "t5-epaper"; board.name = "T5 E-Paper S3 Pro";
  board.width = 480; board.height = 270; board.rotation = 0; board.zoom = 2;
  board.lcdBl = 11;                                                // the front light (display.cpp: off unless asked)
  board.encKey = 0;                                                // BOOT alone: a tap presses, held goes back; the screen swipes
  board.touch = true;
  board.sda = 39; board.scl = 40;
  board.power = Power::GaugeBQ27220;
  board.lora = true; board.loraChip = LoraChip::SX1262;
  board.loraCs = 46; board.loraRst = 1; board.loraBusy = 47; board.loraDio1 = 10;
  board.loraSck = 14; board.loraMiso = 21; board.loraMosi = 13;
  board.sdCs = 12;
  pinMode(board.sdCs, OUTPUT); digitalWrite(board.sdCs, HIGH);     // the card off the radio's bus
  pinMode(board.lcdBl, OUTPUT); digitalWrite(board.lcdBl, LOW);
  Wire.begin(board.sda, board.scl);
  // LORA_EN (IO0_0) an output, high: the radio's rail on. FastEPD sets up only the expander's second port (the panel's
  // IO1_x, its registers 3 and 7), so the first port keeps this.
  pcaWrite(0x02, 0x01); pcaWrite(0x06, 0xFE);
  delay(10);
}

#elif defined(BOARD_TDISPLAY_PRO)

// C-105: the LilyGO T-Display-S3 Pro -- an ESP32-S3R8 (16 MB flash, 8 MB octal PSRAM) behind a 2.33" ST7796U IPS screen,
// 222x480 (its memory 320x480, the glass at column 49), a CST226SE touch screen (0x5A, RST 13, INT 21) with a home key
// below the glass, three buttons (BOOT 0 at the left end; 12 and 16 at the right, top and bottom), an SY6970 charger
// (0x6A) that reads the cell's voltage, an LTR-553ALS light sensor (0x23; not used yet), a green LED on 38 and a
// microSD (CS 14) on the screen's bus. No speaker and no microphone on the board itself. Pins from LilyGO's
// T-Display-S3-Pro examples (utilities.h, the Arduino_GFX and CapacitiveTouch examples, README); docs/HARDWARE.md.
void boardBegin() {
  board.kind = BoardKind::TDisplayPro; board.id = "t-display-pro"; board.name = "T-Display-S3 Pro";
  board.width = 480; board.height = 222; board.rotation = 1;      // landscape, as LilyGO's examples turn it
  board.panel = Panel::ST7796;
  board.lcdCs = 39; board.lcdDc = 9; board.lcdSclk = 18; board.lcdMosi = 17; board.lcdMiso = 8; board.lcdRst = 47; board.lcdBl = 48;
  board.lcdPanelW = 222; board.lcdPanelH = 480; board.lcdOffsetX = 49; board.lcdOffsetY = 0; board.lcdInvert = true;
  // the three buttons, as the M5GO's A, B and C: the left one turns back (held: back), the right-bottom presses (held at
  // home: talk, where a microphone is), the right-top turns on (held two seconds: sleep). The touch screen too.
  board.keyLeft = 0; board.encKey = 16; board.keyRight = 12;
  board.touch = true;
  board.sda = 5; board.scl = 6;
  board.power = Power::ChargerSY6970;
  board.sdCs = 14;
  pinMode(board.sdCs, OUTPUT); digitalWrite(board.sdCs, HIGH);     // the card off the shared bus
  pinMode(38, OUTPUT); digitalWrite(38, LOW);                      // the green LED (the camera's light, on camera boards)
  Wire.begin(board.sda, board.scl);
}

#elif defined(BOARD_TDECK)

// C-104: the LilyGO T-Deck and T-Deck Plus -- an ESP32-S3 (16 MB flash, 8 MB PSRAM) behind a 2.8" ST7789 (320x240),
// a QWERTY keyboard run by its own ESP32-C3 (I2C 0x55: one character a read), a trackball (four pins that toggle as it
// rolls; BOOT is its press), a GT911 touch screen (0x5D, INT 16; not read yet), an SX1262 LoRa radio on the screen's
// SPI bus, an ES7210 with two microphones and a MAX98357A speaker (the plain T-Embed's), a microSD, a 2000 mAh battery
// read by voltage on IO4 through a 2x divider, and on the Plus a GPS on a UART (RX 44, TX 43). Pins from LilyGO's
// examples/UnitTest/utilities.h, checked against Meshtastic's variants/esp32s3/t-deck/variant.h (docs/HARDWARE.md).
void boardBegin() {
  board.kind = BoardKind::TDeck; board.id = "t-deck"; board.name = "T-Deck";
  board.width = 320; board.height = 240; board.rotation = 1;
  board.lcdCs = 12; board.lcdDc = 11; board.lcdSclk = 40; board.lcdMosi = 41; board.lcdMiso = 38; board.lcdBl = 42;
  board.lcdPanelW = 240; board.lcdPanelH = 320; board.lcdOffsetX = 0; board.lcdOffsetY = 0;   // inverted, as the T-Embeds' (the user's photo, 2026-10-10: every colour flipped with it off)
  board.encKey = 0;                                   // the trackball's press; no dial: the ball turns (input.cpp)
  board.pwrEn = 10; board.sda = 18; board.scl = 8;
  board.i2sBclk = 7; board.i2sLrclk = 5; board.i2sDout = 6;
  board.mic = Mic::Es7210; board.micBclk = 47; board.micClk = 21; board.micData = 14; board.micMclk = 48;
  board.power = Power::AdcDivider; board.battAdc = 4;
  board.lora = true; board.loraChip = LoraChip::SX1262;
  board.loraCs = 9; board.loraRst = 17; board.loraBusy = 13; board.loraDio1 = 45;
  board.loraSck = 40; board.loraMiso = 38; board.loraMosi = 41;   // the screen's bus
  board.keyboard = true; board.tbUp = 3; board.tbDown = 15; board.tbLeft = 1; board.tbRight = 2;
  board.gpsRx = 44; board.gpsTx = 43; board.sdCs = 39;
  pinMode(board.pwrEn, OUTPUT); digitalWrite(board.pwrEn, HIGH);   // the peripherals' power, the keyboard's chip among them
  pinMode(board.sdCs, OUTPUT); digitalWrite(board.sdCs, HIGH);     // the card off the shared bus
  delay(500);                                                        // LilyGO: the keyboard needs a moment to start
  Wire.begin(board.sda, board.scl);
}

#elif defined(BOARD_STICKS3)

// C-74: the M5Stack StickS3 -- docs.m5stack.com/en/core/StickS3 for the pins (screen MOSI 39, SCK 40, CS 41, DC 45,
// RST 21, backlight 38; KEY1 11, KEY2 12; I2C SDA 47, SCL 48; I2S MCLK 18, BCLK 17, LRCK 15, DOUT 14, DIN 16; IR TX 46,
// RX 42), M5GFX's autodetect for the panel (ST7789, 135x240, offsets 52/40, inverted) and for switching the screen's
// power on through the M5PM1 before it is touched, and M5Unified for the M5PM1's registers and the ES8311's.
static const uint8_t PM1 = 0x6E;
static void pm1Write(uint8_t reg, uint8_t v) { Wire.beginTransmission(PM1); Wire.write(reg); Wire.write(v); Wire.endTransmission(); }
static uint8_t pm1Read(uint8_t reg) {
  Wire.beginTransmission(PM1); Wire.write(reg);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(PM1, (uint8_t)1) != 1) return 0;
  return Wire.read();
}
static void pm1Bits(uint8_t reg, uint8_t mask, bool on) { uint8_t v = pm1Read(reg); pm1Write(reg, on ? v | mask : v & ~mask); }

// M5PM1 GPIO n as a push-pull output (0x16 function, 0x10 direction, 0x13 drive), then 0x11 its level.
void pm1Gpio(uint8_t pin, bool high) {
  uint8_t bit = 1 << pin;
  pm1Bits(0x16, bit, false);
  pm1Bits(0x10, bit, true);
  pm1Bits(0x13, bit, false);
  pm1Bits(0x11, bit, high);
}

void boardBegin() {
  board.kind = BoardKind::M5StickS3; board.id = "m5-sticks3"; board.name = "M5StickS3";
  board.width = 240; board.height = 135; board.rotation = 1;              // on its side: the companion's screens are wide
  board.lcdCs = 41; board.lcdDc = 45; board.lcdSclk = 40; board.lcdMosi = 39; board.lcdRst = 21; board.lcdBl = 38;
  board.lcdPanelW = 135; board.lcdPanelH = 240; board.lcdOffsetX = 52; board.lcdOffsetY = 40;
  board.encKey = 11; board.sideKey = 12;                                  // KEY1, the face; KEY2, the side
  board.sda = 47; board.scl = 48;
  board.i2sMclk = 18; board.i2sBclk = 17; board.i2sLrclk = 15; board.i2sDout = 14;
  board.mic = Mic::Es8311; board.micData = 16;                            // the ES8311's microphone shares the speaker's clocks
  board.power = Power::PmuM5PM1;
  board.ir = true; board.irTx = 46; board.irRx = 42;                     // C-150: its own, not the T-Embed's 2 and 1
  Wire.begin(board.sda, board.scl);
  pm1Write(0x09, 0x00);                // the M5PM1's I2C idle sleep off (it is always powered, and keeps what was set)
  pm1Write(0x0A, 0x00);                // and its watchdog
  pm1Gpio(2, true);                    // the screen's power on
  pm1Gpio(3, false);                   // the speaker's amplifier off until a sound plays (sound.cpp)
  delay(100);
}

#elif defined(BOARD_STICKC_PLUS)

// C-148: the M5StickC-Plus 1.1 (K016-P) -- an ESP32-PICO-D4, the ORIGINAL ESP32 (4 MB flash, no PSRAM), as M5Stack's own
// docs.m5stack.com/en/core/StickC-Plus and its M5StickC-Plus library (src/AXP192.cpp, src/M5StickCPlus.cpp) give it: an
// ST7789v2, 135x240 (MOSI 15, SCK 13, DC 23, CS 5, RST 18; offsets 52/40, inverted, as the StickS3's), used on its side;
// button A 37 (the face) and B 39 (the side), both pulled up on the board; a passive buzzer on 2; an SPM1423 PDM
// microphone (CLK 0, DATA 34), powered by the AXP192's GPIO0 as an LDO; the red LED on 10 (lit low); IR out on 9; and an
// AXP192 (I2C 0x34, SDA 21 / SCL 22) whose LDO2 is the screen's backlight, LDO3 the screen itself. The HAT header's I2C is
// SDA 0 / SCL 26 (M5Stack's THERMAL_MLX90640 example) -- 0 is also the microphone's clock, so the two take turns on it.
// Its IR has no receiver and radios.cpp's pins are the T-Embed's, so no FLARE yet.
static const uint8_t AXP192 = 0x34;
static void axpWrite(uint8_t reg, uint8_t v) { Wire.beginTransmission(AXP192); Wire.write(reg); Wire.write(v); Wire.endTransmission(); }
static uint8_t axpRead(uint8_t reg) {
  Wire.beginTransmission(AXP192); Wire.write(reg);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(AXP192, (uint8_t)1) != 1) return 0;
  return Wire.read();
}

void boardBegin() {
  board.kind = BoardKind::M5StickCPlus; board.id = "m5-stickc-plus"; board.name = "M5StickC-Plus";
  board.width = 240; board.height = 135; board.rotation = 1;              // on its side, as M5Stack's own thermal example
  board.lcdCs = 5; board.lcdDc = 23; board.lcdSclk = 13; board.lcdMosi = 15; board.lcdRst = 18;
  board.lcdPanelW = 135; board.lcdPanelH = 240; board.lcdOffsetX = 52; board.lcdOffsetY = 40;
  board.pmuBacklight = true;                                              // LDO2
  board.encKey = 37; board.sideKey = 39;                                  // A, the face; B, the side
  board.sda = 21; board.scl = 22;
  board.buzzer = 2;
  board.ir = true; board.irTx = 9;                                     // C-150: IR out on 9, no receiver (2 is the buzzer)
  board.mic = Mic::Pdm; board.micData = 34; board.micClk = 0;
  board.power = Power::PmuAXP192;
  board.hatSda = 0; board.hatScl = 26;
  pinMode(10, OUTPUT); digitalWrite(10, HIGH);                            // the red LED dark
  // The HAT's lines held up whenever its port is not running (glow.cpp lets them go to this too): SCL left floating
  // clocked the Thermal HAT's MLX90640 into holding SDA -- 0, a strapping pin -- low, and every reset after it came up in
  // the ROM's download mode, the firmware never started (seen 2026-10-17). Held low already (a restart in the middle of
  // a read): clocked until it lets go, as I2C's own bus clear does.
  pinMode(board.hatSda, INPUT_PULLUP); pinMode(board.hatScl, INPUT_PULLUP);
  if (!digitalRead(board.hatSda)) {
    pinMode(board.hatScl, OUTPUT);
    for (int i = 0; i < 16 && !digitalRead(board.hatSda); i++) {
      digitalWrite(board.hatScl, LOW); delayMicroseconds(5); digitalWrite(board.hatScl, HIGH); delayMicroseconds(5);
    }
    pinMode(board.hatScl, INPUT_PULLUP);
    Serial.printf("boot: the HAT's SDA was held low; %s\n", digitalRead(board.hatSda) ? "let go" : "still held");
  }
  Wire.begin(board.sda, board.scl);
  // The AXP192 as M5Stack's AXP192::begin() starts it: LDO2 and LDO3 at 3.0 V, every ADC on, the cell charged to 4.2 V at
  // 100 mA, EXTEN, LDO2, LDO3 and DCDC1 on, its key 128 ms to start and 4 s to switch off, the RTC's cell at 3.3 V, GPIO0
  // an LDO (the microphone's power), VBUS's hold limit off, its temperature protection, the RTC cell's charge, and the
  // cell's detection.
  static const uint8_t R[][2] = { {0x28, 0xCC}, {0x82, 0xFF}, {0x33, 0xC0}, {0x36, 0x0C}, {0x91, 0xF0}, {0x90, 0x02},
                                  {0x30, 0x80}, {0x39, 0xFC}, {0x35, 0xA2}, {0x32, 0x46} };
  for (auto &w : R) axpWrite(w[0], w[1]);
  axpWrite(0x12, axpRead(0x12) | 0x4D);
  delay(50);
}

void pmuBacklight(bool on) { uint8_t v = axpRead(0x12); axpWrite(0x12, on ? v | 0x04 : v & ~0x04); }   // LDO2
bool boardPowerOff() { axpWrite(0x32, axpRead(0x32) | 0x80); delay(200); return true; }               // 0x32 bit 7: off

#elif defined(BOARD_CORES3)

// C-75: the M5Stack CoreS3 (and the CoreS3 SE, the same board without a camera). Everything from M5Stack's own sources,
// as docs/HARDWARE.md says: M5GFX's autodetect for the screen (an ILI9342 on SPI: MOSI 37, SCK 36, CS 3, and GPIO 35 as
// its D/C -- shared with the SD card's MISO, which this firmware never reads -- its reset on the AW9523 expander's P1_1,
// its backlight the AXP2101's DLDO1) and for the AW9523's start-up; M5Unified for the AXP2101's rails, the AW88298
// amplifier (I2C 0x36) and the ES7210 microphones (I2C 0x40), which share BCLK 34 and LRCK 33 (speaker out 13,
// microphones in 14, their MCLK 0). The touch (FT6336, 0x38), the clock (BM8563, 0x51) and the power chip all sit on
// the one I2C bus, SDA 12 / SCL 11. The power key reaches only the AXP2101, so it is read from the AXP's own registers.
#include <Preferences.h>
static const uint8_t AXP = 0x34, AW9523 = 0x58, AW88298 = 0x36, ES7210 = 0x40;
static void i2cWrite(uint8_t addr, uint8_t reg, uint8_t v) { Wire.beginTransmission(addr); Wire.write(reg); Wire.write(v); Wire.endTransmission(); }
static uint8_t i2cRead(uint8_t addr, uint8_t reg) {
  Wire.beginTransmission(addr); Wire.write(reg);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(addr, (uint8_t)1) != 1) return 0;
  return Wire.read();
}
static void i2cBits(uint8_t addr, uint8_t reg, uint8_t mask, bool on) { uint8_t v = i2cRead(addr, reg); i2cWrite(addr, reg, on ? v | mask : v & ~mask); }
static void aw88298Write(uint8_t reg, uint16_t v) { Wire.beginTransmission(AW88298); Wire.write(reg); Wire.write(v >> 8); Wire.write(v & 0xFF); Wire.endTransmission(); }

void boardBegin() {
  board.kind = BoardKind::M5CoreS3; board.id = "m5-cores3"; board.name = "M5Stack CoreS3";
  board.width = 320; board.height = 240; board.rotation = 1;
  board.lcdCs = 3; board.lcdDc = 35; board.lcdSclk = 36; board.lcdMosi = 37;
  board.lcdPanelW = 320; board.lcdPanelH = 240; board.lcdOffsetX = 0; board.lcdOffsetY = 0;
  board.pmuBacklight = true;
  board.sda = 12; board.scl = 11;
  board.i2sBclk = 34; board.i2sLrclk = 33; board.i2sDout = 13;
  board.mic = Mic::Es7210Shared; board.micData = 14; board.micMclk = 0;
  board.power = Power::PmuAXP2101;
  board.touch = true;                                   // no key of its own: GPIO 0 is the microphones' MCLK here
  // The panel: the C by default; the E (later boards) when the cable has said PANEL E (net.cpp), since telling them
  // apart means reading the panel back through the pin it shares with the SD card.
  Preferences p; p.begin("board", true); board.panel = p.getString("panel", "C") == "E" ? Panel::ILI9342E : Panel::ILI9342C; p.end();
  Wire.begin(board.sda, board.scl);
  // The AW9523, as M5GFX starts it: P0 touch reset, the AW88298's reset and (bit 1) the bus's 5 V out, which stays off;
  // P1 the screen's reset, and the boost converter (P1_7) for the speaker.
  i2cBits(AW9523, 0x02, 0b00000101, true);
  i2cBits(AW9523, 0x03, 0b10000011, true);
  i2cWrite(AW9523, 0x04, 0b00011000); i2cWrite(AW9523, 0x05, 0b00001100);
  i2cWrite(AW9523, 0x11, 0b00010000); i2cWrite(AW9523, 0x12, 0xFF); i2cWrite(AW9523, 0x13, 0xFF);
  // The AXP2101, as M5Unified starts it: a dip on a weak USB supply restarts the chip rather than switching the board
  // off; every LDO on (ALDO1 1.8 V the amplifier, ALDO2 3.3 V the microphones, ALDO3 the camera, ALDO4 the SD card,
  // DLDO1 the backlight); the power key held 1 s is a long press and 4 s switches off; the ADCs on for the battery.
  i2cBits(AXP, 0x23, 0x1F, false);
  i2cWrite(AXP, 0x90, 0xBF);
  i2cWrite(AXP, 0x92, 18 - 5); i2cWrite(AXP, 0x93, 33 - 5); i2cWrite(AXP, 0x94, 33 - 5); i2cWrite(AXP, 0x95, 33 - 5);
  i2cWrite(AXP, 0x27, 0x00); i2cWrite(AXP, 0x69, 0x11); i2cWrite(AXP, 0x10, 0x30); i2cWrite(AXP, 0x30, 0x0F);
  pmuBacklight(true);
  watchPower();                                         // watch.cpp: the AXP2101 read for the battery and the power key
}

// The backlight is DLDO1's voltage: M5GFX's full brightness is 28 (3.3 V); off, the LDO itself.
void pmuBacklight(bool on) {
  i2cBits(AXP, 0x90, 0x80, on);
  if (on) i2cWrite(AXP, 0x99, 28);
}

// M5Unified's writes for the AW88298: its reset released (AW9523 P0_2), boost off, I2S on, the rate from its table,
// full volume. Off: I2S off and held in reset.
void coreS3Speaker(bool on, int rate) {
  if (!on) { aw88298Write(0x04, 0x4000); i2cBits(AW9523, 0x02, 0b00000100, false); return; }
  i2cBits(AW9523, 0x02, 0b00000100, true);
  static const uint8_t RATES[] = { 4, 5, 6, 8, 10, 11, 15, 20, 22, 44 };
  uint16_t i = 0; int r = (rate + 1102) / 2205;
  while (r > RATES[i] && ++i < sizeof RATES) {}
  aw88298Write(0x61, 0x0673);
  aw88298Write(0x04, 0x4040);
  aw88298Write(0x05, 0x0008);
  aw88298Write(0x06, i | 0x14C0);
  aw88298Write(0x0C, 0x0064);
}

// M5Unified's writes for the ES7210: reset, clocks, 16-bit I2S, the first two microphones at its gain, the others off.
void coreS3Mic() {
  static const uint8_t R[][2] = { {0x00, 0xFF}, {0x00, 0x41}, {0x01, 0x1F}, {0x06, 0x00}, {0x07, 0x20}, {0x08, 0x10},
    {0x09, 0x30}, {0x0A, 0x30}, {0x20, 0x0A}, {0x21, 0x2A}, {0x22, 0x0A}, {0x23, 0x2A}, {0x02, 0xC1}, {0x04, 0x01},
    {0x05, 0x00}, {0x11, 0x60}, {0x40, 0x42}, {0x41, 0x70}, {0x42, 0x70}, {0x43, 0x1B}, {0x44, 0x1B}, {0x45, 0x00},
    {0x46, 0x00}, {0x47, 0x00}, {0x48, 0x00}, {0x49, 0x00}, {0x4A, 0x00}, {0x4B, 0x00}, {0x4C, 0xFF}, {0x01, 0x14} };
  for (auto &w : R) i2cWrite(ES7210, w[0], w[1]);
}

// The AXP2101 switches everything off (M5Unified's powerOff); the power key starts the board again.
bool boardPowerOff() { i2cBits(AXP, 0x10, 0x01, true); delay(100); return true; }

#elif defined(BOARD_DIAL)

// C-102: the M5Stack Dial. Its pins from M5Stack's own sources: M5GFX's autodetect for the screen (a GC9A01 on SPI:
// MOSI 5, SCK 6, D/C 4, CS 7, RST 8, the backlight PWM on 9) and the touch (FT5x06-alike at 0x38, SDA 11 / SCL 12,
// INT 14); M5Unified for the power hold (46), the button (42, the knob's press), the buzzer (3) and the I2C pins; the
// M5Dial library for the knob (A 41, B 40) and the RFID reader (0x28). The clock (RTC8563, 0x51) shares the bus.
void boardBegin() {
  pinMode(46, OUTPUT); digitalWrite(46, HIGH);         // held on: on its battery, the Dial stays on only while this is high
  board.kind = BoardKind::M5Dial; board.id = "m5-dial"; board.name = "M5Stack Dial";
  board.width = 200; board.height = 200; board.rotation = 0;
  board.round = true; board.screenX = 20; board.screenY = 20;   // a 200 square stands inside the 240 circle
  board.encA = 41; board.encB = 40; board.encKey = 42;
  board.sda = 11; board.scl = 12;
  board.buzzer = 3;
  board.nfc = true;                                    // the WS1850S (radios.cpp reads it as an MFRC522)
  Wire.begin(board.sda, board.scl);
  watchPower();                                        // watch.cpp: nothing to switch on here, but kept the same
}

bool boardPowerOff() { digitalWrite(46, LOW); delay(200); return true; }   // on USB it stays on: false is never said

#elif defined(BOARD_M5CORE)

// C-75: the M5Stack M5GO and Fire -- the first Cores, on the ORIGINAL ESP32 (not an S3): one build for both, told apart
// by the Fire's PSRAM. From M5Stack's own sources (docs/HARDWARE.md): M5GFX's autodetect for the screen (an ILI9342C on
// SPI MOSI 23, MISO 19 (the SD card's too), SCK 18, CS 14, D/C 27, RST 33, backlight 32 -- and whether the panel is
// inverted is read off its RST line, as M5GFX reads it); M5Unified for the buttons (A 39, B 38, C 37), the IP5306 power
// chip (I2C 0x75, SDA 21 / SCL 22), the speaker (the ESP32's DAC on GPIO 25) and the M5GO base's microphone (analog,
// GPIO 34) and its ten SK6812 lights (GPIO 15).
#include <SPI.h>
static const uint8_t IP5306 = 0x75;

// C-72, C-123 (the user, 2026-10-15: "core fire with lora hat for sure"): an M5 LoRa433 module (an Ra-02: an SX1278)
// stacked on the Core, on the screen's bus. Its chip select, reset and interrupt are set by DIP switches on the module,
// so they are found, not assumed: the chip select by the SX1278's version register (0x42 reads 0x12), the interrupt by
// a one-byte send at 433 MHz whose TxDone raises DIO0 on one of the pins it can be switched to, its reset by holding
// each of its two pins low and seeing it stop answering. The screen and the card are kept off the bus while it is asked.
// None found: no LoRa. Seen 2026-10-15 on the Fire: chip select G0, interrupt G35, reset G25 -- the Core2's switch, and
// on the Fire the speaker's pin, which the sound held low between sounds: the radio sat in reset ("chip not found").
// With its reset there the radio has the pin, held high, and the Fire is silent; its DIP switch at G13 gives both.
static uint8_t sxRw(SPIClass &s, int cs, uint8_t reg, int v = -1) {
  s.beginTransaction(SPISettings(1000000, MSBFIRST, SPI_MODE0));
  digitalWrite(cs, LOW);
  s.transfer(v < 0 ? reg & 0x7F : reg | 0x80);
  uint8_t r = s.transfer(v < 0 ? 0 : v);
  digitalWrite(cs, HIGH);
  s.endTransaction();
  return r;
}
static void findLora433() {
  pinMode(14, OUTPUT); digitalWrite(14, HIGH); pinMode(4, OUTPUT); digitalWrite(4, HIGH);   // the screen, the card
  static const int CS[] = { 5, 0, 2, 12, 13, 26 }, IRQ[] = { 36, 35, 34 };
  SPIClass s(VSPI);
  s.begin(18, 19, 23, -1);
  for (int c : CS) { pinMode(c, OUTPUT); digitalWrite(c, HIGH); }
  int cs = -1;
  for (int c : CS) if (sxRw(s, c, 0x42) == 0x12) { cs = c; break; }
  for (int c : CS) if (c != cs) pinMode(c, INPUT);
  int irq = -1;
  if (cs >= 0) {
    sxRw(s, cs, 0x01, 0x80); delay(10); sxRw(s, cs, 0x01, 0x81);                 // LoRa, standby
    sxRw(s, cs, 0x06, 0x6C); sxRw(s, cs, 0x07, 0x40); sxRw(s, cs, 0x08, 0x00);  // 433 MHz
    sxRw(s, cs, 0x40, 0x40);                                                       // DIO0: TxDone
    sxRw(s, cs, 0x0E, 0x00); sxRw(s, cs, 0x0D, 0x00); sxRw(s, cs, 0x00, 0x00); sxRw(s, cs, 0x22, 0x01);
    // twice: the pin must rise with each send and fall when its flag is cleared -- 34 and 35 have no pull-downs, and a
    // floating one passed a single test (seen 2026-10-15: 34, then 35)
    int votes[3] = { 0, 0, 0 };
    for (int round = 0; round < 2; round++) {
      bool was[3]; for (int i = 0; i < 3; i++) { pinMode(IRQ[i], INPUT); was[i] = digitalRead(IRQ[i]); }
      sxRw(s, cs, 0x0D, 0x00);
      sxRw(s, cs, 0x01, 0x83);                                                     // send the one byte
      bool rose[3] = { false, false, false };
      for (uint32_t t0 = millis(); millis() - t0 < 300; ) {
        for (int i = 0; i < 3; i++) if (!was[i] && digitalRead(IRQ[i])) rose[i] = true;
        if (sxRw(s, cs, 0x12) & 0x08) { delay(2); for (int i = 0; i < 3; i++) if (!was[i] && digitalRead(IRQ[i])) rose[i] = true; break; }
      }
      sxRw(s, cs, 0x12, 0xFF); delay(5);                                           // its flag cleared: DIO0 falls
      for (int i = 0; i < 3; i++) if (rose[i] && !digitalRead(IRQ[i])) votes[i]++;
      sxRw(s, cs, 0x01, 0x81);
    }
    for (int i = 0; i < 3; i++) if (votes[i] == 2) { irq = IRQ[i]; break; }
    sxRw(s, cs, 0x01, 0x80);                                                       // asleep
  }
  int rst = -1;
  if (cs >= 0 && irq >= 0)
    for (int r : { 13, 25 }) {                         // the Basic's switch, then the Core2's
      pinMode(r, OUTPUT); digitalWrite(r, LOW); delay(5);
      bool held = sxRw(s, cs, 0x42) != 0x12;
      digitalWrite(r, HIGH); delay(10);
      if (held) { rst = r; break; }
      pinMode(r, INPUT);
    }
  s.end();
  Serial.printf("boot: lora433 %s (cs %d, irq %d, rst %d)\n", cs >= 0 && irq >= 0 ? "found" : cs >= 0 ? "answered, no irq" : "none", cs, irq, rst);
  if (cs < 0 || irq < 0) return;
  board.loraChip = LoraChip::SX1278; board.loraCs = cs; board.loraDio1 = irq; board.loraRst = rst;
  if (rst == 25) {                                     // the speaker's pin is the radio's reset: silent
    board.dacSpeaker = false; board.i2sDout = -1;
    // held high by the pin, the 3.3 V rail's ripple -- every Wi-Fi and radio burst -- went straight into the speaker's
    // amplifier as tiny beeps (the user, 2026-10-15). The chip's weak pull-up, against the amplifier's input, filters it:
    // kept if the radio still answers on it, and the pin left to it (RadioLib is given no reset); else driven, as before
    SPIClass t(VSPI); t.begin(18, 19, 23, -1);
    pinMode(25, INPUT_PULLUP); delay(20);
    bool up = sxRw(t, cs, 0x42) == 0x12;
    t.end();
    if (up) board.loraRst = -1; else { pinMode(25, OUTPUT); digitalWrite(25, HIGH); }
    Serial.printf("boot: lora433 reset on the speaker's pin, %s\n", up ? "held by a pull-up" : "driven high");
  }
  board.loraSck = 18; board.loraMiso = 19; board.loraMosi = 23;
  board.lcdMiso = 19;                                  // the screen's bus told of its MISO, so it leaves it to the radio
}
static void ipWrite(uint8_t reg, uint8_t v) { Wire.beginTransmission(IP5306); Wire.write(reg); Wire.write(v); Wire.endTransmission(); }

void boardBegin() {
  bool fire = psramFound();
  board.kind = BoardKind::M5Core; board.id = fire ? "m5-fire" : "m5go"; board.name = fire ? "M5Stack Fire" : "M5GO";
  board.width = 320; board.height = 240; board.rotation = 1;
  board.panel = Panel::ILI9342C;
  board.lcdCs = 14; board.lcdDc = 27; board.lcdSclk = 18; board.lcdMosi = 23; board.lcdRst = 33; board.lcdBl = 32;
  board.lcdPanelW = 320; board.lcdPanelH = 240; board.lcdOffsetX = 0; board.lcdOffsetY = 0;
  // M5GFX's test: RST driven low, then read with a pull-down -- a board whose panel wants inverting holds it high
  pinMode(33, OUTPUT); digitalWrite(33, LOW); pinMode(33, INPUT_PULLDOWN); delayMicroseconds(50);
  board.lcdInvert = digitalRead(33); pinMode(33, OUTPUT); digitalWrite(33, HIGH);
  board.keyLeft = 39; board.encKey = 38; board.keyRight = 37;   // A, B, C: they have their own pull-ups
  board.sda = 21; board.scl = 22;
  board.dacSpeaker = true; board.i2sDout = 25;
  board.mic = Mic::Analog; board.micData = 34;
  board.lights = Lights::WS2812; board.ledData = 15; board.ledCount = 10;   // the M5GO base's: on a bare Core, nothing
  board.power = Power::PmuIP5306;
  Wire.begin(board.sda, board.scl);
  // The IP5306 as M5Unified starts it (boost and charging on, a load switches it on, the button switches it off, off at
  // 3.0 V; the charger at 4.2 V, 150 mA from VIN) -- with one change: its boost kept on under a light load (0x00 bit 1),
  // or a sleeping companion's few milliamps would let it switch the board off (M5Unified's own note, for deep sleep).
  static const uint8_t R[][2] = { {0x00, 0b00110011}, {0x01, 0b00011101}, {0x02, 0b01101100}, {0x20, 0b00000000},
                                  {0x21, 0b00001001}, {0x22, 0b00000010}, {0x23, 0b10101110}, {0x24, 0b11000001} };
  for (auto &w : R) ipWrite(w[0], w[1]);
  findLora433();
}

// The Fire's G25 -- its LoRa433's reset (the module's switch) and the speaker amplifier's input -- held each way down
// the cable (SPK), so the quietest that keeps the radio up can be heard (the user, 2026-10-15: "the audio interference
// noise"): high, pull (the weak pull-up), dac N (the chip's DAC, steady at N of 255), low (the radio in reset: the quiet
// it had before), nosleep / sleep (Wi-Fi kept awake, or let doze: its current pulses less awake).
#include <driver/dac.h>
#include <WiFi.h>
String speakerPinTry(const String &m) {
  if (m == "nosleep" || m == "sleep") { WiFi.setSleep(m == "sleep"); return String("SPK wifi ") + (m == "sleep" ? "dozing" : "always awake"); }
  dac_output_disable(DAC_CHANNEL_1);
  if (m == "low") { pinMode(25, OUTPUT); digitalWrite(25, LOW); return "SPK low: the radio is in reset (no LoRa until the board starts again)"; }
  if (m == "high") { pinMode(25, OUTPUT); digitalWrite(25, HIGH); }
  else if (m == "pull") pinMode(25, INPUT_PULLUP);
  else if (m.startsWith("dac ")) { dac_output_enable(DAC_CHANNEL_1); dac_output_voltage(DAC_CHANNEL_1, constrain(m.substring(4).toInt(), 0, 255)); }
  else return "SPK high | pull | dac N | low | nosleep | sleep";
  return "SPK " + m;
}

// Switched off (switchOff): the boost no longer kept on under a light load, and the light load's wait 8 s -- so a board
// asleep on its battery is switched off by the IP5306 itself, and its power button starts it. On USB it stays asleep.
// Start-up writes the registers back (above).
void boardIdleOff() { ipWrite(0x00, 0b00110001); ipWrite(0x02, 0b01100000); }

#else

// Does anything answer at this address with the bus on these pins? (The CC1101 board's SDA/SCL are the T-Embed's
// SCL/SDA, so a probe on the wrong pair simply finds nothing.)
static bool answers(int sda, int scl, uint8_t addr) {
  Wire.begin(sda, scl);
  Wire.beginTransmission(addr);
  bool ok = Wire.endTransmission() == 0;
  Wire.end();
  return ok;
}

static void cc1101() {
  board.kind = BoardKind::TEmbedCC1101; board.id = "t-embed-cc1101"; board.name = "T-Embed CC1101";
  board.lcdCs = 41; board.lcdDc = 16; board.lcdSclk = 11; board.lcdMosi = 9; board.lcdMiso = 10; board.lcdBl = 21;
  board.encA = 4; board.encB = 5; board.encKey = 0; board.sideKey = 6;
  board.pwrEn = 15; board.sda = 8; board.scl = 18;
  board.i2sBclk = 46; board.i2sLrclk = 40; board.i2sDout = 7;
  board.mic = Mic::Pdm; board.micData = 42; board.micClk = 39;
  board.lights = Lights::WS2812; board.ledData = 14; board.ledCount = 8;
  board.power = Power::GaugeBQ27220;
  board.ir = true; board.irTx = 2; board.irRx = 1; board.nfc = true; board.cc1101 = true;
}

static void tEmbed(bool si4732) {
  board.kind = si4732 ? BoardKind::TEmbedSI4732 : BoardKind::TEmbed;
  board.id = si4732 ? "t-embed-si4732" : "t-embed";
  board.name = si4732 ? "T-Embed SI4732" : "T-Embed";
  board.lcdCs = 10; board.lcdDc = 13; board.lcdSclk = 12; board.lcdMosi = 11; board.lcdRst = 9; board.lcdBl = 15;
  board.encA = 2; board.encB = 1; board.encKey = 0;   // no second button: the dial does its work (ui.cpp)
  board.pwrEn = 46; board.sda = 18; board.scl = 8;
  board.i2sBclk = 7; board.i2sLrclk = 5; board.i2sDout = 6;
  board.mic = Mic::Es7210;                            // two microphones through an ES7210 (I2C 0x40)
  board.micBclk = 47; board.micClk = 21; board.micData = 14; board.micMclk = 48;   // LilyGO's examples/mic/pin_config.h
  board.lights = Lights::APA102; board.ledData = 42; board.ledClk = 45; board.ledCount = 7;
  board.power = Power::AdcDivider; board.battAdc = 4;
  board.si4732 = si4732;
}

void boardBegin() {
  // Both boards' power switches on first (each pin is harmless on the other board: IO15 is the T-Embed's backlight,
  // IO46 the CC1101's amplifier clock), and the SI4732 out of reset (IO16), so whatever is there can answer.
  pinMode(15, OUTPUT); digitalWrite(15, HIGH);
  pinMode(46, OUTPUT); digitalWrite(46, HIGH);
  pinMode(16, OUTPUT); digitalWrite(16, HIGH);
  delay(30);
  if (answers(8, 18, 0x55) || answers(8, 18, 0x6B)) cc1101();               // the CC1101's gauge or charger
  else tEmbed(answers(18, 8, 0x63) || answers(18, 8, 0x11));                 // the SI4732 module, or a plain T-Embed
  pinMode(board.pwrEn, OUTPUT); digitalWrite(board.pwrEn, HIGH);
  Wire.begin(board.sda, board.scl);                                          // the shared bus, from here on
}

#endif

#ifndef BOARD_STICKS3
void pm1Gpio(uint8_t, bool) {}         // C-74: only the StickS3 has an M5PM1
#endif
#ifndef BOARD_M5CORE
void boardIdleOff() {}                 // only the M5GO and Fire's IP5306 needs letting go before an off
String speakerPinTry(const String &) { return "SPK only the Fire"; }
#endif
#ifndef BOARD_CORES3
void coreS3Speaker(bool, int) {}       // C-75: only the CoreS3 has these
void coreS3Mic() {}
#ifndef BOARD_STICKC_PLUS              // C-148: the StickC-Plus has its AXP192's backlight and off (above)
void pmuBacklight(bool) {}
#ifndef BOARD_DIAL
bool boardPowerOff() { return watchPowerOff(); }   // the watch: its PMU (watch.cpp); elsewhere false, and a deep sleep
#endif
#endif
#endif
