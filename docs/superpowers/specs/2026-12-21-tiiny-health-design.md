# Is the Tiiny well (C-818)

Approved by the user, 2026-12-21. THE HUB card said whether the Tiiny answers, not whether it is well.

**Shown** under the Tiiny's dot, one line that opens on a tap: Well or Needs a look, its heat, memory free and time up;
then what is loaded, what the hub relies on that is not (`tiiny.keep`), its disks, and when it was read.

**Approaches.** (1) seer's keyed gate reads over SSH and the hub asks the gate -- **chosen**: the login to the Tiiny stays
on one machine. (2) The hub reads over SSH itself: a second machine with a login. (3) The Tiiny's HTTP API alone: no
heat, disk or failed services.

**Needs a look** (starting guesses, not Tiiny's limits): 85 C or hotter; under 2 GB of memory; under 1 GB on the system
disk; under 50 GB on data; a failed service.

**Rules.** Read only: it loads, restarts, alerts and keeps nothing. A failed or partial reading is "no reading", never an
old one shown as current. A slow reading never holds back the minute's check of who answers.

## Plan

1. `seer/tiiny-voice/tiiny_read.sh`, its own service (`daemons-tiinyread`), asks the Tiiny over SSH (`TIINY_SSH`,
   default `tiiny`) every 30 s and writes `TIINY_HEALTH_FILE` (`seer/out/tiiny-health.txt`); ssh is started by sh, since
   macOS keeps ssh started by Homebrew's Python off the home network (2026-12-22). `seer/tiiny-voice/tiiny_health.py`:
   `parse(text) -> dict | None`, `reading() -> dict | None` from that file, none when it is over two minutes old; the gate's `GET /tiiny/health` -> `{at, tempC, memFreeMB, upS, rootFreeMB, dataFreeMB,
   failed[], loaded: [{id, npu}] | null}`, 502 with no reading. Test: `server/test/tiinygate.test.ts`.
2. `server/src/machine/tiinyhealth.ts`: `readWell(at, keep, fetch)`, `needsLook(reading)`, `wellSaid(well, now)`; asked each
   minute beside `checkTalk`, given in `/api/talk/settings` as `health.tiinyWell`. Test: `server/test/tiinyhealth.test.ts`.
3. THE HUB card draws `wellSaid`.
