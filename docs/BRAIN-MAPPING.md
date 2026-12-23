# THE BRAIN: the mapping for the headers pass (C-518)

*DRAFT, 2026-11-24. Step 1 of the nightly refactor (docs/BRAIN.md 10): research on both sides, then every AI file
mapped to its region with the reason. Step 2 is a review by another agent (section 6); step 3 is the night's plan,
put to the user on C-518. **Nothing here has been applied.***

**The headers pass changes comments only.** Each file below gets one line in its header naming its region and why, and
nothing else: no file moves, no name changes, no code. Its form:

```
// BRAIN: thalamus (relay, attend) -- picks which mind takes a thought, as the thalamus picks what reaches the cortex
```

`#` in Python and shell. **Where it goes**: directly after the C-290 line in a file that has one (that line must stay
first), otherwise first. A file mapped to **none** gets `BRAIN: none -- <what it is>`, so a later check can ask that
every MACHINE file says *something*.

## 1. The neuroscience and psychology, region by region

What each region does, the model it is named after, and what that implies for the code.

| region | what it does | the model and its source | what it implies here |
|---|---|---|---|
| **brainstem** | keeps the body alive without asking the cortex: breathing, heart, reflex arcs; its **ascending reticular activating system** keeps the cortex awake | Moruzzi & Magoun (1949), the reticular activating system | vitals and reflexes, and **keeping a model loaded** (arousal of the cortex) belong here |
| **hypothalamus** | homeostasis -- energy, temperature, drives -- and the **suprachiasmatic nucleus**'s day; the **sleep-wake switch** is a hypothalamic flip-flop (the VLPO against the arousal nuclei) | Saper, Chou & Scammell (2001), the sleep switch; the SCN as master clock | **deciding** whether to wake (by charge: an energy budget) is hypothalamic; *doing* it is the brainstem's. BRAIN.md 5.1 put `mayWake` in the brainstem: **this research moves the decision to the hypothalamus** |
| **thalamus** | relays nearly every sense to the cortex; its **reticular nucleus** gates what passes (the "searchlight" of attention) | Sherman & Guillery (2006), the thalamus as relay and driver; Crick (1984), the searchlight hypothesis | choosing where a signal goes, and holding or dropping it, is thalamic. *Caveat*: in the brain the gate is opened by the basal ganglia's disinhibition, so routing and action selection touch |
| **salience network** (anterior insula, dorsal anterior cingulate) | decides what matters now and switches the brain between networks; the **insula** senses the body from inside (interoception); the **dACC** monitors conflict and errors | Menon & Uddin (2010), the salience network; Craig (2002), interoception; Botvinick et al. (2001) and Carter et al. (1998), conflict and error monitoring | System One's typed appraisal; **a ledger of the brain's own load is interoception**; **detecting that the agent is stuck in a loop is dACC error monitoring** -- the salience network needs a `monitor` verb BRAIN.md does not yet have |
| **amygdala** | fast, crude emotional appraisal; the "low road" from the thalamus | LeDoux (1996), the two roads | affect tags and the quick read of the person; the daemon's *feelings themselves* stay psychology (decided) |
| **prefrontal cortex** | deliberation, planning, goals held over time; **working memory** (the central executive and its buffers) | Baddeley & Hitch (1974); Miller (1956) and Cowan (2001) on its limits; Fuster (2004), the perception-action cycle | the slow mind; **building a prompt is filling working memory**; pruning history is its decay |
| **language areas** | Wernicke's understands, Broca's produces, the **arcuate fasciculus** joins them (hear, then say) | the Wernicke-Geschwind model (Geschwind 1970), simplified but standard; Levelt (1983), self-monitoring and repair of speech | generation is Broca's; a pipeline from hearing to speaking is a *pathway*, not a region |
| **auditory cortex** | from sound to words; listeners **restore** a missing phoneme from what the word should be | Warren (1970), phonemic restoration | correcting what an ear heard against the known lexicon is auditory cortex doing top-down restoration |
| **visual cortex** | from light to objects; **mental imagery runs on the same areas** | Kosslyn (1994), imagery | `see` and `imagine` share a region: making a picture is visual imagery |
| **motor cortex (speech)** | articulation: the plan for the mouth | Levelt (1989), from formulation to articulation | respelling a word so a voice says it right is articulatory planning; practised lines are motor programs |
| **hippocampus** | binds episodes fast; **replays them in sleep** so the cortex learns slowly; **place cells** build a map of space | McClelland, McNaughton & O'Reilly (1995), complementary learning systems; O'Keefe & Nadel (1978), the hippocampus as a cognitive map | the night's memory and the fold's dream are consolidation; **pathfinding is the hippocampus's spatial map** -- BRAIN.md 5.6 needs a `navigate` verb |
| **basal ganglia** | select one action among competitors: the direct pathway's go, the indirect's no-go, the hyperdirect's stop; dopamine signals reward prediction error; habits are chunked here | Mink (1996); Redgrave, Prescott & Gurney (1999), "a vertebrate solution to the selection problem"; Schultz, Dayan & Montague (1997); Graybiel (1998) | named actions with go, ask, no-go; a manifest is the repertoire |
| **cerebellum** | forward models: predicts the result of a movement and corrects the error; timing | Wolpert, Miall & Kawato (1998); Ito (2008) | latency and reliability per host; speech pacing; **correcting a malformed command** is motor error correction |
| **corpus callosum** | joins the two hemispheres | Gazzaniga (2000), the split brain | the link between two machines that make one brain (the Zero and its Kit) |
| **default mode network** | active when nothing is asked: the self, reflection, imagining | Raichle et al. (2001) | later: the daemon's idle thoughts |

**What the research changes in BRAIN.md** (proposed; written there only when the review agrees):

