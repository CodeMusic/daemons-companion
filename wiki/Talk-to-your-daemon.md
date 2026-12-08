# Talk to your daemon

**Hold to talk, let go, and the daemon you host answers** -- in its own words, as itself. On the hub the words come
from a Tiiny first, if you have one, then from **THE HUB'S ENDPOINTS** in the order you gave them (any OpenAI-compatible
model, C-280), then from an AI board in your house ([the hub's AX630](The-hub-and-its-AI)), then from a model on your
own machine through n8n (or OpenRouter when that one is busy, if you set it up) -- and nothing goes anywhere you did not
set up. The app also has minds of its own: **SETTINGS, THE MIND** (C-307) asks the strongest of this phone, the hub
and an endpoint of your own, keeps each kind of work within its ring (ANYWHERE, AT HOME, THIS PHONE), and lets a
quicker one answer when the first is slow ([The hub and its AI](The-hub-and-its-AI#the-mind-c-307)). No device waits: a
talk is answered at once with an id, and the answer is fetched when it is ready (C-180, C-181). The hub's voice is
streamed, so it starts in about three seconds (C-317). A care or a hello is answered at once from written lines, with
no model at all (C-196).

## Where

| where | how | state |
|---|---|---|
| the phone | DAEMON, Yours: **hold the daemon** in its den (C-684) or **HOLD TO TALK** under it (with a daemon on your device); and **ASK THE GUIDE** in the LIBRARY's GUIDE, typed or held and spoken, once your save has found it (C-209) | built; needs a current phone build (`./bindCompanion.sh phone`) |
| an INDEX entry | **LISTEN** on any entry in DAEMON, INDEX (the phone and the site: a spinner you can stop while the voice is made, HUSH while it speaks), the Tab5's INDEX, or press on the entry on a board | runs on the site |
| the T-Embed CC1101 | **hold the dial** half a second on a home page; the TALK screen shows what it heard and the answer, and the speaker says it | **runs** -- over Wi-Fi or the cable; away from both, through the paired phone |
| the plain T-Embed, the SI4732 | **hold the dial** at home | built, not yet run |
| the T-Watch Ultra | as the T-Watch S3; and **ASK THE GUIDE** from BOOKS, once your save has found it (C-209) | built ([The T-Watch Ultra](The-T-Watch-Ultra)) |
| the T-Watch S3, the CoreS3 | **hold the daemon** a beat on the DAEMON or CLOCK face, or **hold TALK** on the VIRTUE face | built; the watch runs, its talk not yet tried |
| the StickS3, the M5GO, the Fire | **hold the face button** (the StickS3) or **B** (the M5GO and Fire, with the M5GO base) at home; on the M5GO and Fire, C opens its INDEX entry and A reads it aloud | built, not yet run |
| the StickC-Plus | **hold the face button** at home; the answer is shown, not spoken -- its buzzer plays tunes, not a voice. Its microphone rests while a GLOW routine runs | built, not yet run |
| the T-Deck | **hold the ball** at home | built |
| the Dial, the T-Display-S3 Pro, the T-Display-S3 AMOLED, the T5 E-Paper S3 Pro | -- no microphone | |
| the Cardputers | -- their microphones are not used yet | |
| the BOX-3 | its **wake word**, or a tap on its screen: Home Assistant's own voice assistant, with the daemon for a face. With the companion as its conversation agent, the daemon answers ([Home Assistant and the BOX-3](Home-Assistant-and-the-BOX-3)) | the box **runs**; the daemon as its agent built, not yet tried in a real Home Assistant |
| a phone hosting on its own | -- talking needs the companion on a computer | |
| away from home | talking and read aloud need home or the paired phone: the relay carries words, not a recording or a voice | |
| no network at all | an LLM630 behind a T-Embed, chosen with `BRAIN` down the cable | client built, not yet run: [docs/LLM630.md](https://github.com/CodeMusic/daemons-companion/blob/main/docs/LLM630.md) |

On a board, the back button stops the voice. **The daemon remembers**: tell it something, then ask about it -- it
remembers for fifteen quiet minutes, on that device, and nothing is written down. Ask *what should I do next?* and it
tells you your goal's one next step; otherwise it does not bring your goal up.

The app's SETTINGS, **WHO ANSWERS WHEN YOU TALK**, says plainly whether your words stay on your own machines or may go
to OpenRouter when your model is busy, and chooses the INDEX's voice: n8n's (the voice made for it, the default) or the
AI board's, each falling back on the other; and **THE TIINY**, its address, key and models. **WHO ANSWERS FIRST WHEN
YOU TALK** (C-211), in THE HUB card and a watch's settings, chooses the Tiiny, the AI board or n8n first, with a green
or red dot for each. **THE MIND** and **THE HUB'S ENDPOINTS** are under it in SETTINGS, and **THE MIND AT WORK** shows
every talk, write-up, dream and WHAT'S NEW span the house's mind has in hand
([The hub and its AI](The-hub-and-its-AI#the-mind-c-307)). The recording never leaves home.

**Every voice says DAEMONS as DAY-mons** (C-270). The words the companion hands a voice -- the AI board's and any other
in the house, and the INDEX voice through n8n -- have *daemon* and *daemons* respelled the way they are said, whatever
their case; the words shown and kept are never changed. DAEMONS' n8n workflows do the same for what their own voices
are handed.

## It sings

Every daemon has a song of its own from the game, and in the app it sings it.

- **Its own song** (C-710): play it from **ITS SONG** on the daemon's page or in the studio, or a daemon's **SONG** in
  the INDEX. Each verse it knows whole is sung in that daemon's own voice, over your game's instrument; a verse it is
  still learning plays as music.
- **"Sing your song about ..."** (C-740), said to it: the same melody, with new words about what you named. It may take
  up to a minute; if the singing is not ready by then, the words are spoken over the music instead.

The hub makes the singing at home, through the local cloud's singing door (`seer/singing`), which needs the Tiiny's
voice. The carried daemon's song is made at night; any part missing when you play it plays as music, and is sung next
time. A phone hosting on its own, or away from home, has the music alone. State: built; needs a current phone build.

## Or: the AI board in the house

With [the hub's AX630](The-hub-and-its-AI) found, hearing (Whisper), thinking (qwen2.5-0.5B) and the voice (MeloTTS)
all happen on it. If no board is free, or none has begun an answer in about two seconds, the talk goes to n8n below.
The board's voice cannot be cloned, which is why the INDEX keeps n8n's by default.

## What it takes

All on your own machines, and set up together by one script: on the always-on computer beside the hub (the
**local cloud**), from a clone of this repository, run `seer/bindSeer.sh`. It asks whether a Tiiny is plugged in and
which parts you want, then installs them and writes n8n's workflows to match ([`seer/README.md`](https://github.com/CodeMusic/daemons-companion/tree/main/seer)).

1. **n8n** with the companion's workflows (`daemon/talk` and `daemon/hear`, from `seer/n8n/`), in Docker.
2. **Speech to text** on that machine: the Tiiny's, or `seer/stt/` (MLX Whisper on port 8770) when you choose local
   models. Without it the daemon still answers, but has not heard you.
3. **A model**: LM Studio on that machine (asked for by name, `google/gemma-3-4b`), and optionally an OpenRouter key
   in n8n for when it is busy or down.
4. **The voice**: the INDEX voice on a Chatterbox server, which `daemon/voice` calls.
5. **The companion pointed at it**, in `server/config.json`:

   ```json
   "talk": { "url": "http://<your-n8n>:5678/webhook" }
   ```

   with the shared secret in the `DEX_SHARED_SECRET` environment variable (or `"secret"` in the file, which is never
   committed). See [Settings](Settings).

Name the n8n machine by an address that works wherever your computer is (a Tailscale name, for instance), and talk and
read aloud reach the voice from anywhere.

The server sends every recording on as a 16 kHz WAV, and hands a board the answer's voice as 16 kHz samples it streams
straight into its speaker (`server/src/machine/voice.ts`; needs `ffmpeg`, or macOS's own `afconvert`).

**Home Assistant uses the same talk.** As Home Assistant's conversation agent (C-142), the companion passes what was
said, and the few turns before it, to `daemon/talk`, saying the home is asking and asking for words only: Home
Assistant speaks the answer with its own voice pipeline. When the talk cannot be reached, the daemon says so in a line.
