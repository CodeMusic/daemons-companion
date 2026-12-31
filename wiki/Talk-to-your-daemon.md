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
no model at all (C-196). To write instead, see [Chat with your daemons](Chat-with-your-daemons).

## Where

| where | how | state |
|---|---|---|
| the phone | DAEMON, Yours: **hold the daemon** in its den (C-684) or **HOLD TO TALK** under it (with a daemon on your device); and **ASK THE GUIDE** in the LIBRARY's GUIDE, typed or held and spoken, once your save has found it (C-209) | built; needs a current phone build (`./bindCompanion.sh phone`) |
| the phone's lock screen | **TALK**, a lock-screen key or control: [hands free](#talk-hands-free) (C-739) | built; iOS 18 for the control |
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
| in writing | **DAEMON, CHAT**, on the phone, the iPad and the site ([Chat with your daemons](Chat-with-your-daemons), C-795) | built; needs a current phone build and hub |
| a phone hosting on its own | -- talking needs the companion on a computer | |
| away from home | in the app, talking and read aloud work through [the relay](Away-from-home). A board needs home or the paired phone: what a board asks the relay itself is words only, not a recording or a voice. When the hub cannot be reached, **the phone answers a board by itself** ([below](#the-phone-answers-a-board-by-itself)) | built, not yet tried on a phone |
| no network at all | an LLM630 behind a T-Embed, chosen with `KIT` down the cable | client built, not yet run: [docs/LLM630.md](https://github.com/CodeMusic/daemons-companion/blob/main/docs/LLM630.md) |

On a board, the back button stops the voice. **The daemon remembers**: tell it something, then ask about it -- it
remembers for fifteen quiet minutes, on that device. What you say to it on the phone is also kept, with its answer, in that
daemon's [CHAT](Chat-with-your-daemons) (C-795), until you delete it there; what is said to a board is not. Ask *what should I do next?* and it
tells you your goal's one next step; otherwise it does not bring your goal up.

The app's SETTINGS, **WHO ANSWERS WHEN YOU TALK**, says plainly whether your words stay on your own machines or may go
to OpenRouter when your model is busy, and chooses the INDEX's voice: n8n's (the voice made for it, the default) or the
AI board's, each falling back on the other; and **THE TIINY**, its address, key and models. **WHO ANSWERS FIRST WHEN
YOU TALK** (C-211), in THE HUB card and a watch's settings, chooses the Tiiny, the AI board or n8n first, with a green
or red dot for each. **THE MIND** and **THE HUB'S ENDPOINTS** are under it in SETTINGS, and **THE MIND AT WORK** shows
every talk, write-up, dream and WHAT'S NEW span the house's mind has in hand
([The hub and its AI](The-hub-and-its-AI#the-mind-c-307)). The phone turns
your recording into words itself where it can. In the app, with THE MIND's TALK ring at AT HOME or THIS PHONE, the recording goes no
further than that; at ANYWHERE, a phone that cannot hear by itself may use Apple's servers.

**Every voice says DAEMONS as DAY-mons** (C-270). The words the companion hands a voice -- the AI board's and any other
in the house, and the INDEX voice through n8n -- have *daemon* and *daemons* respelled the way they are said, whatever
their case; the words shown and kept are never changed. DAEMONS' n8n workflows do the same for what their own voices
are handed.

## TALK, hands free

**TALK** is a conversation on the phone without holding anything (C-739). The screen fills with a wave of what it hears.
Speak, then pause: the daemon answers aloud and listens again, remembering what was said. Tap the wave to end your turn
sooner. ✕ ends it, and so do two turns with nothing said. Put TALK on your lock screen from
[Host on your phone](Host-on-your-phone#9-sites-widget-settings-and-the-lock-screen).

Begin with one of these and it is done instead of answered:

| say | and |
|---|---|
| **paint** ... or **draw** ... | THE EASEL paints it |
| **sing about** ... | IT SINGS makes a song about it |
| **sing along**, **sing your song** | it sings its own song, as far as it knows it |
| **sing your song about** ... | its own song with new words about that ([It sings](#it-sings)) |
| **open** ... | that site or tab: *open the engine room* |
| **dream** ... | REVERIE makes a drift about it |

**Staying on the lock screen** (BETA, iOS 18 and later) is off until you choose it in WIDGET SETTINGS. With it on, the
TALK control listens and answers there, once for each press and without unlocking; anything in the table above waits
until you next open the app. With it off, the control opens the app on the wave from iOS 26 on. On iOS 18 to 25 it
cannot open the app, so it talks on the lock screen either way.
Talking there always goes through the hub, as **WHO ANSWERS WHEN YOU TALK** says: THE MIND's rings are the app's.

## It sings

Every daemon has a song of its own from the game, and in the app it sings it.

- **Its own song** (C-710): play it from **ITS SONG** on the daemon's page or in the studio, or a daemon's **SONG** in
  the INDEX. Each verse it knows whole is sung in that daemon's own voice, over your game's instrument; a verse it is
  still learning plays as music.
- **A line together** (C-491): in the LIBRARY's **BOOK OF QUOTATIONS**, **THE WHOLE SONG** sings every verse that
  is whole there, each by the daemon whose verse it is, and the chorus by the last of them. The book holds every daemon
  you own, as far as it knows its verse, and any you have called to its song in PLAY FREELY.
- **"Sing your song about ..."** (C-740), said to it: the same melody, with new words about what you named. It may take
  up to a minute; if the singing is not ready by then, the words are spoken over the music instead.

The hub makes the singing at home, through the local cloud's singing door (`seer/singing`), which needs the Tiiny's
voice. The carried daemon's song is made at night; any part missing when you play it plays as music, and is sung next
time. A phone hosting on its own, or away from home, has the music alone. State: built; needs a current phone build.

## The phone answers a board by itself

A watch or another board linked to your phone asks the hub first, through the phone. When the hub does not answer, the
phone does (C-197): it hears the recording itself, thinks with the endpoint of your own in **SETTINGS, THE MIND**, or
with Apple's model on an iPhone that has it, and says the answer in its own voice while the board shows the words. It
keeps to THE MIND's TALK ring. The next talk the hub can answer is the hub's again. ASK THE GUIDE still needs the hub.
State: built, not yet tried on a phone; needs a current phone build.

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
