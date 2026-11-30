#pragma once
// C-113: the daemon in its den (den.cpp) -- a picture w x h that walks the daemon across its type's place.
#include <lvgl.h>
#include <ArduinoJson.h>

lv_obj_t *denStage(lv_obj_t *parent, JsonObject daemon, int w, int h);
// C-582: a care seen in the den -- FEED serves a fruit, eaten in four stages over its phrase, DRINK a glass of water
// drunk alike (the app's PROVISION, app/damagotchi/Provision.tsx); and TRAIN's song (the boards' C-479): each note rising
// from the daemon in its pitch's colour, a wrong one shaken, then the error carried back into it in green. Kept outside
// any one stage, so the page drawn anew as the care counts keeps showing it.
void denCare(int what);                                   // feed 0, water 1 (others: nothing to serve)
int denTrain(const String &songJson);                     // the companion's song; the part known after it, 0-100, or -1