1. The sleep-wake **decision** moves to the hypothalamus (5.2); the brainstem keeps the doing (5.1).
2. The salience network gains **`monitor`** (the dACC: stuck, looping, wrong) beside `appraise`, and interoception
   (the insula: the brain's own load).
3. The hippocampus gains **`navigate`** (place cells, a map, a path).
4. Keeping a model loaded is the brainstem's **arousal** (`wake` already covers it).
5. A file that only chains regions -- hear, think, say -- is a **pathway** (a white-matter tract), not a region. One
   word for it: `pathway`.

## 2. The machine-learning side: what each kind of code actually is

| our code does | its name in computer science | sources | the region it matches, and how well |
|---|---|---|---|
| ordering minds by power x reliability x free, falling through | **routing and cascades**; mixture-of-experts gating | Shazeer et al. (2017), sparsely-gated mixture of experts; Chen, Zaharia & Zou (2023), FrugalGPT's cascade | thalamus: a learned relay. Close |
| asking a second mind when the first is late | **hedged requests** | Dean & Barroso (2013), "The Tail at Scale" | thalamus with the cerebellum's timing. Close |
| `(ok + 1) / (n + 2)` | **Laplace's rule of succession**, the mean of a Beta posterior | -- | cerebellum: a forward model of success. Exact in spirit |
| typed questions answered with probabilities | a **discriminative classifier** with calibrated outputs, against a generator | JEV.md | salience network. Close |
| the self, the month, yesterday written into the prompt | **context construction**, working memory as a window | -- | prefrontal (hold). Close |
| embeddings over the month and the shelf | **retrieval-augmented generation** | Lewis et al. (2020) | hippocampus (recall). Close |
| the night's summary, the fold's dream | **replay and consolidation**; summarisation as compression | Kumaran, Hassabis & McClelland (2016), complementary learning systems revisited for AI | hippocampus (consolidate). The closest match on this page: the AI literature took it from this very model |
| a manifest of tools, a call checked against it | **tool use / function calling** | Schick et al. (2023), Toolformer; Yao et al. (2023), ReAct | basal ganglia (select, act). Close |
| detecting a loop from the trajectory, self-critique | **self-reflection and error detection** | Shinn et al. (2023), Reflexion | salience network (monitor, the dACC). Close |
| correcting ASR against the lexicon | **contextual biasing**, hotword boosting | -- | auditory cortex (restoration). Close |
| a fixed line's voice kept and replayed | **memoisation, a cache** | -- | motor programs (practised). Loose: a cache is not learning |
| ffmpeg, WAV conversion, file export | **codecs and I/O** | -- | **none**. Forcing a region on a codec would be decoration, which the project's own rule forbids (colour carries the argument, never decorates it) |

**Where the metaphor should stop.** A region name is earned when the code does what the region does *in kind*, not
when it merely sits nearby. Codecs, caches of files and exports get `none`. This keeps the brain an argument, not a
skin.

## 3. The mapping, file by file

Strength: **A** the match is in kind and well sourced; **B** defensible, with a named alternative; **C** a stretch, for
the reviewer to decide. `split` marks a file that holds two regions and should be split on a later night (not now).

### 3.1 The companion's server, `server/src/machine/`

| file | region (verbs) | reason | alternative | strength |
|---|---|---|---|---|
| `thoughtroute.ts` | thalamus (relay, attend) | orders the minds and falls through, hedged: a relay deciding what reaches which cortex | basal ganglia (selection among competing channels, Redgrave 1999). Its reliability history is the cerebellum's: `split` | A |
| `tiinyfirst.ts` | thalamus (relay, gate) | the Tiiny first, the boards when it is away: the relay's order and its gate | -- | A |
| `talkjobs.ts` | thalamus (attend) | the device in the hand first: priority is attention | prefrontal (a queue as a buffer) | B |
| `procmesh.ts` | thalamus (relay) and the connectome | routes processing jobs by the same score; keeps the nodes | none (much of it is ffmpeg, not thought) | B |
| `discover.ts` | thalamus (the connectome) | finds the AX630C hosts and keeps those that answer | none (service discovery) | B |
| `endpoints.ts` | the connectome and the ring | each endpoint is a host; `atHome` is the blood-brain barrier | -- | A |
| `mindlog.ts` | cerebellum (learn, predict) | each talk's timing kept so a slow mind is covered at once: a forward model | -- | A |
| `tasks.ts` | salience network (interoception) | the ledger of every piece of work is the brain sensing its own load; the thalamus reads it as `free` | thalamus; none (observability for THE ENGINE ROOM) | C |
| `schedule.ts` | hypothalamus (clock) | work given a time: the SCN's day | prefrontal (prospective memory, a plan to act later) | B |
| `tiinykeep.ts` | brainstem (wake) | keeps the Tiiny's models loaded: the reticular activating system keeping the cortex awake | hypothalamus | A |
| `tiiny.ts` | host: the Tiiny -- cortex.prefrontal (background) and cortex.language (quick) | its two thinkers are the slow mind and the talker | -- | A |
| `module.ts` | the neurocortical bridge (AX630C) -- cortex.language, .auditory, .motor | the Module LLM's OpenAI-shaped door | -- | A |
| `stackflow.ts` | the neurocortical bridge (StackFlow) | the module's own protocol; `firstSentences` is the cerebellum's tempo | `split` later (tempo) | A |
| `house.ts` | cortex.language, .auditory, .motor on the house's AX630C boards | one talk a module, LATE to the caller | it also gates: a small thalamus inside, `split` | B |
| `llmtalker.ts` | cortex.language (speak) | one meeting turn from any endpoint | -- | A |
| `ollama.ts` | a door in and out (Home Assistant), to cortex.language | Home Assistant is one more speaker and listener | pathway | B |
| `hotwords.ts` | cortex.auditory (hear: restoration) | what an ear heard, corrected toward the lexicon, as listeners restore a phoneme | -- | A |
| `say.ts` | cortex.motor (voice: articulation) | DAEMON respelled so it is said DAY-mon: articulatory planning | -- | A |
| `voice.ts` | cortex.motor (voice) | the efferent path to a handheld's speaker | none (conversion and a shelf) | B |
| `voicebank.ts` | cortex.motor (practised lines) | a fixed line said again at once, in the same voice: a motor program | basal ganglia (habit); none (a cache) | B |
| `comfy.ts` | cortex.visual (imagine) | a picture made from words is visual imagery | -- | A |
| `songs.ts` | cortex.motor (singing) | the daemon's song sung on the music door | cortex.auditory (auditory imagery) | B |
| `sleeptracks.ts` | cortex.auditory (imagine) | a sleep piece made from a recipe | none (a render and three files) | C |
| `sleepexport.ts` | none -- an export (ffmpeg) | -- | -- | A |
| `drifts.ts` | none -- a library of files | -- | -- | A |
| `wav.ts` | none -- a codec | -- | -- | A |
| `brain/signal.ts` | the interface itself | already says so | -- | A |

### 3.2 THE HANDS, `server/src/site/`

| file | region | reason | strength |
|---|---|---|---|
| `jobs.ts` | basal ganglia (repertoire) | only the named jobs run, each argument checked: the repertoire, and no-go for anything else | A |
| `hands_main.ts` | basal ganglia (act) on the Mac | dials out, runs the job, reports | A |

### 3.3 The phone, `app/platform/`

| file | region | reason | alternative | strength |
|---|---|---|---|---|
| `mesh.ts` | thalamus (the phone's) | routes HEARD, THOUGHT and SAID by ring, hedged | -- | A |
| `mind.ts` | host: the phone -- cortex.language, .auditory, .motor | Apple's on-device model, hearing and voice | -- | A |
| `endpoint.ts` | the connectome and the ring | an endpoint called from the phone; at home or not | -- | A |
| `lend.ts` | host: the phone as a MESH node | lends its thinking by its settings | -- | A |
| `watchTalk.ts` | thalamus (the phone's) | a watch's talk answered here when the hub does not, by ring (C-197) | -- | A |
| `rendering.ts` | none -- delivery of a voice made elsewhere | -- | cortex.motor | B |
| `voiceFile.ts`, `sleepFile.ts`, `local.ts` | not in the pass: files and hosting, not AI | -- | -- | -- |

### 3.4 The firmware

| file | region | reason | alternative | strength |
|---|---|---|---|---|
| `firmware/pizero/src/kit/kit.h`, `kit.cpp` | corpus callosum (the Zero and its Kit), with its thalamus choice (`Via`) and the Kit's vitals | the pair's link and what the Zero knows of the other half | `split` later | B |
| `firmware/pizero/src/kit/policy.h`, `policy.cpp` | hypothalamus (the sleep-wake decision) | may the Kit wake, by the charges: an energy budget, a homeostatic switch (Saper 2001) | brainstem, as BRAIN.md 5.1 first said | A |
| `firmware/pizero/src/kit/stackflow.h`, `stackflow.cpp` | the neurocortical bridge (C++) | StackFlow's JSON over the cable | -- | A |
| `firmware/llm630/kitd.py` | brainstem (vitals) on the Kit | its cell, heat and hotspot | -- | A |
| `firmware/esp32/src/kit.h`, `kit.cpp` (`brain.*` until night 4) | the neurocortical bridge (ESP32), with the thalamus's fallback | the handheld's offline turn on the LLM630 when no server answers. *Its name, BRAIN, was too wide*: renamed on night 4 (section 9) | -- | A |
| `firmware/esp32/src/talk.cpp` | a pathway: ears to mouth (a talk turn) | records, sends, plays the answer | thalamus | B |

### 3.5 The local cloud, `seer/`

| file | region | reason | strength |
|---|---|---|---|
| `seer/stt/whisper_server.py` | cortex.auditory (hear) on roverbyteseer | speech to text | A |
| `seer/tiiny-voice/tiiny_voice_stream.py` | cortex.motor (voice) | the Tiiny's voice streamed | A |
| `seer/n8n/make_workflows.py` | a pathway: the arcuate fasciculus (hear, think, say) | `daemon/talk` and `daemon/hear` chain the regions | B |
| `seer/litellm/install.sh` (and its config) | thalamus (roverbyteseer's relay of model names) | LiteLLM relays a name to a backend | B |

### 3.6 DAEMONS, `ai/` (a second night: a different repository)

| file | region | reason | strength |
|---|---|---|---|
| `ai/inplay_beat.py` | brainstem (vitals: the heartbeat) | a beat to the hub every few seconds, the save and the screen | A |
| `ai/airun.sh` | basal ganglia (act) | a job THE HANDS run: the playtester's whole body started and stopped | B |
| `ai/n8n/push.py` (its workflows) | cortex doors on roverbyteseer: look (visual), sprite (imagine), voice (motor), health (brainstem), chat (language) | each workflow is one verb | B |

### 3.7 The playtester, `engineAi` (a third night: our fork, its own branch)

The harness already thinks in these terms: a trait self, a dream per fold, a fast feeling layer. Its mapping:

| file | region | reason | strength |
|---|---|---|---|
| `server/src/ai/mind.js` | thalamus | which mind plays: the hub, the Tiiny, seer, OpenRouter (paid, never automatic: the ring) | A |
| `server/src/ai/promptBuilder.js` | cortex.prefrontal (hold) | the prompt is working memory, filled each turn | A |
| `server/src/ai/historyProcessor.js` | cortex.prefrontal (hold: decay) | what falls out of the window | B |
| `server/src/ai/tools.js` | basal ganglia (repertoire, act) | the agent's actions; its failed-sequence check is the cerebellum's, `split` | A |
| `server/src/ai/salvageToolCall.js` | cerebellum (error correction) | a malformed command repaired before it is lost | B (Levelt's repair) |
| `server/src/ai/localPath.js` | hippocampus (navigate) | a path over the map, on this machine: place cells | A |
| `server/src/ai/chatBridge.js`, `core/openaiClient.js` | a synaptic pathway (a protocol adapter) | the Responses API spoken over chat; any endpoint | B |
| `server/src/core/dream.js` | hippocampus (consolidate) | what the fold leaves behind | A |
| `server/src/core/feelings.js` | MIND (psychology): the fast affect layer, read by the salience network | feelings stay psychology (decided) | A |
| `server/src/core/trajectory.js` | salience network (monitor: the dACC) | a loop seen in the trajectory, which the current state alone could not show | A |
| `server/src/core/playtest.js` | cortex.prefrontal (judge) | the agent asked what it thought of the place | B (default mode) |
| `server/src/core/backchannel.js` | a door in: a second channel to the agent | it steers without being the game or a person | C |
| `server/src/core/gameLoop.js` | a pathway: the perception-action cycle (Fuster) | the whole turn, sense to act | B |
| `server/src/core/progress.js`, `progressTracker.js` | cortex.prefrontal (goals held) | objectives met and to come | C (hippocampus: episodes) |
| `firered_bridge/` (its `__init__.py`) | the senses: transduction | the game's state read out of RAM; the Lua socket is its nerve | A |
| `server/src/services/screenshotService.js` | the senses: the eyes | the screen, beside RAM | A |

## 4. The night's scope, proposed

**Night 1 -- the companion only**: sections 3.1 to 3.5, about forty files, one comment line each, in one commit,
with the server's tests and the Pi build's checks run after. **Night 2** -- DAEMONS' `ai/`. **Night 3** -- `engineAi`.
The changes to BRAIN.md (section 1's list) go in with night 1, if the review agrees. Nothing is moved or renamed on any
of these nights.

## 5. What is not decided here

The `split` files, the rename candidates (`firmware/esp32/src/brain.*`), the folders the regions might one day have:
all of them wait for the architecture and plan review the user checks off after the headers.

## 6. The review (2026-11-24): GO WITH CHANGES

A second agent, from both computer science and psychology, read the code and this mapping cold. Its verdict: **the
skeleton is sound** -- routing, timing, the bridges, the hosts and the repertoire match what the code does, and the
strongest rows (thoughtroute, tiinyfirst, mindlog, comfy, whisper_server, policy, stackflow) earn their names -- **but
about a third of the rows failed this page's own test**: caches, codecs, proxies, ledgers and installers given regions,
and music generation called singing. **Sections 1 to 3 above are kept as they were written, for the record; this
section supersedes them where they differ.**

**What it found wrong in the research** (to correct in BRAIN.md on night 1):

- *Seven things, as Baddeley put them* (BRAIN.md 5.5): seven is Miller (1956), about four is Cowan (2001); Baddeley gave
  the components, not the number.
- *LeDoux's two roads and Kahneman's two systems are the same idea* (BRAIN.md 2): an analogy, not an identity. The
  low road is contested (Pessoa & Adolphs 2010); LeDoux since 2015 calls these survival circuits, not feelings, which
  supports keeping feelings in psychology. System 1 and 2 are Stanovich & West's terms (2000).
- Wernicke-Geschwind is classic but superseded by the dual-stream model (Hickok & Poeppel 2007); Sherman & Guillery's
  higher-order relays, cortex to cortex, fit routing between minds better than the sensory relay does.
- Interoception is the body's state, not the brain's processing load (and BRAIN.md already puts load in `vitals`).
  RoverByte's *proprioception* mode is interoception in standard usage: keep the word, say so.
- The wake decision in the hypothalamus is **right**, but needs the energy link: orexin (Yamanaka et al. 2003; Sakurai
  2007).
- Computer science: thoughtroute is a hand-weighted scheduler with failover (close to weighted least-connections), **not
  mixture-of-experts gating**; FrugalGPT's cascade runs cheap-first, the other way; C-480's resting rule is a circuit
  breaker (Nygard); a nightly summary is memory compression or reflection (Park et al. 2023; MemGPT), not
  weight-training replay; LLM probabilities are not calibrated by default (Kadavath et al. 2022); `hotwords.ts` is
  post-ASR fuzzy correction (closer to Ganong's lexical effect, 1980), not contextual biasing; THE HANDS is an allowlisted
  job runner, and the model-picks-a-command shape is `commands.ts`.

**The header line, made checkable.** `// BRAIN: <head> [(<verbs or regions>)] -- <reason>` on one line of at most 120
characters. The head is exactly one of `signal.ts`'s REGIONS keys (`thalamus`, `basal_ganglia`, `cortex.motor`, ...),
or `host <name>`, `bridge`, `pathway`, `connectome`, `interface`, `none`. Verbs must be that region's in REGIONS; a
`host` line lists region keys. Placed after a `// C-290:` line, a shebang or `#pragma once`; otherwise first. Every
reason technical, nothing personal (the companion is public).

### Night 1, final (about fifty lines, one companion commit, comments only)

| file | BRAIN line (head and verbs) | changed by the review |
|---|---|---|
| `machine/thoughtroute.ts` | `thalamus (relay, gate)` | was relay, attend |
| `machine/tiinyfirst.ts` | `thalamus (relay, gate)` | |
| `machine/talkjobs.ts` | `thalamus (attend)` | |
| `machine/procmesh.ts` | `thalamus (relay)` -- the thought half; the ffmpeg half is load balancing | reason narrowed |
| `machine/discover.ts` | `connectome` | was thalamus |
| `machine/endpoints.ts` | `connectome` | |
| `machine/mindlog.ts` | `cerebellum (learn, predict)` | |
| `machine/tasks.ts` | `none` -- THE ENGINE ROOM's ledger | was interoception |
| `machine/schedule.ts` | `cortex.prefrontal (plan)` -- prospective memory (Burgess, Scott & Frith 2003) | was hypothalamus |
| `machine/tiinykeep.ts` | `brainstem (wake)` -- arousal, on demand | |
| `machine/tiinyhealth.ts` | `none` -- how the Tiiny's own computer is, for THE HUB card | |
| `machine/tiiny.ts` | `host tiiny (cortex.prefrontal, cortex.language, cortex.auditory, cortex.motor)` | all four |
| `machine/module.ts` | `host ax630c-module (cortex.language, cortex.auditory, cortex.motor)` | was bridge |
| `machine/stackflow.ts` | `bridge` -- StackFlow | |
| `machine/house.ts` | `host house-ax630c (cortex.language, cortex.auditory, cortex.motor)` | |
| `machine/llmtalker.ts` | `cortex.language (speak)` | |
| `machine/hotwords.ts` | `cortex.auditory (hear)` -- lexical correction | reason |
| `machine/say.ts` | `cortex.motor (voice)` -- phonological encoding | |
| `machine/comfy.ts` | `cortex.visual (imagine)` | |
| `machine/ollama.ts`, `voice.ts`, `voicebank.ts`, `wav.ts`, `sleepexport.ts`, `drifts.ts`, `mesh_worker_main.ts` | `none` -- an adapter, a converter, a cache, a codec, an export, a library, an ffmpeg node | four were regions |
| `machine/songs.ts`, `sleeptracks.ts` | **WAIT**, or `cortex.auditory (imagine)` if that verb is added | was motor / auditory |
| `machine/brain/signal.ts` | `interface` | |
| `commands.ts` | `basal_ganglia (select)` -- rules first, then the model, checked against a list | added |
| `site/jobs.ts` | `basal_ganglia (repertoire)` | |
| `site/hands_main.ts` | `basal_ganglia (act)` -- `act` a simplification | |
| `app/platform/mesh.ts` | `thalamus (relay, gate)` | verbs |
| `app/platform/mind.ts` | `host phone (cortex.language, cortex.auditory, cortex.motor)` | |
| `app/platform/endpoint.ts` | `connectome` | |
| `app/platform/lend.ts` | `host phone` -- lent to THE MESH | |
| `app/platform/rendering.ts` | `none` | |
| `firmware/pizero/src/kit/kit.h`, `kit.cpp` | `host kit (cortex.language, cortex.auditory, cortex.motor)` -- driven from the Zero | was corpus callosum |
| `firmware/pizero/src/kit/policy.h`, `policy.cpp` | `hypothalamus (drives)` -- the wake decision, by charge | was brainstem in BRAIN.md |
| `firmware/pizero/src/kit/stackflow.h`, `stackflow.cpp` | `bridge` | |
| `firmware/pizero/src/pages/talk.cpp` | `pathway` -- the Zero's route choice (`Via`, `mayWake`) | added |
| `firmware/llm630/kitd.py` | `brainstem (vitals)` | |
| `firmware/esp32/src/kit.h`, `kit.cpp` | `bridge` -- no fallback here; **`host kit` since night 4** (section 9) | reason |
| `firmware/esp32/src/talk.cpp` | `pathway` -- its route choice (home, phone, cable, LLM630) is the board's thalamus | reason |
| `seer/stt/whisper_server.py` | `cortex.auditory (hear)` | |
| `seer/tiiny-voice/tiiny_voice_stream.py` | `none` -- a keyed proxy | was motor |
| `seer/tiiny-voice/tiiny_health.py` | `none` -- how the Tiiny's own computer is | |
| `seer/tiiny-voice/tiiny_read.sh` | `none` -- reads it over SSH for `tiiny_health.py` | |
| `seer/n8n/make_workflows.py` | `pathway` -- hear, think, say | no arcuate |
| `seer/make.py` | `thalamus (relay)` -- writes LiteLLM's names and fallbacks | added |
| `seer/sleep-sounds/sleep_sounds.py` | `none` -- a keyed door | added |

**Dropped**: `seer/litellm/install.sh` (an installer). **Later nights**: `meetsafe.ts` (`monitor`), `library/guideask.ts`
(retrieval), DAEMONS' `ai/` (night 2), `engineAi` with `fog_of_war.py`, the costs and the state manager (night 3).

**BRAIN.md with night 1**: the wake decision to 5.2 with orexin, by `drives` (no new verb); arousal noted under `wake`;
the `pathway` category and the header grammar; Baddeley's seven corrected; the two roads softened to an analogy; `act`
called a simplification. **`monitor`, interoception and `navigate` wait for night 3**, where their files are. **Any verb
added to `signal.ts` is a code change and its own line on a night's plan, never slipped into the comment pass.**

**After the edit, before the commit**: the server's tests, the app's typecheck, the Pi build's checks, the ESP32's
compile, and a grep that every listed file has exactly one `BRAIN:` line.

## 7. Night 2 (2026-11-24): DAEMONS' `ai/`, reviewed cold, GO WITH CHANGES

The review turned all three proposed regions into `none`: each failed the earned-metaphor test night 1 set.

| file | BRAIN line | why |
|---|---|---|
| `ai/inplay_beat.py` | `none` -- a presence beat to the hub | it reads none of the body's state (what earned `kitd.py` its vitals); it sends the save and the screen when they change: an export |
| `ai/airun.sh` | `none` -- a launcher | starts and stops the run's processes; no signal passes through it. The playtester's `host` line belongs on night 3, in `engineAi` |
| `ai/litellm/config.yaml` | `none` -- LiteLLM's proxy | its fallbacks are off by design (a second LM Studio slot evicts the first), so it is a name table and a protocol translation, not a relay. `seer/make.py` keeps `thalamus (relay)`: it writes real failover chains |
| `ai/litellm/install.sh`, `ai/n8n/push.py` | dropped | an installer, a deploy tool |
| `ai/n8n/README.md` | a BRAIN column | health `brainstem (vitals)` (it only probes the model servers), look `cortex.visual (see)`, sprite `cortex.visual (imagine)`, voice `cortex.motor (voice)` (it shapes the line and the prosody), chat `none` (a pass-through shim), talk moved to the companion (`pathway`); the public relays `none` |

**Found on the way**: the playtester's voice path (`/speak` -> `daemon/voice` -> the voice) never respells DAEMON as
DAY-mon (DAEMONS T-618). **Left for night 3**: `tools/ai_models.py` (it writes the LiteLLM table: `none`) and
`bindDaemons.sh --ai` (a launcher), with `engineAi`.

## 8. Night 3 (2026-11-24): the playtester, reviewed cold, GO WITH CHANGES

engineAi 663afbf (27 files) and DAEMONS b544403e (`tools/ai_models.py`). The lines that earn a region:

| file | BRAIN line |
|---|---|
| `server/src/ai/mind.js` | `thalamus (relay, gate)` -- which mind plays, first well; paid never automatic |
| `server/src/ai/promptBuilder.js` | `cortex.prefrontal (hold)` -- the context built fresh each turn |
| `server/src/ai/tools.js` | `basal_ganglia (repertoire, act, stop)` -- the actions; a just-failed move refused (inhibition) |
| `server/src/ai/localPath.js` | `hippocampus (navigate)` -- a route over the remembered map |
| `firered_bridge/fog_of_war.py` | `hippocampus (encode)` -- the tiles seen, kept per map: a map built from experience |
| `server/src/core/gameLoop.js` | `pathway` -- the perception-action cycle |

**`none`**: `chatBridge.js` and `openaiClient.js` (adapters), `historyProcessor.js` (context hygiene, not decay),
`salvageToolCall.js` (a parser), `trajectory.js` (a digest that never judges), `playtest.js` (a ledger), `backchannel.js`,
`progress.js`, `progressTracker.js`, `socketHub.js`, `pythonService.js`, `screenshotService.js` (a codec),
`stateManager.js`, `markdownFormatter.js`, the accounting, `server/index.js`, `firered_bridge/__init__.py`,
`firered_mgba_bridge.py`, the Lua socket, `tools/ai_models.py`. **No line**: `feelings.js` and `dream.js` (MIND: the
dream is a mood, not consolidation), configuration and constants, `bindDaemons.sh`.

**The review changed six rows**: dream.js, trajectory.js, playtest.js, historyProcessor.js and openaiClient.js away
from regions, and `stop` added to tools.js. **Verbs**: `navigate` added (localPath.js earns it); `monitor` waits for a
file that computes conflict or error; no interoception verb. **Found on the way**: nothing sets `OPENAI_MAX_RETRIES`
though a comment says `--ai` does (DAEMONS T-619); `mind.js` counts a 502 as a mind that is up (T-620).

**Every AI harness in the three repositories now carries its line.** What is left is the architecture and plan review
(BRAIN.md 10): the `split` files, the renames, the region folders -- for the user to check off.

## 9. Night 4 (2026-11-29): the user's two FIRST picks, reviewed cold, GO WITH CHANGES

The first night planned from THE BRAIN's Nights, the page where the user ticks and ranks what is left. Two items were
marked *first*; the night held those two.

**b1, the check** (`server/test/layout.test.ts`, *THE BRAIN's header lines*). Every `BRAIN:` line in a code file
(column 0, so a quotation of the grammar never counts) is read by BRAIN.md 8's grammar: the head before any
parentheses, split at the first ` -- ` (several reasons hold parentheses of their own), its words a region's verbs, or
regions for `host` and `pathway`, none for `bridge`, `connectome`, `interface` and `none`; one line a file, where a
header begins, 120 characters at most. LAYOUT.md's MACHINE row must each carry one; its MIND row, and everything in
`psyche/`, `damagotchi/` and `lifemanagement/`, never. Lines other lanes added after night 1 are why the check exists:
it found nine.

| file | was | now | why |
|---|---|---|---|
| `server/src/machine/pibuilds.ts` | `basal ganglia (act)` | `none -- storage: THE SHELF ...` | a build store; nothing selects or acts. Not a region's name either |
| `server/src/machine/seeing.ts` | `visual (see)` | `cortex.visual (see)` | the head's spelling |
| `server/src/psyche/photovoice.ts` | `cortex (speak)` | no line | MIND, by its own words: the mind keeps its psychology |
| `server/src/machine/tiiny.ts` | no reason | `... -- its OpenAI door` | the grammar wants one |
| `reverierenders.ts`, `library/bookrecordings.ts`, `app/state/me.ts` | none | `none` | ffmpeg, ffmpeg, who this phone is |
| `songs.ts`, `sleeptracks.ts` | waiting on `imagine` | `none` -- a shelf | *the review*: they keep pieces made at the music door, as `musicdoor.ts` (`none -- a door`) asks for them. When v1 adds `cortex.auditory`'s `imagine`, that night decides the three together, against `comfy.ts`'s `cortex.visual (imagine)` |

**r1, the rename.** `firmware/esp32/src/brain.{h,cpp}` are `kit.{h,cpp}`: `kitLoad`, `kitSet`, `kitConfigured`,
`kitDescribe`, `kitTurn`. The LLM630 Compute Kit is the host the connectome calls `kit`, and the Pi Zero's files for
the same host are `kit/`. Its line is `host kit (cortex.language, cortex.auditory, cortex.motor) -- driven from the
T-Embed`, the Zero's regions in the Zero's order. **This reverses night 1's `bridge`**: the ESP32 file holds the
StackFlow protocol *and* the whole turn (hear, answer, say), which the Zero keeps in two files, and the larger role
names it. Weighed and passed over: `llm630link.cpp` (a second name for one host) and `stackflow.cpp` (the protocol
only).
- **The cable command** is `KIT tcp <host>[:port] | uart | off`. `BRAIN` still works and is answered in the word it
  was sent in, so anything that reads "BRAIN ..." keeps reading it. `KIT` matches only alone or followed by a space.
- **The flash namespace stays `"brain"`**, with a comment: renaming it would make every flashed handheld forget its link.
- **The screen's words are unchanged** ("The offline brain did not answer", DRAFT): words a player reads are the user's
  (as r2 says of THE MIND), so they wait for r2 or the user.
- TODO.md's C-76 and C-461 rows still name `brain.cpp`: they are Redmine's mirror and stay as history.

## 10. Night 5 (2026-11-30): three SOON picks, reviewed cold, GO WITH CHANGES

**s1, one cerebellum.** `thoughtroute.ts` kept its own forward model in module maps (each mind's last twenty
outcomes, last twenty answer times, last failure); `signal.ts` had a second, `Cerebellum`. Now there is one: the
router's `record`, `speedOf`, `reliabilityOf` and `forgetHistory` are the same calls over an exported `cerebellum`, its
region `cortex.language` (BRAIN.md 5.5 lists "a dream, a write-up" there), and `thoughtroute.ts` only routes, its line
still `thalamus (relay, gate)`. *The review's three gaps, closed*: `learn` takes the moment (`at`), which the
cool-down reads; a time is kept only with a success that has one; `forget()` clears the failures too. To keep the
router exact, the Cerebellum now keeps outcomes and answer times as two windows of twenty; **`relay`'s window changes
with it**: after a run of failures, older answer times are still there (brain.test passes unchanged). Research: the
cerebellum as a forward model of outcome and timing (Wolpert, Miall & Kawato 1998; Ivry & Keele 1989); in ML terms a
per-arm success estimate with a Beta(1,1) prior and a median latency. `mindlog.ts` (the talk traces kept for THE MIND's
page) is unchanged: it persists and reports.
- **For b2**: the router keys minds by their names ("the Tiiny (quick)"), a host is `tiiny`. Joining the router to the
  relay has to join the names too, or one host keeps two histories.

**v1, `imagine` on `cortex.auditory`.** Auditory imagery recruits the auditory belt (Halpern & Zatorre 1999; Zatorre &
Halpern 2005; Kraemer et al. 2005); text-to-music (ACE-Step) is text-to-image's twin, and `comfy.ts`'s
`cortex.visual (imagine)` the precedent.

| file | line | why |
|---|---|---|
| `server/src/machine/musicdoor.ts` | `cortex.auditory (imagine)` (was `none`) | words in, a piece out, as `comfy.ts` |
| `server/src/machine/songs.ts`, `sleeptracks.ts` | `none` -- a shelf (unchanged) | *the review*: their job is keeping files (ids, ffmpeg, three files, the oldest let go). That each repeats the door's make, poll and fetch is duplication to fix by calling `musicdoor.ts`, not a region |
| `seer/sleep-sounds/sleep_sounds.py` | `none` (unchanged) | a keyed proxy; ACE-Step itself, like ComfyUI, is not our code |

**l1, the last lines.** `server/src/meetsafe.ts`: `none -- a filter` (proposed `basal_ganglia (stop)`; *the review*:
`stop` is the whole body halting at once (5.7), a refused line is fixed rules, checks a player's typed text too, and a
MIND file imports it). `library/guideask.ts`: no line, MIND. `server/src/together.ts`, found by the review: it asks the
module for each turn of a meeting, filters it and falls back to a written line, a sibling of `damagotchi/dialogue.ts`:
put in LAYOUT.md's MIND row, so the check keeps a line off it.

## 11. Night 6 (2026-11-30): b2, the router behind the relay, reviewed cold, GO WITH CHANGES

**Before**: two thalami -- `signal.ts`'s `relay` (the ring, the score, sequential, called by nobody) and
`thoughtroute.ts`'s `order`, `choose` and `think` (the score, the gate's policy, hedged, called by every write-up).
**After**: one. `signal.ts` gains `relayThrough` (hosts asked in the order given, with the router's hedge, `tried`,
`fell` and `stopped`, line for line); `relay` is `candidates` then `relayThrough`. In `thoughtroute.ts` a write-up is a
`cortex.language` signal and a mind a host (`world` when `home === false`, else `home`) that carries its own `Mind`:
- `order` is `candidates` of a `world` signal; `candidates` now computes the score in the router's arithmetic
  (`power x p x (1 / (1 + holds))`) so a tie can never fall differently.
- `choose` uses `candidates` only as the ring's gate (a private job's signal is `home`) and keeps its own order, so its
  ties still fall by the order the minds came in; rest, quick or long, and paid-last stay here as policy.
- `think` is `relayThrough`; it rethrows the failing mind's own error, and `fell` is handed each raw error, so THE MIND
  AT WORK still says why. No deadline is set on these signals (it would add a sort the router never had).

*The review's changes, all taken*: tests written first against the old router (`test/thoughtroute_pinned.test.ts`,
six: a first failing before the hedge, a second failing first, a first failing after it, the raw error to `fell`,
stopping, `choose`'s ties), then kept; the hedge copied exactly, its bug included; each host found by the object it
carries, never by name; `relay`'s empty-list message kept in `relay`; `signal.ts` marked phone-safe (C-290).

**Names, ruled (night 5's open note)**: per-mind keys stay. The Tiiny's 35B and 9B are two effectors with two speeds
and two failure rates, and the cerebellum models each; under the router a host is a model on a machine. b3's
connectome groups them by machine.

**Kept out**: `house.talk` (the fixed "Tiiny first" policy, C-249, with its own race against a deadline; scoring talk
is the user's decision). **Found and filed**: C-647 -- a hedged write whose first mind fails after the hedge started
moves on at once and loses the second's later answer (which the cerebellum still learns). *Fixed 2026-11-30: the
first's failure now waits for the second, and the next is asked only if it fails too.*

## 12. Night 7 (2026-11-30): b3's first half, reviewed cold, GO WITH CHANGES, split

The review split b3: **7a** tonight, the connectome and the ring fix it needs; **7b** next, `POST /api/brain/signal`
with its own key check (never the keyless device door; loopback not proxied), a board's signal capped at `home`, the
sender's name taken from its key (never its own `from`), at most two live signals a sender and a cap for the hub (429),
the signal's deadline honoured (about 120 s at most), a dropped client aborting its work, and a ledger kind `signal`.

**The connectome** (`server/src/machine/brain/connectome.ts`, `connectome`): one entry a machine, each listing its
minds (the router's hosts, night 6) with their regions, verbs served, power, ring and the cerebellum's `ms` and `p`.
The Tiiny's ASR and TTS are minds of their own (`cortex.auditory`, `cortex.motor`). Gate: `/api/mind`'s (a paired
phone, or this machine); a relayed request without a key and the keyless home network are refused (tested).
- *What it must not leak* (the review): an unnamed endpoint is named for its host (`keepEndpoint`), so a name that is a
  URL, a path, an IP, a host:port, a `*.ts.net` or a host name is replaced ("an endpoint at home (1)"); a model id can
  be a file on someone's disk, so only its last part is shown; nothing of `TALK_HEALTH`'s reasons. A test holds the
  JSON to no `://`, `/`, dotted IP, `.ts.net` or host name.
- The house's module is counted from `ai.modules`, not `house.any` (which also counts the Tiiny and the endpoints).

**The ring** (`WriteJob.ring`, `tiiny.ts`): a write asked for at `home` takes its endpoints with `others(true)` at the
source (both paths and the LATER wait), sets `private` for the choosing path, and keeps a second wall in the `order`
path. Tested both ways, and shown to fail without the fix. Nothing sets it yet: 7b's door will.

**Not done here, by design**: a person's own write-ups (journal, dream, ...) keep C-480's rule, home only while
choosing is on; whether they should always stay home is the user's (C-670). An endpoint at home that forwards to the
cloud (roverbyteseer's LiteLLM) still counts as home (C-669).

## 13. Night 8 (2026-12-01): b3's second half, the door, reviewed cold, GO WITH CHANGES

**The door** (`POST /api/brain/signal`, `server/src/api.ts`; its rules `server/src/machine/brain/door.ts`, `thalamus
(gate)`, phone-safe). Research: the thalamic reticular nucleus gates what reaches cortex by modality and by state, and a
relay has a finite capacity -- who, how far and how many are the gate's; on the systems side a typed RPC door checks
the request before any work, takes identity from the credential, never the payload, limits each client's calls at once
(429), and keeps the deadline itself, cancelling on disconnect (gRPC's model).

The review's changes, all made:
- **Placed after the outside and relay blocks**, so a board's key from outside or through the relay is refused before it;
  the key is known before a byte of the body is read (at most 3 MB, 413 beyond).
- **The hub is an explicit loopback** (`127.0.0.1`, `::1`, `::ffff:127.0.0.1`; never the empty address a closed socket
  leaves) **with no forwarding header of any kind** (`x-forwarded-for`, `forwarded`, `x-real-ip`, `cf-connecting-ip`,
  `tailscale-user-login`, `x-forwarded-host`): a proxy on this machine makes a stranger's request arrive from loopback.
- **Slots by credential**: two a key, six for the devices together, the hub apart (and a phone named "the hub" is not
  the hub); taken on admission, given back once, when the work settles. A bad signal never takes one.
- **Every device signal is home at most tonight**; a device asking the world gets its own ticket, with a budget.
- **The ledger stays true**: an aborted signal ends its task `failed` ("past its deadline" or "stopped"); `ledgered`
  takes a `ring`, passes it to its parts and names a home ring's mind among home minds only (`endpointsNowAll(true)`).
- **Hearing is abortable**: `house.transcribe(wav, signal)` reaches the Tiiny's ear (`tiinyHear`'s `outer`) and the
  module's (`hear`'s), and stops waiting for a free module.
- **`by`** is the mind that answered, named as the connectome names it (an address never); **`ms`** the hub's wall time.
- **speak uses the quick thinker**: a device waiting is a person waiting.
- A new task kind **SIGNALS** (`signal`, its own colour).

Tested (`server/test/brain_door.test.ts`): each rule of `admit`, the slots, the hub's address, hearing stopped at both
ears, and the door over HTTP (the hub answered, forwarding refused, the relay refused, body and unserved refused, 413,
POST only, the home network without a key). Fifteen limits were each removed in turn and the tests failed every time.
The ring's own wall (a home write never reaching a world endpoint) is night 7's test. Nothing on a device sends yet.
