#pragma once
// BRAIN: host kit (cortex.language, cortex.auditory, cortex.motor) -- driven from the T-Embed
// C-76: the LLM630 Compute Kit as the handheld's offline mind (docs/LLM630.md). When no server answers, a talk turn goes to it
// instead: its whisper hears the recording, its small model answers as the daemon, its melotts says the answer back as
// 16 kHz samples. StackFlow's JSON, over TCP (port 10001) or the CC1101's back UART header (IO44/43) -- which link is the
// user's question still, so both are here, chosen down the cable: KIT tcp <host>[:port] | KIT uart | KIT off
// (BRAIN, its old word, still works). C-518 night 4: named kit, as the Pi Zero's own kit/ is; it was brain.h.
#include <Arduino.h>

void kitLoad();                                   // the link chosen, from flash
bool kitSet(const String &how);                   // "tcp host:port", "uart" or "off"; kept in flash
bool kitConfigured();
String kitDescribe();
// One offline turn: the recording (a WAV) in, what was heard and the answer out; the voice is played as it arrives.
bool kitTurn(const uint8_t *wav, size_t bytes, String &heard, String &answer, String &error);
