// C-04: the companion's local HTTP API -- small on purpose. JSON in, JSON out, on this machine only.
//
//   GET  /api/today              the day (colour, note), the season of the daemon's edition, and the ONE next step
//   GET  /api/goals              every goal, its sub-items and steps
//   POST /api/goals              {title, breakdown?: true} -- a goal, broken down (C-06) when asked
//   POST /api/steps/:id/done     tick a step off
//   GET  /api/party              the party of the configured save COPY (C-02)
//   GET  /api/profile            C-23: the save's trainer, play time, INDEX counts, MARKS, progress and where it was saved
//   GET  /api/species/:id        one daemon's name, types, category and its edition's INDEX entry
//   GET  /api/index              C-24: the save's INDEX -- seen and bound, each entry in the edition's voice, OPUS's margins
//   POST /api/sync               C-21: the one SYNC -- read the save, receive or return a daemon if the game asked,
//                                link the save, settle a daemon brought home without the app; the married save only
//   GET  /api/trade              C-219: this companion's player on the exchange, its AWAY daemons, the offers and trades;
//                                POST /api/trade/{join,offer,accept,withdraw,recall,password,hub,out,back,meet} (docs/TRADING.md)
//   GET  /api/battle             C-328: BATTLE -- who is online, this device's daemon, its requests and battles (?device=);
//                                POST /api/battle/{pick,request,answer,choose,leave} (battleroute.ts)
//   /api/exchange/*              C-218, C-219: THE EXCHANGE, for every companion on the home network and the tailnet --
//                                POST invite (home only), join {name, code | password}; the rest as a player (x-daemons-player)
//   GET  /art/<name>_front.png   a daemon's art, from DAEMONS' own gfx/daemons/
//   GET  /art/party/<slot>.png   a party daemon as the game draws it, its streaks painted for its routines (C-18)
//   GET  /api/device/state       C-09: what a device shows -- the day, the season, the one next step, its daemon
//   GET  /api/meetings           C-60: who the daemon met nearby, and whether a SYNC has written it in
//   GET  /api/device/art         C-36: the carried daemon's front sprite, as sixteen colours and four bits a pixel
//                                (?slot=0..5: a party daemon's, for the CASINO's reels, C-149)
//   GET  /api/device/commands    C-32: the device takes what the site sent it; POST /api/device/results answers each,
//                                POST /api/device/routines says what routines it has
//   GET  /api/device/link        C-32 (this machine only): linked or not, by which way, its routines and results;
//                                POST /api/device/run {routine}, /api/device/wifi {ssid, password}, /api/device/ir {...}
//   POST /api/device/ticks       C-09: {steps: [ids]} -- the steps a device ticked off; answers with the new state and
//                                what to celebrate (C-50); POST /api/device/untick {step} undoes one (C-49)
//   GET  /api/goal               C-46: the one goal; POST /api/goal {title, replace?}, /api/goal/step {text, milestone?},
//                                /api/goal/milestone {title}, /api/goal/remove {step | milestone}; /api/steps/:id/undo
//   POST /api/device/interact    C-13: {kind, detail?, meal? (C-635)} -- the device was used (a ROUTINE run); kept as tending the daemon
//   GET/POST /api/settings       C-29: the save path (this machine only, like everything but the device's endpoints)
import { fits as fitsMeal, foodOf } from "./damagotchi/meals.js";   // C-635: a board's meal
import { parseLoraRadio, loraApart } from "./devices/lorabands.js";
import { cardOp, companionId, keepNote, noteWritten, validUid, type CardOp } from "./devices/cards.js";
import { createServer, type IncomingMessage, type ServerResponse, type Server } from "node:http";
import { copyFileSync, createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, statfsSync, writeFileSync, renameSync, unlinkSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { execFile, execFileSync } from "node:child_process";
import { platform, tmpdir } from "node:os";
import speciesJson from "../data/species.json" with { type: "json" };
import naturesJson from "../data/natures.json" with { type: "json" };   // EUDAIMONIA SOCIAL stage 3: each species' nature, DRAFT (second pass)
import irCodesJson from "../data/ir_codes.json" with { type: "json" };
import marksJson from "../data/marks.json" with { type: "json" };   // C-586: a MARK or root asked about
import { keepTrace, speeds, traceOf, traces } from "./machine/mindlog.js";   // C-307
import { breakdown } from "./psyche/breakdown.js";
import { asWav, Conversations, joinVoices, mp3Into, phoneAudio, streamParts, toDevicePcm, voicePieces, VoiceShelf, VoiceStreams, DEVICE_RATE, PIECE_MOST, TIINY_PIECE_MOST, wavOf } from "./machine/voice.js";
const WHOLE_MOST = 8000;   // a whole piece's voice: about ten minutes of it, at most
import type { Config } from "./shared/config.js";
import { Store } from "./shared/db.js";
import { readAway, readBoxes, readSave, type PartyDaemon } from "./game/save/reader.js";
import { ownFacts } from "./damagotchi/ownself.js";   // C-795
import { textables, textSelf, type Textable } from "./damagotchi/textself.js";   // TEXTING (docs/TEXTING.md)
import { switchboard } from "./damagotchi/texting.js";
import { APP, askedShort, Chats, daemonId, isOut, Once, saidOf, thinkChat, turnId, type ChatMind } from "./damagotchi/chat.js";   // C-795
import { Texts } from "./shared/texts.js";
import { HermesBook, ROVERBYTE, type HType } from "./damagotchi/hermesbook.js";   // C-744
import { sha1 } from "./game/hash.js";
import { deviceArt, headOf, repaint, streakColours } from "./art.js";
import { prunable } from "./backups.js";
import { createConnection } from "node:net";
import { fixesOf, walkedSince } from "./where.js";   // C-569: the night's places, in shapes
import { wireFlags } from "./game/save/mailbox.js";
import { denyOf, keepWireSettings, lineAsk, lineFor, runNight, wireQueue, wireSettings, type DayShapes } from "./game/wire.js";   // C-569: THE WIRE
import { aim, DeviceHub, type Via } from "./devices/device.js";
import { Devices, validDeviceId } from "./devices/devices.js";
import { assign, carrying, carryView, setYours, yoursOf } from "./damagotchi/carry.js";
import { SharedNetworks } from "./devices/networks.js";
import { SharedRemotes } from "./devices/remotes.js";
import { hostname, networkInterfaces } from "node:os";
import { isSitePath, serveSite } from "./site/site.js";
import { LINK_PAGE, linkHost, linkRoute, seatOk, seatSave, takeSave } from "./game/linkcable.js";   // C-221: THE LINK CABLE
import { ADMIN_HOME_ONLY, isAdminPath, serveAdmin } from "./site/admin.js";   // C-330: THE ENGINE ROOM
import { isDowndriftPath, serveDowndrift } from "./site/downdrift.js";   // C-507: THE DOWNDRIFT STUDIO
import * as JOBS from "./site/jobs.js";                                       // C-342: its JOBS, for THE HANDS
import { siteNow, siteUpdate, siteView } from "./site/sitefetch.js";
import * as BOARDS from "./site/boards.js";   // C-475: a board flashed from a browser
import { deviceName } from "./devices/devicenames.js";                           // C-405: a device by its name           // C-342: the site, built on every push
import { PRIORITY, TalkJobs } from "./machine/talkjobs.js";
import { keepSave, listSaves } from "./game/saves.js";   // C-215
import { furthest, recordSave, savedBytes, trail } from "./game/savehistory.js";
import { editionOf, GAMES, isGame, isTesting, type GameId } from "./game/games.js";   // C-837
import { behind, savePoint, type SavePoint } from "./game/mirror.js";   // C-838   // C-364
import { StackFlow } from "./machine/stackflow.js";
import { deviceModels, keepLoaded, keepOf } from "./machine/tiinykeep.js";   // C-375
import { decideSwap, inNight, Lanes, lastNightEnd, loadedSetOf, methodOf, nightSetOf, swapSet, windowOf } from "./machine/musicsets.js";   // C-843
import { readWell, type TiinyWell } from "./machine/tiinyhealth.js";   // C-818
import { homeModel, pickQuick, pickThinker, standIn, unloaded, tiinyChat, tiinyEnhance, tiinyWhy, tiinyHear, tiinyIn, tiinyModels, tiinySpeak, tiinySpeakStream, tiinyUrl, tiinyView, STOPPED, type WriteJob, type Turn } from "./machine/tiiny.js";   // C-249
import { ENTRY_VOICE, INDEX_VOICE, voiceGeneration, voiceRecipe } from "./psyche/voices.js";   // C-251; C-303: the voices' generation; C-387: the INDEX's and the entry's too
import { feelingsOf } from "./psyche/feelings.js";   // HEAR IT: a lane mind's State, as the feelings a voice is shaded by
import { speakerNamed, voiceOf } from "./psyche/voiceof.js";   // C-323: a voice by name, from what is known of its speaker
import { SAY_HOW, metOf, sayLine } from "./damagotchi/hermessay.js";   // C-762
import { cardOf, dayFacts, personaOf, speciesFacts, systemOf, type PersonaFacts } from "./psyche/personaof.js";   // C-329: a persona from what is known of a daemon
import { recover as recoverDialogues, setDialogueThinker } from "./damagotchi/dialogue.js";   // C-329: DAEMONS IN DIALOGUE
import { playerContextOf } from "./psyche/playervoice.js";        // C-323: the player's, from their save
import { preferTiiny, staysWith } from "./machine/tiinyfirst.js";   // C-249: the Tiiny first, for all the house's AI
import { connectome, isAddress } from "./machine/brain/connectome.js";   // C-533, C-518 night 7
import { admit, isTheHub, Slots, type Sender } from "./machine/brain/door.js";   // C-533, C-518 night 8: THE BRAIN's door
import { readChoice, selectAsk, SELECT_TOKENS } from "./machine/brain/select.js";   // C-695
import type { Response } from "./machine/brain/signal.js";
import { cerebellum } from "./machine/thoughtroute.js";   // the router's cerebellum, which the connectome reads
import { atHome, chatOn, checkEndpoints, plainChat, endpointsIn, endpointsNow, endpointsView, forgetEndpoint, keepEndpoint, moveEndpoint, tryEndpoints, type EndpointHealth } from "./machine/endpoints.js";   // C-280 (1)
import { bondTrend, feelingsSaid, keepBondDay, selfOf, SELF_INSTRUCTIONS, type SelfFacts, type SelfLength } from "./damagotchi/self.js";   // C-252
import { readProfile } from "./game/save/profile.js";
import { sleepRecipe, sleepSaid, sleepAsk, cleanImage, moodMinor, reverieRecipe, SLEEP_SYSTEM, type SleepContext } from "./psyche/sleepsound.js";   // C-334; C-554
import { driftFrom, driftFromMind, reverieAsk, REVERIE_SYSTEM, type ReverieKind, type ReverieSide } from "./psyche/reverie.js";   // C-554: REVERIE's MAKE
import { JOURNAL_OUT_KEY, JOURNAL_OUTS, journalOut, journalThreads, museAsk, museKey, museOf, paintPalette, threadsOf, type MuseAsk } from "./psyche/muse.js";   // C-386; C-779
import { notesOf as threeNotesOf, passingNotes } from "./psyche/palette.js";   // C-490: what a daemon makes, in its own three notes
import { balanceOf, typeSide } from "./psyche/lean.js";   // C-486: a dream's side and the player's view
import { hemisphereOf } from "./psyche/months.js";   // C-386
import { AmbientSets } from "./machine/ambientsets.js";
import { AMBIENT_PARTS, type AmbientPart } from "./psyche/ambient.js";   // C-849
import type { Season } from "./psyche/seasons.js";   // C-849
import { SleepTracks, sleepDoor, SLEEP_FILES, type SleepTrack } from "./machine/sleeptracks.js";   // C-334
import { SungVerses, singDoor, singerOf, sungParts, type Sung } from "./machine/sungverses.js";   // C-710
import { chooseDrift, chosenDrift, driftFile, driftList, keepMadeDrift, madeDriftsIn } from "./machine/drifts.js";   // C-506; C-554 made ones
import { folderBytes, Renders, RENDER_LIMIT } from "./machine/reverierenders.js";   // C-508: REVERIE's renders
import { LONG_FALL } from "./psyche/drift.js";
import { START, TWILIGHT } from "./psyche/twilight.js";   // C-562
import { carrierOf, exportImedx, exportMp3, exportsMade, makeExports, stagesOf, useMesh, type ExportName } from "./machine/sleepexport.js";   // C-358
import { NIGHT_MOST_MS, ProcMesh } from "./machine/procmesh.js";   // C-360: THE MESH for processing
import { Hoard, HoardError } from "./hoard/hoard.js";            // C-596: THE HOARD, the household's own storage
import { Readable } from "node:stream";
import { noteFile, notesOf, setHoardFile } from "./lifemanagement/notes.js";   // C-631: a note kept in THE HOARD
import { hoardApi, hoardDoor, hoardEngine, isHoardApi, isHoardDoor, isHoardEngine } from "./hoard/http.js";
import { SignIn, siteOf } from "./hoard/signin.js";
import { hoardSignIn, isHoardSignIn, isHoardSitePath, serveHoardSite } from "./hoard/site.js";   // C-648: THE HOARD's own site
import { Makings, type Makers } from "./hoard/makings.js";
import { People } from "./hoard/people.js";                 // C-577: the faces in THE HOARD's pictures   // C-605: THE HOARD's makings, one at a time
import { Friends } from "./aether/friends.js";                // C-644: THE AETHER's FRIENDS, by invite code
import { aetherApi, isAetherApi } from "./aether/http.js";     // C-673: THE AETHER's requests
import { DAEVO_DOOR, addTv, isTv, tvOfKey } from "./daevo/tvs.js";     // C-860: a TV's own key
import { daevoApi, isDaevoApi, type Daevo } from "./daevo/http.js";          // C-860: DAEVO's requests
import { Taste } from "./daevo/taste.js";
import { People as DaevoPeople } from "./daevo/people.js";
import { Library } from "./daevo/library.js";
import { FRIEND_HEADER, FriendSignIn, friendSiteApi, isAetherFriend } from "./aether/friendsite.js";   // C-613: a friend from outside, on THE AETHER's site
import { pickSeer, seeImage } from "./machine/seeing.js";    // C-577: a picture shown to the house's own model
import { musicPiece } from "./machine/musicdoor.js";         // C-604: one piece from the music door
import { SEE_SCHEMA } from "./psyche/photovoice.js";
import { PiBuilds, CHECK_EVERY_MS } from "./machine/pibuilds.js";   // C-541: the Pi program built by volunteers
import { FRAME_MOST, InPlay, SOURCES } from "./game/inplay.js";   // C-478: THE GAMES IN PLAY
import { dropSmall, smallCover } from "./thumbs.js";   // C-413: a cover's small copy
import { heardIn, knownWords, learn, nothingLearned, readLearned, speechLine, stageOf, toSay, wordOf, type Learned } from "./damagotchi/words.js";   // C-572
import { renderAhead, VoiceBank } from "./machine/voicebank.js";   // C-251: fixed lines rendered ahead, said again in the same voice
import { readIndex } from "./game/save/index.js";
import { Songs, type Song } from "./machine/songs.js";   // C-362: THE DAEMON SINGS
import { captionOf, readSong, singAsk, SING_SYSTEM, type SingMode } from "./psyche/sing.js";   // C-387: its words
import { performanceOf, songWords, styleOf } from "./psyche/songstyle.js";   // T-831: SONGS OF THE MIND
import { beatsSaid, paintingCreation, sleepCreation, songCreation, uidOf, type Creation } from "./commons/creations.js";   // C-358; C-362
import { BookRecordings } from "./library/bookrecordings.js";   // C-331 (1)
import { GameMusic } from "./gamemusic.js";   // C-332
import { FirmwareImages } from "./devices/firmwareimages.js";   // C-335
import { motifOf } from "./psyche/dreamprint.js";   // T-831: the dreams plan, Task 5
import { dayOf as dayBefore, dreamAsk, dreamById, dreamerSaid, dreamsOf, dreamTwice, freshDream, keepDreamSigns, keepLenses, logDreamt, rewriteDream, titleOf, type Clarity, type Dreamer } from "./damagotchi/dreams.js";   // C-200; C-283: the day, the journal; C-293: the dreamer
import { checkModules, House, modulesIn, setModules, type TalkAsk } from "./machine/house.js";
import { MEET_SETUP, meetOnTheirOwn, meetQuestion, setMeetTalker } from "./together.js";
import { checkCommand, COMMAND_SETUP, commandPatch, commandQuestion, commandSaid, commandWords, ruleCommand } from "./commands.js";   // C-244   // C-220
import { discoverModules, discoveryLoop, moduleUrl } from "./machine/discover.js";
import { LATE } from "./machine/module.js";
import { devicePcmOf } from "./machine/wav.js";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { checkCrash, CRASH_MOST, isHomeAddress, keepCrash } from "./shared/crashes.js";
import * as X from "./commons/exchange.js";                               // C-218, C-219: THE EXCHANGE
import { takeBlob } from "@daemons/praxis";
import { blobsBeside, sha256 as sha256hex } from "./shared/blobstore.js";   // C-431: PRAXIS's blobs, by their SHA-256
import { praxisRoute } from "./shared/praxissync.js";                      // C-431: PRAXIS's SYNC
import { Backup, backupFile, freshHub, restoreBeside, setVault, vaultOf } from "./backup.js";   // C-434: the backup to THE VAULT, sealed
import { readCode } from "./sealing.js";                                              // C-672: a recovery code typed on the site
import { KEYS } from "./shared/keys.js";
import { commonsFriend, commonsHome, commonsOf, homeRoute, linkCommons } from "./commons/commonslink.js";   // C-222: THE COMMONS
import { fetchManualText, manualBookOf } from "./library/manual.js";   // C-233 on the devices
import { afterSync, beforeSync, localLink, remoteLink, setHub, TRADE_PATHS, tradeRoute, type Link } from "./game/tradelink.js";
import { accountsRelay } from "./commons/accountslink.js";   // C-226
import { BATTLE_PATHS, battleRoute } from "./game/battleroute.js";   // C-328
import { fileURLToPath } from "node:url";
import * as core from "./core.js";
import { bubblesAhead, type Bubble } from "./damagotchi/bubbles.js";   // C-803
import { boardSong, SONGS, songOf, shinyOf } from "./damagotchi/ownsong.js";   // C-479: a board's TRAIN, sung on the board
import { misfit, phrasesOf, setLines, OFF, tooLongOrShort } from "./damagotchi/singabout.js";   // C-740
import { gameDream, mindNow } from "./damagotchi/mind.js";   // C-254: the mind portal
import { isLineKind, writtenLine, type LineKind, saying } from "./damagotchi/lines.js";
import { appNight, handles, route, takeFix, takeNight, takeSubtle, type Reply } from "./routes.js";
import { WAKES as WAKING_KINDS } from "./damagotchi/life.js";   // C-293
import { show as glassShow } from "./devices/glass.js";   // C-262
import { noteClose, outlookLoop } from "./psyche/intuition.js";   // C-203
import { EXPRESSIONS, SHADED, faceOf, shade, shadePalette, type Face } from "./damagotchi/expressions.js";
import { SPIRIT_DAYS, spiritTotals, spiritsPortal, spiritsSaid, toneOf, toneShade } from "./damagotchi/spirits.js";   // C-296: the four totals and the tone
import { FRAMES, PHASES, faceRev, mouthPng, renderFace, type Phase } from "./damagotchi/face.js";
import { den as denOf } from "./damagotchi/dens.js";
import { Home } from "./devices/home.js";
import { Tvs, lanHost, tvsForDevice } from "./devices/tv.js";
import { createSocket } from "node:dgram";
import { DEFAULT_MODEL, OLLAMA_VERSION, QUIET, chatReply, heard, modelOf, ollamaKey, pick, show, tags, type AgentDaemon } from "./machine/ollama.js";
import { kindOf } from "./devices/deviceid.js";
import { casinoAdmin, casinoForCable, houseTake } from "./game/casino.js";          // C-158, C-167
import { genderOf } from "./psyche/gender.js";
import { weatherNow, weatherToday } from "./psyche/context.js";
import { adoptMemory, ADOPTED, consolidate, dayMaterial, forgetRemembered, gameDay, gameNow, heldDayMaterial, keepRemembered, memoryDue, memoryKey, quietDay, readGame, rememberedOf, RETRY_MIN, type GameNow, type Remembered } from "./psyche/memory.js";   // C-253
import { buildPersona, personaFresh, readPersona, signatureOf, skyLine, todayOf, TODAY_SYSTEM, withToday, type DayPersonaFacts, type Persona } from "./psyche/persona.js";   // C-338
import { imagePromptOf, paintAsk, paintStyle, PAINT_SYSTEM, readPainting } from "./psyche/easel.js";   // C-338
import { keptFromJson, laneBonds, laneEvents, laneLitMind, laneWho, LANE_NAME, natureFrom } from "./psyche/lanemind.js";   // EUDAIMONIA SOCIAL stage 3: a lane's daemon's mind
import { maskWords, workVoice } from "./psyche/mask.js";   // DAEBOOK stage 3.1: THE MASK, a daemon ON THE CLOCK
import { PLAINER, dialectWords, overdone } from "./psyche/dialect.js";   // THE DIALECT: how daemons talk (2026-12-14)
import { comfyPaint, EASEL_HOST } from "./machine/comfy.js";   // C-387: the image door the painter is rendered through
import { OWN_KIND, kindOf as storyKindOf, pageAsk, PAGE_SYSTEM, pictureOf, readPage, readSeed, seedAsk, SEED_SYSTEM, STORY_PAGES, STORY_PROMPT_MOST } from "./library/storybook.js";   // C-633
import { BOARD_COLOURS, BOARD_PX, dropSmallStories, smallStory, TAB5_COLOURS, TAB5_PX } from "./storypics.js";   // C-633: a page as a device draws it
import { setWeatherCity, weatherLoop, weatherPlace } from "./weather.js";
import { guidePages, guidePassages, keptToPage } from "./library/guideask.js";   // C-209
import { answerOf, dayOf, groundedIn, guideAside, keepAnswer, subtleLine, subtlePages, todaysQuestion } from "./library/subtleask.js";   // C-229, C-230
import { ackSpellcraft, readHermetic } from "./library/hermetic.js";   // C-238
import { trickOrTreat } from "./psyche/halloween.js";   // C-240
import { bondAdd, evolvedOf } from "./damagotchi/evolve.js";   // C-176: a meeting by touch, the bond's
import { forgetVoiceNote, newVoiceNote, noteHeard, voiceNotesOf } from "./lifemanagement/voicenotes.js";   // C-199 (5)
import { journalOf, writeChapter, writeSigns } from "./lifemanagement/journal.js";   // C-298; C-356 the signs
import { inventoryList, readDreamSigns, signsOfDream, symbolAgain } from "./psyche/dreamsigns.js";   // C-484
import { readRecipePage } from "./lifemanagement/recipes.js";   // C-433
import { formToShare, mineView, takeForm } from "./lifemanagement/myforms.js";   // C-433
import { learningView, LESSON_ASK, lessonOf, lessonWriting, lessonWritten, MARK_ASK, markAsk, markQuiz, newCourse, proposeSyllabus, quizQuestions, readMarks, readSyllabus, SYLLABUS_ASK, tutorState, type Mark } from "./lifemanagement/learning.js";   // C-433
import { localFirst, type Asker } from "./machine/localfirst.js";   // the user, 2026-12-16: local first, OpenRouter last
import { briefing, CHAT_ASK, citesOnly, DIAGRAM_ASK, DISCIPLINE_ASK, readDiagram, readDiscipline, houseRecipe, LESSON_ASK as BOARD_LESSON_ASK, MARK_SHORT_ASK, markShortAbout, paperAsk, proposalIn, readLesson, readPaper, readPlan, readShortMark, SYLLABUS_ASK as PLAN_ASK, syllabusAbout, type Briefing, type Part, type PlanModule } from "./lifemanagement/teaching.js";   // CALLOW SCHOOL stage 4
import { actionDone, allHeard, audioGone, endMeeting, forgetMeeting, markSame, meetingForWatch, meetingOf, meetingsOf, beganAt, partHeard, partsOfPcm, setState, startMeeting, writeUp } from "./lifemanagement/meetings.js";   // C-212
import { isCapture, mediaOfCapture } from "./shared/omi.js";   // C-697: an Omi pendant's capture, as audio ffmpeg reads
import { readGuide } from "./game/save/guide.js";
import { queuedAs, seen, Tasks, tasksView, usersOf, TASK_KINDS, type TaskKind } from "./machine/tasks.js";
import { perspectiveOf, perspectiveWrite, twoWays, type PerspectiveTask } from "./machine/perspective.js";   // C-588   // C-319; C-400: the kinds
import { cadenceOk, cadenceSaid, fallsOn, isDue, keepPlan, nextDue, plans, planTask, weekSpan } from "./machine/schedule.js";   // C-319 later; C-455: cadence
import { SPAN, SPANS, writeMention, type Span } from "./psyche/mentions.js";   // C-455: MENTIONS FROM YOUR DAEMON
import { DIGEST_SYSTEM, NOTES, digestAsk, digests, forgetDigest, keepDigest, readDigest, spanOf, type Digest } from "./site/whatsnew.js";   // C-318
import { readSubtle } from "./game/save/subtle.js";   // C-204
import { probesIn } from "./machine/endpointprobe.js";   // C-706
import { fitAll, unsaid, fit, fitTalk, safeAnswer } from "./answersafe.js";   // C-700
import { sayable } from "./machine/say.js";   // C-270
import { encodeM4a, instrumentFor, renderSong, scalePng, speechAnswer } from "./machine/hermesmedia.js";   // C-749
import { studyView as studyViewOf, writeAnswer as writeResearchAnswer } from "./lifemanagement/research.js";   // C-454
import { sourceText } from "./shared/sourcetext.js";   // C-454: a source file's text
import { DEVICE_SETTINGS, type DeviceSettings, deviceSettings, checkSettings, ownSettings, setOwnSettings, OWN_KEYS, WALK_GOAL, EXP_PER_WALK, ENTRY_LIMIT, EXP_PER_STEP, daemonLife, ownBeacons, type Host, type SaveFile } from "./core.js";

export { DEVICE_SETTINGS, deviceSettings, WALK_GOAL, EXP_PER_WALK, ENTRY_LIMIT, EXP_PER_STEP, daemonLife };
export type { DeviceSettings };

// C-111: the companion's rules live in core.ts; here they read the save on disk. Written only after a copy of the save
// as it was goes beside it, in companion-backups/ (C-10, C-21).
function fileSave(path: string | null | undefined, cfg?: Config): SaveFile {
  return {
    read: () => (path && existsSync(path) ? new Uint8Array(readFileSync(path)) : null),
    write: (bytes, now) => {
      if (!path) return null;
      const dir = join(dirname(path), "companion-backups");
      mkdirSync(dir, { recursive: true });
      const backup = join(dir, `${basename(path)}.${now.toISOString().replace(/[:.]/g, "-")}`);
      copyFileSync(path, backup);
      // the review, 2026-10-18: written beside it and renamed over it, so a crash mid-write never leaves half a save
      const tmp = `${path}.companion-writing`;
      writeFileSync(tmp, bytes);
      renameSync(tmp, path);
      if (cfg) recordSave(cfg, bytes, "sync", "the companion", "", slotOfPath(path));   // C-364
      // C-157: the backups pruned -- the newest sixty, and every one from the last fortnight, are kept (backups.ts)
      try { for (const n of prunable(readdirSync(dir), basename(path), now)) unlinkSync(join(dir, n)); } catch { /* kept, then */ }
      return backup;
    },
  };
}
// C-188: a paired app that plays the game keeps its save on the device -- the real one -- and sends a copy after each
// game save. The copy is kept beside the companion's database as mirror.sav (never the save path the user set), and while
// the mirror is on it is the save everything here reads and SYNC writes; the app takes it back before the game goes on.
// Setting a save path in SETTINGS turns the mirror off.
// C-837: once the player has said which of the four games that one save is (`save.placed`), each game's copy is
// games/<key>.sav, and with no game named it is the one the companion follows (`save.follow`, always a release)
const besideDb = (cfg: Config) => cfg.database === ":memory:" ? tmpdir() : dirname(cfg.database);
const gameSetting = (store: Store, key: string): GameId | undefined => { const g = store.getSetting(key); return isGame(g) ? g : undefined; };
const followedOf = (store: Store) => gameSetting(store, "save.follow"), placedOf = (store: Store) => gameSetting(store, "save.placed");
export const mirrorPath = (cfg: Config, store: Store, game: GameId | undefined = followedOf(store)) =>
  game ? join(besideDb(cfg), "games", `${game}.sav`) : join(besideDb(cfg), "mirror.sav");
function slotOfPath(path: string): GameId | undefined {
  const g = basename(path, ".sav");
  return basename(dirname(path)) === "games" && isGame(g) ? g : undefined;
}
export const savePathOf = (cfg: Config, store: Store) =>
  store.getSetting("save.mirror") === "on" ? mirrorPath(cfg, store) : store.getSetting("savePath") ?? cfg.savePath;
// The config as the save read now has it: its path, and the followed game's edition (C-837)
function ecfgOf(cfg: Config, store: Store): Config {
  const g = followedOf(store);
  return { ...cfg, savePath: savePathOf(cfg, store), edition: g ? editionOf(g) : cfg.edition };
}
// C-216: where the DEBUG patches are kept -- named in the config, or beside the site (the hub's shared/debug)
const debugDirOf = (cfg: Config) => cfg.debugDir ?? (cfg.siteDir ? join(dirname(cfg.siteDir), "debug") : null);
// C-475: the boards' builds the hub has fetched, beside its database
const firmwareDirOf = (cfg: Config) => join(cfg.database === ":memory:" ? tmpdir() : dirname(cfg.database), "firmware-builds");
// The save the companion was given, when it is not the mirror -- the one a device's game may take in, and must not lose
const givenSave = (cfg: Config, store: Store) => store.getSetting("savePath") ?? cfg.savePath ?? null;
const gameOf = (bytes: Uint8Array) => { const p = readProfile(bytes); return `${p.name}/${p.trainerId}/${p.secretId}`; };
export class OtherGame extends Error {}
// C-838: this game's save, but behind the furthest one known: the device asks the player which to go on from
export class OlderSave extends Error {
  constructor(readonly yours: SavePoint, readonly newest: SavePoint & { at: string }) { super("the companion has a newer save of this game"); }   // DRAFT
}
// The furthest save known of the game `bytes` is of: the trail's, or the file the companion reads where that is further
// (a computer's own emulator may have played on, and a companion set up afresh has no trail)
function newestOf(cfg: Config, store: Store, game: string, slot = followedOf(store)): { point: SavePoint; at: string; bytes: Uint8Array } | null {
  const t = furthest(cfg, game, slot, placedOf(store)), best = t && { point: t.point, at: t.event.at, bytes: t.bytes };
  const path = slot === followedOf(store) ? savePathOf(cfg, store) : mirrorPath(cfg, store, slot);
  if (path && existsSync(path)) try {
    const bytes = new Uint8Array(readFileSync(path)), point = savePoint(bytes);
    if (point && gameOf(bytes) === game && (!best || !behind(point, best.point))) return { point, at: statSync(path).mtime.toISOString(), bytes };
  } catch { /* unreadable: the trail's */ }
  return best;
}
// `chosen`: the player was shown both saves and chose this one, so neither being older nor the copy having moved on refuses it
export function putMirror(cfg: Config, store: Store, bytes: Uint8Array, base?: string, chosen = false): string {
  readSave(bytes);                                         // a whole save, or it throws
  // base: the copy the device last agreed with. The companion's moved on since (a SYNC wrote it while the game's save
  // was still on its way) -- a late write would undo it; the device takes the companion's at its next look instead
  if (!chosen && base && store.getSetting("save.mirror") === "on" && existsSync(mirrorPath(cfg, store))) {
    const now = sha1(new Uint8Array(readFileSync(mirrorPath(cfg, store))));
    if (now !== base && now !== sha1(bytes)) throw new OtherGame("the companion's copy moved on since this device last had it");
  }
  // Another game's save never takes the companion's place (2026-10-28: a new game begun in the app replaced the hub's
  // save, and every daemon was gone): while the companion reads a save it was given, only that game is mirrored
  const given = store.getSetting("save.mirror") === "on" ? null : givenSave(cfg, store);
  if (given && existsSync(given)) {
    try { if (gameOf(new Uint8Array(readFileSync(given))) !== gameOf(bytes)) throw new OtherGame("the companion holds another game's save"); }
    catch (e) { if (e instanceof OtherGame) throw e; /* the given save unreadable: the device's is better than none */ }
  }
  // the mirror on, the game the companion is married to is the one mirrored -- a new game or a fresh TESTING BUILD begun
  // in the app never replaces it (the review); keep that one by name (C-215) and choose it, if it is wanted
  const wed = store.married();
  if (wed && gameOf(bytes) !== `${wed.name}/${wed.trainerId}/${wed.secretId}`) throw new OtherGame("the companion is another game's companion");
  // C-837: nor another trainer's save, never SYNCed, already in the followed game's place
  if (followedOf(store) && otherIn(mirrorPath(cfg, store), bytes)) throw new OtherGame("this place holds another game's save");
  if (!chosen) {
    const yours = savePoint(bytes), newest = newestOf(cfg, store, gameOf(bytes));
    if (yours && newest && behind(yours, newest.point)) throw new OlderSave(yours, { ...newest.point, at: newest.at });
  }
  return writeMirror(cfg, store, bytes);
}
// C-837: a save of one of the four that the companion does not follow -- kept in step, never SYNCed. The same rules as
// the followed game's, held against its own place only; `startOver`: another trainer's, the player asked plainly
export function putGame(cfg: Config, store: Store, game: GameId, bytes: Uint8Array, base?: string, chosen = false, startOver = false): string {
  readSave(bytes);
  const path = mirrorPath(cfg, store, game);
  if (existsSync(path)) {
    const now = new Uint8Array(readFileSync(path));
    if (gameOf(now) !== gameOf(bytes)) {
      if (!startOver) throw new OtherGame("this place holds another game's save");
    } else if (!chosen) {
      if (base && sha1(now) !== base && sha1(now) !== sha1(bytes)) throw new OtherGame("the companion's copy moved on since this device last had it");
      const yours = savePoint(bytes), newest = newestOf(cfg, store, gameOf(bytes), game);
      if (yours && newest && behind(yours, newest.point)) throw new OlderSave(yours, { ...newest.point, at: newest.at });
    }
  }
  return writeAt(path, bytes);
}
// Whether the file there is a save of another game than `bytes` is
function otherIn(path: string, bytes: Uint8Array): boolean {
  try { return existsSync(path) && gameOf(new Uint8Array(readFileSync(path))) !== gameOf(bytes); } catch { return false; }
}
function writeAt(path: string, bytes: Uint8Array): string {
  const tmp = `${path}.companion-writing`;
  mkdirSync(dirname(path), { recursive: true });
  if (existsSync(path)) copyFileSync(path, `${path}.before`);   // the one before it, kept beside it (as SYNC's backups are)
  writeFileSync(tmp, bytes); renameSync(tmp, path);
  return sha1(bytes);
}
// The one save there was, put in the place the player says it is of: copied, its own file left as it is. The first answer
// stands. A testing game is never followed (its daemons are not the player's own), so then a release is named to follow
function placeSave(cfg: Config, store: Store, game: GameId, follow: unknown): { status: number; body: object } {
  const placed = placedOf(store);
  if (placed) return placed === game ? { status: 200, body: gamesView(cfg, store) }
    : { status: 409, body: { error: "the save here already has its place", code: "placed", placed } };   // DRAFT
  const next = isTesting(game) ? follow : game;
  if (!isGame(next) || isTesting(next)) return { status: 400, body: { error: "a testing save needs a release for the companion to follow: content or context" } };
  const now = getMirror(cfg, store);
  if (now && next !== game) {
    const out = readSave(now.bytes).party.filter((d) => d.away).map((d) => d.nickname);
    if (out.length) return { status: 409, body: { error: `${out.join(", ")} must come home first`, code: "out", out } };   // DRAFT
  }
  if (now) writeAt(mirrorPath(cfg, store, game), now.bytes);
  store.setSetting("save.placed", game);
  store.setSetting("save.follow", next);
  store.setSetting("save.mirror", "on");
  if (next !== game) store.setSetting("married", null);     // C-22: the release's own first SYNC says whose it is
  return { status: 200, body: gamesView(cfg, store) };
}
function gamesView(cfg: Config, store: Store) {
  const placed = placedOf(store) ?? null;
  return { placed, followed: followedOf(store) ?? null, games: !placed ? [] : GAMES.flatMap((game) => {
    const path = mirrorPath(cfg, store, game);
    if (!existsSync(path)) return [];
    try {
      const bytes = new Uint8Array(readFileSync(path)), p = readProfile(bytes), at = savePoint(bytes);
      return [{ game, name: p.name, playTime: at?.playTime ?? "", place: at?.place ?? null, marks: (p.marks ?? []).filter(Boolean).length,
                at: statSync(path).mtime.toISOString(), sha1: sha1(bytes) }];
    } catch { return []; }
  }) };
}
function writeMirror(cfg: Config, store: Store, bytes: Uint8Array): string {
  const id = writeAt(mirrorPath(cfg, store), bytes);
  store.setSetting("save.mirror", "on");
  return id;
}
// C-365 (the user, 2026-11-14: "we want trading to be true, so if some event happens it would change the phones mirror"):
// a save that moved here -- the link cable, or going back (C-364) -- written into the save the companion reads when it is
// the same game, so it reaches the device at its next look; otherwise not written. The computer's save file is left alone
// while a program holds it open (an emulator would save over it). Says what it wrote: the mirror, the save, or nothing.
async function writeCurrent(cfg: Config, store: Store, bytes: Uint8Array): Promise<"mirror" | "save" | null> {
  const path = savePathOf(cfg, store);
  if (!path || !existsSync(path)) return null;
  try { if (gameOf(new Uint8Array(readFileSync(path))) !== gameOf(bytes)) return null; } catch { return null; }
  if (store.getSetting("save.mirror") === "on") { writeMirror(cfg, store, bytes); return "mirror"; }
  if (await heldOpen(path) !== false) return null;
  fileSave(path).write(bytes, new Date());
  return "save";
}
// C-365: which copy is the truth when the device's and the companion's both moved -- the companion's (the default), or
// the device's (C-188 as it was)
export const truthOf = (store: Store): "companion" | "device" => store.getSetting("save.truth") === "device" ? "device" : "companion";
// The mirror -- or, before there is one, the save the companion was given, so a device's game starts from it. C-838: the
// mirror turned off (a save path set) leaves that one older than what the devices have played since: the furthest is given
export function getMirror(cfg: Config, store: Store, game?: GameId): { sha1: string; bytes: Uint8Array } | null {
  if (game && game !== followedOf(store)) {                // C-837: one the companion does not follow, as it was last sent
    const path = mirrorPath(cfg, store, game);
    if (!existsSync(path)) return null;
    const bytes = new Uint8Array(readFileSync(path));
    return { sha1: sha1(bytes), bytes };
  }
  const path = store.getSetting("save.mirror") === "on" ? mirrorPath(cfg, store) : givenSave(cfg, store);
  // C-837: asked for by name while the companion reads a save chosen in YOUR SAVES: that one is given only where it is the
  // same adventure as the place's own, so choosing a kept save never puts another trainer's into the devices' games
  if (game && store.getSetting("save.mirror") !== "on") {
    const own = mirrorPath(cfg, store, game);
    const its = existsSync(own) ? new Uint8Array(readFileSync(own)) : null, wed = store.married();
    const whose = its ? gameOf(its) : wed ? `${wed.name}/${wed.trainerId}/${wed.secretId}` : "";
    let same = false;
    try { same = !!path && existsSync(path) && gameOf(new Uint8Array(readFileSync(path))) === whose; } catch { /* unreadable: the place's own */ }
    if (!same) return its && { sha1: sha1(its), bytes: its };
  }
  if (!path || !existsSync(path)) return null;
  const bytes = new Uint8Array(readFileSync(path));
  try { readSave(bytes); } catch { return null; }
  const on = store.getSetting("save.mirror") === "on" ? null : newestOf(cfg, store, gameOf(bytes));
  return on ? { sha1: sha1(on.bytes), bytes: on.bytes } : { sha1: sha1(bytes), bytes };
}
const hostOf = (cfg: Config): Host => ({ edition: cfg.edition, save: fileSave(cfg.savePath, cfg) });
// C-261: what each SYNC brought, numbered -- so a page that did not ask for the SYNC (the site, while the watcher or the
// playground SYNCed) shows RECEIVED for it too -- and when the save this companion reads last changed
type Heard = { n: number; at: string | null; player: string; arrivals: core.Arrival[]; saved: string | null };
const HEARD = new WeakMap<Store, Heard>();
export function heardOf(store: Store): Heard {
  let h = HEARD.get(store);
  if (!h) HEARD.set(store, h = { n: 0, at: null, player: "", arrivals: [], saved: null });
  return h;
}
// The one SYNC, asked for or not (C-219: what the exchange sent fetched first, told after). `cfg` with its save path.
export async function runSync(cfg: Config, store: Store, ask: { deviceId: string; query: Record<string, string>; body: any }): Promise<Reply> {
  const h = hostOf(cfg), link = store.getSetting("trade.token") ? tradeLink(store) : null;
  await beforeSync(link, store, h.save.read());
  const r = route(h, store, { method: "POST", path: "/api/sync", ...ask });
  await afterSync(link, store);
  const b = r.body as { player?: string; arrivals?: core.Arrival[]; heard?: number } | undefined, heard = heardOf(store);
  if (r.status === 200 && b) {
    if (b.arrivals?.length) Object.assign(heard, { n: heard.n + 1, at: new Date().toISOString(), player: b.player ?? "", arrivals: b.arrivals });
    b.heard = heard.n;                                   // the page that asked has seen these already
  }
  return r;
}
// C-837: the companion follows another of the four games -- a release that has a save. One last SYNC settles the game it
// followed (what its daemons gained, the CASINO's coins, who was met), and only with every daemon home does it change.
// What is counted is counted once, for whichever game was followed when it happened, so neither is given the other's.
async function followGame(cfg: Config, store: Store, game: unknown): Promise<{ status: number; body: object }> {
  const no = (status: number, error: string, code: string, more: object = {}) => ({ status, body: { error, code, ...more } });
  if (!isGame(game) || isTesting(game)) return no(400, "the companion follows a release: content or context", "release");
  const now = followedOf(store);
  if (!now) return no(409, "say first which game the save here is", "unplaced");   // DRAFT
  if (now === game) return { status: 200, body: gamesView(cfg, store) };
  const next = getMirror(cfg, store, game);
  if (!next) return no(409, "that game has no save yet: play it and save once first", "empty");   // DRAFT
  // a save chosen in YOUR SAVES is read instead of the game's own: who is out of that one could not be told
  if (store.getSetting("save.mirror") !== "on") return no(409, "your companion is reading a save chosen in YOUR SAVES: choose the game's own there first", "kept");   // DRAFT
  const old = getMirror(cfg, store), wed = store.married();
  if (old && (!wed || gameOf(old.bytes) === `${wed.name}/${wed.trainerId}/${wed.secretId}`)) {   // never SYNCed yet: this is its first
    const r = await runSync(ecfgOf(cfg, store), store, { deviceId: "", query: {}, body: {} });
    if (r.status !== 200) return no(409, "the game it follows now could not be SYNCed first, so nothing changed", "sync");   // DRAFT
    const out = awayNow(ecfgOf(cfg, store)).map((d) => d.nickname);
    if (out.length) return no(409, `${out.join(", ")} must come home first`, "out", { out });   // DRAFT
  }
  store.setSetting("save.follow", game);
  store.setSetting("save.mirror", "on");
  const p = readProfile(next.bytes);
  store.marry({ name: p.name, trainerId: p.trainerId, secretId: p.secretId });
  return { status: 200, body: gamesView(cfg, store) };
}
// The game followed has no save at all, and was never SYNCed: the first release saved is the one played, so it is followed
function followFirst(cfg: Config, store: Store, saved: GameId | undefined) {
  const now = followedOf(store);
  if (!now || !saved || saved === now || isTesting(saved) || store.married() || existsSync(mirrorPath(cfg, store, now))) return;
  store.setSetting("save.follow", saved);
}
// C-261 (the user, 2026-10-31: "if u save it should detect the timestamp change with a watcher and update"): the save
// this companion reads, watched by its modification time. Once it has changed and held still, a save that asks -- a
// daemon SENT, or asked home -- is SYNCed, but only while no program holds the file open: an emulator playing the game
// (mGBA keeps its .sav open while it runs) would write its own over what SYNC wrote, so the SYNC waits until the game is
// closed. Only the game this companion follows; never the mirror, which the app SYNCs itself as each save lands.
export function watchSave(cfg: Config, store: Store, every = 2000) {
  let last = "", changedAt = 0, done = "", busy = false;
  const stamp = (path: string) => { try { const st = statSync(path); return `${path}|${st.mtimeMs}|${st.size}`; } catch { return ""; } };
  const tick = async () => {
    if (store.getSetting("save.mirror") === "on") return;
    const path = savePathOf(cfg, store);
    if (!path || !existsSync(path)) return;
    const now = stamp(path);
    if (now !== last) {
      if (last) { changedAt = Date.now(); heardOf(store).saved = new Date().toISOString(); }   // what was there at the start is not a change
      last = now;
      return;
    }
    if (!changedAt || Date.now() - changedAt < 2 * every) return;     // held still
    let bytes: Uint8Array, asks: boolean;
    try { bytes = new Uint8Array(readFileSync(path)); asks = readSave(bytes).party.some((d) => d.asked) || wireFlags(bytes).calling; } catch { changedAt = 0; return; }
    recordSave(cfg, bytes, "game", "this computer", "", followedOf(store));                  // C-364: a SYNC's own write is already there
    const id = sha1(bytes), wed = store.married(), p = (() => { try { return readProfile(bytes); } catch { return null; } })();
    const ours = !!wed && !!p && wed.name === p.name && wed.trainerId === p.trainerId && wed.secretId === p.secretId;
    if (!asks || !ours || id === done) { changedAt = 0; return; }    // nothing asked, or not its game: read as it is
    if (await heldOpen(path) !== false) return;                       // the game still has it (or it cannot be told)
    changedAt = 0; done = id;
    try { await runSync({ ...cfg, savePath: path }, store, { deviceId: "", query: {}, body: {} }); } catch { /* SYNC by hand says why */ }
    last = stamp(path);                                               // its own write is not a change to answer
  };
  setInterval(() => { if (busy) return; busy = true; tick().catch(() => {}).finally(() => { busy = false; }); }, every).unref();
}
// Whether a program has the file open (lsof, on macOS and Linux), or null when that cannot be told -- then nothing is written
function heldOpen(path: string): Promise<boolean | null> {
  return new Promise((done) => execFile("lsof", ["-t", "--", path], { timeout: 4000 }, (err, out) => {
    if (!err) return done(String(out).trim().length > 0);
    done((err as { code?: unknown }).code === 1 && !String(out).trim() ? false : null);   // 1, and nothing: no program has it
  }));
}
// C-204: the save holds THE SUBTLE LAYER -- words under words may be said
// Who a talk is with, for the module's persona: the daemon a device carries, its day and the user's next step (C-180)
function talkWho(ecfg: Config, store: Store, deviceId: string) {
  const st = deviceState(ecfg, store, new Date(), deviceId), d = st.daemon;
  return {
    daemon: d ? { nickname: d.nickname, gender: d.gender, name: d.name, types: (d.types as string[]).join("/"), category: d.category, entry: d.entry,
                  said: (SPECIES[String(d.species)]?.said as string | undefined) || undefined,   // C-303: what it says of itself
                  level: d.level ?? null, mood: d.life?.word,                                  // the user: its game, to ask about
                  fed: d.life ? `fed ${d.life.fed.today}, watered ${d.life.watered.today} today` : undefined,
                  dream: (st as { dream?: { text: string } }).dream?.text }
              : { nickname: "your daemon" },
    day: { day: st.day.name, theme: st.day.theme, cue: st.day.virtue }, season: st.season,
    goal: st.step ? { goal: st.step.goal, step: st.step.text, milestone: st.step.milestone?.title ?? "" } : null,
  };
}
// C-252: who the daemon carried is, as self.ts says it -- the save's friendship and its week's trend (one snapshot a day,
// kept in the store), its life and feelings, last night's dream, and the trainer and the box from this machine's settings
export function selfFacts(ecfg: Config, store: Store, deviceId: string, now = new Date()): SelfFacts {
  const st = deviceState(ecfg, store, now, deviceId), d = st.daemon as Record<string, any> | null, w = talkWho(ecfg, store, deviceId);
  const kind = validDeviceId(deviceId) ? kindOf(deviceId) : "";
  // C-338: the persona of the day, as it stands -- what it wrote at wake of meeting today, and the forecast (read, never built here)
  const carried = d ? carriedDaemon(ecfg, store, deviceId) : null;
  const today = carried ? todayOf(readPersona(store.getSetting(`persona.${carried.personality >>> 0}`)), now) : null;
  // C-795: the night's dream (freshDream, the newest) unless another daemon dreamt it -- then its own, or none
  const dreamer = dreamsOf(store)[0]?.personality;
  const dream = (carried && dreamer != null && dreamer >>> 0 !== carried.personality >>> 0 ? freshDream(store, now, carried.personality)?.text
                                                                                          : (w.daemon as { dream?: string }).dream) ?? null;
  return { ...w.daemon, nickname: w.daemon.nickname, box: store.getSetting("self.box") || undefined,
           device: kind ? (store.getSetting(`self.device.${kind}`) || kind.toUpperCase()) : undefined,
           trainer: store.getSetting("self.trainer") || undefined,
           friendship: d && typeof d.friendship === "number" ? d.friendship : null, bondTrend: d && carried ? trendFor(ecfg, store, carried.personality, d.friendship, now) : null,
           life: d?.life ?? null, feelings: d ? core.daemonFeelings(store, now, null, core.caresFor(store, carried?.personality), carried?.species ?? null) : null,
           state: d ? core.daemonState(store, now, core.caresFor(store, carried?.personality), carried?.species ?? null) : null,   // T-831   // C-795: its own
           dream,
           ...(carried ? (({ yesterday, month, kept }) => ({ yesterday, month, kept }))(memoryOf(ecfg, store, carried.personality)) : {}),   // its own
           day: w.day, season: w.season, goal: w.goal, sky: skyLine(weatherToday(store, now)) || null, today,
           spirits: d ? spiritsSaid(carried?.spirits?.class ?? null, spiritTotalsNow(store, now)) : null };
}
// C-795: the bond's week, each daemon's own (self.bondDays.<personality>): its trend, and today's snapshot kept. The days
// kept before they were kept apart (self.bondDays) go to the trainer's own daemon, once.
function trendFor(ecfg: Config, store: Store, personality: number, friendship: unknown, now: Date): SelfFacts["bondTrend"] {
  if (typeof friendship !== "number") return null;
  const p = personality >>> 0, key = `self.bondDays.${p}`, today = now.toLocaleDateString("en-CA"), old = store.getSetting("self.bondDays");
  let kept = store.getSetting(key);
  if (kept === null && old !== null && (yoursOf(store, awayNow(ecfg))?.daemon.personality ?? -1) >>> 0 === p) {
    kept = old;
    store.setSetting(key, old);
    store.setSetting("self.bondDays", null);
  }
  let days: Record<string, number> = {};
  try { days = JSON.parse(kept ?? "{}"); } catch { /* a fresh start */ }
  if (days[today] === undefined) store.setSetting(key, JSON.stringify(keepBondDay(days, today, friendship)));
  return bondTrend(days, today, friendship);
}
// Per-daemon memory (docs/TEXTING.md ticket 5): what a daemon remembers, by its personality -- the memory made before it
// was kept apart adopted, once, by the trainer's own daemon (memory.ts adoptMemory)
function adoptOnce(ecfg: Config, store: Store) {
  if (store.getSetting(ADOPTED) !== null) return;
  const y = carriedDaemon(ecfg, store, "");
  if (y) adoptMemory((k) => store.getSetting(k), (k, v) => store.setSetting(k, v), y.personality);
}
function memoryOf(ecfg: Config, store: Store, daemon: number): Remembered {
  adoptOnce(ecfg, store);
  return rememberedOf((k) => store.getSetting(k), daemon);
}
// C-795: what is the household's and no one daemon's -- whose home it is, the day, the season, the sky and the goal
function householdFacts(ecfg: Config, store: Store, now = new Date()) {
  const { day, season, goal } = talkWho(ecfg, store, "");
  return { trainer: store.getSetting("self.trainer") || undefined, box: store.getSetting("self.box") || undefined,
           day, season, goal, sky: skyLine(weatherToday(store, now)) || null };
}
// who a daemon held in the game is, from the save and the INDEX
function heldWho(ecfg: Config, d: Textable, rec: PartyDaemon | undefined): SelfFacts {
  const row = SPECIES[String(d.species)];
  return { nickname: d.nickname, name: rec?.name, types: (row?.types ?? []).join("/"), category: row?.category,
           entry: row?.entry?.[ecfg.edition] ?? undefined, said: row?.said || undefined, level: d.level };
}
// C-795: the whole self of any daemon out. Carried -- by a device, or the trainer's own -- it is selfFacts as it stands
// there; carried by none, its own care, feelings, dream, day and memory, by its personality (ownself.ts), over who it is
// and the household's day
export function factsOfDaemon(cfg: Config, store: Store, d: Textable, rec: PartyDaemon | undefined, now = new Date()): SelfFacts {
  const p = d.personality >>> 0, away = awayNow(cfg);
  const dev = Object.entries(carryView(store, away).byDevice).find(([id, x]) => validDeviceId(id) && x.personality >>> 0 === p)?.[0];
  if (dev !== undefined) return selfFacts(cfg, store, dev, now);
  const yours = yoursOf(store, away)?.daemon;
  if (yours && yours.personality >>> 0 === p) return selfFacts(cfg, store, "", now);
  const who = core.caresFor(store, p), { yesterday, month, kept } = memoryOf(cfg, store, p);
  return ownFacts({ ...heldWho(cfg, d, rec), gender: genderOf(d.species, p), ...householdFacts(cfg, store, now),
                    today: todayOf(readPersona(store.getSetting(`persona.${p}`)), now),
                    bondTrend: trendFor(cfg, store, p, rec?.friendship, now) },
                  { life: core.daemonLife(store, now, who), feelings: core.daemonFeelings(store, now, null, who, d.species), state: core.daemonState(store, now, who, d.species),
                    dream: freshDream(store, now, p)?.text ?? null, friendship: rec?.friendship ?? null, yesterday, month, kept });
}
const NO_MEMORY: Remembered = { yesterday: null, month: null, kept: [], day: null };
// C-296: the four running totals, from four weeks of the companion's own log
const spiritTotalsNow = (store: Store, now = new Date()) => spiritTotals(store.interactionsSince(new Date(now.getTime() - (SPIRIT_DAYS + 1) * 86400000)), now);
const TEXT_TOKENS = 160;  // TEXTING: a text or two
const TALK_TOKENS = 90;   // C-249: a talk's answer through the Tiiny -- two or three sentences
const STREAM_FIRST_MS = 10_000;   // C-831: the Tiiny's voice starts in about a second; past this the phone speaks instead
const selfText = (ecfg: Config, store: Store, deviceId: string, length: SelfLength) =>
  selfOf(selfFacts(ecfg, store, deviceId), length, store.getSetting("self.instructions") || SELF_INSTRUCTIONS);
// C-572: the words the daemon a body carries has learned (damagotchi/words.ts), kept by its personality under one setting
function learnedFor(ecfg: Config, store: Store, deviceId: string) {
  const d = carriedDaemon(ecfg, store, deviceId);
  if (!d) return null;
  const all = readLearned(store.getSetting("words.learned")), key = String(d.personality >>> 0);
  const names = [d.nickname, store.getSetting("self.trainer")].filter((x): x is string => !!x);
  const l: Learned = { ...nothingLearned(d.species, names), ...(all[key] ?? {}), species: d.species, names };
  return { l, keep: (v: Learned) => store.setSetting("words.learned", JSON.stringify({ ...all, [key]: v })) };
}
// the voice they are said ahead in: its own, not shaded by how it feels, so a line kept is the same line the next day
const wordsVoice = (store: Store, species: number) => {
  const row = SPECIES[String(species)];
  return voiceRecipe({ types: row?.types, category: row?.category, species }, null, store.getSetting(`voice.recipe.${species}`) ?? "");
};
// C-251: the voice the carried daemon speaks in -- its trainer's own recipe for it (voice.recipe.<species>), else its
// type's, shaded by how it feels now; said to a voice-design model with every line
function voiceFor(ecfg: Config, store: Store, deviceId: string, now = new Date()) {
  const d = deviceState(ecfg, store, now, deviceId).daemon as Record<string, any> | null;
  if (!d) return { species: null as number | null, recipe: voiceRecipe({}, null), own: "" };
  return voiceShaded(store, d.species, d.types, d.category, null, now);
}
// C-795: a voice as it is now -- the trainer's own recipe for its species, else its type's, shaded by how it feels: the
// carried daemon's by the day's feelings (who null), any other daemon's by its OWN (who: its personality)
function voiceShaded(store: Store, species: number, types: unknown, category: string | undefined, who: number | null, now = new Date()) {
  const own = store.getSetting(`voice.recipe.${species}`) ?? "";
  return { species, own, recipe: voiceRecipe({ types: types as string[] | string, category, species }, core.daemonFeelings(store, now, null, who, species), own) };
}
// C-795: {personality} on a voice or a song -- the daemon out of the game that is asked for. A number that is no
// personality is 400, a daemon not out now 409 (DRAFT), both before any work is queued; absent is no one (null)
// C-795: a daemon out of the game as it is shown until SYNC writes what it became (core.ts deviceState): the species it
// evolved to here (read only, evolvedOf), and, if it had no nickname of its own, that species' name. The one place CHAT
// reads a daemon out: the party and boxes it lists, and the daemon a voice or a song is asked of
function evolvedAs<T extends { personality: number; species: number; name?: string; nickname: string }>(store: Store, d: T): T {
  const e = evolvedOf(store, d.personality);
  if (!e || e.to === d.species) return d;
  const name = SPECIES[String(e.to)]?.name as string | undefined;
  return { ...d, species: e.to, ...(name ? { name } : {}), nickname: d.nickname === d.name ? name ?? d.nickname : d.nickname };
}
function namedDaemon(ecfg: Config, store: Store, raw: unknown): { d: ReturnType<typeof awayNow>[number] } | { error: string; status: number; code?: string } | null {
  if (raw === undefined || raw === null) return null;
  const p = typeof raw === "number" || (typeof raw === "string" && raw.trim()) ? Number(raw) : NaN;
  if (!Number.isInteger(p) || p < 0 || p > 0xffffffff) return { error: "personality is a daemon's number", status: 400 };   // DRAFT
  const d = awayNow(ecfg).find((x) => x.personality >>> 0 === p);
  return d ? { d: evolvedAs(store, d) } : { error: "That daemon is not out of the game now.", status: 409, code: "home" };   // DRAFT
}
const namedVoice = (store: Store, d: ReturnType<typeof awayNow>[number], now = new Date()) => {
  const row = SPECIES[String(d.species)];
  return voiceShaded(store, d.species, row?.types, row?.category, core.caresFor(store, d.personality >>> 0), now).recipe;
};
// C-334: the carried daemon as its sleep sounds are made from it -- its INDEX self, its feelings, its care (sleepsound.ts)
// One read of the state, not selfFacts: that reads it three times and walks four weeks of the log for the spirits, and
// /api/sleep took seven seconds -- past the watch's four, so the Ultra heard nothing and asked for nothing (2026-11-11)
function sleepContextFor(ecfg: Config, store: Store, deviceId: string, now = new Date()): SleepContext | null {
  const d = deviceState(ecfg, store, now, deviceId).daemon as Record<string, any> | null;
  if (!d) return null;
  return { species: d.species as number, nickname: d.nickname, types: d.types, category: d.category, entry: d.entry ?? null,
           feelings: core.daemonFeelings(store, now, null, null, d.species as number) ?? null, care: (d.life as { care?: SleepContext["care"] } | null)?.care ?? null,
           month: now.getMonth() + 1,   // C-386: the key is the month's
           nature: core.natureOfSpecies(d.species as number), state: core.daemonState(store, now, null, d.species as number) };   // T-831: its nature and how it feels
}
// C-334: a piece as a device sees it -- where each of its files is fetched (by its id), and how big
const trackOut = (t: SleepTrack) => ({ ...t, files: t.state === "ready"
  ? Object.fromEntries(Object.keys(SLEEP_FILES).map((f) => [f, `/api/sleep/track/${t.id}/${f}`])) : null });
// C-323 (the user, 2026-11-10: "an abstract system for any voice representation which can take in context and form a
// voice from it"): a voice by the name a caller gives -- "daemon" (the carried one), "player" (read from the save),
// "index", "entry", "book:<id>" -- as a recipe; a trainer's own (voice.recipe.<name>) used whole. null: no such name.
function namedRecipe(ecfg: Config, store: Store, deviceId: string, name: unknown, given?: unknown,
                     lane?: { species?: unknown; side?: unknown }): string | null {
  if (name === "daemon") return voiceFor(ecfg, store, deviceId).recipe;
  // HEAR IT (DAEMONS spec 2026-12-14-hear-it-design.md): "lane:<lane>" with {species} -- a lane's daemon of the site, in its
  // species' voice (its trainer's own where written), shaded by how its lane mind feels now; {side: "work"} wears THE MASK
  const ln = typeof name === "string" ? /^lane:([a-z][a-z0-9-]{1,15})$/.exec(name) : null;
  if (ln) {
    const species = Number(lane?.species), row = SPECIES[String(species)];
    if (!Number.isInteger(species) || !row) return null;
    const kept = keptFromJson(store.getSetting(`mind.lane.${ln[1]}`));
    const types: string[] = Array.isArray(row.types) ? row.types : [];
    const state = kept ? laneLitMind(kept, natureFrom(SPECIES[String(species)]?.nature ?? (naturesJson as { natures: Record<string, number[]> }).natures[String(species)]), laneWho(ln[1], types), [], Date.now()).state : null;
    const recipe = voiceRecipe({ types: row.types, category: row.category, species }, state ? feelingsOf(state) : null,
                               store.getSetting(`voice.recipe.${species}`) ?? "");
    return lane?.side === "work" ? workVoice(recipe) : recipe;
  }
  // C-329: "daemon:<species>" (":<its voice's key>" after, for the phone's keeping) -- any daemon's own voice: the recipe
  // given (a talk's party carries the one its own companion made), else its trainer's here, else its species'
  const sp = typeof name === "string" ? /^daemon:(\d{1,4})(?::[a-z0-9-]{1,40})?$/.exec(name) : null;
  if (sp) {
    const row = SPECIES[sp[1]];
    if (!row) return null;
    if (typeof given === "string" && given.trim()) return given.trim().slice(0, 600);
    return voiceRecipe({ types: row.types, category: row.category, species: Number(sp[1]) }, null, store.getSetting(`voice.recipe.${sp[1]}`) ?? "");
  }
  const s = speakerNamed(name, { daemon: () => ({ kind: "daemon" }), own: (n) => store.getSetting(`voice.recipe.${n}`),
                                 player: () => { try { return playerContextOf(hostOf(ecfg).save.read(), ecfg.edition); } catch { return null; } } });
  return s ? voiceOf(s).recipe : null;
}
// C-329: a daemon's persona card (ai/personaof.ts) by its personality, as it travels to the hub: its telling and record,
// the day's virtue over its shadow and its chakra, the goals by title and the next step (the user's choice: titles only
// across accounts) -- and, for the daemon carried, how it is cared for, its mood and last night's dream; for another daemon
// of the home, the same from its own cares and dreams when it has them (C-472, core.ownLife). Its voice is its
// trainer's own recipe or its species', without the mood, so a talk's voice does not move with it.
function personaCard(ecfg: Config, store: Store, personality: number, now = new Date()): PersonaFacts | null {
  const motifFor = (p: number) => motifOf(dreamsOf(store).filter((x) => x.personality != null && x.personality >>> 0 === p >>> 0));
  const d = awayNow(ecfg).find((x) => x.personality >>> 0 === personality);
  if (!d) return null;
  const w = talkWho(ecfg, store, ""), carried = carriedDaemon(ecfg, store);
  const goals = store.openGoals().slice(0, 4).map((g) => ({ goal: g.title, ...(w.goal?.goal === g.title ? { step: w.goal.step } : {}) }));
  const f = speciesFacts(d.species, d.nickname, ecfg.edition, d.personality);
  const isCarried = !!carried && carried.personality >>> 0 === personality;
  const life = isCarried ? core.daemonLife(store, now) : null;
  const own = isCarried ? null : core.ownLife(store, personality, now);   // C-472: another daemon of the home, with a life of its own
  return cardOf({ ...f, level: d.level, goals, day: dayFacts(now),
                  ...(life ? { mood: life.word, care: life.care, dream: (w.daemon as { dream?: string }).dream } : {}),
                  ...(own ? { mood: own.mood, care: own.care, ...(own.dream ? { dream: own.dream } : {}) } : {}),
                  ...(motifFor(personality) ? { motif: motifFor(personality)! } : {}),   // T-831: the dreams plan, Task 5
                  voice: voiceRecipe({ types: f.types, category: f.category, species: d.species }, null, store.getSetting(`voice.recipe.${d.species}`) ?? "") });
}
// C-329 + C-469: the card a talk sends -- personaCard and what the daemon has in mind now (cardOf keeps anything its
// person said at home). Not in personaCard itself: the day's persona is rebuilt when its facts move, not at every thought
function talkCard(ecfg: Config, store: Store, personality: number): PersonaFacts | null {
  const card = personaCard(ecfg, store, personality);
  if (!card) return null;
  let held: { words: string; from: string | null }[] = [];
  try { held = store.workingMemory(personality).held().map((h) => ({ words: h.words, from: h.from })); } catch { /* none held */ }
  return held.length ? cardOf({ ...card, inMind: held }) : card;
}
// C-303 (DAEMONS T-522): what a daemon says of itself (species.json `said`), and the voice it says it in -- its own
// (C-251), never the INDEX's. null when {own: true} was not asked, or it has no telling yet: its entry is read as before
function ownTelling(ecfg: Config, store: Store, deviceId: string, b: Record<string, any>): { text: string; recipe: string } | null {
  if (b.own !== true) return null;
  const carried = b.species === undefined ? voiceFor(ecfg, store, deviceId) : null;
  const sid = carried ? carried.species : Number(b.species);
  const row = sid == null ? null : SPECIES[String(sid)];
  if (!row?.said) return null;
  return { text: String(row.said), recipe: carried ? carried.recipe
    : voiceRecipe({ types: row.types, category: row.category, species: sid }, null, store.getSetting(`voice.recipe.${sid}`)) };
}
const bookHeld = (cfg: Config) => { const s = hostOf(cfg).save.read(); return !!s && readSubtle(s).held; };
export const today = (cfg: Config, store: Store, now = new Date()) => core.today(hostOf(cfg), store, now);
export const sync = (cfg: Config, store: Store, now = new Date()) => core.sync(hostOf(cfg), store, now);

const JOIN_TRIES = new Map<string, number[]>(), JOIN_MOST = 8, JOIN_WINDOW_MS = 10 * 60 * 1000;   // C-218
// C-219: this companion's way to the exchange -- the hub's address in SETTINGS (`trade.hub`), or none: it is the hub
export const tradeLink = (store: Store): Link => {
  const hub = store.getSetting("trade.hub");
  return hub ? remoteLink(store, hub) : localLink(store, KEYS);
};
export const doStep = (cfg: Config, store: Store, id: number, from: "site" | "device", deviceId = "") =>
  core.doStep(hostOf(cfg), store, id, from, deviceId);
const awayNow = (cfg: Config) => core.awayNow(hostOf(cfg));
// C-860: who a daemon away is, as it is shown (evolvedAs), for a TV to name and draw; nulls when it cannot be told.
// The save is read once for all who are asked of one answer
function daevoWho(cfg: Config, store: Store): Daevo["who"] {
  let away: ReturnType<typeof awayNow> | undefined;
  return (personality) => {
    try { away ??= awayNow(cfg); } catch { away = []; }
    const saved = away.find((d) => d.personality === personality);
    if (!saved) return { name: null, species: null, art: null };
    const d = evolvedAs(store, saved), rel = artFileOf(SPECIES[String(d.species)]?.art?.front);
    // /art/party paints the save's species, so one that evolved here is drawn as the INDEX draws what it became
    const art = !rel || !existsSync(join(ART_DIR, rel)) ? null
      : `${d.species === saved.species ? `/art/party/${saved.slot}` : `/art/species/${d.species}`}.png?p=${personality}`;   // ?p: a slot's daemon changes, and a TV caches by URL
    return { name: d.nickname || d.name || null, species: d.species, art };
  };
}
// C-860: the personalities away, or null when the save cannot be read
function awayKnown(cfg: Config): number[] | null {
  try { return core.awayKnown(hostOf(cfg))?.map((d) => d.personality) ?? null; } catch { return null; }
}
const carriedDaemon = (cfg: Config, store: Store, deviceId = "") => core.carriedDaemon(hostOf(cfg), store, deviceId);
// C-469: the carried daemon's WORKING MEMORY (workingmemory.ts), its day's own things read again (the goal's next step, what
// moved it most) -- or null with no daemon carried
function workingMind(cfg: Config, store: Store, deviceId = "", now = new Date()) {
  const d = carriedDaemon(cfg, store, deviceId);
  if (!d) return null;
  const mind = store.workingMemory(d.personality);
  try { mind.fromDay({ goal: store.currentGoal(), cause: mindNow(core.daemonState(store, now)).cause }); } catch { /* held as it was */ }
  return mind;
}
export const growFromStep = (cfg: Config, store: Store, stepId: number, deviceId = "") =>
  core.growFromStep(hostOf(cfg), store, stepId, deviceId);
// C-211 (the user, 2026-10-28: "configure the primary source (module or n8n ... green/red health indicator dots"): who
// answers a talk first, and whether each can -- n8n's voice server reachable, a module answering with a thinker. Checked
// on a minute's timer by the server (makeServer), never per request; every board's state carries it, so a watch draws
// its dots without asking. Unset, the module is first once one is known (as talkProvider).
export type TalkHealth = { n8n: { ok: boolean; at: string } | null; modules: { name: string; ok: boolean; at: string }[];
                           tiiny?: { ok: boolean; at: string; models: string[]; standIn?: string | null; why?: string | null } | null;   // C-249; C-373; C-374
                           endpoints?: EndpointHealth[] };                                  // C-280 (1)
let TALK_HEALTH: TalkHealth = { n8n: null, modules: [] };
// C-843: each set's lane of songs (machine/musicsets.ts), and whether the Tiiny is changing sets now
const LANES = new Lanes();
let SWAPPING = false;
let TIINY_WELL: TiinyWell | null = null;   // C-818: is it well, asked beside checkTalk so a slow reading holds nothing back
export const talkFirst = (store: Store): "module" | "n8n" => {
  const p = store.getSetting("talk.provider");
  return p ? (p === "module" ? "module" : "n8n") : TALK_HEALTH.modules.length ? "module" : "n8n";
};
// n8n first keeps the user's own choice of which (C-66: "local", the words never leaving home; "openrouter") -- only the
// module's turn is set over it (the review: a watch's talkfirst had set "auto" over "local")
// C-249: THE HUB card's choice may also be the Tiiny -- the boards keep the two they know (talkFirst), the app is told all three
const talkFirstOf = (store: Store): "module" | "n8n" | "tiiny" => store.getSetting("talk.provider") === "tiiny" ? "tiiny" : talkFirst(store);
const setTalkFirst = (store: Store, first: "module" | "n8n" | "tiiny") => {
  if (first === "tiiny") return store.setSetting("talk.provider", "tiiny");
  const was = store.getSetting("talk.provider");
  store.setSetting("talk.provider", first === "module" ? "module" : was === "local" || was === "openrouter" || was === "tiiny" ? was : "auto");
};
const talkNow = (store: Store) => ({ first: talkFirst(store), n8n: !!TALK_HEALTH.n8n?.ok, module: TALK_HEALTH.modules.some((m) => m.ok) });

// C-33: where a device on the Wi-Fi finds this server -- only when it listens on the network at all
export const deviceState = (cfg: Config, store: Store, now = new Date(), deviceId = "", as: string | null = null) => {
  const addr = cfg.host === "0.0.0.0" ? lanAddress() : null;
  return { ...core.deviceState(hostOf(cfg), store, now, deviceId, addr ? `http://${addr}:${cfg.port}` : null, as), talk: talkNow(store),
           tvs: tvsForDevice((k) => store.getSetting(k)) };   // C-256: the TVs, so a watch reached through the phone has them
};

const ART_DIR = fileURLToPath(new URL("../data/art/", import.meta.url));
// the books whose pictures the game exports (data/art/<book>_<picture>_<frame>.png, <book>_cover.png): T-423, C-299,
// DAEMONS T-533 (THE ORIGIN OF A DAEMON's emblems)
const BOOKS_WITH_ART = ["subtle", "hermetic", "eudaimon", "unity", "origin", "shadow", "lore", "daemicom", "familiars", "talismans"] as const;   // DAEMONS T-622: the last four; C-474: THE SPELL LEFT RUNNING
// C-24: a species as the INDEX draws it, in its type's colours (no routines to paint: the streak slots take the body's
// mid tone) -- or null when the species has no art
const speciesPngCache = new Map<string, Buffer | null>();
const SEASON_NAMES = ["winter", "spring", "summer", "autumn"];
// a species' picture in data/art/, from its front's path in species.json: <name>.png, or for one drawn as several forms
// in a folder of its own (C-315, SYMBOL: gfx/daemons/symbol/a_front.png) the folder's name, <folder>.png
function artFileOf(front: string | undefined): string | undefined {
  const parts = front?.split("/") ?? [];
  return front && (parts.length > 3 && parts[parts.length - 2] !== "daemons" ? `${parts[parts.length - 2]}.png` : parts[parts.length - 1].replace("_front.png", ".png"));
}
// C-310: or one of its seasonal forms (the MUSAI branch: data/art/species/<name>_<season>.png), painted the same way
function speciesPng(species: string, season: string | null = null): Buffer | null {
  const key = season ? `${species}_${season}` : species;
  if (speciesPngCache.has(key)) return speciesPngCache.get(key)!;
  const row = SPECIES[species];
  // C-315: a species drawn as several forms keeps them in a folder of its own (SYMBOL: gfx/daemons/symbol/a_front.png);
  // DAEMONS companion_export writes its first form, A, as art/symbol.png -- the INDEX shows it, as the game's entry does
  const rel = season ? row?.seasons?.[season]?.art : artFileOf(row?.art?.front);
  const file = rel && join(ART_DIR, rel);
  const png = file && existsSync(file) ? readFileSync(file) : null;
  const body = png && row.streaks ? repaint(png, (pal) => streakColours(pal, row.bodyType, [0, 0, 0, 0])) : png;
  speciesPngCache.set(key, body);
  return body;
}

const SPECIES = speciesJson as unknown as Record<string, any>;

// A JSON body, at most `most` bytes (the review, 2026-10-18: there was no limit, and the device door is open to the LAN);
// too big is 413 and not JSON is 400 -- the handler's catch answers with `status`
async function body(req: IncomingMessage, most = 4 * 1024 * 1024): Promise<any> {
  let s = "", n = 0;
  for await (const chunk of req) {
    n += (chunk as Buffer).length;
    if (n > most) throw Object.assign(new Error("that is too big"), { status: 413 });
    s += chunk;
  }
  try { return s ? JSON.parse(s) : {}; } catch { throw Object.assign(new Error("that is not JSON"), { status: 400 }); }
}

// The bytes of a request, up to a limit (a handheld's recording: C-66). null when it was larger.
async function rawBody(req: IncomingMessage, most = 2 * 1024 * 1024): Promise<Buffer | null> {
  const parts: Buffer[] = []; let n = 0;
  for await (const chunk of req) { n += chunk.length; if (n > most) return null; parts.push(chunk as Buffer); }
  return Buffer.concat(parts);
}

// C-64, C-65, C-66: the daemon's voice and its answers come from the user's n8n (seer/n8n: daemon/talk, and
// daemon/voice for the INDEX entry read aloud). The server calls it, never a device: the secret stays here, and the
// server knows which daemon is carried and what day it is.
// Whether the voice server can be reached at all, asked with a bare connection (three seconds), kept twenty: a fetch to
// a host that is not there waits for the system's own connect timeout -- longer than the relay's minute -- so a phone
// away from home heard nothing, not even why (2026-10-08: the Mac was off the home network, the voice server on it).
const reach = new Map<string, { at: number; ok: boolean }>();
function reachable(base: string): Promise<boolean> {
  const u = new URL(base), key = `${u.hostname}:${u.port || (u.protocol === "https:" ? 443 : 80)}`;
  const was = reach.get(key);
  if (was && Date.now() - was.at < 20000) return Promise.resolve(was.ok);
  return new Promise((done) => {
    const sock = createConnection({ host: u.hostname, port: Number(u.port || (u.protocol === "https:" ? 443 : 80)) });
    const end = (ok: boolean) => { sock.destroy(); reach.set(key, { at: Date.now(), ok }); done(ok); };
    sock.setTimeout(3000, () => end(false));
    sock.once("connect", () => end(true));
    sock.once("error", () => end(false));
  });
}

async function n8n(cfg: Config, hook: string, payload: unknown): Promise<Record<string, unknown>> {
  if (!cfg.talk.url) return { error: "no voice server set: add \"talk\": {\"url\": \"http://<n8n>:5678/webhook\"} to server/config.json" };
  if (!(await reachable(cfg.talk.url)))
    return { error: `the voice server (${new URL(cfg.talk.url).host}) cannot be reached from the companion` };
  const secret = cfg.talk.secret ?? process.env[cfg.talk.secretEnv] ?? "";
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 180000);
  try {
    const r = await fetch(`${cfg.talk.url.replace(/\/$/, "")}/${hook}`, { method: "POST", signal: stop.signal,
      headers: { "content-type": "application/json", "x-dex-secret": secret }, body: JSON.stringify(payload) });
    const j = await r.json().catch(() => ({ error: `the voice server answered ${r.status}` }));
    return j as Record<string, unknown>;
  } catch { return { error: "the voice server did not answer" }; } finally { clearTimeout(t); }
}

// C-91: the companion's own commit, read once at start, and whether app/ has changed since a given commit (a phone's
// build) -- so the phone can say plainly that a newer app is ready. Null when git cannot say (no repo, an unknown commit).
const REPO = fileURLToPath(new URL("../..", import.meta.url));
const git = (...args: string[]) => execFileSync("git", ["-C", REPO, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const REPO_COMMIT = (() => { try { return git("rev-parse", "--short", "HEAD"); } catch { return null; } })();
function appChangedSince(build: string): boolean | null {
  try { execFileSync("git", ["-C", REPO, "diff", "--quiet", build, "HEAD", "--", "app"], { stdio: "ignore" }); return false; }
  catch (e: any) { return e?.status === 1 ? true : null; }
}

const reply = (res: ServerResponse, r: Reply) => send(res, r.status, r.body);
// C-177 (the user, 2026-10-21: "once we download we should tx/rx minimal data"): every answer carries an ETag, the sum
// of its body, and a GET that sends the one it already holds (If-None-Match) is answered 304 with no body -- so a device
// that asks again and again for what has not changed moves a few hundred bytes, not the INDEX's 110 KB.
export const etagOf = (body: string) => `"${createHash("sha1").update(body).digest("base64url").slice(0, 16)}"`;
// C-413: a cover's small copy, made the first time it is asked for (thumbs.ts); the painting itself when it cannot be
async function sendSmallCover(res: ServerResponse, full: string) {
  const small = await smallCover(full);
  const [f, type] = small ? [small, "image/jpeg"] : [full, "image/png"];
  res.writeHead(200, { "content-type": type, "content-length": statSync(f).size, "access-control-allow-origin": "*",
                       "cache-control": "max-age=86400" });
  return createReadStream(f).pipe(res);
}
function send(res: ServerResponse, status: number, data: unknown) {
  const body = JSON.stringify(data);
  const head: Record<string, string> = { "content-type": "application/json", "access-control-allow-origin": "*" };
  if (status === 200) {
    head.etag = etagOf(body);
    const req = res.req as IncomingMessage | undefined;
    if (req?.method === "GET" && req.headers["if-none-match"] === head.etag) {
      res.writeHead(304, { etag: head.etag, "access-control-allow-origin": "*" });
      return res.end();
    }
  }
  res.writeHead(status, head);
  res.end(body);
}

// C-10: answer the game's requests in the configured save. The game must be closed first -- an emulator that is still
// running writes its own copy back over this one. A backup of the whole file goes beside it every time, and the file is
// written only when something was asked.

// C-09: THE SYNC PROTOCOL's server side (PLAN 4: HTTP + JSON over Wi-Fi, small enough for an ESP32). A device pulls
// one document and pushes the steps ticked off on it. Its daemon is the party's AWAY one -- sending a daemon in the game
// is what puts it on the device. Its mood is C-13's, whose rules are open, so it is null until they are written. This
// is on the local network only and carries no secret; accounts are C-11's.
// A party daemon's front sprite as the game draws it, its streaks painted for its routines (C-18); null if none.
// C-213: a party slot's face (its eyes and mouth, faces.json), for its mouth while it speaks
function partyFace(cfg: Config, slot: number): Face | null {
  if (!cfg.savePath || !existsSync(cfg.savePath)) return null;
  const bytes = new Uint8Array(readFileSync(cfg.savePath));
  const d = [...readSave(bytes).party, ...readAway(bytes)].find((p: any) => p.slot === slot);
  const f = d ? faceOf(core.artName(d.species)) : null;
  return f?.mouth ? f : null;
}
// the key a device files a daemon's picture under -- the same as the state's `artKey` (core.ts), so the reply names whose it is
const artKeyOf = core.artKeyOf;   // C-296: with its spirits' tone
function partyArtKey(cfg: Config, which: (p: any) => boolean): string | null {
  if (!cfg.savePath || !existsSync(cfg.savePath)) return null;
  const bytes = new Uint8Array(readFileSync(cfg.savePath));
  const d = [...readSave(bytes).party, ...readAway(bytes)].find(which);
  return d ? artKeyOf(d) : null;
}
function partyPng(cfg: Config, which: (p: any) => boolean): Buffer | null {
  if (!cfg.savePath || !existsSync(cfg.savePath)) return null;
  const bytes = new Uint8Array(readFileSync(cfg.savePath));
  const d = [...readSave(bytes).party, ...readAway(bytes)].find(which);   // C-103: a daemon away in a box has its art too
  const row = d && SPECIES[String(d.species)];
  const rel = artFileOf(row?.art?.front), file = rel && join(ART_DIR, rel);   // C-254: SYMBOL's, found by its folder as the INDEX's is
  if (!d || !file || !existsSync(file)) return null;
  const png = readFileSync(file), painted = row.streaks ? repaint(png, (pal) => streakColours(pal, row.bodyType, d.moves)) : png;
  // C-296: in its spirits' tone -- lighter in good spirits, darker in low, its type's colour kept (the body's colours only)
  const tone = toneShade(toneOf(d.spirits));
  return tone ? Buffer.from(repaint(painted, (pal) => pal.slice(SHADED.first, SHADED.first + SHADED.count).map((c) => shade(c, tone)), SHADED.first)) : painted;
}

// C-138: the face a device that only shows pictures is sent -- this device's daemon (C-80), its expression and its den,
// and `rev`, which changes when any picture would. `info` is all the board reads; the pictures are drawn on request.
function boxFace(cfg: Config, store: Store, deviceId: string) {
  const d = deviceState(cfg, store, new Date(), deviceId).daemon as any;
  const face = d ? faceOf(core.artName(d.species)) : null;
  const named = EXPRESSIONS[d?.expression?.name ?? "awake"] ?? EXPRESSIONS.awake;
  // C-266: its girth and its worn eyes, as it has been cared for, kept over the named expression
  const own = { ...named, pose: { ...named.pose, girth: d?.expression?.pose?.girth ?? 1 }, worn: d?.expression?.worn };
  const den = d?.den ?? denOf([]);
  const rev = faceRev({ artKey: d?.artKey ?? null, expression: own.name, den, mouth: face?.mouth ?? null, care: [own.pose.girth, own.worn ?? null] });
  return { d, face, own, den, rev,
           info: { rev, has: !!d, name: d ? String(d.nickname || d.name || "") : "", wall: den.wall, floor: den.floor, glow: den.glow } };
}
const facePngs = new Map<string, Buffer>();                      // a revision's pictures, drawn once each
function facePng(cfg: Config, f: ReturnType<typeof boxFace>, phase: Phase, frame: number): Buffer {
  const key = `${f.rev}:${f.d?.slot ?? "-"}:${phase}:${frame}`;
  let png = facePngs.get(key);
  if (!png) {
    const sprite = f.d ? partyPng(cfg, (p) => p.slot === f.d.slot) : null;
    png = renderFace(sprite, f.own, f.face, f.den, phase, frame);
    if (facePngs.size > 120) facePngs.clear();
    facePngs.set(key, png);
  }
  return png;
}

// C-29: the save path and what the Settings screen shows about it. The effective path is the one Settings set, else
// config.json. `source` tells the user which, so "it just worked" never leaves them wondering where it read from.
function settingsView(cfg: Config, store: Store, here = true) {   // here: asked on this machine (C-170: the site away cannot pick)
  const set = store.getSetting("savePath"), mirror = store.getSetting("save.mirror") === "on";
  const savePath = mirror ? mirrorPath(cfg, store) : set ?? cfg.savePath ?? null;
  const exists = !!(savePath && existsSync(savePath));
  // A file is only a save if one of its two slots checks out -- so a wrong pick is said at once, not at SYNC.
  let valid = false;
  if (exists) { try { readSave(new Uint8Array(readFileSync(savePath!))); valid = true; } catch { valid = false; } }
  return { savePath, dir: savePath ? dirname(savePath) : null, exists, valid,
           source: mirror ? "mirror" : set ? "settings" : cfg.savePath ? "config.json" : "none", edition: cfg.edition,
           canPick: platform() === "darwin" && here };
}

// A native "choose file" dialog on the user's own Mac, so they get a real path (a browser file picker hides it). Only
// local, only on request. Returns null if the user cancels or this is not a Mac.
// Asynchronous, so the server keeps answering the device and the app while the dialog waits on the user.
function pickSaveFile(): Promise<string | null> {
  if (platform() !== "darwin") return Promise.resolve(null);
  const script = 'try\nPOSIX path of (choose file with prompt "Choose your DAEMONS save (.sav)")\nend try';
  return new Promise((resolve) =>
    execFile("osascript", ["-e", script], { encoding: "utf-8" }, (err, out) => resolve(err ? null : out.trim() || null)));
}

function revealInFinder(p: string | null) {
  if (!p || platform() !== "darwin") return;
  try {
    if (existsSync(p)) execFileSync("open", ["-R", p]);          // reveal the file
    else if (existsSync(dirname(p))) execFileSync("open", [dirname(p)]);   // or just open the folder it should go in
  } catch { /* best effort */ }
}

const isLoopback = (a?: string) => !a || a === "127.0.0.1" || a === "::1" || a === "::ffff:127.0.0.1";
// The review (2026-10-18): a web page open in the user's browser could drive this server -- this machine is trusted, and
// every answer says access-control-allow-origin: *. Now a browser's request must come from a page of ours (an Origin
// whose host is this machine, an address, a .local or .ts.net name, or a bare name on the LAN), and the Host it asked
// for must be one of those too, so a look-alike name pointed at this machine (DNS rebinding) is refused. The phone app,
// the boards, n8n and Home Assistant send no Origin.
// C-499 (the user, 2026-11-23: THE ENGINE ROOM "should be accessible to the outside world (but protected by a password if
// it is an outside world address), remember we are moving away from tailscale"): its public name(s), the Mac mini's Apache
// in front (a password, then a proxy to the hub over the home network, as dashboard.daemons is to EUDAIMONIA, E-18/E-19).
// A public name is taken only on a request that came through a proxy (it carries X-Forwarded-For), and such a request is
// THE OUTSIDE WORLD: a paired key opens the API, nothing else does -- no board's key, no device door; only the page's own
// files, its pictures and a pairing code are open without one. The rule only ever narrows: a forged header gains nothing.
export const PUBLIC_ADMIN_HOSTS = (process.env.ENGINE_ROOM_PUBLIC_HOSTS ?? "engine.daemons.codemusic.ca")
  .split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
export function publicAdminHost(hostOrUrl: string): boolean {
  let name = hostOrUrl.trim().toLowerCase();
  try { name = new URL(name.includes("://") ? name : `https://${name}`).hostname; } catch { return false; }
  return PUBLIC_ADMIN_HOSTS.includes(name);
}
// C-648 (the user, 2026-11-30): THE HOARD's site has a public name of its own, signed into with a passkey -- THE AETHER's
// (the user's choice by multiple choice, 2026-11-30: the umbrella over THE HOARD, FIND MY DAEMON and FRIENDS; ether.daemons
// redirects to it at the proxy). Through it
// only the site, THE HOARD's requests, its door and its sign-in answer; anything else goes to the site.
export const PUBLIC_HOARD_HOSTS = (process.env.HOARD_PUBLIC_HOSTS ?? "aether.daemons.codemusic.ca")
  .split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
export function publicHoardHost(hostOrUrl: string): boolean {
  let name = hostOrUrl.trim().toLowerCase();
  try { name = new URL(name.includes("://") ? name : `https://${name}`).hostname; } catch { return false; }
  return PUBLIC_HOARD_HOSTS.includes(name);
}
export function ourHost(hostOrUrl: string): boolean {
  let name = hostOrUrl.trim().toLowerCase();
  if (!name) return true;
  if (name === "null") return false;                                            // a sandboxed page's Origin
  try { name = new URL(name.includes("://") ? name : `http://${name}`).hostname; } catch { return false; }
  name = name.replace(/^\[|\]$/g, "");
  if (!name) return false;
  if (/^[0-9.]+$/.test(name) || name.includes(":")) return true;               // an address, v4 or v6
  return name === "localhost" || name === "host.docker.internal" || name.endsWith(".local") || name.endsWith(".ts.net") || !name.includes(".");
}
// What a board may log about itself over the network (INTERACT): its routines, the CASINO's coins and seat, and its cares.
// SYNC writes `exp` and `met` into the save, so only the companion itself writes those (the review, 2026-10-18).
// C-190: the boards with a LoRa radio (docs/DEVICES.md)
const LORA_KINDS = /^(t-deck|t-watch-s3|t-watch-ultra)/;
export const NETWORK_KINDS = ["routine", "casino", "table", "feed", "water", "train", "sleep", "wake", "setting", "night", "where", "read", "lean", "talkfirst", "spellcraft", "glass"];   // C-238: spellcraft   // C-159: setting; C-200: night; C-174: where; C-203: read, lean; C-211: talkfirst
// C-53: what only this machine may do, even for a paired phone -- make a pairing code, list or forget phones, open the
// network, or open a dialog or a Finder window on the Mac
// C-256: the Rokus on this network -- an SSDP search for roku:ecp, then each one's own name. Two seconds, at most eight.
async function findRokus(wait = 2000): Promise<{ host: string; name: string }[]> {
  const hosts = new Set<string>();
  await new Promise<void>((done) => {
    const sock = createSocket({ type: "udp4", reuseAddr: true });
    const end = () => { try { sock.close(); } catch { /* closed */ } done(); };
    sock.on("error", end);
    sock.on("message", (m) => {
      const loc = /^location:\s*http:\/\/([^:/\s]+):8060/im.exec(m.toString());
      const h = loc ? lanHost(loc[1]) : null;
      if (h && hosts.size < 8) hosts.add(h);
    });
    sock.bind(0, () => {
      const q = "M-SEARCH * HTTP/1.1\r\nHost: 239.255.255.250:1900\r\nMan: \"ssdp:discover\"\r\nST: roku:ecp\r\nMX: 1\r\n\r\n";
      sock.send(q, 1900, "239.255.255.250");
      setTimeout(end, wait);
    });
  });
  return Promise.all([...hosts].map(async (host) => {
    try {
      const x = await (await fetch(`http://${host}:8060/query/device-info`, { signal: AbortSignal.timeout(2000) })).text();
      const n = /<user-device-name>([^<]+)</.exec(x)?.[1] ?? /<friendly-device-name>([^<]+)</.exec(x)?.[1] ?? /<model-name>([^<]+)</.exec(x)?.[1];
      return { host, name: (n ?? "Roku").trim().slice(0, 16) };
    } catch { return { host, name: "Roku" }; }
  }));
}
const LOCAL_ONLY = ["/api/pair/code", "/api/pair/phones", "/api/pair/forget", "/api/settings/network",
                    "/api/settings/pick", "/api/settings/reveal", "/api/settings/relay", "/api/settings/home",
                    "/api/settings/backup", "/api/settings/backup/on", "/api/settings/backup/now", "/api/settings/backup/vault",   // C-434
                    "/api/settings/backup/prove", "/api/settings/backup/restore"];   // C-662, C-672
// C-56: the user's n8n carries a phone's requests here from anywhere, marking each with the relay's secret. A relayed
// request is an INTERNET request: a paired phone's key for everything (the device's own door included), no pairing,
// nothing that is this machine's alone.
const RELAY_HEADER = "x-companion-relay";
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
export function relaySecret(store: Store): string {
  let s = store.getSetting("relay.secret");
  if (!s) { s = randomBytes(24).toString("base64url"); store.setSetting("relay.secret", s); }
  return s;
}
// C-342: of LOCAL_ONLY, what opens a dialog on the computer itself -- never anyone's but that machine's
const MACHINE_ONLY = ["/api/settings/pick", "/api/settings/reveal"];
export const DEVICE_DOOR = [
  (m: string, p: string) => m === "GET" && ["/api/device/state", "/api/device/art", "/api/device/commands", "/api/device/face", "/api/device/greet", "/api/device/tvs"].includes(p),
  (m: string, p: string) => m === "POST" &&
    ["/api/device/ticks", "/api/device/untick", "/api/device/interact", "/api/device/results", "/api/device/routines",
     "/api/device/remotes", "/api/device/networks", "/api/device/beacon", "/api/device/met", "/api/device/message", "/api/device/listen",
     "/api/device/battery", "/api/ai/talk", "/api/ai/speak", "/api/device/talk", "/api/device/speak",
     "/api/device/hello", "/api/device/card", "/api/device/note", "/api/device/note/written",
     "/api/device/broadcast", "/api/device/tv", "/api/device/meeting/start", "/api/device/meeting/part", "/api/device/meeting/end", "/api/device/voicenote", "/api/device/hear"].includes(p),   // C-212: a meeting's recording   // C-134: a board's own broadcast, over Wi-Fi or the relay (only the cable's loopback reached it)
  (m: string, p: string) => m === "GET" && (p.startsWith("/art/") || p.startsWith("/api/device/voice/") || p.startsWith("/api/device/talk/") || p.startsWith("/api/ai/voice/")),   // C-317: a voice streamed, by an id nobody can guess   // C-180: an answer fetched
  (m: string, p: string) => m === "GET" && (p === "/api/books" || p === "/api/book" || p === "/api/book/recording" || p === "/api/device/meeting" || p === "/api/index/list" || p === "/api/index/entry" || p === "/api/subtle/today" || p === "/api/arcana/today" || p === "/api/arcana/draw"),   // C-230: the book's question, on the Ultra   // C-199: the INDEX on the Ultra   // C-212: its write-up, for the watch   // C-208: the Ultra reads the books held
  // C-328: BATTLE -- a board or watch asks, answers and fights as itself (battleroute.ts seats it by x-device)
  (m: string, p: string) => (m === "GET" || m === "POST") && BATTLE_PATHS.includes(p),
  // C-541: the Pi program the household's volunteers built -- a public repository's build, fetched by a device's update
  (m: string, p: string) => m === "GET" && /^\/api\/builds\/pizero\/[a-z0-9][a-z0-9.-]{0,80}$/.test(p),
  // C-335: a board's newest firmware, onto its card
  (m: string, p: string) => m === "GET" && (p === "/api/firmware" || p === "/api/firmware/image"),
  // C-332: the game's music, a track at a time onto the Ultra's card
  (m: string, p: string) => m === "GET" && (p === "/api/music" || p === "/api/music/track"),
  // C-327: the household -- a watch swaps with, or shares a space with, another of the home's own devices
  (m: string, p: string) => (m === "GET" && p === "/api/household") || (m === "POST" && ["/api/household/swap", "/api/household/together", "/api/household/apart",
                                                                   "/api/household/converse", "/api/household/talks", "/api/household/talk", "/api/household/integrate"].includes(p)),   // C-329: the watch's dialogue
  // C-334: sleep sounds -- the watch lists them, asks for one, and copies a piece to its card by an id nobody can guess
  (m: string, p: string) => (m === "GET" && (p === "/api/sleep" || p === "/api/sleep/tracks" || p.startsWith("/api/sleep/track/"))) || (m === "POST" && p === "/api/sleep/make"),
  // C-849: the ambient set playing, and its pieces' files, as a sleep piece's
  (m: string, p: string) => m === "GET" && (p === "/api/ambient" || p.startsWith("/api/ambient/track/")),
  // C-362: a song's files, by an id nobody can guess, as a sleep piece's
  (m: string, p: string) => m === "GET" && /^\/api\/song\/[0-9a-f]{32}\/[a-z.0-9]{5,12}$/.test(p),
  // C-358: a file the community already shares (a cover, a piece), as a picture is fetched -- with no key to send
  (m: string, p: string) => m === "GET" && /^\/api\/community\/file\/\d{1,6}\/[a-z.]{5,16}$/.test(p),
  (m: string) => m === "OPTIONS",
];
// CALLOW SCHOOL stage 4: what each of the teacher's asks hands the thinker, and how its answer is read (teaching.ts)
const SCHOOL_ASKS = ["syllabus", "lesson", "diagram", "paper", "mark", "discipline", "chat"];
type SchoolTask = { how: string; ask: string; tokens: number; read: (t: string) => Record<string, unknown> | null };
const words = (v: unknown, most: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, most) : "");
function schoolTask(kind: string, b: any): SchoolTask | null {
  if (kind === "syllabus") {
    const subject = words(b.subject, 120), plan = Array.isArray(b.plan) ? (b.plan as PlanModule[]).slice(0, 8) : [];
    const part: Part | undefined = b.part && Number.isInteger(b.part.module) ? { module: b.part.module, lesson: Number.isInteger(b.part.lesson) ? b.part.lesson : undefined } : undefined;
    if (!subject) return null;
    return { how: PLAN_ASK, ask: syllabusAbout(subject, plan, part), tokens: 700, read: (t) => { const p = readPlan(t); return p.length ? { plan: p } : null; } };
  }
  if (kind === "lesson") {
    const course = words(b.course, 120), module = words(b.module, 120), lesson = words(b.lesson, 120);
    if (!lesson) return null;
    return { how: BOARD_LESSON_ASK, ask: `The course: ${course}. The module: ${module}. The lesson: ${lesson}.`, tokens: 1100,
             read: (t) => { const l = readLesson(t); return l ? { lesson: l } : null; } };
  }
  // the user, 2026-12-16: a lesson's diagram asked alone (one written before lessons had them, or drawn again)
  if (kind === "diagram") {
    const lesson = words(b.lesson, 120), book = words(b.book, 3000);
    if (!lesson) return null;
    return { how: DIAGRAM_ASK, ask: `The course: ${words(b.course, 120)}. The module: ${words(b.module, 120)}. The lesson: ${lesson}.` +
               (book ? `\nWhat the lesson says:\n${book}` : ""), tokens: 400,
             read: (t) => { const d = readDiagram(t); return d ? { diagram: d } : null; } };
  }
  if (kind === "paper") {
    const size = Math.max(3, Math.min(30, Number(b.size) || 5)), shorts = Math.max(0, Math.min(5, Number(b.shorts) || 0));
    const lessons = (Array.isArray(b.lessons) ? b.lessons : []).map((x: unknown) => words(x, 120)).filter(Boolean).slice(0, 40);
    if (!lessons.length) return null;
    return { how: paperAsk(size, shorts), ask: `The course: ${words(b.course, 120)}. The lessons:\n${lessons.join("\n")}`, tokens: 160 * size,
             read: (t) => { const q = readPaper(t); return q.length ? { questions: q } : null; } };
  }
  // FACULTY (the CALLOW SCHOOL design, 2026-12-20): which of the twelve a course's subject belongs to, asked once
  if (kind === "discipline") {
    const subject = words(b.subject, 120);
    if (!subject) return null;
    return { how: DISCIPLINE_ASK, ask: `The course: ${subject}`, tokens: 12, read: (t) => { const d = readDiscipline(t); return d ? { discipline: d } : null; } };
  }
  if (kind === "mark") {
    if (!words(b.question, 400) || !words(b.key, 300)) return null;
    return { how: MARK_SHORT_ASK, ask: markShortAbout(b.question, b.key, String(b.given ?? "")), tokens: 20,
             read: (t) => { const r = readShortMark(t); return r === null ? null : { right: r }; } };
  }
  const br = b.briefing as Briefing | undefined, said = words(b.said, 2000);
  if (!br || !Array.isArray(br.lessons) || !Array.isArray(br.syllabus) || !said) return null;
  const brief: Briefing = { course: words(br.course, 120), module: words(br.module, 120), covered: (Array.isArray(br.covered) ? br.covered : []).map((x) => words(x, 200)).slice(-12),
    syllabus: br.syllabus.slice(0, 12).map((m) => ({ title: words(m?.title, 120), done: m?.done === true, mark: Number.isFinite(m?.mark) ? Number(m.mark) : null })),
    lessons: br.lessons.slice(0, 8).map((l) => ({ title: words(l?.title, 120), text: words(l?.text, 1500) })),
    due: Number(br.due) || 0, weak: (Array.isArray(br.weak) ? br.weak : []).map((x) => words(x, 60)).slice(0, 6) };
  return { how: `${CHAT_ASK}\n\n${briefing(brief)}`, ask: said, tokens: 600,
           read: (t) => { const p = proposalIn(citesOnly(t, brief.lessons.length)); return p.answer ? { answer: p.answer, lesson: p.lesson } : null; } };
}

// C-766: all that a key which only thinks and speaks may ask -- words in a daemon's persona, and their voice
const THINKER_DOOR = [
  (m: string, p: string) => m === "POST" && (p === "/api/ai/say" || p === "/api/ai/speak"),
  // E-83: a recording made on the site, given back as words by whichever of the house's modules can hear; nothing of it is kept
  (m: string, p: string) => m === "POST" && p === "/api/ai/hear",
  (m: string, p: string) => m === "GET" && p.startsWith("/api/ai/voice/"),
  // CALLOW SCHOOL stage 4: a teacher's words in the house style, for the site to keep
  (m: string, p: string) => m === "POST" && p === "/api/ai/school",
  // EUDAIMONIA SOCIAL stage 3: a lane's daemon's mind, and the pictures it posts
  (m: string, p: string) => (m === "GET" || m === "POST") && /^\/api\/mind\/lane\/[a-z][a-z0-9-]{1,15}$/.test(p),
  (m: string, p: string) => (m === "POST" && p === "/api/ai/social/picture") || (m === "GET" && /^\/api\/ai\/social\/picture\/[0-9a-f]{16}(\.png)?$/.test(p)),
];

// C-571: all that a robot body's own key may ask -- who its daemon is and the words it has, a turn of talk, and that turn's voice
const BODY_DOOR = [
  (m: string, p: string) => m === "GET" && (p === "/api/self" || p === "/api/self/words" || p === "/api/self/said" || p.startsWith("/api/ai/voice/")),   // C-572: its words
  (m: string, p: string) => m === "POST" && (p === "/api/ai/talk" || p === "/api/self/words"),
];

// C-33: where a device on the Wi-Fi finds this server -- this machine's address on the local network.
// The name this computer answers to on whatever network it is on (Bonjour: M2cBook.local), so a phone paired by it finds
// the companion at home and away alike -- the address above changes with the network (seen 2026-10-17: paired at home,
// the phone lost the companion at another house on the same Wi-Fi as the computer). Null where there is no such name.
let bonjour: string | null | undefined;
export function bonjourName(): string | null {
  if (bonjour !== undefined) return bonjour;
  try {
    // C-170: on Linux the machine's own name, when avahi answers for it (the hub: daemons-hearth.local)
    const n = process.platform === "darwin" ? execFileSync("/usr/sbin/scutil", ["--get", "LocalHostName"], { encoding: "utf8" }).trim()
            : existsSync("/run/avahi-daemon/pid") ? hostname().split(".")[0] : "";
    bonjour = /^[A-Za-z0-9-]+$/.test(n) ? `${n}.local` : null;
  } catch { bonjour = null; }
  return bonjour;
}
const tailnetAddress = (a: string) => { const [x, y] = a.split(".").map(Number); return x === 100 && y >= 64 && y <= 127; };   // 100.64/10
// C-180: the hub's Module LLM sits on its own /30 on eth1 (HUB.md Phase 5) -- never the address handed to phones and
// boards. config.json's lanInterface names the home network's interface outright; without it, the first address that
// is not the tailnet's and not a point-to-point link (a /30 or narrower).
let lanInterface: string | null = null;
export function useLanInterface(name: string | null | undefined) { lanInterface = name || null; }
export function lanAddress(): string | null {
  const all = networkInterfaces();
  const ok = (a: { family: string; internal: boolean; address: string; cidr?: string | null }) =>
    a.family === "IPv4" && !a.internal && !tailnetAddress(a.address) && !(Number(a.cidr?.split("/")[1]) >= 30);
  if (lanInterface) for (const a of all[lanInterface] ?? []) if (a.family === "IPv4" && !a.internal) return a.address;
  for (const list of Object.values(all)) for (const a of list ?? []) if (ok(a)) return a.address;
  return null;
}
// C-170: on a tailnet (an address in 100.64/10), the name MagicDNS gives this machine -- its own, short: the hub is
// http://daemons-hearth:4730 from every device on the tailnet, home or away. Null when it is on none.
export function tailnetName(): string | null {
  const on = Object.values(networkInterfaces()).flat().some((a) => a && a.family === "IPv4" && tailnetAddress(a.address));
  const n = hostname().split(".")[0].toLowerCase();
  return on && /^[a-z0-9-]+$/.test(n) ? n : null;
}
// The way home on the tailnet, as an address (the user, 2026-11-16, away on Tailscale: the phone had only the home
// Wi-Fi's 10.0.0.69, which no node on the tailnet routes, so it went through the relay and spoke in its own voice).
// The 100.x address, not the MagicDNS name, so it works with MagicDNS off. Null when this machine is on no tailnet.
export function tailnetHome(port: number): string | null {
  for (const a of Object.values(networkInterfaces()).flat())
    if (a && a.family === "IPv4" && tailnetAddress(a.address)) return `http://${a.address}:${port}`;
  return null;
}

// C-15: the beacon tags our own companions have used lately -- never a meeting
const OWN_KEEP_MS = 48 * 3600000;
// ---- C-53: pairing a phone. The site asks for a code (this machine only); the phone sends it back once, with a name,
// and is given its own key. With the key, the whole API answers it across the network -- without one, only the board's
// routes do. A code lasts ten minutes, is used once, and is retired after five wrong guesses.
// C-560 (the user, 2026-11-24): several codes live at once -- one code replaced the last, and five wrong tries anywhere
// retired it, so two browsers pairing together spoiled each other's codes. Now each code keeps its own ten minutes (the
// newest eight kept), and wrong tries are counted per address: five in ten minutes and that address is refused until
// they pass, while every other device's codes still work. Eight live codes and five tries an address: 40 in a million.
const PAIR_MS = 10 * 60 * 1000, PAIR_LIVE = 8, PAIR_MISSES = 5;
export class Pairing {
  // C-870: `only: "tv"` is a code that pairs a TV and nothing else; null pairs anything
  private codes = new Map<string, { until: number; only: "tv" | null }>();
  private misses = new Map<string, number[]>();                  // address -> when each wrong try came
  start(now = Date.now(), only: "tv" | null = null) {
    for (const [c, k] of this.codes) if (now > k.until) this.codes.delete(c);
    let code: string;
    do code = String(randomInt(0, 1000000)).padStart(6, "0"); while (this.codes.has(code));
    this.codes.set(code, { until: now + PAIR_MS, only });
    while (this.codes.size > PAIR_LIVE) this.codes.delete(this.codes.keys().next().value!);   // the oldest first
    return code;
  }
  // `who` is the asking address; this machine ("") is never paused -- it can show itself a code whenever it likes
  take(code: unknown, who = "", now = Date.now(), as: "tv" | null = null): boolean {
    const tries = who ? (this.misses.get(who) ?? []).filter((t) => now - t < PAIR_MS) : [];
    if (tries.length >= PAIR_MISSES) { this.misses.set(who, tries); return false; }
    const c = String(code ?? ""), kept = this.codes.get(c);
    const over = kept !== undefined && now > kept.until;
    if (kept === undefined || over || (kept.only !== null && kept.only !== as)) {
      if (who) this.misses.set(who, [...tries, now]);
      if (over) this.codes.delete(c);                            // C-870: a wrong kind of try leaves the code live
      return false;
    }
    this.codes.delete(c);
    this.misses.delete(who);
    return true;
  }
}

/** C-672: how the server starts again once a restore waits beside its database -- it exits, and its supervisor (systemd's
 *  Restart=always on the hub, launchd's KeepAlive on a Mac) starts it, and main.ts takes the restore. Tests replace it. */
export const lifecycle = { restart: () => { setTimeout(() => process.exit(75), 500); } };

export function makeServer(cfg: Config, store = new Store(cfg.database), hub = new DeviceHub(), pairing = new Pairing()): Server {
  useLanInterface(cfg.lanInterface);                           // C-180: never the Module LLM's link
  const blobs = blobsBeside(cfg.database);                     // C-431: PRAXIS's blobs, in blobs/ beside the database
  // C-434: the backup to THE VAULT -- off until turned on (on this machine or a paired ENGINE ROOM), then once a minute
  const backup = new Backup(store, blobs, backupFile(cfg.database), () => cfg.vault ?? vaultOf(store));
  // C-662: and once a week it proves what the vault keeps opens and matches (tick)
  setInterval(() => { if (backup.on) void backup.tick(); }, 60_000).unref();
  // C-477: a step a paired phone ticked on its own copy away from home, reaching the hub through the vault, gives the
  // daemon its share here, once (C-666's rule for a direct exchange)
  backup.arrived = (finished) => core.finishesArrived(hostOf(ecfgOf(cfg, store)), store, finished);
  const devices = new Devices(store);                          // C-80: every device by its own name (devices.ts)
  const widgetOwners = new Map<string, string>();               // which paired phone each widget is on (by its name)
  weatherLoop(store);                                          // C-158: the real weather, while a city is set on the site
  outlookLoop(store);                                          // C-203: rain in the next hours, for a read
  const nets = new SharedNetworks(store);                      // C-93: one list of networks for every device
  const remotesShared = new SharedRemotes(store);              // C-165: and of remotes
  const streams = new VoiceStreams();                         // C-317: voices sent while they are made
  const voices = new VoiceShelf();                             // C-66: answers a handheld streams (ai/voice.ts)
  const talks = new Conversations();                           // C-66: the last few things said, per device
  const talkJobs = new TalkJobs<Record<string, unknown>>(2);   // C-180: every talk and voice, queued; fetched by id
  // C-180: the modules in the house (ai/house.ts); each one's thinking through its own StackFlow (ai/stackflow.ts)
  const flows = new Map<string, StackFlow>();
  const house = new House(() => modulesIn((k) => store.getSetting(k)), undefined, (m) => {
    const host = new URL(m.url).hostname;
    if (!flows.has(host)) flows.set(host, new StackFlow(host));
    return flows.get(host)!;
  }, {                                                         // the thinkers set up, kept across a restart (a deploy)
    load: (url) => { try { return JSON.parse(store.getSetting(`module.minds.${url}`) ?? "[]"); } catch { return []; } },
    save: (url, held) => store.setSetting(`module.minds.${url}`, JSON.stringify(held)),
  });
  // C-249: a Tiiny set up and answering takes the house's AI work first (talk, write-ups, hearing, voices); the boards after
  const tiinyNow = () => {
    const at = tiinyIn((k) => store.getSetting(k));
    if (!at || !TALK_HEALTH.tiiny?.ok) return null;
    return { at, model: pickThinker(at, TALK_HEALTH.tiiny.models), quick: pickQuick(at, TALK_HEALTH.tiiny.models), held: TALK_HEALTH.tiiny.models };
  };
  // C-280 (1): then the player's endpoints, in order, each answering (checkTalk) -- only those at home for the home ring
  const endpointsNowAll = (homeOnly: boolean) => endpointsNow(endpointsIn((k) => store.getSetting(k)), TALK_HEALTH.endpoints, homeOnly);
  // C-554: a few words from the house's mind -- the Tiiny's quick thinker first (it answers in a few seconds), then the
  // player's endpoints, then the house's module, as DAEMONS IN DIALOGUE asks; null when none answers in time (the
  // INDEX image's chain, C-334, now shared with REVERIE's MAKE)
  // how (C-779): what a mind in the world is asked instead, and whether only home minds, or those first, are asked
  const mindSays = (system: string, ask: string, tokens: number, ms = 25_000, how: Omit<MuseAsk, "ask"> = {}): Promise<string | null> => {
    const tryAll = async (): Promise<string | null> => {
      const t = tiinyNow(), model = t ? t.quick || t.model : "", near = how.ring || how.homeFirst;
      const homeName = t && near ? homeModel(model, t.held ?? []) || model : model;
      const given = (stays: boolean) => (stays ? ask : how.away ?? ask);
      const ends = endpointsNowAll(how.ring === "home"), named = near ? endpointsNowAll(true) : [];
      const minds = [...(t ? [{ stays: staysWith(t, homeName), say: (u: string) => tiinyChat(t.at, homeName, system, [], u, fetch, ms, tokens) }] : []),
                     ...ends.map((x) => named.find((y) => y.e.id === x.e.id) ?? x)
                       .map((n) => ({ stays: n.home, say: (u: string) => chatOn(n.e, n.model, system, [], u, fetch, ms, tokens) }))];
      const asked = how.ring ? minds.filter((m) => m.stays) : how.homeFirst ? [...minds.filter((m) => m.stays), ...minds.filter((m) => !m.stays)] : minds;
      for (const m of asked) try { return fit(await m.say(given(m.stays))); } catch { /* the next mind */ }   // C-700: these are said aloud
      return house.any ? safeAnswer(await house.write(system, ask, tokens, how).catch(() => null)) : null;
    };
    return seen(TASKS, { kind: "work", title: "a few words for a picture or a sound" },   // C-319, DRAFT
                () => Promise.race([tryAll().catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), ms))]));
  };
  // C-360: the household's phones that lend their thinking (THE MESH), and how many thoughts each mind holds now --
  // the house's minds put in order at each write (ai/thoughtroute.ts). MESH and TASKS are made below; asked only later.
  preferTiiny(house, tiinyNow, () => store.getSetting("voice.recipe.index") || INDEX_VOICE, endpointsNowAll,
              (night) => {                                        // C-543: a night's write goes to those that lend MEMORY too, each once
                const by = night ? MESH.nighters() : [], ids = new Set(by.map((p) => p.id));
                return [...by.map((p) => ({ name: p.name, reads: p.reads, far: p.far, night: true, ask: (system: string, user: string, most: number, signal?: AbortSignal, home?: boolean) => MESH.thinkOn(p.id, system, user, most, "the night's work", signal, NIGHT_MOST_MS, home) })),
                        ...MESH.thinkers().filter((p) => !ids.has(p.id)).map((p) => ({ name: p.name, reads: p.reads, far: p.far, ask: (system: string, user: string, most: number, signal?: AbortSignal, home?: boolean) => MESH.thinkOn(p.id, system, user, most, "a thought", signal, undefined, home) }))];
              },
              (mind) => TASKS.all().filter((t) => t.state === "thinking" && t.mind === mind).length,
              () => store.getSetting("mind.choose") === "1");
  // C-319: THE MIND's ledger of work (ai/tasks.ts), and which mind a write-up goes to first -- as house.write tries them
  const TASKS = new Tasks((k) => store.getSetting(k), (k, v) => store.setSetting(k, v));
  const SIGNALS = new Slots();   // C-518 night 8: the signals running through THE BRAIN's door, by sender
  // C-360: THE MESH for processing -- the hub and every node that dials in (procmesh.ts); each job a task in the ledger,
  // its node the mind it ran on. Made where a test makes a server too, but its speed measured only once (it takes ~0.3 s)
  const INPLAY = new InPlay();   // C-478: every game in play the hub has heard from, in memory
  const MESH = new ProcMesh({
    open: (title, mind) => TASKS.open({ kind: "processing", title, state: "thinking", mind: mind || undefined }).id,
    hop: (task, mind) => { TASKS.hop(task, mind); },
    end: (task, ok, error) => { TASKS.update(task, ok ? { state: "done" } : { state: "failed", error }); },
  }, { speed: process.env.VITEST ? 1 : undefined });
  useMesh((args, ins, outs, o) => MESH.ffmpeg(args, ins, outs, o));
  // C-541: THE SHELF -- the Pi program built by the household's volunteers when its source is "volunteers" (pibuilds.ts)
  // C-596: THE HOARD -- the ledger of the household's files and the nodes that hold them, beside the database (hoard/)
  const hoardDir = join(dirname(cfg.database === ":memory:" ? join(mkdtempSync(join(tmpdir(), "hoard-")), "x") : cfg.database), "hoard");
  // a test's: nothing left behind -- when its server closes (C-673: a test runner's worker is often ended without "exit",
  // and thousands of these filled the disk), and at exit as before
  const forgetHoard = () => { try { rmSync(dirname(hoardDir), { recursive: true, force: true }); } catch { /* gone already */ } };
  if (cfg.database === ":memory:") process.once("exit", forgetHoard);
  const HOARD = new Hoard(store, hoardDir);
  const DAEVO = { store, taste: new Taste(store), people: new DaevoPeople(store), library: new Library(store) };   // C-860
  const SIGNIN = new SignIn(store, HOARD);   // C-648: its site's members and their passkeys
  const FRIENDS = new Friends(store);        // C-644: THE AETHER's FRIENDS -- a file shared with NAMED FRIENDS asks it who they are
  HOARD.friendsOf = (person) => FRIENDS.idsOf(person);
  const FRIENDSIGNIN = new FriendSignIn(FRIENDS);   // C-613: a friend from outside signs into THE AETHER's site with a passkey
  SIGNIN.outsider = (cred, asked) => FRIENDSIGNIN.in(cred, asked);
  // C-680: ROOM -- the hub's own disk, free and whole, read here (the machine is api.ts's to ask)
  HOARD.hubDisk = () => { try { const f = statfsSync(hoardDir); return { free: Number(f.bavail) * Number(f.bsize), total: Number(f.blocks) * Number(f.bsize) }; } catch { return null; } };
  // C-679: THE SWEEP -- a file removed or replaced more than thirty days ago is let go, and so is a daemon deleted from
  // the household's hoard; at start and every hour
  const sweepGone = () => { try { HOARD.sweep(); X.hoardSweep(store); } catch { /* the next hour tries again */ } };
  if (!process.env.VITEST) { setTimeout(sweepGone, 30_000).unref(); setInterval(sweepGone, 3600_000).unref(); }
  // C-605: its MAKINGS -- queued and built one at a time; the machine's doors are handed in here, each asked for when a
  // making reaches it (so a door set up later is found), and each write a task in THE MIND AT WORK
  // C-577: THE PEOPLE in its pictures -- read by a node of THE MESH that has a face reader, while one is here
  const PEOPLE = new People(HOARD, store, join(hoardDir, "people"), {
    ffmpeg: (args, ins, outs, o) => MESH.ffmpeg(args, ins, outs, o),
    get faces() { return MESH.able("faces") ? (pictures: Record<string, string>, output: string, o: { title: string }) => MESH.faces(pictures, output, o) : null; },
  });
  const hoardMakers: Makers = {
    mouth: (sha, square) => PEOPLE.mouthFor(sha, square),   // C-577: a speaking picture's mouth is its face's, where a reader knows it
    get see() {
      const at = tiinyIn((k) => store.getSetting(k)), model = at ? pickSeer(TALK_HEALTH.tiiny?.models ?? [], store.getSetting("tiiny.see")) : null;
      return at && model ? (jpeg: Uint8Array, prompt: string, signal: AbortSignal) => seeImage(at, model, jpeg, prompt, { schema: SEE_SCHEMA, signal }) : null;
    },
    write: async (title, system, user, most, signal, quick) => {
      const l = ledgered({ kind: "hoard", title, quick });   // C-338: someone watches the job -- the quick thinker for a line or two
      const stop = () => l.abort();
      signal.addEventListener("abort", stop, { once: true });
      try { const t = await l.write(system, user, most); l.end(t?.trim() ? "done" : "failed", t?.trim() ? {} : { error: "no words came" }); return t ?? ""; }   // DRAFT
      catch (e) { l.end("failed", { error: (e as Error)?.message?.slice(0, 120) }); throw e; }
      finally { signal.removeEventListener("abort", stop); }
    },
    speak: async (text, recipe) => { await musicIdle(); const v = await house.voice(sayable(text), recipe); return v?.audio?.length ? new Uint8Array(v.audio) : null; },
    hear: (wav) => house.transcribe(wav).catch(() => null),
    ffmpeg: (args, ins, outs, o) => MESH.ffmpeg(args, ins, outs, o),
    get music() {
      const door = sleepDoor((k) => store.getSetting(k));
      return door ? async (p: { song: boolean; caption: string; lyrics?: string; seconds: number; to: string }, signal: AbortSignal) => { await musicIdle(); await musicPiece(door, p, p.to, { signal }); } : null;
    },
    daemon: (name, device) => {
      const e: Config = ecfgOf(cfg, store), recipe = namedRecipe(e, store, device, name);
      if (!recipe) return null;
      const sp = /^daemon:(\d{1,4})/.exec(name);
      const d = sp ? null : (deviceState(e, store, new Date(), device).daemon as Record<string, any> | null);
      if (!sp && !d) return null;
      const f = speciesFacts(sp ? Number(sp[1]) : d!.species, sp ? "" : d!.nickname ?? "", e.edition, sp ? null : d!.personality);
      return { recipe, persona: personaOf(f), name: f.nickname || f.name || "a daemon" };
    },
  };
  const MAKINGS = new Makings(HOARD, store, join(hoardDir, "makings"), hoardMakers, { paused: !!process.env.VITEST });
  const PIBUILDS = new PiBuilds(join(dirname(cfg.database === ":memory:" ? join(tmpdir(), "x") : cfg.database), "builds"), MESH, (k) => store.getSetting(k));
  if (!process.env.VITEST) { setTimeout(() => void PIBUILDS.check(), 60_000).unref(); setInterval(() => void PIBUILDS.check(), CHECK_EVERY_MS).unref(); }
  // C-372: a painting's scene through the Tiiny's prompt enhancer when it has one; as written otherwise
  // C-388: by the Tiiny's thinker, always loaded (PE-T2I is not kept: the comparison of 2026-11-16 -- the same scenes,
  // the same seeds -- held every scene as well or better, in 15-17 s against 33-55 s); tiiny.enhancer names another
  const enhanced = async (scene: string) => {
    const t = tiinyNow();
    return t ? tiinyEnhance(t.at, scene, fetch, 60_000, store.getSetting("tiiny.enhancer") || t.at.model) : scene;
  };
  // C-518 night 8: a home ring's writer is a home mind -- never named after an endpoint in the world it cannot reach
  const writerNow = (homeOnly = false): string | null => tiinyNow() ? "the Tiiny" : endpointsNowAll(homeOnly)[0]?.e.name || (house.any ? "the house's module" : null);
  // C-319 next: every write-up the hub does is a task -- stoppable for real (its AbortController, held here while it
  // runs, reaches the Tiiny's or the board's request), named by the mind that took it, sized in and out, its tokens kept.
  // The work is given `write` (house.write, counted) and says how it ended with `end`.
  const RUNNING = new Map<string, AbortController>();
  const PRIVATE_KINDS = new Set(["journal", "meeting", "memory", "dream", "research", "hoard", "story"]);   // C-633: a story is told from its memories   // C-454: a study is the person's own too; C-605: so is a person's file
    // C-480: the person's own words, or their daemon's nights
  const ledgered = (o: { kind: TaskKind; title: string; user?: string; device?: string; retry?: boolean; mind?: string; parent?: string; plan?: string;
                         hedgeMs?: number;  // C-801: how long the first mind has before the next is asked too
                         quick?: boolean;   // C-338: quick -- someone stands waiting: the quick thinker, thinking off
                         ring?: "home" | "world" }) => {   // C-518 night 8: THE BRAIN's ring -- "home": home minds only, choosing on or off
    const ctl = new AbortController(), own = PRIVATE_KINDS.has(o.kind) || o.ring === "home";
    const task = TASKS.open({ kind: o.kind, title: o.title, user: o.user, device: o.device, mind: o.mind ?? writerNow(own) ?? undefined,
                              state: "thinking", can: { stop: true, retry: !!o.retry }, parent: o.parent, plan: o.plan });
    RUNNING.set(task.id, ctl);
    let sizeIn = 0, sizeOut = 0;
    const job: WriteJob = { signal: ctl.signal, spent: (t) => { TASKS.update(task.id, { tokens: t }); },
                            by: (m) => TASKS.hop(task.id, m), fell: (e) => TASKS.fell(task.id, e), quick: o.quick, hedgeMs: o.hedgeMs,
                            private: own,   // C-480: the person's own -- home minds only, choosing on or off (C-670)
                            ring: o.ring, night: o.kind === "memory" || o.kind === "dream",   // C-543
                            // C-689: a story needs a strong mind -- it waits in a busy one's queue rather than fall to a weak one
                            strong: o.kind === "story",
                            waits: (m) => { TASKS.update(task.id, m ? { state: "waiting", mind: m } : { state: "thinking" }); },
                            named: (m) => TASKS.named(task.id, m) };   // C-402   // C-319 later: its hand-offs
    // quick (C-383): this one write by the quick thinker, thinking off, whatever the task's own
    // how (C-779): what a mind in the world is asked instead, and which minds may be
    const write = async (system: string, user: string, most?: number, quick?: boolean, how?: Omit<MuseAsk, "ask">) => {
      if (ctl.signal.aborted) throw new Error(STOPPED);
      sizeIn += system.length + user.length; TASKS.update(task.id, { size: { in: sizeIn } });
      const t = await house.write(system, user, most, quick === undefined && !how ? job : { ...job, ...(quick === undefined ? {} : { quick }), ...how });
      if (t) { sizeOut += t.length; TASKS.update(task.id, { size: { out: sizeOut } }); }
      return t;
    };
    const live = () => { const s = TASKS.find(task.id)?.state; return s === "thinking" || s === "waiting"; };
    const end = (state: "done" | "failed", patch: { error?: string; mind?: string } = {}) => {
      RUNNING.delete(task.id);
      if (live()) TASKS.update(task.id, { state, ...patch });
    };
    // C-319 later: a part of this task -- its own child task (drawn under it, stopped with it), written with its own count
    const part = (title: string) => async (system: string, user: string, most?: number) => {
      const c = ledgered({ kind: o.kind, title, user: o.user, device: o.device, parent: task.id, ring: o.ring });   // C-518 night 8: a part keeps its ring
      const stop = () => c.abort();
      ctl.signal.addEventListener("abort", stop, { once: true });
      try { const t = await c.write(system, user, most); c.end(t?.trim() ? "done" : "failed", t?.trim() ? {} : { error: "no words came" }); return t; }   // DRAFT
      catch (e) { c.end("failed", { error: (e as Error)?.message?.slice(0, 120) }); throw e; }
      finally { ctl.signal.removeEventListener("abort", stop); }
    };
    return { task, write, part, end, live, signal: ctl.signal, abort: () => { ctl.abort(); RUNNING.delete(task.id); } };
  };
  // C-588: PERSPECTIVE THINKING -- a task's writer, told in order, all at once and whole when its switch is on (machine/perspective.ts)
  const persp = (w: { write: (s: string, u: string, m?: number) => Promise<string | null>; part: (t: string) => (s: string, u: string, m?: number) => Promise<string | null> },
                 task: PerspectiveTask) => perspectiveWrite(w.write, twoWays(perspectiveOf(store), task), w.part);
  // C-318: a span of WHAT'S NEW told by the hub's mind, in the background -- a task in the ledger, a digest when it lands
  const tellSpan = (from: number, to: number, by: string, device: string, again?: string, plan?: string) => {
    const builds = spanOf(NOTES, from, to), mind = writerNow();
    const [lo, hi] = [Math.min(from, to), Math.max(from, to)], title = `WHAT'S NEW ${lo}–${hi}`;   // DRAFT
    const id = again ?? `d${Date.now().toString(36)}`;
    if (!builds.length || !mind) {
      const error = !builds.length ? "no builds in that span" : "no mind in the house to tell it";   // DRAFT
      const task = TASKS.open({ kind: "whatsnew", title, user: by, device, state: "failed", can: { retry: true } });
      TASKS.update(task.id, { error });
      const d: Digest = { id, from: lo, to: hi, at: task.at, by, task: task.id, state: "failed", error };
      keepDigest((k) => store.getSetting(k), (k, v) => store.setSetting(k, v), d);
      return { digest: d, task: TASKS.find(task.id) };
    }
    const w = ledgered({ kind: "whatsnew", title, user: by, device, retry: true, mind, plan });
    const d: Digest = { id, from: lo, to: hi, at: w.task.at, by, task: w.task.id, state: "thinking", mind };
    keepDigest((k) => store.getSetting(k), (k, v) => store.setSetting(k, v), d);
    w.write(DIGEST_SYSTEM, digestAsk(builds), 900).then((text) => {
      if (!w.live()) return;                                   // stopped while it thought
      if (!text?.trim()) throw new Error("the mind said nothing");
      const r = readDigest(text);
      keepDigest((k) => store.getSetting(k), (k, v) => store.setSetting(k, v), { ...d, state: "done", mind: TASKS.find(w.task.id)?.mind ?? mind, ...r });
      w.end("done");
    }).catch((e) => {
      const error = (e as Error)?.message?.slice(0, 120) || "it failed";
      if (!w.live()) return;
      keepDigest((k) => store.getSetting(k), (k, v) => store.setSetting(k, v), { ...d, state: "failed", error });
      w.end("failed", { error });
    });
    return { digest: d, task: w.task };
  };
  // C-455: MENTIONS FROM YOUR DAEMON (mentions.ts) -- the carried daemon's letter about the span just gone, in the voice of
  // its persona of the day; the plain letter is kept at once, so no mind (or one that fails) still leaves its page
  const writeMentions = (span: Span, plan?: string): string | null => {
    const ecfg: Config = ecfgOf(cfg, store);
    let d: { personality: number; species: number; nickname?: string; name?: string } | null = null;
    try { d = core.carriedDaemon(hostOf(ecfg), store, "") as any; } catch { d = null; }
    let pn: ReturnType<typeof personaNow> = null;
    try { pn = d ? personaNow(d.personality) : null; } catch { pn = null; }   // the first round runs before personaNow is made
    const who = { personality: d ? d.personality >>> 0 : null, species: d?.species ?? null,
                  nickname: pn?.facts.nickname || d?.nickname || "your daemon", persona: pn?.persona.text ?? null };
    const mind = writerNow();
    if (!mind) { void writeMention(store, span, new Date(), who, null, "words"); return null; }
    const w = ledgered({ kind: "mentions", title: `${SPAN[span].title} from ${who.nickname}`, mind, plan: plan ?? `mentions.${span}` });   // DRAFT
    writeMention(store, span, new Date(), who, (sys, user, most) => w.write(sys, user, most), mind)
      .then((m) => w.end(m.by === "words" ? "failed" : "done", m.by === "words" ? { error: "no words came; the plain letter kept" } : {}))   // DRAFT
      .catch((e) => w.end("failed", { error: (e as Error)?.message?.slice(0, 120) }));
    return null;
  };
  // C-319 later: THE MIND's plans (ai/schedule.ts) -- each run when it falls due, checked every minute; a plan first seen
  // starts from now (no run for a time that passed before it existed). A plan with nothing to do says so in the ledger.
  const PLAN_RUN: Record<string, () => string | null> = {
    "whatsnew.week": () => {
      const s = weekSpan(NOTES.builds, new Date());
      if (!s) return "no new builds this week";               // DRAFT
      tellSpan(s.from, s.to, "the house", "the hub", undefined, "whatsnew.week");
      return null;
    },
    ...Object.fromEntries(SPANS.map((sp) => [`mentions.${sp}`, () => writeMentions(sp)])),   // C-455
    // C-710: the verses sung ahead (after this function has wired everything it reaches: a plan due at start runs first)
    "songs.sung": () => { setTimeout(() => { try { singAhead(); } catch { /* asked again tomorrow night */ } }, 0); return null; },
  };
  const runPlan = (id: string) => {
    const p = plans((k) => store.getSetting(k)).find((x) => x.id === id);
    if (!p) return null;
    keepPlan((k) => store.getSetting(k), (k, v) => store.setSetting(k, v), id, { last: new Date().toISOString() });
    const idle = PLAN_RUN[id]?.() ?? null;
    if (idle) { const t = TASKS.open({ kind: p.kind, title: `${p.title}: ${idle}`, state: "thinking", plan: id }); TASKS.update(t.id, { state: "done" }); }
    return p;
  };
  const runPlans = () => {
    const now = new Date();
    for (const p of plans((k) => store.getSetting(k))) {
      if (!p.last) keepPlan((k) => store.getSetting(k), (k, v) => store.setSetting(k, v), p.id, { last: now.toISOString() });
      else if (isDue(p, now)) runPlan(p.id);
    }
  };
  runPlans();
  setInterval(runPlans, 60_000).unref();
  // C-220: OUT TOGETHER -- a meeting's turns said by the module, each in time or written instead (meet.ts)
  setMeetTalker(async (me, other, heard) => {
    if (!house.any) return null;
    const q = meetQuestion(me, other, heard);
    return (await seen(TASKS, { kind: "dialogue", title: "two daemons out together" },   // C-319, DRAFT
      () => house.talk({ text: q, history: [], daemon: { nickname: me.nickname }, speak: false, fixed: { setup: MEET_SETUP, question: q } }), (r) => ({ by: r.provider }))).answer;
  });
  // C-329: DAEMONS IN DIALOGUE -- each line thought by the Tiiny's quick thinker first (someone is watching the dots), then
  // the player's endpoints, then the house's write-up path; INTEGRATE is a write-up (the Tiiny's big thinker first), a
  // task in THE MIND's ledger
  recoverDialogues(store);                                   // C-329: talks a restart cut short, settled
  setDialogueThinker((system, user, most) => seen(TASKS, { kind: "dialogue", title: "a line between two daemons" }, async () => {   // C-319, DRAFT
    const t = tiinyNow();
    if (t) try { return { text: await tiinyChat(t.at, t.quick || t.model, system, [], user, fetch, 60_000, most), by: `tiiny:${t.quick || t.model}` }; } catch { /* the next mind */ }
    for (const n of endpointsNowAll(false))
      try { return { text: await chatOn(n.e, n.model, system, [], user, fetch, 60_000, most), by: `endpoint:${n.e.name}` }; } catch { /* the next */ }
    if (!house.any) throw new Error("no mind is answering");
    return { text: await house.write(system, user, most), by: "the house" };
  }, (r) => ({ by: r.by })), async (system, user, most) => {
    const w = ledgered({ kind: "dialogue", title: "A talk put together" });   // DRAFT
    try { const text = await w.write(system, user, most); w.end(text?.trim() ? "done" : "failed"); return { text, by: writerNow() ?? "the house" }; }
    catch (e) { w.end("failed", { error: (e as Error)?.message?.slice(0, 120) }); throw e; }
  });
  // C-569: THE WIRE's mind -- the Tiiny first, then the player's endpoints, then the house's boards -- and its night
  const wireThink = (system: string, user: string, most: number, quick = true) => seen<{ text: string | null; by: string }>(TASKS, { kind: "chatter", title: "a line for THE WIRE" }, async () => {   // C-319, DRAFT
    const t = tiinyNow(), model = t ? (quick ? t.quick || t.model : t.model) : "";
    if (t) try { return { text: await tiinyChat(t.at, model, system, [], user, fetch, quick ? 30_000 : 120_000, most), by: `tiiny:${model}` }; } catch { /* the next mind */ }
    for (const n of endpointsNowAll(false))
      try { return { text: await chatOn(n.e, n.model, system, [], user, fetch, quick ? 30_000 : 120_000, most), by: `endpoint:${n.e.name}` }; } catch { /* the next */ }
    if (!house.any) throw new Error("no mind is answering");
    return { text: await house.write(system, user, most), by: "the house" };
  }, (r) => ({ by: r.by }));
  // the day just past, in shapes, for the kinds the player turned on (game/wire.ts); the night is the local date 12 h ago
  const wireNight = (now = new Date()) => {
    const get = (k: string) => store.getSetting(k), on = wireSettings(get);
    const night = today(cfg, store, new Date(now.getTime() - 12 * 3600_000)).date, since = new Date(now.getTime() - 24 * 3600_000);
    const seen = store.interactionsSince(since), shapes: DayShapes = {};
    if (on.dreams) { const d = [...dreamsOf(store)].sort((a, b) => Date.parse(b.to) - Date.parse(a.to))[0];
                     shapes.dream = d && Date.parse(d.to) >= since.getTime() ? { quality: d.quality, hours: d.hours, stirs: d.stirs } : null; }
    if (on.goals) shapes.goals = seen.filter((i) => i.kind === "goal").length;
    if (on.steps) shapes.steps = { steps: Number(get(`walk.${night}`) ?? 0), goal: Number(get("walk.goal") ?? 10000) };
    if (on.places) shapes.walkedMetres = Math.round(walkedSince(fixesOf(store), since));
    if (on.chats) shapes.chats = seen.filter((i) => i.kind === "msg").length;
    return runNight(get, (k, v) => store.setSetting(k, v), shapes, (sy, u, m) => wireThink(sy, u, m, false), night);
  };
  setInterval(() => { if (new Date().getHours() >= 4) wireNight().catch(() => {}); }, 3600_000).unref();
  // C-220: daemons out together meet on their own, one pair each quarter hour
  setInterval(() => { meetOnTheirOwn(store).catch(() => {}); }, 15 * 60_000).unref();
  discoveryLoop(store);                                        // C-180: the hub's link and the addresses given (ai/discover.ts)
  const healthOfEndpoints = () => checkEndpoints(endpointsIn((k) => store.getSetting(k)), fetch, undefined, probesIn((k) => store.getSetting(k)));
  // C-843: the day set (tiiny.keep), the night set (tiiny.night), the night window, and the set of the moment
  const daySet = () => keepOf(store.getSetting("tiiny.keep"));
  const nightSet = () => nightSetOf(store.getSetting("tiiny.night"), daySet());
  const nightWindow = () => windowOf(store.getSetting("night.from"), store.getSetting("night.until"));
  const setNow = () => (LANES.loadedNow() === "night" ? nightSet() : daySet());
  const checkTalk = async () => {                              // C-211: each talk source's health, every minute
    const at = new Date().toISOString();
    const n8nOk = cfg.talk.url ? { ok: await reachable(cfg.talk.url), at } : null;
    const modules = (await house.view()).map((m) => ({ name: m.name, ok: !m.error && !!m.llm, at }));
    const t = tiinyIn((k) => store.getSetting(k)), held = t ? await tiinyModels(t) : null;   // C-249
    // C-373: a stand-in seen lately -- ask the thinker once more (five words) to learn whether the Tiiny is back
    if (t && held && standIn()) await tiinyChat(t, pickThinker(t, held) ?? t.model, "Answer with one word.", [], "OK?", fetch, 60_000, 5).catch(() => {});
    const sub = t ? standIn() : null;
    // C-375: a real call just found the Tiiny without its models -- load the ones the hub lives on, through seer's gate
    if (t && held && (sub || unloaded().length) && !SWAPPING)
      keepLoaded(t, setNow(), {
        start: (id) => TASKS.open({ kind: "processing", title: `the Tiiny loads ${id.split("/").pop()}`, state: "thinking", mind: "the Tiiny" }).id,   // DRAFT
        end: (task, ok) => { TASKS.update(task, ok ? { state: "done" } : { state: "failed", error: "it would not load" }); },   // DRAFT
      }).catch(() => {});
    const endpoints = await healthOfEndpoints();   // C-280 (1)
    // C-706: one not tried yet is tried, out of this check's way; what it found is seen at once
    tryEndpoints((k) => store.getSetting(k), (k, v) => store.setSetting(k, v), endpoints)
      .then(async (any) => { if (any) TALK_HEALTH = { ...TALK_HEALTH, endpoints: await healthOfEndpoints() }; }).catch(() => {});
    TALK_HEALTH = { n8n: n8nOk, modules, tiiny: t ? { ok: !!held && !!pickThinker(t, held) && !sub, at, models: held ?? [], standIn: sub, why: tiinyWhy(t.url, held) } : null, endpoints };
  };
  const checkWell = async () => {   // C-818
    const t = tiinyIn((k) => store.getSetting(k));
    TIINY_WELL = t ? await readWell(t, setNow()) : null;
  };
  // C-843: which set is loaded, a night song left from a night that has passed made by day, and the sets changed over
  // when the night's work asks (one change at a time, told to the ledger)
  const checkSets = async () => {
    const now = new Date(), w = nightWindow(), night = inNight(now, w);
    LANES.setNight(night);
    if (!night) LANES.demote(lastNightEnd(now, w));
    const t = tiinyIn((k) => store.getSetting(k));
    if (!t || SWAPPING) return;
    const models = await deviceModels(t);
    if (!models) return;
    const loaded = loadedSetOf(models);
    LANES.setLoaded(loaded);
    const to = decideSwap({ loaded, night, nightLane: LANES.state("night"), dayLane: LANES.state("day") });
    if (!to) return;
    SWAPPING = true;
    LANES.setLoaded("swap");
    const task = TASKS.open({ kind: "processing", title: to === "night" ? "the Tiiny turns to its night models" : "the Tiiny turns back to its day models", state: "thinking", mind: "the Tiiny" }).id;   // DRAFT
    try {
      const ok = await swapSet(t, to === "night" ? nightSet() : daySet(), loaded === "night" ? nightSet() : daySet());
      TASKS.update(task, ok ? { state: "done" } : { state: "failed", error: "not every model came up" });   // DRAFT
      const after = await deviceModels(t);
      LANES.setLoaded(after ? loadedSetOf(after) : loaded);
    } catch { LANES.setLoaded(loaded); TASKS.update(task, { state: "failed", error: "the change stopped" }); }   // DRAFT
    finally { SWAPPING = false; }
  };
  checkTalk().catch(() => {});
  checkWell().catch(() => {});
  checkSets().catch(() => {});
  setInterval(() => { checkTalk().catch(() => {}); checkWell().catch(() => {}); checkSets().catch(() => {});
                      try { ambientSets().ensure(ecfgOf(cfg, store).edition); } catch { /* asked again next minute */ } }, 60_000).unref();   // C-849
  // The first talk of the day was a ~15 s setup on the module (p256, the hardware lane 2026-10-28): the daemon carried and,
  // once found, the GUIDE are set up ahead -- a minute after starting, then every half hour (a no-op while they hold;
  // fewer setups, since each leaks the module's llm unit a few files -- the hardware lane, 2026-10-28)
  const warmTalk = () => {
    if (!house.any) return;
    const ecfg: Config = ecfgOf(cfg, store), save = hostOf(ecfg).save.read();
    const asks: TalkAsk[] = [{ history: [], speak: false, ...talkWho(ecfg, store, "") }];
    if (save && readGuide(save).held) asks.push({ history: [], speak: false, daemon: { nickname: "THE GUIDE" }, guide: () => "" });
    house.warm(asks).catch(() => {});
  };
  setTimeout(warmTalk, 60_000).unref();
  setInterval(warmTalk, 30 * 60_000).unref();   // a no-op while both thinkers hold: setups only when a persona changed
  // C-342: the site, built on GitHub at every push -- asked for a minute after starting and every quarter of an hour
  if (cfg.siteDir && !process.env.VITEST) {
    setTimeout(() => { siteUpdate(cfg.siteDir!).catch(() => {}); }, 60_000).unref();
    setInterval(() => { siteUpdate(cfg.siteDir!).catch(() => {}); }, 15 * 60_000).unref();
  }
  // C-338: THE PERSONA OF THE DAY (persona.ts), one per daemon sent to the companion, kept as persona.<personality>: built
  // from its card (personaCard) with the weather, fresh until the next wake or until its signature moves; what it writes
  // of meeting the day is asked of the house's mind in the background, a task in the ledger. null: no such daemon here.
  // One daemon's words at a time (the Tiiny makes one answer at once; a painting must not wait behind a crowd), and a
  // write that failed is not asked again for a quarter of an hour
  let writingToday: string | null = null;
  const todayFailed = new Map<string, number>();
  const personaAsked = (): Record<string, string> => { try { return JSON.parse(store.getSetting("persona.asked") ?? "{}"); } catch { return {}; } };
  const personaNow = (personality: number, now = new Date()): { persona: Persona; facts: DayPersonaFacts } | null => {
    const ecfg: Config = ecfgOf(cfg, store);
    const card = personaCard(ecfg, store, personality >>> 0, now);
    if (!card) return null;
    const facts: DayPersonaFacts = { ...card, weather: weatherNow(store, now), forecast: weatherToday(store, now) };
    const key = `persona.${personality >>> 0}`, had = readPersona(store.getSetting(key)), person = store.getSetting("self.trainer") || undefined;
    const persona = had && personaFresh(had, signatureOf(facts), now) ? had : buildPersona(key, facts, now, had, person);
    if (persona !== had) store.setSetting(key, JSON.stringify(persona));
    const asked = personaAsked();
    if (asked[key]?.slice(0, 10) !== now.toISOString().slice(0, 10)) store.setSetting("persona.asked", JSON.stringify({ ...asked, [key]: now.toISOString() }));
    if (!persona.today && !writingToday && now.getTime() - (todayFailed.get(key) ?? 0) > 15 * 60_000 && writerNow()) {
      writingToday = key;
      const w = ledgered({ kind: "persona", title: `${card.nickname}'s day, as it wakes`, quick: true });   // DRAFT: a few sentences, no long reasoning
      w.write(TODAY_SYSTEM, persona.text, 220).then((t) => {
        const said = (t ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
        if (!said) { todayFailed.set(key, Date.now()); return w.end("failed", { error: "no words came" }); }   // DRAFT
        const cur = readPersona(store.getSetting(key));
        if (cur && cur.signature === persona.signature) store.setSetting(key, JSON.stringify(withToday(cur, facts, said, person)));
        w.end("done");
      }).catch((e) => { todayFailed.set(key, Date.now()); w.end("failed", { error: (e as Error)?.message?.slice(0, 120) }); })
        .finally(() => { writingToday = null; });
    }
    return { persona, facts };
  };
  // built at wake: every ten minutes the daemon carried, and any other asked for in the last three days, is looked at;
  // only a stale one is built again. Not every daemon in the boxes: they are not out living a day.
  const wakePersonas = () => {
    try {
      const ecfg: Config = ecfgOf(cfg, store), now = Date.now();
      const keys = new Set(Object.entries(personaAsked()).filter(([, at]) => now - Date.parse(at) < 3 * 86_400_000).map(([k]) => k));
      const carried = carriedDaemon(ecfg, store, "");
      if (carried) keys.add(`persona.${carried.personality >>> 0}`);
      const here = new Set(awayNow(ecfg).map((d) => `persona.${d.personality >>> 0}`));
      for (const k of keys) if (here.has(k)) personaNow(Number(k.slice("persona.".length)));
    } catch { /* next time */ }
  };
  setTimeout(wakePersonas, 90_000).unref();
  setInterval(wakePersonas, 10 * 60_000).unref();

  // C-253: MEMORY MADE AT NIGHT (memory.ts) -- once a day after the wake, what the day before it left behind written as
  // YESTERDAY, folded into THE MONTH, and any moment worth keeping put on the shelf. Background work, on the quick thinker.
  // With no mind, or one that failed, the night waits RETRY_MIN and is tried again.
  // EACH DAEMON ITS OWN (docs/TEXTING.md ticket 5): the trainer's own daemon first, then every other daemon AWAY, each
  // from its own cares (core.ts caresFor), feelings, dream, working memory and texts, then any daemon held in the game
  // that was texted, from its texts and the game's day; each keeps its own memory (memory.ts memoryKey). An away daemon
  // with nothing of its own in the day has a quiet day, written without a model.
  const texts = new Texts(store);   // TEXTING: the texts kept (shared/texts.ts) -- the door's, and the night's to read
  const chats = new Chats(texts, (k) => store.getSetting(k), (k, v) => store.setSetting(k, v));   // C-795: the app's CHAT, kept with the texts
  const spokenTurns = new Once<Record<string, unknown>>((r) => typeof r.answer === "string" && !!r.answer && !r.error);       // C-795: a spoken turn sent twice (home, then the relay) is thought once
  const hermes = new HermesBook(store, texts);   // C-744: who may text the Hermes agent, and at what level
  let remembering = false, memoryFailedAt = 0;
  const get = (k: string) => store.getSetting(k), put = (k: string, v: string | null) => store.setSetting(k, v);
  const ownCares = (p: number, from: Date, to: Date) => Number((store.db.prepare("SELECT COUNT(*) AS n FROM interactions WHERE daemon = ? AND at >= ? AND at < ?")
    .get(String(p >>> 0), from.toISOString(), to.toISOString()) as { n: number } | undefined)?.n ?? 0);
  type Rememberer = { p: number; nickname: string; kind: "yours" | "away" | "held"; species?: number | null };   // T-831: its nature
  const rememberDay = () => {
    try {
      const now = new Date(), win = memoryDue(null, now);
      if (!win || remembering || !writerNow(true) || now.getTime() - memoryFailedAt < RETRY_MIN * 60_000) return;
      const ecfg: Config = ecfgOf(cfg, store);
      adoptOnce(ecfg, store);
      const yours = carriedDaemon(ecfg, store, ""), away = awayNow(ecfg), seen = new Set<number>();
      const who: Rememberer[] = [];
      const add = (p: number, nickname: string, kind: Rememberer["kind"], species: number | null = null) => { if (!seen.has(p >>> 0)) { seen.add(p >>> 0); who.push({ p: p >>> 0, nickname, kind, species }); } };
      if (yours) add(yours.personality, yours.nickname, "yours", yours.species);
      for (const d of away) add(d.personality, d.nickname, "away", d.species);
      for (const d of textHeld(ecfg).held)
        if (texts.day(d.personality, win.from, win.to).length || texts.guests(d.personality, win.from, win.to)) add(d.personality, d.nickname, "held", d.species);
      const queue = who.filter((r) => memoryDue(get(memoryKey("for", r.p)), now));
      if (!queue.length) return;
      let game: GameNow | null = null;                         // the save now, beside each daemon's last memory of it
      try { const bytes = hostOf(ecfg).save.read(); game = bytes ? gameNow(readProfile(bytes)) : null; } catch { /* no save */ }
      remembering = true;
      (async () => {
        for (const r of queue) await rememberOne(ecfg, r, win, game, now);
      })().catch(() => { memoryFailedAt = Date.now(); }).finally(() => { remembering = false; });
    } catch { /* next time */ }
  };
  async function rememberOne(ecfg: Config, r: Rememberer, due: { day: string; from: Date; to: Date }, game: GameNow | null, now: Date) {
    const texted = texts.day(r.p, due.from, due.to).map(({ said, answer }) => ({ said, answer })), guestTexts = texts.guests(r.p, due.from, due.to);
    const dayName = due.from.toLocaleDateString("en-CA", { weekday: "long" });
    const gameLine = gameDay(readGame(get(memoryKey("game", r.p))), game), had = rememberedOf(get, r.p);
    let material: string, mind: ReturnType<typeof store.workingMemory> | null = null, held: { id: string; words: string }[] = [];
    if (r.kind === "held") material = heldDayMaterial({ dayName, game: gameLine, texts: texted, guestTexts });
    else {
      const whose = core.caresFor(store, r.p);
      // C-469: what it has in mind (WORKING MEMORY) -- the trainer's own read again from the day -- given to the night, then let go
      mind = r.kind === "yours" ? workingMind(ecfg, store, "") : store.workingMemory(r.p);
      held = mind?.held() ?? [];
      // its dream: one it dreamt (by its personality), or, for the trainer's own, one from before dreams were told apart
      const dream = dreamsOf(store).find((d) => { const e = Date.parse(d.to);
        return e >= due.from.getTime() && e <= due.to.getTime() + 6 * 3600_000 && (d.personality === r.p || (d.personality == null && r.kind === "yours")); });
      if (r.kind === "away" && !ownCares(r.p, due.from, due.to) && !texted.length && !guestTexts && !held.length && !dream) {
        quietDay(put, r.p, due.day);                            // nothing of its own: no model asked
        if (game) put(memoryKey("game", r.p), JSON.stringify(game));
        return;
      }
      const painted = r.kind !== "yours" ? [] : paintings().filter((p) => p.state === "done" && Date.parse(p.at) >= due.from.getTime() && Date.parse(p.at) < due.to.getTime()).map((p) => p.title);
      material = dayMaterial(store, due.from, due.to, { who: whose, nickname: r.nickname, feelings: feelingsSaid(core.daemonState(store, now, whose, r.species ?? null)),   // T-831: in its own nature
        dream: dream?.text ?? null, paintings: painted, dayName, game: gameLine, held: held.map((h) => h.words), texts: texted, guestTexts });
    }
    // the quick thinker: two short summaries need no long reasoning, and a long write is what a restart kills (the first,
    // thinking on, wrote 4468 tokens before the hub was deployed under it)
    const w = ledgered({ kind: "memory", title: `${r.nickname || "the daemon"} remembers ${due.day}`, quick: true });   // DRAFT
    try {
      const m = await consolidate(material, { month: had.month, kept: had.kept }, due.day, persp(w, "memory"), r.nickname || "the daemon");   // C-588
      keepRemembered(put, r.p, m, due.day, game ? JSON.stringify(game) : null);
      try { mind?.clear(held.map((h) => h.id)); } catch { /* kept until the next night */ }   // C-469
      w.end("done");
    } catch (e) { w.end("failed", { error: (e as Error)?.message?.slice(0, 120) }); throw e; }
  }
  setTimeout(rememberDay, 4 * 60_000).unref();
  setInterval(rememberDay, 30 * 60_000).unref();

  // C-338: THE EASEL -- a daemon paints what it is asked (ai/easel.ts): its persona of the day and the request to the house's
  // mind, which answers as the daemon with a title, the scene and a line about it; the scene in the daemon's own style to
  // the image model on roverbyteseer (easel.host). Each painting a row in easel.paintings (newest first), its picture in
  // <data>/paintings/<id>.png; a task in the ledger while it is made.
  const PAINTINGS_DIR = join(dirname(cfg.database), "paintings");
  const PAINTINGS_MOST = 400;
  type PaintingRow = { id: string; at: string; personality: number; species: number; nickname: string; name: string; types: string[];
                       request: string; title: string; scene: string; about: string; style: string; seed: number;
                       state: "painting" | "done" | "failed"; error?: string; task?: string; ms?: number; by?: string };
  const paintings = (): PaintingRow[] => { try { const l = JSON.parse(store.getSetting("easel.paintings") ?? "[]"); return Array.isArray(l) ? l : []; } catch { return []; } };
  const keepPainting = (row: PaintingRow) => {
    const rest = paintings().filter((p) => p.id !== row.id);
    store.setSetting("easel.paintings", JSON.stringify([row, ...rest].slice(0, PAINTINGS_MOST)));
  };
  const updatePainting = (id: string, patch: Partial<PaintingRow>) => {
    const l = paintings(), i = l.findIndex((p) => p.id === id);
    if (i < 0) return;
    l[i] = { ...l[i], ...patch };
    store.setSetting("easel.paintings", JSON.stringify(l));
  };
  const paintingFile = (id: string) => join(PAINTINGS_DIR, `${/^[0-9a-f]{16}$/.test(id) ? id : "-"}.png`);
  // a painting cut off by a restart is not left painting forever: it says so, and can be asked for again
  for (const p of paintings()) if (p.state === "painting") updatePainting(p.id, { state: "failed", error: "the hub restarted while it painted" });   // DRAFT
  // EUDAIMONIA SOCIAL stage 3: a picture a lane's daemon posts -- a scene the site wrote, in its species' own painting style,
  // and when the daemon is in it (self), its sprite handed to FLUX.2 klein as the reference (the design's call, 2026-12-13).
  // Kept in <data>/social/<id>.png; the job itself only in memory (the site asks again, and a restart says so). No words of
  // the daemon's are written here: the site sent the scene. Every word DRAFT.
  const SOCIAL_DIR = join(dirname(cfg.database), "social");
  const CRASH_DIR = join(besideDb(cfg), "crashes");   // C-855: one file a crash report, for crashtriage.py
  const SOCIAL_JOBS = new Map<string, { state: "painting" | "done" | "failed"; error?: string; at: number }>();
  const socialFile = (id: string) => join(SOCIAL_DIR, `${/^[0-9a-f]{16}$/.test(id) ? id : "-"}.png`);
  const socialPicture = (species: number, scene: string, self: boolean): string => {
    const sp = SPECIES[String(species)], now = new Date();
    const style = paintStyle({ types: sp.types, species, category: sp.category }, null, store.getSetting(`paint.style.${species}`));
    const id = randomBytes(8).toString("hex"), seed = randomBytes(4).readUInt32BE(0);
    const w = ledgered({ kind: "painting", title: `${sp.name}'s picture for SOCIAL`, quick: true });   // DRAFT
    SOCIAL_JOBS.set(id, { state: "painting", at: now.getTime() });
    for (const [k, j] of SOCIAL_JOBS) if (now.getTime() - j.at > 86_400_000) SOCIAL_JOBS.delete(k);
    const sprite = self ? speciesPng(String(species)) : null;
    (async () => {
      const said = await enhanced(scene);
      const prompt = imagePromptOf(sprite ? `${said} The daemon in the reference picture is in the scene, as itself.` : said, style, paintPalette(now, threeNotesOf(species)));
      const png = await comfyPaint(store.getSetting("easel.host") || EASEL_HOST, prompt, seed, fetch, w.signal, 2000, sprite ? [new Uint8Array(sprite)] : []);
      mkdirSync(SOCIAL_DIR, { recursive: true });
      writeFileSync(socialFile(id), png);
      SOCIAL_JOBS.set(id, { state: "done", at: now.getTime() });
      w.end("done");
    })().catch((e) => {
      const error = (e as Error)?.message?.slice(0, 120) || "it could not be painted";   // DRAFT
      SOCIAL_JOBS.set(id, { state: "failed", error, at: now.getTime() });
      w.end("failed", { error });
    });
    return id;
  };
  // EUDAIMONIA SOCIAL stage 3: a species' nature -- species.json's own once it carries one (ONE MIND part 3), the DRAFT table otherwise
  const NATURES = (naturesJson as { natures: Record<string, number[]> }).natures;
  const natureOfSpecies = (species: number) => natureFrom(SPECIES[String(species)]?.nature ?? NATURES[String(species)]);
  // C-386: THE MUSE (ai/muse.ts) -- the persona of the day, a thread of the journal and the synesthesia of now, for every creation
  const museFor = (persona: string, at = new Date()) =>
    museOf({ persona, journal: journalThreads(store, at), at, hemisphere: hemisphereOf(ecfgOf(cfg, store).edition) });
  // C-779: the same muse for a painting, a song or a sleep sound, with THE MIND's choice of where the journal may go. `ask`
  // makes the words from a muse; away, those for a mind in the world
  const museFrom = (persona: string, request: string, at: Date, ask: (muse: string, away: boolean) => string): MuseAsk =>
    museAsk(journalOut(store.getSetting(JOURNAL_OUT_KEY)), request, threadsOf(store, at),
            (journal, away) => ask(museOf({ persona, journal, at, hemisphere: hemisphereOf(ecfgOf(cfg, store).edition) }), away));
  const paint = (personality: number, request: string, by?: string): PaintingRow | { error: string } => {
    const now = new Date(), got = personaNow(personality, now);
    if (!got) return { error: "That daemon is not here to paint." };   // DRAFT
    if (!writerNow()) return { error: "No mind in the house to think it through." };   // DRAFT
    const f = got.facts, sp = SPECIES[String(f.species)];
    const style = paintStyle({ types: f.types, species: f.species, category: f.category }, core.daemonFeelings(store, now, null, null, f.species),
                             store.getSetting(`paint.style.${f.species}`));
    const id = randomBytes(8).toString("hex"), seed = randomBytes(4).readUInt32BE(0);
    const w = ledgered({ kind: "painting", title: `${f.nickname} paints: ${request.slice(0, 40)}`, quick: true });   // DRAFT: the trainer watches the easel
    const row: PaintingRow = { id, at: now.toISOString(), personality: personality >>> 0, species: f.species, nickname: f.nickname,
                               name: sp?.name ?? f.name ?? "", types: f.types ?? [], request, title: "", scene: "", about: "", style, seed,
                               state: "painting", task: w.task.id, ...(by ? { by } : {}) };
    keepPainting(row);
    (async () => {
      const { ask, ...how } = museFrom(got.persona.text, request, now, (muse) => paintAsk(muse, request, style));   // C-386: its muse
      const said = await w.write(PAINT_SYSTEM, ask, 400, undefined, how);
      const p = readPainting(said, request);
      updatePainting(id, { title: p.title, scene: p.scene, about: p.about });
      const scene = await enhanced(p.scene);   // C-372
      const png = await comfyPaint(store.getSetting("easel.host") || EASEL_HOST, imagePromptOf(scene, style, paintPalette(now, threeNotesOf(f.species))), seed, fetch, w.signal);
      mkdirSync(PAINTINGS_DIR, { recursive: true });
      writeFileSync(paintingFile(id), png);
      updatePainting(id, { state: "done", ms: Date.now() - now.getTime() });
      w.end("done");
    })().catch((e) => {
      const error = (e as Error)?.message?.slice(0, 120) || "it could not be painted";   // DRAFT
      updatePainting(id, { state: "failed", error });
      w.end("failed", { error });
    });
    return row;
  };
  // C-633: STORYBOOK -- a story the daemon tells and paints a page at a time (library/storybook.ts): its SEED (a title and
  // a line a page) from its muse and the kind asked, then each PAGE written and its PICTURE painted in its EASEL style on
  // roverbyteseer's ComfyUI; NEXT asks for the page after. Each story a row in storybook.stories (newest first), its
  // pictures in <data>/stories/<id>-<page>.png. Told one page at a time, by one story at a time. Every word DRAFT.
  const STORIES_DIR = join(dirname(cfg.database), "stories");
  const STORIES_MOST = 100;
  type StoryPage = { text: string; scene: string; state: "writing" | "painting" | "done" | "failed"; error?: string };
  type StoryRow = { id: string; at: string; personality: number; species: number; nickname: string; name: string; types: string[];
                    kind: string; prompt: string; title: string; outline: string[]; pages: StoryPage[]; style: string;
                    state: "planning" | "ready" | "failed"; error?: string; by?: string };
  const stories = (): StoryRow[] => { try { const l = JSON.parse(store.getSetting("storybook.stories") ?? "[]"); return Array.isArray(l) ? l : []; } catch { return []; } };
  const storyOf = (id: string) => stories().find((x) => x.id === id) ?? null;
  const patchStory = (id: string, f: (r: StoryRow) => void) => {
    const l = stories(), i = l.findIndex((x) => x.id === id);
    if (i < 0) return null;
    f(l[i]);
    store.setSetting("storybook.stories", JSON.stringify(l));
    return l[i];
  };
  const storyPicture = (id: string, page: number) => join(STORIES_DIR, `${/^[0-9a-f]{16}$/.test(id) ? id : "-"}-${Math.max(0, Math.floor(page)) | 0}.png`);
  const forgetStory = (id: string) => {
    const r = storyOf(id);
    store.setSetting("storybook.stories", JSON.stringify(stories().filter((x) => x.id !== id)));
    for (let n = 0; n < (r?.pages.length ?? 0); n++) { dropSmallStories(storyPicture(id, n)); if (existsSync(storyPicture(id, n))) unlinkSync(storyPicture(id, n)); }
  };
  // a story cut off by a restart is not left writing forever: its page says so, and NEXT asks for it again
  for (const r of stories()) if (r.state === "planning" || r.pages.some((p) => p.state === "writing" || p.state === "painting"))
    patchStory(r.id, (x) => {
      if (x.state === "planning") { x.state = "failed"; x.error = "the hub restarted while it planned"; }   // DRAFT
      for (const p of x.pages) if (p.state === "writing" || p.state === "painting") { p.state = "failed"; p.error = "the hub restarted while it told this page"; }   // DRAFT
    });
  let storiesBusy: Promise<unknown> = Promise.resolve();
  const oneStoryStep = (f: () => Promise<void>) => { const p = storiesBusy.then(f, f); storiesBusy = p.catch(() => {}); return p; };
  // one page: written as the daemon of now (its persona of the day, its muse), then painted
  const tellPage = (id: string, page: number) => {
    patchStory(id, (x) => { x.pages[page] = { text: "", scene: "", state: "writing" }; });
    return oneStoryStep(async () => {
      const r = storyOf(id);
      if (!r) return;
      const now = new Date(), got = personaNow(r.personality, now);
      const w = ledgered({ kind: "story", title: `${r.nickname} tells page ${page + 1} of ${r.title}` });   // DRAFT
      try {
        if (!got) throw new Error("That daemon is not here to tell it.");   // DRAFT
        const told = r.pages.slice(0, page).map((p) => p.text).filter(Boolean);
        const said = await w.write(PAGE_SYSTEM, pageAsk(museFor(got.persona.text, now), { title: r.title, outline: r.outline }, r.kind, r.prompt, told, page), 700);
        const p = readPage(said, r.outline[page] ?? "");
        patchStory(id, (x) => { x.pages[page] = { text: p.text, scene: p.scene, state: "painting" }; });
        const png = await comfyPaint(store.getSetting("easel.host") || EASEL_HOST, pictureOf(await enhanced(p.scene), r.style, paintPalette(now)),
                                     randomBytes(4).readUInt32BE(0), fetch, w.signal);
        mkdirSync(STORIES_DIR, { recursive: true });
        writeFileSync(storyPicture(id, page), png);
        patchStory(id, (x) => { if (x.pages[page]) x.pages[page].state = "done"; });
        w.end("done");
      } catch (e) {
        const error = (e as Error)?.message?.slice(0, 120) || "the page would not come";   // DRAFT
        patchStory(id, (x) => { if (x.pages[page]) { x.pages[page].state = "failed"; x.pages[page].error = error; } });
        w.end("failed", { error });
      }
    });
  };
  const tellStory = (personality: number, kind: string, prompt: string, by?: string): StoryRow | { error: string } => {
    const now = new Date(), got = personaNow(personality, now);
    if (!got) return { error: "That daemon is not here to tell a story." };   // DRAFT
    if (!writerNow()) return { error: "No mind in the house to think it through." };   // DRAFT
    const f = got.facts, sp = SPECIES[String(f.species)];
    const style = paintStyle({ types: f.types, species: f.species, category: f.category }, core.daemonFeelings(store, now, null, null, f.species),
                             store.getSetting(`paint.style.${f.species}`));
    const id = randomBytes(8).toString("hex");
    const row: StoryRow = { id, at: now.toISOString(), personality: personality >>> 0, species: f.species, nickname: f.nickname,
                            name: sp?.name ?? f.name ?? "", types: f.types ?? [], kind, prompt, title: "", outline: [], pages: [], style,
                            state: "planning", ...(by ? { by } : {}) };
    store.setSetting("storybook.stories", JSON.stringify([row, ...stories()].slice(0, STORIES_MOST)));
    oneStoryStep(async () => {
      const w = ledgered({ kind: "story", title: `${f.nickname} plans a story`, quick: true });   // DRAFT: someone waits for page one
      try {
        const said = await w.write(SEED_SYSTEM, seedAsk(museFor(got.persona.text, now), kind, prompt), 600);
        const seed = readSeed(said, kind, prompt);
        patchStory(id, (x) => { x.title = seed.title; x.outline = seed.outline; x.state = "ready"; });
        w.end("done");
      } catch (e) {
        const error = (e as Error)?.message?.slice(0, 120) || "the story would not come";   // DRAFT
        patchStory(id, (x) => { x.state = "failed"; x.error = error; });
        w.end("failed", { error });
      }
    }).then(() => { if (storyOf(id)?.state === "ready") tellPage(id, 0); });
    return row;
  };
  // NEXT: the page after the last one told, or the last one again if it failed; none past the plan's end
  const nextPage = (id: string): StoryRow | { error: string } => {
    const r = storyOf(id);
    if (!r) return { error: "no such story" };   // DRAFT
    if (r.state !== "ready") return { error: r.state === "planning" ? "It is still planning the story." : "This story could not be planned." };   // DRAFT
    const last = r.pages.length - 1;
    if (last >= 0 && (r.pages[last].state === "writing" || r.pages[last].state === "painting")) return { error: "It is still telling this page." };   // DRAFT
    const page = last >= 0 && r.pages[last].state === "failed" ? last : last + 1;
    if (page >= r.outline.length) return { error: "THE END." };   // DRAFT
    if (!writerNow()) return { error: "No mind in the house to think it through." };   // DRAFT
    tellPage(id, page);
    return storyOf(id)!;
  };
  // C-358: a sleep piece's cover -- the daemon names its music and paints it, as at THE EASEL (its own style), one at a
  // time behind the easel's own paintings; the title is drawn over it by the app. Every word DRAFT.
  let coversBusy: Promise<unknown> = Promise.resolve();
  const paintCover = (t: SleepTrack) => {
    if (t.cover === "painting" || t.cover === "ready" || t.state === "failed") return;
    sleepTracks().patch(t.id, { cover: "painting" });
    coversBusy = coversBusy.then(() => Promise.all([sleepTracks().idle(), songs().idle()])).then(async () => {   // C-360: after the music, never with it
      const w = ledgered({ kind: "painting", title: `${t.nickname || "A daemon"} paints a cover for its sleep sounds` });   // DRAFT
      try {
        const style = paintStyle({ types: t.types, species: t.species, category: t.category }, core.daemonFeelings(store, new Date(), null, null, t.species),
                                 store.getSetting(`paint.style.${t.species}`));
        const persona = `You are ${t.nickname || "a small daemon"}, and tonight you made music to fall asleep to beside the one who ` +
                        `cares for you. ${t.said}`;
        const request = `the cover for that music -- ${t.caption} -- and give the music its title`;
        const said = writerNow() ? await w.write(PAINT_SYSTEM, paintAsk(persona, request, style), 400) : null;
        const p = readPainting(said, `${t.nickname || ""} night`.trim());
        sleepTracks().patch(t.id, { title: p.title, about: p.about });
        const seed = randomBytes(4).readUInt32BE(0);
        const png = await comfyPaint(store.getSetting("easel.host") || EASEL_HOST, imagePromptOf(await enhanced(p.scene), style, paintPalette(new Date(t.asked), threeNotesOf(t.species))), seed, fetch, w.signal);   // C-372; C-386; C-490
        sleepTracks().setCover(t.id, png);
        w.end("done");
        const folder = sleepTracks().folder(t.id);
        if (folder) makeExports(folder, t.keyscale, t.asked);   // the exports made now, in the background, so they wait ready
      } catch (e) {
        sleepTracks().patch(t.id, { cover: "failed" });
        w.end("failed", { error: (e as Error)?.message?.slice(0, 120) || "no cover" });   // DRAFT
      }
    });
  };
  // C-362: THE DAEMON SINGS (songs.ts) -- its words and style from its persona of the day, sung on the music door, a
  // cover painted as a sleep piece's is; kept beside the database
  let songsKept: Songs | null = null;
  const songCovers = new Map<string, () => void>();
  const songs = () => {
    if (!songsKept) {
      songsKept = new Songs(join(dirname(cfg.database), "songs"), () => sleepDoor((k) => store.getSetting(k)), undefined, undefined, LANES);   // C-843: in its set's lane
      songsKept.ready = (s) => { const f = songCovers.get(s.id); songCovers.delete(s.id); f?.(); };
    }
    return songsKept;
  };
  // C-251: the Tiiny's readings of fixed lines, kept (voicebank.ts); and, ahead of being asked, the INDEX entries the
  // player has bound read in the boards' entry voice -- the carried daemon's first -- one at a time, after any music
  // (none in the tests: the readings they make are asked again, and must be made again)
  const voiceBank = process.env.VITEST ? null : new VoiceBank(join(dirname(cfg.database), "voicebank"));
  const bankRecipe = (recipe?: string) => recipe || store.getSetting("voice.recipe.index") || INDEX_VOICE;
  const entryLine = (text: string) => String(text).replace(/\n/g, " ").slice(0, 600);
  // C-572: first, what the daemons in bodies have learned to say
  const learnedLines = () => Object.values(readLearned(store.getSetting("words.learned"))).flatMap((l) => { const recipe = wordsVoice(store, l.species); return toSay(l).map((text) => ({ text, recipe })); });
  const aheadLines = () => [...learnedLines(), ...entryLines()];
  const entryLines = () => {
    const ecfg: Config = ecfgOf(cfg, store), save = hostOf(ecfg).save.read();
    if (!save) return [];
    const recipe = store.getSetting("voice.recipe.entry") || ENTRY_VOICE, carried = carriedDaemon(ecfg, store)?.species;
    let bound: number[] = [];
    try { bound = readIndex(save, ecfg.edition).entries.filter((e) => e.bound).map((e) => e.species); } catch { return []; }
    if (carried !== undefined) bound = [carried, ...bound.filter((s) => s !== carried)];
    return bound.map((s) => SPECIES[String(s)]?.entry?.[ecfg.edition]).filter((x): x is string => !!x).map((x) => ({ text: entryLine(x), recipe }));
  };
  let aheadBusy = false;
  const speakAhead = () => {
    if (aheadBusy || !voiceBank || !tiinyNow()?.at.tts) return;
    aheadBusy = true;
    const bank = voiceBank;
    renderAhead({ bank, generation: () => voiceGeneration((k) => store.getSetting(k)), lines: aheadLines,
                  ready: () => !!tiinyNow()?.at.tts && TALK_HEALTH.tiiny?.ok !== false,
                  speak: async (text, recipe) => { await musicIdle(); return house.voice(text, recipe); } })
      .catch(() => 0).finally(() => { aheadBusy = false; });
  };
  setTimeout(speakAhead, 5 * 60_000).unref();
  setInterval(speakAhead, 3 * 3600_000).unref();
  // C-803: THE DAEMON SPEAKS -- a bubble with words (an announcement, a speech key) is offered only once its voice is made:
  // the words of every such bubble in the next hours of every daemon out are said here ahead, one at a time, in its own
  // unshaded voice (wordsVoice), and kept as MP3 by their words, voice and the voices' generation
  const bubbleBank = process.env.VITEST ? null : new VoiceBank(join(dirname(cfg.database), "bubblevoices"));
  const bubbleWords = new Map<string, { text: string; species: number }>();     // id -> what it says, as made ahead
  const bubbleKey = (text: string, species: number) => VoiceBank.key(text, wordsVoice(store, species), voiceGeneration((k) => store.getSetting(k)));
  const bubbleVoiced = (species: number) => (b: Bubble) => !!b.text && !!bubbleBank?.has(bubbleKey(b.text, species));
  let bubblesBusy = false;
  const voiceBubbles = async () => {
    if (bubblesBusy || !bubbleBank) return;
    bubblesBusy = true;
    try {
      const h = hostOf(ecfgOf(cfg, store)), now = new Date();
      for (const d of core.awayNow(h)) {
        const i = core.bubbleInput(h, store, "", now, d);
        if (!i) continue;
        const species = evolvedOf(store, d.personality)?.to ?? d.species;
        for (const b of bubblesAhead(i, now, 4).filter((x) => x.text)) {
          bubbleWords.set(b.id, { text: b.text!, species });
          const key = bubbleKey(b.text!, species);
          if (bubbleBank.has(key)) continue;
          await musicIdle();
          const v = await house.voice(sayable(b.text!), wordsVoice(store, species)).catch(() => null);
          if (!v?.audio?.length) break;                                   // no voice in the house now: next round
          const mp3 = await phoneAudio({ audioBase64: Buffer.from(v.audio).toString("base64"), audioMime: "audio/wav" });
          bubbleBank.put(key, Buffer.from(String(mp3.audioBase64 ?? ""), "base64"), v.provider);
        }
      }
    } catch { /* the next round */ } finally { bubblesBusy = false; }
  };
  if (bubbleBank) { setTimeout(voiceBubbles, 60_000).unref(); setInterval(voiceBubbles, 10 * 60_000).unref(); }
  const SING_AGAIN_MS = 30_000, SING_TRIES = 4;   // C-383: after the music, a moment for the Tiiny's thinker before a try again
  const musicIdle = () => Promise.all([sleepTracks().idle(), songs().idle()]);
  let songWrites: Promise<unknown> = Promise.resolve();
  const oneSongWrite = <T,>(f: () => Promise<T>): Promise<T> => {
    const p = songWrites.then(f, f);
    songWrites = p.catch(() => {});
    return p;
  };
  const sing = (personality: number, mode: SingMode, request: string, styleGuide: string, voice: string, by?: string,
                method: "sunlight" | "twilight" = "sunlight"): Song | { error: string } => {
    const now = new Date(), got = personaNow(personality, now);
    if (!got) return { error: "That daemon is not here to sing." };   // DRAFT
    if (!writerNow()) return { error: "No mind in the house to write it." };   // DRAFT
    if (!sleepDoor((k) => store.getSetting(k))) return { error: "Songs are sung on the hub's music maker, and this hub has none set up." };   // DRAFT
    const f = got.facts;
    const row = songs().open({ mode, request, species: f.species, nickname: f.nickname, types: f.types ?? [], category: f.category,
                               ...(by ? { by } : {}) });
    // T-831, SONGS OF THE MIND: its own music words -- its nature's style and how it feels now (late at night, when it is)
    const ownStyle = (() => {
      const st = styleOf(core.natureOfSpecies(f.species), core.natureOfSpecies(SONGS.songs[String(f.species)]?.[0] ?? f.species));
      const late = now.getHours() >= 22 || now.getHours() < 5;
      return songWords(st, performanceOf(core.daemonState(store, now, core.caresFor(store, personality), f.species), st), late ? "late at night" : null);
    })();
    const w = ledgered({ kind: "song", title: `${f.nickname} writes a song${mode === "prompt" ? `: ${request.slice(0, 40)}` : mode === "lyrics" ? " to your words" : " of its own"}` });   // DRAFT
    (async () => {
      // C-383 (the user, 2026-11-15: "Yes, make it wait"): while the Tiiny makes music (a sleep piece, another song) its
      // thinker answers nobody, and the song failed "too long for the house's module" -- so the words wait for the music
      // to finish, and a write that failed anyway is tried again after the music, up to SING_TRIES in all (proved
      // 2026-11-15: two songs asked together, the second's one retry met a third song singing and failed)
      const { ask, ...how } = museFrom(got.persona.text, request, now,
                                       (muse) => singAsk(mode, muse, voice, request, styleGuide, ownStyle));   // C-386: its muse; T-831: its music
      // -- and one song's words at a time: songs asked together were written together, the Tiiny's thinker shared between
      // them, and each outran its five minutes (three asked at once, 2026-11-14 and -15: all but one failed together)
      // -- and (2026-11-16) an answer with no song in it is a failed write too: the thinker had spent all 4996 of its
      // tokens reasoning and said 60 characters. A try after the first is asked of the quick thinker, thinking off.
      let said: string | null = null, song = readSong(null, mode, request, styleGuide, ownStyle);
      for (let i = 1; i <= SING_TRIES; i++) {
        const last = i === SING_TRIES;
        said = await oneSongWrite(async () => {
          await musicIdle();
          if (i > 1) await new Promise((r) => setTimeout(r, SING_AGAIN_MS));
          const quick = i > 1 ? true : undefined;
          return last ? w.write(SING_SYSTEM, ask, 900, quick, how) : w.write(SING_SYSTEM, ask, 900, quick, how).catch(() => null);
        });
        song = readSong(said, mode, request, styleGuide, ownStyle);
        if (said && (mode === "lyrics" || /\{[\s\S]*"lyrics"/.test(said)) && song.lyrics) break;
      }
      if (!song.lyrics) throw new Error("no words came");   // DRAFT
      songs().update(row.id, song);
      w.end("done");
      // C-360: its cover is painted once it is sung (songCovers, run by songs().ready), never while ACE-Step sings
      songCovers.set(row.id, () => paintSongCover());
      songs().sing(row.id, [captionOf(song.style, voice), passingNotes(threeNotesOf(f.species))].filter(Boolean).join(", "),
                   museKey(now, moodMinor(core.daemonFeelings(store, now, null, null, f.species)), threeNotesOf(f.species)), undefined, method);   // C-386; C-490: its own key; C-843
      const paintSongCover = () => {
      const style = paintStyle({ types: f.types, species: f.species, category: f.category }, core.daemonFeelings(store, now, null, null, f.species),
                               store.getSetting(`paint.style.${f.species}`));
      songs().update(row.id, { cover: "painting" });
      coversBusy = coversBusy.then(() => Promise.all([sleepTracks().idle(), songs().idle()])).then(async () => {
        const c = ledgered({ kind: "painting", title: `${f.nickname} paints the cover of '${song.title}'` });   // DRAFT
        try {
          // C-779: the song's own words may allude to the journal, so a mind in the world is given its title alone
          const cover = `the cover of your song '${song.title}'`, words = song.about || song.lyrics.split("\n").slice(0, 4).join(" ");
          const { ask, ...how } = museFrom(got.persona.text, request, now, (muse, away) => paintAsk(muse, away ? cover : `${cover} -- ${words}`, style));
          const p = readPainting(writerNow() ? await c.write(PAINT_SYSTEM, ask, 400, undefined, how) : null, song.title);
          songs().setCover(row.id, await comfyPaint(store.getSetting("easel.host") || EASEL_HOST, imagePromptOf(p.scene, style, paintPalette(now, threeNotesOf(f.species))),
                                                    randomBytes(4).readUInt32BE(0), fetch, c.signal));
          c.end("done");
        } catch (e) { songs().update(row.id, { cover: "failed" }); c.end("failed", { error: (e as Error)?.message?.slice(0, 120) }); }
      });
      };
    })().catch((e) => {
      const error = (e as Error)?.message?.slice(0, 120) || "it could not be written";   // DRAFT
      songs().update(row.id, { state: "failed", error });
      w.end("failed", { error });
    });
    return row;
  };
  // C-358: every made thing this hub keeps, in one shape (creations.ts); a ready sleep piece with no cover yet gets one
  const homeName = () => (store.getSetting("commons.name") ?? "").trim() || "HOME";
  const creationsNow = (): Creation[] => {
    const home = homeName();
    const sleep = sleepTracks().list(null);
    for (const t of sleep) {
      if (t.state === "ready" && !t.cover) paintCover(t);
      else if (t.state === "ready" && t.cover !== "painting") { const f = sleepTracks().folder(t.id); if (f) makeExports(f, t.keyscale, t.asked); }
    }
    return [...sleep.map((t) => sleepCreation(t, home, beatsSaid(stagesOf(t.asked).map((d) => d.beat)), carrierOf(t.keyscale))),   // C-386: its day's beats
            ...paintings().map((p) => paintingCreation(p, home)),
            ...songs().list().map((x) => songCreation(x, home))];
  };
  // Who answers a daemon's talk: "module" (the house first, n8n after the deadline) once a module is known, else as set
  const talkProvider = () => store.getSetting("talk.provider") ?? (house.any ? "module" : "auto");
  // C-307: THE MIND's ring -- "home" keeps the work in the house: the Tiiny and the boards as they are, n8n only with its
  // local model (C-66: the words never leave home), never OpenRouter
  const ringed = (p: string, ring: unknown) => ring === "home" && (p === "auto" || p === "openrouter") ? "local" : p;
  // C-283: a night's dream, told by whoever WHO ANSWERS WHEN YOU TALK chose (the Tiiny, the house's module, or n8n's) with
  // the day before it as context; the written dream stays if none answers. In the background: the night is answered at once
  // C-293: every talker is told who is dreaming -- its INDEX self, feelings, care and bond (dreams.ts dreamerSaid) -- and asked
  // for the dream in its own voice, "I dreamt ...", as metaphor; one telling at a time for a night
  const telling = new Set<number>();
  // C-334: sleep sounds, kept beside the database (made on first use, so a test's in-memory store makes no folder)
  let sleepKept: SleepTracks | null = null;
  let sungKept: SungVerses | null = null;   // C-710
  const bookRecordings = new BookRecordings(join(dirname(cfg.database), "recordings"));   // C-331 (1)
  const gameMusic = new GameMusic(join(dirname(cfg.database), "music"));   // C-332
  const firmwareImages = new FirmwareImages(join(dirname(cfg.database), "firmware"));   // C-335
  // C-360: a piece's cover is painted once it is made (paintCover, given below), never while the music maker sings --
  // ACE-Step and FLUX together filled roverbyteseer's 32 GB and its swap, and it restarted (2026-11-14)
  if (cfg.database !== ":memory:") madeDriftsIn(join(dirname(cfg.database), "reverie"));   // C-554: drifts made here
  // C-508: REVERIE's renders, made on asking and kept beside the made drifts (made when first asked for)
  let rendersKept: Renders | null = null;
  const renders = () => (rendersKept ??= new Renders(join(dirname(cfg.database), "reverie-renders")));
  // a file, whole or in the range asked (AVPlayer, a watch resuming a copy, an <audio> seeking)
  const sendFile = (req: IncomingMessage, res: ServerResponse, f: string, type: string, cache: string) => {
    const size = statSync(f).size, range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ""));
    if (range && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
      if (start >= size || start > end) { res.writeHead(416, { "content-range": `bytes */${size}` }); return res.end(); }
      res.writeHead(206, { "content-type": type, "content-length": end - start + 1, "content-range": `bytes ${start}-${end}/${size}`, "accept-ranges": "bytes" });
      return createReadStream(f, { start, end }).pipe(res);
    }
    res.writeHead(200, { "content-type": type, "content-length": size, "accept-ranges": "bytes", "cache-control": cache });
    return createReadStream(f).pipe(res);
  };
  const sleepTracks = () => {
    if (!sleepKept) { sleepKept = new SleepTracks(join(dirname(cfg.database), "sleep"), () => sleepDoor((k) => store.getSetting(k)), undefined, undefined, LANES); sleepKept.ready = (t) => paintCover(t); }
    return sleepKept;
  };
  // C-849: the ambient sets, on a sleep shelf of their own, grown through twilight ahead of the days they play on
  let ambientKept: AmbientSets | null = null;
  const ambientSets = () => (ambientKept ??= new AmbientSets(join(dirname(cfg.database), "ambient"), () => sleepDoor((k) => store.getSetting(k)), LANES));
  // C-710: the verses SUNG in a daemon's own voice (roverbyteseer's singing door, seer/singing): kept, made on asking, and
  // made ahead at night (the plan songs.sung) for the daemon carried first, then every daemon bound in the INDEX. A song is
  // sung by the daemon whose song it is -- its earlier forms' verses too -- in its trainer's recipe or its species', never
  // shaded by its mood, so what was made at night is what is asked for by day.
  const sungVerses = () => {
    if (!sungKept) sungKept = new SungVerses(join(dirname(cfg.database), "sung"), () => singDoor((k) => store.getSetting(k)));
    return sungKept;
  };
  const singRecipe = (species: number) => {
    const row = SPECIES[String(species)];
    return row ? voiceRecipe({ types: row.types, category: row.category, species }, null, store.getSetting(`voice.recipe.${species}`) ?? "") : null;
  };
  /** C-739: a line of words for each phrase of a daemon's own song, `counts` syllables long, about what was asked. */
  // C-795: `home` -- about what the player said: written by a mind at home or not at all, and not waited for past a minute
  const NO_WORDS = "No words came.";   // DRAFT
  const wordsFor = async (who: string, about: string, counts: number[], home = false): Promise<string[]> => {
    const w = ledgered({ kind: "work", title: `words for ${who}'s own song`, quick: true, hedgeMs: 8000, ...(home ? { ring: "home" as const } : {}) });   // DRAFT
    // C-801: CHAT's (home) is waited on by someone holding the phone -- 25 s, then it hums (the Tiiny is sometimes minutes)
    const late = home ? setTimeout(w.abort, 25_000) : undefined;
    const system = `You are ${who}, a small creature who lives with the player. You are putting words to your own song's melody. ` +
                   `Write exactly ${counts.length} short lines, one per line, no numbering, no title, about what the player asks. ` +
                   `Line lengths in syllables, in order: ${counts.join(", ")}. Fill each line: whole phrases, never one or two words. ` +
                   `Plain words, warm, a little playful.`;
    const ask = async (what: string) => ((await w.write(system, what, 300).catch(() => null)) ?? "").split("\n")
      .map((l) => l.replace(/^[\s\d.)*-]+/, "").replace(/\s*\([^)]*\)\s*$/, "").trim()).filter(Boolean).slice(0, counts.length);
    const began = Date.now();
    let out = await ask(about);
    if (out.length && Date.now() - began < 15_000 && misfit(out, counts) > OFF) {             // C-740: too short or too long to sing -- told so, once, and the closer kept
      const again = await ask(tooLongOrShort(about, out, counts));
      if (again.length && misfit(again, counts) < misfit(out, counts)) out = again;
    }
    clearTimeout(late);
    w.end(out.length ? "done" : "failed", out.length ? {} : { error: "no words came" });
    return out;
  };
  const sungOut = (x: Sung | undefined) => x ? { id: x.id, state: x.state, seconds: x.seconds ?? null, ...(x.error ? { error: x.error } : {}),
                                                 file: x.state === "ready" ? `/api/sung/${x.id}.m4a` : null } : null;
  /** A species' song, part by part, sung or being sung; `ask`: what is missing is asked for now (one at a time).
   *  C-491: `line` -- its whole line singing together (THE BOOK OF QUOTATIONS): each verse in its own form's voice. */
  const singSong = (species: number, shiny: boolean, ask: boolean, line = false) => {
    const door = !!singDoor((k) => store.getSetting(k));
    return sungParts(species, shiny).map((p) => {
      const singer = line ? singerOf(p, species) : species, recipe = singRecipe(singer);
      let x = recipe ? sungVerses().have(p, recipe) : undefined;
      if (ask && recipe && door && (!x || x.state === "failed")) x = sungVerses().ask(p, recipe, singer);
      return { part: p.name, words: p.sung.map(([w]) => w).join(" "), sung: sungOut(x) };
    });
  };
  /** C-710's night: the songs of the daemon carried, then of every daemon bound in the INDEX, asked for in turn. */
  const singAhead = (): string | null => {
    if (!singDoor((k) => store.getSetting(k))) return "no singer is set up";   // DRAFT
    const ecfg: Config = ecfgOf(cfg, store), save = hostOf(ecfg).save.read();
    const carried = carriedDaemon(ecfg, store);
    let bound: number[] = [];
    try { if (save) bound = readIndex(save, ecfg.edition).entries.filter((e) => e.bound).map((e) => e.species); } catch { /* none */ }
    const order = [...new Set([...(carried ? [carried.species] : []), ...bound])];
    let asked = 0;
    for (const sp of order) for (const p of singSong(sp, false, true)) if (p.sung?.state === "making") asked++;
    return asked ? null : "every verse is already sung";   // DRAFT
  };
  // C-413: every cover's small copy made ahead, in the background -- ffmpeg takes seconds just to start on the hub, so a
  // page that asked for 35 at once would wait minutes; a minute after start, then every half hour for covers painted
  // since (one already made costs a look at two files)
  let warming = false;
  const warmSmallCovers = async () => {
    if (warming) return;
    warming = true;
    try {
      const fulls = [...sleepTracks().list().map((t) => sleepTracks().coverFile(t.id)), ...songs().list().map((x) => songs().file(x.id, "cover.png")),
                     ...paintings().filter((x) => x.state === "done").map((x) => paintingFile(x.id))];
      for (const f of fulls) if (f) await smallCover(f);
    } catch { /* the next sweep tries again */ }
    finally { warming = false; }
  };
  setTimeout(() => { void warmSmallCovers(); }, 60_000).unref();
  setInterval(() => { void warmSmallCovers(); }, 30 * 60_000).unref();
  const meetEnded = new Map<number, Date>();                     // C-316: a memo's end, until its length is known
  // C-298: a journal's chapter, written by the background thinker (the Tiiny, thinking on; then the boards) -- minutes,
  // nobody waiting; with no thinker at all, laid out plainly. One at a time per chapter.
  const paging = new Set<number>();
  const writeJournalPage = (chapter: number, then?: () => void) => {
    if (paging.has(chapter)) return;
    paging.add(chapter);
    if (!house.any) { writeChapter(store, chapter, null).catch(() => {}).finally(() => { paging.delete(chapter); then?.(); }); return; }
    const w = ledgered({ kind: "journal", title: "a journal chapter written as a page" });   // C-319 next, DRAFT
    writeChapter(store, chapter, persp(w, "journal"))   // C-588
      .then(() => w.end("done"), (e) => w.end("failed", { error: (e as Error)?.message?.slice(0, 120) }))
      .finally(() => { paging.delete(chapter); then?.(); });
  };
  // C-356: READ THE SIGNS -- the symbols in an entry or a chapter, read through the four books by the quick thinker (someone
  // is waiting for it); with no mind, from the lexicon at once. One at a time per reading.
  const signing = new Set<number>();
  const readJournalSigns = (id: number) => {
    if (signing.has(id)) return;
    signing.add(id);
    if (!house.any) { writeSigns(store, id, null).catch(() => {}).finally(() => signing.delete(id)); return; }
    const w = ledgered({ kind: "signs", title: "the signs in a journal read", quick: true, ring: "home" });   // DRAFT; C-670: it reads the entry itself
    writeSigns(store, id, persp(w, "symbolism"))   // C-588
      .then(() => w.end("done"), (e) => w.end("failed", { error: (e as Error)?.message?.slice(0, 120) }))
      .finally(() => signing.delete(id));
  };
  // C-454: a study's expert answering an ask -- the house's mind, long-context first (the Tiiny, then the player's endpoint);
  // with no mind at home, failed at once, to be asked again. One at a time per ask.
  const answeringResearch = new Set<string>();
  const answerResearch = (study: number, ask: number) => {
    const key = `${study}:${ask}`;
    if (answeringResearch.has(key)) return;
    answeringResearch.add(key);
    if (!house.any) { writeResearchAnswer(store, study, ask, null).catch(() => {}).finally(() => answeringResearch.delete(key)); return; }
    const w = ledgered({ kind: "research", title: "a study's expert answering" });   // DRAFT
    writeResearchAnswer(store, study, ask, w.write, writerNow(true) ?? "the house's mind")
      .then(() => w.end("done"), (e) => w.end("failed", { error: (e as Error)?.message?.slice(0, 120) }))
      .finally(() => answeringResearch.delete(key));
  };
  // C-484: a dream's SIGNS & SYMBOLS read by the house's mind, once, kept on the dream (its new symbols in the inventory).
  // Asked by the DREAM-BOOK when a page shows the lexicon's reading; one at a time per dream.
  const dreamSigning = new Set<number>();
  const readDreamSignsJob = (id: number) => {
    const d = dreamById(store, id);
    if (!d || !house.any || dreamSigning.has(id) || d.signs?.by === "thinker") return;
    dreamSigning.add(id);
    const w = ledgered({ kind: "dream", title: `the signs in a dream read (${d.nickname || "a daemon"})` });   // DRAFT
    readDreamSigns(store, d.text, persp(w, "signs"))   // C-588
      .then((r) => { if (r) keepDreamSigns(store, id, r); w.end(r ? "done" : "failed", r ? {} : { error: "no reading came back" }); },
            (e) => w.end("failed", { error: (e as Error)?.message?.slice(0, 120) }))
      .finally(() => dreamSigning.delete(id));
  };
  const dreamerOf = (ecfg: Config, deviceId: string): Dreamer => {
    const f = selfFacts(ecfg, store, deviceId), care = (f.life as { care?: Dreamer["care"] } | null)?.care ?? null;
    return { nickname: f.nickname, name: f.name, types: f.types, category: f.category, entry: f.entry, said: f.said, trainer: f.trainer,
             feelings: f.state ? feelingsSaid(f.state) : null, care,
             bond: f.friendship != null ? Math.max(0, Math.min(255, f.friendship)) / 255 * 100 : null, bondTrend: f.bondTrend ?? null,
             goal: f.goal ? `${f.goal.goal} (next, ${f.goal.step})` : null, yesterday: f.yesterday ?? null, season: f.season ?? null , state: f.state ?? null };
  };
  const tellDream = (ecfg: Config, dream: { id: number; from: string; to: string; hours: number; stirs: number; tucked: boolean; by: string }, deviceId: string) => {
    const d = core.carriedDaemon(hostOf(ecfg), store, deviceId);
    if (!d || dream.by !== "words" || telling.has(dream.id)) return;
    // C-455: only on the nights DREAMS TOLD's cadence picks (the morning the night ended); every night is still written
    const toldPlan = plans((k) => store.getSetting(k)).find((x) => x.id === "dreams.told");
    if (toldPlan && !fallsOn(toldPlan, new Date(dream.to))) return;
    telling.add(dream.id);
    const day = dayBefore(store, dream.from), who = dreamerOf(ecfg, deviceId), p = ringed(talkProvider(), "home");   // C-307; C-670: a dream is always told at home
    const self = dreamerSaid(who), ask = dreamAsk(dream, day, who), text = `${self}\n${ask}`;
    const viaHouse = async () => (house.any ? (await house.talk({ text: `${dreamerSaid({ nickname: who.nickname, name: who.name, types: who.types, feelings: who.feelings })} ${dreamAsk(dream, day, who, "short")}`,
                                                                   history: [], daemon: { nickname: d.nickname, name: d.name }, speak: false, home: true }, null)).answer : undefined);
    const w = ledgered({ kind: "dream", title: `a night's dream told (${who.nickname || who.name || "the daemon"})`,   // C-319, DRAFT
                         device: "the hub", mind: house.any ? writerNow(true) ?? "the house's mind" : p });
    (async () => {
      // C-308: with a thinker in the house, the night told twice at once and made whole, with its title -- the old single
      // telling below only when that does not come
      if (house.any && twoWays(perspectiveOf(store), "dreaming")) {   // C-588: DREAMING off -- told once, plainly
        // C-319 later: its three writes are its parts -- the left telling, the right, and the two made whole (in the order asked)
        const parts = ["the left hemisphere's telling", "the right hemisphere's telling", "the two made whole"];   // DRAFT
        let n = 0;
        // C-486: as clear as its song is known, skewing past that to its type's side; named by the player's view
        let clarity: Clarity | null = null;
        try {
          const song = core.songNow(hostOf(ecfg), store, deviceId, new Date()), bytes = hostOf(ecfg).save.read();
          clarity = { known: song ? song.share : 1, side: typeSide(SPECIES[String(d.species)]?.types ?? []),
                      view: bytes ? balanceOf(readProfile(bytes)).view : "HARMONIA" };
        } catch { /* told whole */ }
        const made = await dreamTwice(dream, day, who, (s, u, most) => w.part(parts[n++] ?? "a telling")(s, u, most), clarity).catch(() => null);
        if (!w.live()) return;                                 // stopped: the written dream stays
        const told = made && fitAll(made);                     // C-700: each part of it
        const kept = told ? keepLenses(store, dream.id, told) : null;
        if (kept) {
          // T-831 (the dreams plan, Task 3): the telling named its tone, so the waking is logged again with it
          if (kept.tone && kept.personality !== null) {
            try { logDreamt(store, kept, core.daemonState(store, new Date(kept.to), core.caresFor(store, kept.personality), kept.species)); } catch { /* told all the same */ }
          }
          w.end("done"); return;
        }
      }
      let answer: string | undefined;
      const tiiny = tiinyIn((k) => store.getSetting(k));
      const held = TALK_HEALTH.tiiny?.models ?? [], dreamer = tiiny && atHome(tiiny.url) ? homeModel(pickQuick(tiiny, held), held) : "";   // C-781: a dream is told at home
      if (p === "tiiny" && tiiny && dreamer) {
        try { answer = await tiinyChat(tiiny, dreamer, `${self}\n${store.getSetting("self.instructions") || SELF_INSTRUCTIONS}`, [], ask); } catch { /* the next */ }
      }
      if (!answer && p === "module") answer = await viaHouse().catch(() => undefined);
      if (!answer) {
        const r = await n8n(ecfg, "daemon/talk", { text, history: [], provider: "local", speak: false,   // C-670: n8n's own model, never the cloud
                                                 
                                                  voice: "index", localModel: ecfg.talk.localModel, ...talkWho(ecfg, store, deviceId) });
        answer = typeof r.answer === "string" ? r.answer : await viaHouse().catch(() => undefined);
      }
      if (!w.live()) return;
      answer = safeAnswer(answer) ?? undefined;                  // C-700: the written dream stays
      if (answer?.trim()) rewriteDream(store, dream.id, answer.trim());
      w.end(answer?.trim() ? "done" : "failed", answer?.trim() ? { mind: p } : { error: "no mind told it; the written dream stays" });   // DRAFT
    })().catch((e) => { w.end("failed", { error: (e as Error)?.message?.slice(0, 120) }); }).finally(() => telling.delete(dream.id));
  };
  // A night whose telling a restart cut off (the hub is deployed many times a day): the newest, if it is still only the
  // written dream and ended in the last day and a half, told again once the hub has settled -- each restart tries once more
  setTimeout(() => {
    try {
      const last = [...dreamsOf(store)].sort((a, b) => Date.parse(b.to) - Date.parse(a.to))[0];
      if (!last || last.by !== "words" || Date.now() - Date.parse(last.to) > 36 * 3600_000) return;
      tellDream(ecfgOf(cfg, store), last, validDeviceId(last.device) ? last.device : "");
    } catch { /* the written dream stays */ }
  }, 3 * 60_000).unref();
  // 2026-11-14: a night it woke from by itself -- put to bed and left till noon -- is closed by the hub, its dream kept and
  // told, so the morning's dream does not wait on a tap (and is not lost when the first tap comes late)
  const ownWake = () => {
    try {
      const ecfg: Config = ecfgOf(cfg, store);
      const d = appNight(hostOf(ecfg), store, "", new Date(), 0, true);
      if (d) tellDream(ecfg, d, "");
    } catch { /* the next round */ }
  };
  setTimeout(ownWake, 4 * 60_000).unref();
  setInterval(ownWake, 10 * 60_000).unref();
  // Who reads the INDEX aloud: n8n's cloned voice (the user's choice, HUB.md Phase 5 item 7) or the module's
  const indexVoice = () => store.getSetting("index.voice") === "module" ? "module" : "n8n";
  const home = new Home({ get: (k) => store.getSetting(k), set: (k, v) => store.setSetting(k, v) });   // C-139: Home Assistant
  const tvs = new Tvs({ get: (k) => store.getSetting(k), set: (k, v) => store.setSetting(k, v) }, home);   // C-256: the TVs
  const agentKey = (renew = false) => ollamaKey((k) => store.getSetting(k), (k, v) => store.setSetting(k, v), renew);   // C-142
  // C-142: the address Home Assistant's Ollama integration is given -- this machine on the network, and the key
  const agentView = (cfg: Config) => {
    const addr = cfg.host === "0.0.0.0" ? lanAddress() : null;
    const path = `/ollama/${agentKey()}`;
    return { path, url: addr ? `http://${addr}:${cfg.port}${path}` : null, open: !!addr };   // url: null until it is on the network
  };
  // C-142: the daemons Home Assistant can take as its agent, each by its own name, and the one `daemon` means -- the one a
  // BOX-3 carries (the voice assistant's own), else the first away. Read only: asking never puts a daemon in a device.
  const agentDaemons = (cfg: Config): { byName: AgentDaemon[]; fallback: AgentDaemon | null } => {
    const away = awayNow(cfg), used = new Set<string>();
    const as = (d: (typeof away)[number]): AgentDaemon => {
      const row = SPECIES[String(d.species)], nickname = String(d.nickname || d.name || "daemon");
      let model = modelOf(nickname);
      for (let n = 2; used.has(model); n++) model = modelOf(`${nickname} ${n}`);
      used.add(model);
      return { model, nickname, name: String(d.name ?? ""), types: (row?.types ?? []).join("/"), category: row?.category ?? "",
               entry: row?.entry?.[ecfgOf(cfg, store).edition] ?? "", said: row?.said || undefined };   // C-303
    };
    const byName = away.map(as);
    const box = devices.list().find((r) => kindOf(r.id) === "esp32-s3-box-3");
    const carried = box ? carryView(store, away).byDevice[box.id] : null;
    return { byName, fallback: carried ? byName[away.indexOf(carried)] : byName[0] ?? null };
  };
  // TEXTING (docs/TEXTING.md): a daemon you can text. The agent that carries the messages (Hermes, over iMessage) calls
  // /text/<key>/message for every message in and sends back what it is told, word for word; /text/<key>/who answers
  // who can be texted. The key is in the address, as Home Assistant's is, and the door never answers through the relay.
  const textKey = (renew = false) => {
    let k = renew ? null : store.getSetting("text.key");
    if (!k) { k = randomBytes(18).toString("base64url"); store.setSetting("text.key", k); }
    return k;
  };
  // who can be texted -- the party and the boxes, from the save copy -- each with the save's own record of it
  const textHeld = (cfg: Config) => {
    let bytes: Uint8Array | null = null, read = true;         // C-795: read, the whole of it: a daemon not here is gone
    try { bytes = hostOf(cfg).save.read(); } catch { /* not opened */ }
    if (!bytes) return { held: [] as Textable[], rec: new Map<number, PartyDaemon>(), read: false };
    let party: PartyDaemon[] = [], boxed: (PartyDaemon & { box: number })[] = [];
    try { party = readSave(bytes).party; } catch { read = false; /* no party read */ }
    try { boxed = readBoxes(bytes); } catch { read = false; /* no boxes read */ }
    const out = <T extends PartyDaemon>(d: T): T => d.away ? evolvedAs(store, d) : d;   // C-795: one that is out, as it is shown
    party = party.map(out); boxed = boxed.map(out);
    return { held: textables(party, boxed), rec: new Map([...party, ...boxed].map((d) => [d.personality >>> 0, d])), read };
  };
  // the facts a daemon is given for a text: AWAY, its whole self, carried or not (C-795, factsOfDaemon); otherwise who it
  // is from the save and the INDEX, on the day as it is (textself.ts)
  const textFacts = (cfg: Config, d: Textable, rec: PartyDaemon | undefined): SelfFacts => {
    if (d.kind === "away") return factsOfDaemon(cfg, store, d, rec);
    const { trainer, box, day, season } = householdFacts(cfg, store), { yesterday, month, kept } = memoryOf(cfg, store, d.personality);
    return { ...heldWho(cfg, d, rec), friendship: rec?.friendship ?? null, trainer, box, day, season, yesterday, month, kept };   // its own memory: its texts
  };
  // the one hot model: the Tiiny's quick thinker, through LiteLLM or straight -- a text waits for no other
  // a daemon's words from the house's own thinkers (the Tiiny first, then the hub's board; never a paid endpoint): what
  // POST /api/ai/say and CALLOW SCHOOL's teacher (/api/ai/school) are both answered by
  const thinkAs = async (setup: string, ask: string, history: { said: string; answer: string }[], tokens: number, patient: boolean,
                         nickname: string): Promise<{ answer: string; provider: string } | { error: string }> => {
    const tiiny = tiinyIn((k) => store.getSetting(k));
    if (tiiny) {
      try {
        const held = TALK_HEALTH.tiiny?.models ?? [], model = atHome(tiiny.url) ? homeModel((patient ? pickThinker : pickQuick)(tiiny, held), held) : "";   // C-781
        if (!model) throw new Error("no thinker there stays home");
        const said = fit(await tiinyChat(tiiny, model, setup, history, ask, fetch, patient ? 240_000 : 45_000, tokens));   // C-700
        if (said.trim()) return { answer: said.trim(), provider: `tiiny:${model}` };
      } catch { /* the hub's board, below */ }
    }
    if (house.any) {
      const r = await house.talk({ text: ask, history, daemon: { nickname }, speak: false, home: true,   // a public page asks: never a paid endpoint
                                   fixed: { setup, question: ask } }, null).catch(() => null);
      if (r?.answer?.trim()) return { answer: r.answer.trim(), provider: r.provider ?? "house" };
    }
    return { error: "No thinker in the house answered." };                                       // DRAFT
  };
  // CALLOW SCHOOL's teacher, local first (machine/localfirst.ts; the user, 2026-12-16): the Tiiny under a name that stays
  // home, the local cloud and the player's endpoints at home, the house's boards, and only then AWAY -- the local cloud's
  // name that leads on to OpenRouter, or an endpoint out in the world -- unless the hub's school.away is "off". The first
  // answer that reads is kept.
  const schoolThink = <T,>(setup: string, ask: string, history: { said: string; answer: string }[], tokens: number,
                           read: (t: string) => T | null, nickname: string) => {
    const askers: Asker[] = [], tiiny = tiinyIn((k) => store.getSetting(k)), held = TALK_HEALTH.tiiny?.models ?? [];
    if (tiiny && atHome(tiiny.url)) {
      const model = homeModel(pickThinker(tiiny, held), held);
      if (model) askers.push({ rung: "tiiny", name: `tiiny:${model}`, ask: () => tiinyChat(tiiny, model, setup, history, ask, fetch, 240_000, tokens).then(fit) });
    }
    for (const n of endpointsNowAll(false)) askers.push({ rung: n.home ? "local-cloud" : "away", name: `endpoint:${n.e.name}`,
      ask: () => chatOn(n.e, n.model, setup, history, ask, fetch, 240_000, tokens) });
    if (house.any) askers.push({ rung: "house", name: "house", ask: async () => (await house.talk({ text: ask, history, daemon: { nickname }, speak: false, home: true,
      fixed: { setup, question: ask } }, null))?.answer ?? "" });
    if (tiiny) {
      const out = ["seer-talk-away", "seer-talk"].find((m) => held.includes(m));   // the local cloud's way out (seer/make.py)
      if (out) askers.push({ rung: "away", name: `tiiny:${out}`, ask: () => tiinyChat(tiiny, out, setup, history, ask, fetch, 240_000, tokens, false, false).then(fit) });
    }
    return localFirst(askers, read, store.getSetting("school.away") !== "off");
  };
  const textThink = async (system: string, history: { said: string; answer: string }[], said: string) => {
    const at = tiinyIn((k) => store.getSetting(k));
    if (!at) throw new Error("no Tiiny");
    return seen(TASKS, { kind: "talk", title: "a daemon asked in writing" },   // C-319, DRAFT
      async () => {                                          // C-700: a text waits for no other mind, so unfit is the written line, never silence
        const raw = await tiinyChat(at, pickQuick(at, TALK_HEALTH.tiiny?.models ?? []), system, history, said, fetch, 45_000, TEXT_TOKENS);
        return safeAnswer(raw) ?? unsaid(said, raw);
      }, () => ({ by: "tiiny" }));
  };
  // C-795: the minds a chat may ask, all at home (C-781): the Tiiny, by a name that stays there, then the house's boards;
  // never n8n. A board is given the short self every talk gives it -- steady through the day, so it is set up once -- and
  // the last of what was said folded into what it is asked
  const chatMinds = (cfg: Config, d: Textable, rec: PartyDaemon | undefined, said: string): ChatMind[] => {
    const facts = factsOfDaemon(cfg, store, d, rec), history = chats.history(d.personality).map(({ said, answer }) => ({ said, answer }));
    return [async () => {
      const at = tiinyIn((k) => store.getSetting(k)), held = TALK_HEALTH.tiiny?.models ?? [];
      const model = at && atHome(at.url) ? homeModel(pickQuick(at, held), held) : "";
      if (!at || !model) return null;
      const system = textSelf(facts, "away", { instructions: store.getSetting("self.instructions") || undefined });
      return { words: await tiinyChat(at, model, system, history, said, fetch, 45_000, TEXT_TOKENS), by: `tiiny:${model}` };
    }, async () => {
      if (!house.any) return null;
      const r = await house.talk({ text: askedShort(history, said), history: [], speak: false, home: true, daemon: { ...facts, dream: facts.dream ?? undefined },
                                   day: facts.day, season: facts.season, goal: facts.goal }, null);
      return { words: r.answer, by: r.provider };
    }];
  };
  async function answerText(req: IncomingMessage, res: ServerResponse, sub: string, cfg: Config) {
    const { held, rec } = textHeld(cfg);
    const isApp = (from: unknown) => typeof from === "string" && from.trim().toLowerCase() === APP;   // C-795: the app's own conversations, which are not this door's
    if (req.method === "GET" && sub === "/who")
      return send(res, 200, { daemons: held.map(({ name, nickname, species, level, kind, box }) => ({ name, nickname, species, level, kind, ...(box !== undefined ? { box } : {}) })) });
    if (req.method === "POST" && sub === "/message") {
      const b = await body(req);
      if (typeof b.from !== "string" || typeof b.text !== "string" || !b.from.trim() || !b.text.trim() || isApp(b.from))
        return send(res, 400, { error: "a message needs {from, text}" });
      try {
        return send(res, 200, await switchboard({ texts, held, think: textThink, instructions: store.getSetting("self.instructions") || undefined,
                                                  factsOf: (d) => textFacts(cfg, d, rec.get(d.personality)) },
                                                { from: b.from, chat: typeof b.chat === "string" && b.chat ? b.chat : undefined,
                                                  text: String(b.text).slice(0, 2000), group: b.group === true }));
      } catch { return send(res, 503, { error: "no mind is answering a text right now" }); }   // DRAFT
    }
    if (req.method === "POST" && sub === "/forget") {
      const b = await body(req), d = held.find((x) => x.name === b.daemon);
      if (!d) return send(res, 404, { error: "no daemon by that name" });   // DRAFT
      if (isApp(b.from)) return send(res, 400, { error: "that sender's are not forgotten here" });   // DRAFT
      return send(res, 200, { forgot: texts.forget(d.personality, typeof b.from === "string" ? b.from : undefined, APP) });
    }
    return send(res, 404, { error: "not found" });
  }
  // C-142: Ollama's API, as much of it as Home Assistant's integration asks for (ollama.ts)
  async function answerOllama(req: IncomingMessage, res: ServerResponse, sub: string, cfg: Config) {
    const method = req.method ?? "GET";
    const plain = (status: number, text: string, type: string) => { res.writeHead(status, { "content-type": type }); res.end(text); };
    if (sub === "/" || sub === "") return plain(200, "Ollama is running", "text/plain");
    if (method === "GET" && sub === "/api/version") return send(res, 200, { version: OLLAMA_VERSION });
    if (method === "GET" && sub === "/api/tags") return send(res, 200, tags(agentDaemons(cfg).byName));
    if (method === "GET" && sub === "/api/ps") return send(res, 200, { models: [] });
    if (method === "POST" && sub === "/api/show") {
      const b = await body(req), a = agentDaemons(cfg);
      return send(res, 200, show(pick(String(b.model ?? b.name ?? ""), a.byName, a.fallback)));
    }
    if (method === "POST" && sub === "/api/pull") { await body(req); return plain(200, JSON.stringify({ status: "success" }) + "\n", "application/x-ndjson"); }
    if (method === "POST" && sub === "/api/chat") {
      const b = await body(req), a = agentDaemons(cfg), d = pick(String(b.model ?? ""), a.byName, a.fallback);
      const { text, history } = heard(Array.isArray(b.messages) ? b.messages : []), stream = b.stream !== false;
      let answer = QUIET;
      if (text) {
        const st = deviceState(cfg, store, new Date(), "");
        // The companion's own talk, as the app and the handhelds have it; `place` says it is the home asking
        const r = await n8n(cfg, "daemon/talk", {
          text, history, provider: store.getSetting("talk.provider") ?? "auto", speak: false, voice: "index", localModel: cfg.talk.localModel,
          place: "home",
          daemon: d ? { nickname: d.nickname, name: d.name, types: d.types, category: d.category, entry: d.entry, said: d.said } : { nickname: "your daemon" },
          day: { day: st.day.name, theme: st.day.theme, cue: st.day.virtue },
          goal: st.step ? { goal: st.step.goal, step: st.step.text, milestone: st.step.milestone?.title ?? "" } : null });
        if (typeof r.answer === "string") answer = safeAnswer(r.answer) ?? answer;   // C-700
      }
      res.writeHead(200, { "content-type": stream ? "application/x-ndjson" : "application/json" });
      return res.end(chatReply(String(b.model ?? DEFAULT_MODEL), answer, stream));
    }
    return send(res, 404, { error: `not here: ${method} ${sub}` });
  }
  // C-180: a written line for a care or a hello -- the mood as it is now, and how many of that care came today
  function careLine(kind: LineKind, now = new Date()) {
    const l = daemonLife(store, now), day = now.toLocaleDateString("en-CA");
    const before = kind === "feed" ? l.fed.today : kind === "water" ? l.watered.today : 0;
    return writtenLine(kind, l.mood, day, before);
  }
  /** C-53: a new pairing code and where to type it; C-870: `only: "tv"` for one that pairs a TV alone */
  const pairCode = (only: "tv" | null) => ({ code: pairing.start(Date.now(), only), minutes: PAIR_MS / 60000,
    lan: { address: lanAddress(), name: bonjourName(), tailnet: tailnetName(), port: cfg.port, open: cfg.host === "0.0.0.0" } });
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const path = url.pathname;
      // C-499: through a proxy by THE ENGINE ROOM's public name -- the outside world (PUBLIC_ADMIN_HOSTS)
      const proxied = req.headers["x-forwarded-for"] !== undefined;
      const hoardHost = proxied && publicHoardHost(String(req.headers.host ?? ""));   // C-648: THE HOARD's public name
      const outside = (proxied && publicAdminHost(String(req.headers.host ?? ""))) || hoardHost;
      if (req.headers.origin !== undefined && !ourHost(String(req.headers.origin)) &&
          !(outside && (hoardHost ? publicHoardHost(String(req.headers.origin)) : publicAdminHost(String(req.headers.origin)))))
        return send(res, 403, { error: "not from a page of the companion's" });
      if (!ourHost(String(req.headers.host ?? "")) && !outside) return send(res, 403, { error: "not an address of the companion's" });
      // C-499: the public name is THE ENGINE ROOM's alone -- its page, its API and its pictures; the bare address and
      // anything else (the companion's own site) go to /admin/ (the user, 2026-11-24: "it seems to bring me to the main app")
      if (hoardHost && !(isHoardSitePath(path) || isHoardDoor(path) || isHoardApi(path) || isHoardSignIn(path) || isAetherFriend(path) || path.startsWith("/art/"))) {
        res.writeHead(302, { location: "/hoard/" });                     // C-648: THE HOARD's name is its site's alone
        return res.end();
      }
      if (outside && !hoardHost && !(path === "/admin" || path.startsWith("/admin/") || path.startsWith("/api/") || path.startsWith("/art/"))) {
        res.writeHead(302, { location: "/admin/" });
        return res.end();
      }
      // C-648: THE HOARD's site -- its page and its files, which hold nothing of anyone's; what it asks needs a key
      if (isHoardSitePath(path)) {
        if (req.headers[RELAY_HEADER] !== undefined) return send(res, 403, { error: "THE HOARD's site is reached by its own name, the home network or the tailnet" });   // DRAFT
        return serveHoardSite(req, res, path);
      }
      // C-330: THE ENGINE ROOM, the hub's admin -- its files to the home network and the tailnet, never through the relay
      if (isAdminPath(req.method ?? "", path)) {
        if (req.headers[RELAY_HEADER] !== undefined) return send(res, 403, { error: "THE ENGINE ROOM is on the home network and the tailnet only" });   // DRAFT
        return serveAdmin(req, res, path);
      }
      // C-507: THE DOWNDRIFT STUDIO, as THE ENGINE ROOM is -- the home network and the tailnet only
      if (isDowndriftPath(req.method ?? "", path)) {
        if (req.headers[RELAY_HEADER] !== undefined) return send(res, 403, { error: "the downdrift studio is on the home network and the tailnet only" });   // DRAFT
        return serveDowndrift(req, res, path);
      }
      // C-221: THE LINK CABLE's page, for a phone's GAME tab -- the home network and the tailnet only, as its screens are
      if (req.method === "GET" && path === "/link/") {
        if (req.headers[RELAY_HEADER] !== undefined) return send(res, 403, { error: "the link cable is on the home network and the tailnet only" });   // DRAFT
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
        return res.end(LINK_PAGE);
      }
      // C-596: THE HOARD's door -- a blob for a ticket the hub signed, a friend's link; the ticket or the link is the leave
      if (isHoardDoor(path)) {
        await hoardDoor(HOARD, req, res, { method: req.method ?? "", path, url, relayed: req.headers[RELAY_HEADER] !== undefined, send });
        return;
      }
      if (cfg.siteDir && isSitePath(req.method ?? "", path)) return serveSite(siteNow(cfg.siteDir), req, res, path);   // C-170; C-342: the newest build
      // C-32: "usb" is the bridge on this machine speaking for the device down its cable; anything from the network is
      // the device itself, on the Wi-Fi.

      // C-29: the save path the user set in Settings (stored in the db) overrides config.json; everything that reads
      // or writes a save uses `ecfg`, so the user never edits a file by hand.
      const ecfg: Config = ecfgOf(cfg, store);   // C-188: the device's mirror, while it is on
      // C-80: every device heard, each with the daemon it carries; every daemon away; and those away in no device yet
      const devicesView = () => {
        const away = awayNow(ecfg), { byDevice, unplaced } = carryView(store, away);
        const brief = (d: (typeof away)[number]) => ({ personality: d.personality, slot: d.slot, species: d.species,
          nickname: d.nickname, name: d.name, level: d.level, art: `/art/party/${d.slot}.png` });
        // a widget has no firmware or battery of its own: what a board's report filed under it before C-392 is not shown
        const widget = (r: ReturnType<typeof devices.list>[number]) => r.kind === "iphone-widget"
          ? { firmware: null, battery: null, owner: store.getSetting(`widget.owner.${r.id}`), mine: r.id === deviceId } : {};
        // C-405: and its name as the app says it, for THE ENGINE ROOM
        const y = yoursOf(store, away);      // C-470: the daemon that answers when no device is named, and why
        return { devices: devices.list().map((r) => ({ ...r, ...widget(r), name: deviceName({ id: r.id, kind: r.kind, owner: store.getSetting(`widget.owner.${r.id}`) }),
                                                       daemon: byDevice[r.id] ? brief(byDevice[r.id]) : null })),
                 away: away.map(brief), unplaced: unplaced.map(brief), yours: y ? { ...brief(y.daemon), by: y.by } : null };
      };
      // ---- C-142: Home Assistant's way in, by the key in its address (never through the relay) ----
      const ol = path.match(/^\/ollama\/([A-Za-z0-9_-]{16,64})(\/.*)?$/);
      if (ol) {
        if (req.headers[RELAY_HEADER] !== undefined || !same(ol[1], agentKey())) return send(res, 404, { error: "not found" });
        return await answerOllama(req, res, ol[2] ?? "/", ecfg);
      }
      // ---- TEXTING: the agent that carries the messages, by the key in its address (never through the relay) ----
      const tx = path.match(/^\/text\/([A-Za-z0-9_-]{16,64})(\/.*)?$/);
      if (tx) {
        if (req.headers[RELAY_HEADER] !== undefined || outside || !same(tx[1], textKey())) return send(res, 404, { error: "not found" });
        return await answerText(req, res, tx[2] ?? "/", ecfg);
      }
      // With "host": "0.0.0.0" the server is on the local network for a device -- and only the device's own door
      // answers it there. Settings, SYNC, the save and the goals stay this machine's, so nothing else on the network
      // can change the save path, write the save, or open a dialog on the Mac.
      // C-499: THE ENGINE ROOM sends its key as x-daemons-key -- behind the outside door's password (Apache's Basic), an
      // Authorization of its own would replace the password the browser sends, and the gate would ask for it forever
      const bearer = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ""))?.[1] ?? (String(req.headers["x-daemons-key"] ?? "") || undefined);
      const phone = bearer ? store.phoneFor(bearer) : null;              // C-53: a paired phone has the whole API
      const thinker = !phone && bearer ? store.thinkerFor(bearer) : null;  // C-766: a key that only thinks and speaks, at home
      if (thinker && (outside || req.headers[RELAY_HEADER] !== undefined || !THINKER_DOOR.some((d) => d(req.method ?? "", path))))
        return send(res, 403, { error: "this key only thinks and speaks, at home" });   // DRAFT
      // C-571: a robot body, known by its key whatever it says it is; at home or through the relay, as a board is
      const robot = !phone && !thinker && bearer ? store.bodyFor(bearer)?.id ?? null : null;
      if (robot && (outside || !BODY_DOOR.some((d) => d(req.method ?? "", path))))
        return send(res, 403, { error: "a body's key opens its daemon's SELF and a turn of talk, nothing else" });   // DRAFT
      // C-860: a TV, known by its key; DAEVO's routes only, on the home network and the tailnet
      const tv = !phone && !thinker && !robot && bearer ? tvOfKey(store, bearer)?.device ?? null : null;
      if (tv && (outside || req.headers[RELAY_HEADER] !== undefined || !DAEVO_DOOR(path)))
        return send(res, 403, { error: "a TV's key opens DAEVO, at home, and nothing else" });   // DRAFT
      // d-Suite 4.1: MANIFOLD's key (the site's): MANIFOLD's files on THE HOARD, at home or on the tailnet, and nothing else
      const company = !phone && !thinker && !robot && !tv && bearer ? HOARD.companyFor(bearer) : null;
      if (company && (outside || req.headers[RELAY_HEADER] !== undefined || !isHoardApi(path)))
        return send(res, 403, { error: "MANIFOLD's key opens MANIFOLD's files on THE HOARD, at home, and nothing else" });   // DRAFT
      const board = !phone && bearer ? devices.deviceFor(bearer) : null;  // C-82: a board's own key: its own door only
      if (outside) {                                                     // C-499: the outside world -- a paired key, or nothing
        if (board) return send(res, 403, { error: "a board's key works at home, not from outside" });   // DRAFT
        const open = (req.method === "POST" && path === "/api/pair") || (req.method === "GET" && path.startsWith("/art/")) || isHoardSignIn(path)
          || (hoardHost && isAetherFriend(path));                        // C-613: a friend's own sign-in, by its own token
        if (!phone && !open) return send(res, 401, { error: "from outside, THE ENGINE ROOM asks for a paired key -- pair this browser first" });   // DRAFT
      }
      const relayed = req.headers[RELAY_HEADER] !== undefined;
      // C-801: CHAT's say and sing/own reached the hub empty from the user's phone (2026-12-09), and from where cannot be
      // seen from here: such a refusal is put in THE MIND's ledger with how it came -- never a word of what was said
      const askedEmpty = (b: Record<string, unknown>) => TASKS.open({ kind: "work", state: "failed", device: phone?.name ?? undefined,
        title: `${path} refused: ${relayed ? "by the relay" : outside ? "from outside" : "at home or the tailnet"}, ${req.headers["content-length"] ?? "?"} bytes, ` +
               `${String(req.headers["content-type"] ?? "no type").slice(0, 30)}, fields ${Object.keys(b ?? {}).join(" ").slice(0, 60) || "none"}` });   // DRAFT
      if (relayed) {                                                     // C-56
        if (!same(String(req.headers[RELAY_HEADER]), relaySecret(store)))
          return send(res, 403, { error: "that is not the companion's relay" });
        if (board && !DEVICE_DOOR.some((d) => d(req.method ?? "", path)))
          return send(res, 403, { error: "a board's key opens the device's own door, nothing else" });
        if (!phone && !board && !robot) return send(res, 401, { error: "away from home, only a paired phone or a linked board -- link it at home first" });
        if (LOCAL_ONLY.includes(path) || path.startsWith("/api/pair"))
          return send(res, 403, { error: "that is done at home, on the computer the companion runs on" });
        if (ADMIN_HOME_ONLY.some((d) => d(req.method ?? "", path)))   // C-330: the house is run from home or the tailnet
          return send(res, 403, { error: "that is THE ENGINE ROOM's, on the home network and the tailnet only" });   // DRAFT
      }
      // ---- C-533's second half, C-518 night 8: THE BRAIN's door -- a device asks the house's brain with a signal
      // (docs/BRAIN.md 3). Who: a paired phone, a linked board at home (the outside door and the relay refused a board's
      // key above), or the hub itself; never the keyless device door. Known by the key before a byte is read; what it may
      // ask, how far and how many at once are brain/door.ts's. Every signal is home at most tonight.
      if (path === "/api/brain/signal") {
        if (req.method !== "POST") return send(res, 405, { error: "a signal is POSTed" });
        const who: Sender | null = phone ? { kind: "phone", name: phone.name } : board ? { kind: "board", name: board }
          : !relayed && isTheHub(req.socket.remoteAddress, req.headers) ? { kind: "hub", name: "the hub" } : null;
        if (!who) return send(res, 401, { error: "a signal comes from a paired phone, a linked board or the hub itself" });   // DRAFT
        const a = admit(await body(req, 3 * 1024 * 1024), who, SIGNALS);
        if (!a.ok) return send(res, a.status, a.response);
        const s = a.signal, t0 = Date.now(), give = SIGNALS.take(who);
        const l = ledgered({ kind: "signal", title: `${s.from}: ${s.region} ${s.verb}`.slice(0, 80), device: who.kind === "board" ? who.name : undefined,
                             quick: true, ring: s.ring === "world" ? "world" : "home" });   // door.ts: home, tonight
        let late = false, gone = false;
        const timer = setTimeout(() => { late = true; l.abort(); }, a.deadlineMs);
        const left = () => { if (!res.writableEnded) { gone = true; l.abort(); } };
        res.on("close", left);
        const answer = (status: number, r: Omit<Response, "id" | "ms">) => gone ? undefined : send(res, status, { id: s.id, ms: Date.now() - t0, ...r });
        // the mind that answered, as the connectome names it -- never an address
        const shown = (m: string | null | undefined) => !m ? "the house" : isAddress(m) ? "an endpoint at home" : m.slice(0, 60);
        try {
          let out: unknown = null;
          if (a.speak) {
            const t = safeAnswer(await l.write(a.speak.system ?? "", a.speak.said, a.speak.most));   // C-700
            if (t?.trim()) out = { said: t.trim() };
          } else if (a.select) {                                // C-695: one of the device's own actions, or none
            const q = selectAsk(a.select), t = a.select.actions.length ? await l.write(q.system, q.user, SELECT_TOKENS) : '{"action": null}';
            out = t ? readChoice(t, a.select) : null;           // unreadable: no answer, and the device's own match takes it
          } else if (a.hear) {
            const t = await house.transcribe(new Uint8Array(Buffer.from(a.hear.wav, "base64")), l.signal);
            if (t?.trim()) out = { heard: t.trim() };
          }
          if (late || gone || l.signal.aborted) {
            l.end("failed", { error: late ? "past its deadline" : "stopped" });   // DRAFT
            return late ? answer(504, { ok: false, by: "thalamus", error: "past its deadline" }) : answer(503, { ok: false, by: "thalamus", error: "stopped" });   // DRAFT
          }
          const mind = TASKS.find(l.task.id)?.mind;
          if (!out) { l.end("failed", { error: "no mind answered" }); return answer(503, { ok: false, by: "thalamus", error: "no mind answered" }); }   // DRAFT
          l.end("done");
          return answer(200, { ok: true, by: shown(mind), body: out });
        } catch (e) {
          l.end("failed", { error: late ? "past its deadline" : (e as Error)?.message?.slice(0, 120) });
          return late ? answer(504, { ok: false, by: "thalamus", error: "past its deadline" })   // DRAFT
                      : answer(503, { ok: false, by: "thalamus", error: "no mind answered" });   // DRAFT
        } finally { clearTimeout(timer); res.off("close", left); give(); }
      }
      // C-55: "phone" is the companion app carrying the device's link over Bluetooth -- a paired phone speaking for it.
      const asked = url.searchParams.get("via");
      // C-77: a device away through the relay -- a board by its key, or the Tab5 by its paired key -- is "relay"; a phone
      // carrying a board's link says ?via=phone and stays that
      const via: Via = asked === "usb" && isLoopback(req.socket.remoteAddress) ? "usb" : asked === "phone" && phone ? "phone"
                     : relayed ? "relay" : "wifi";
      // C-80: which device is asking -- its x-device header (a bridge passes on the board's), or ?device= for the phone's;
      // C-82: a board through the relay is known by its key, whatever it says
      const deviceId = robot ?? tv ?? board ?? String(req.headers["x-device"] ?? url.searchParams.get("device") ?? "");
      // Seen, and how: a bridge says ?via= on the requests that carry the link; another request from this machine is
      // the same bridge passing something on, and must not turn a cable into Wi-Fi.
      if (validDeviceId(deviceId) && (robot || path.startsWith("/api/device/") || path.startsWith("/api/ai/")) &&
          (asked || relayed || !isLoopback(req.socket.remoteAddress))) devices.seen(deviceId, via);
      // C-470: and USED -- it asked for something -- for YOUR daemon (carry.ts yoursOf), the device in your hand first
      // C-860: not by pairing, nor DAEVO without a key that holds: a TV recorded so would be refused when it pairs
      const unnamed = path === "/api/pair" || (path.startsWith("/api/daevo/") && !phone && !board);
      if (req.method === "POST" && !tv && !unnamed && validDeviceId(deviceId) && (asked || relayed || phone || !isLoopback(req.socket.remoteAddress)))
        devices.used(deviceId);
      // the user, 2026-11-16: four rows read "This phone's widget". A widget's id is the paired phone's own (the app adds
      // it to every request it makes for itself, never one it carries for a board): kept beside the phone's name.
      if (phone && asked !== "phone" && validDeviceId(deviceId) && kindOf(deviceId) === "iphone-widget" && widgetOwners.get(deviceId) !== phone.name) {
        widgetOwners.set(deviceId, phone.name); store.setSetting(`widget.owner.${deviceId}`, phone.name);
      }
      // ---- C-218, C-219: THE EXCHANGE -- other companions on the home network and the tailnet trade here, each as the
      // player it joined as (x-daemons-player). Never through the relay: the exchange is not on the internet (C-222).
      if (path.startsWith("/api/exchange/")) {
        if (relayed) return send(res, 403, { error: "the exchange is on the home network and the tailnet only" });
        const name = path.slice("/api/exchange/".length), b = req.method === "POST" ? await body(req) : {};
        if (req.method === "POST" && name === "invite") {               // made at home: this machine, or a paired phone
          if (!phone && !isLoopback(req.socket.remoteAddress)) return send(res, 403, { error: "an invite is made on the hub's site or a paired phone" });
          return send(res, 200, X.invite(store, KEYS));
        }
        if (req.method === "POST" && name === "join") {
          // C-218: a few wrong codes or passwords from one address, then a pause -- an invite code or a short password
          // is not guessed through the tailnet (in memory: a restart forgets, which only ever lets a player back in)
          const who = req.socket.remoteAddress ?? "", now = Date.now();
          const tries = (JOIN_TRIES.get(who) ?? []).filter((t) => now - t < JOIN_WINDOW_MS);
          if (tries.length >= JOIN_MOST) return send(res, 429, { error: "too many tries -- wait ten minutes, or ask for a new invite code" });   // DRAFT
          const r = X.join(store, KEYS, b);
          if (X.failed(r)) JOIN_TRIES.set(who, [...tries, now]); else JOIN_TRIES.delete(who);
          return send(res, X.failed(r) ? 400 : 200, r);
        }
        if (req.method === "GET" && name === "players" && (phone || isLoopback(req.socket.remoteAddress))) return send(res, 200, { players: X.players(store) });
        const player = X.playerFor(store, KEYS, String(req.headers["x-daemons-player"] ?? ""));
        if (!player) return send(res, 401, { error: "join the exchange first" });
        if (name === "me") return send(res, 200, X.players(store).find((v) => v.id === player.id));
        const r = await homeRoute(store, KEYS, player, name, req.method === "GET" ? {} : b);   // and THE COMMONS through it
        return send(res, r?.error === "not found" ? 404 : r?.error ? 400 : 200, r);
      }
      // ---- C-855: a crash report, from the app at its next launch -- this machine, the home network or the tailnet only,
      // never through the relay or a proxy. Kept as a file for crashtriage.py; never logged, never sent on.
      if (path === "/api/crash") {
        if (relayed || proxied || outside || !isHomeAddress(req.socket.remoteAddress))
          return send(res, 403, { error: "a crash report is taken at home or on the tailnet only" });   // DRAFT
        if (req.method !== "POST") return send(res, 405, { error: "a crash report is POSTed" });   // DRAFT
        const c = checkCrash(await body(req, CRASH_MOST));
        if (!c.ok) return send(res, 400, { error: c.error });
        keepCrash(CRASH_DIR, c.crash);
        return send(res, 201, { ok: true });
      }
      if (!isLoopback(req.socket.remoteAddress) && !phone && !thinker && !robot && !tv && !company && !(req.method === "POST" && path === "/api/pair") && !isHoardSignIn(path) &&
          !DEVICE_DOOR.some((d) => d(req.method ?? "", path)))   // C-648: and THE HOARD's sign-in, which a browser does before it has a key
        return send(res, 403, { error: "only the device's endpoints answer the network -- pair this phone first" });
      // C-212 (the review, 2026-10-28): what was said in a meeting, or to a voice note, is private -- through the device's
      // door only with the board's own key (handed down its cable), a paired phone carrying it, or this machine; never on
      // an x-device anyone on the network could claim
      const privateDoor = path.startsWith("/api/device/meeting") || path === "/api/device/voicenote";
      if (privateDoor && !board && !phone && !isLoopback(req.socket.remoteAddress))
        return send(res, 403, { error: "a meeting is taken only from a linked board -- link it by its cable at home first" });   // DRAFT
      // C-342 (the user, 2026-11-11): a paired ENGINE ROOM reaches the hub's own settings too -- pairing codes, the paired
      // phones, the relay, Home Assistant, the network -- at home and on the tailnet (the relay was refused above); only the
      // dialogs that open on the computer itself stay its own
      if (!isLoopback(req.socket.remoteAddress) && LOCAL_ONLY.includes(path) && !(phone && !MACHINE_ONLY.includes(path)))
        return send(res, 403, { error: "that is done on the computer the companion runs on" });
      // ---- C-477: THE VAULT on the phone -- a paired phone takes the household's keys (backup.ts forPhone), so its own
      // copy (C-666) can exchange with the vault itself, away from home. Never through the relay, never to a board.
      if (path === "/api/backup/keys") {
        if (relayed) return send(res, 403, { error: "the household's keys are given on the home network and the tailnet only" });   // DRAFT
        if (!phone && !isLoopback(req.socket.remoteAddress)) return send(res, 403, { error: "only a paired phone takes the household's keys" });   // DRAFT
        if (req.method !== "GET") return send(res, 405, { error: "the keys are asked for with GET" });   // DRAFT
        return send(res, 200, backup.forPhone());
      }
      // ---- C-431: PRAXIS's SYNC -- a paired phone (or this machine) exchanges events and blobs with the hub
      // (praxissync.ts); a phone that hosted alone hands over what it made, and its LIFE joins the hub's. Never through
      // the relay: it is the household's whole record, and a phone pairs at home.
      if (path.startsWith("/api/praxis/")) {
        if (relayed) return send(res, 403, { error: "PRAXIS syncs on the home network and the tailnet only" });   // DRAFT
        const name = path.slice("/api/praxis/".length), blob = /^blob\/([0-9a-f]{64})$/.exec(name);
        if (blob && req.method === "GET") {
          const bytes = blobs.get(blob[1]);
          if (!bytes) return send(res, 404, { error: "no such blob here" });
          res.writeHead(200, { "content-type": "application/octet-stream", "content-length": bytes.length,
                               "cache-control": "private, max-age=31536000, immutable" });   // a name is always the same bytes
          return res.end(bytes);
        }
        if (blob && req.method === "PUT") {
          const bytes = await rawBody(req, 64 * 1024 * 1024);
          if (!bytes) return send(res, 413, { error: "a blob is at most 64 MB" });   // DRAFT
          return send(res, 200, { kept: takeBlob(blobs, blob[1], new Uint8Array(bytes), sha256hex) });
        }
        if (blob) return send(res, 405, { error: "a blob is fetched with GET and given with PUT" });
        const r = praxisRoute(store, blobs, req.method ?? "GET", name, req.method === "POST" ? await body(req, 16 * 1024 * 1024) : {},
                              (finished, device) => core.finishesArrived(hostOf(ecfg), store, finished, device));   // C-666
        return send(res, r.status, r.body);
      }
      // ---- C-221: THE LINK CABLE -- a player's screen and buttons, passed to the two linked games (linkcable.ts) ----
      if (path.startsWith("/api/link/")) {
        if (relayed) return send(res, 403, { error: "the link cable is on the home network and the tailnet only" });   // DRAFT
        if (path === "/api/link/host") {                                  // where linkhost is: a paired phone or this machine sets it
          if (req.method === "POST") {
            const b = await body(req), v = typeof b.host === "string" ? b.host.trim() : "";
            if (v && !linkHost(v, "")) return send(res, 400, { error: "an http address, e.g. http://roverbyteseer:4795" });   // DRAFT
            store.setSetting("link.host", v ? linkHost(v, "") : null);
          }
          return send(res, 200, { host: linkHost(store.getSetting("link.host")) });
        }
        // a player's own save into their seat (one the companion knows: the mirror, or one kept here), and home again as
        // a kept copy -- filed by who the game is, so a kept game comes back over its own copy and nothing else's
        if (req.method === "POST" && (path === "/api/link/seat" || path === "/api/link/home")) {
          if (!phone && !isLoopback(req.socket.remoteAddress)) return send(res, 403, { error: "pair this phone first" });   // DRAFT
          const b = await body(req), host = linkHost(store.getSetting("link.host"));
          if (!seatOk(b.seat)) return send(res, 400, { error: "seat 0 or 1" });
          if (!host) return send(res, 503, { error: "the link cable is not running on the hub" });   // DRAFT
          const known = listSaves(cfg, store, savePathOf(cfg, store), mirrorPath(cfg, store));
          try {
            if (path === "/api/link/seat") {
              const e = known.saves.find((x) => x.id === b.id);
              if (!e) return send(res, 404, { error: "no such save" });
              await seatSave(host, b.seat, new Uint8Array(readFileSync(known.paths.get(e.id)!)));
              store.setSetting(`link.seat.${b.seat}`, e.id);
              return send(res, 200, { seat: b.seat, save: e });
            }
            const bytes = await takeSave(host, b.seat), label = `LINK CABLE · PLAYER ${b.seat + 1}`;   // DRAFT
            recordSave(cfg, bytes, "link", label, "", followedOf(store));                                 // C-364
            const wrote = await writeCurrent(cfg, store, bytes);                   // C-365: a trade is true
            const id = wrote ? null : keepSave(cfg, store, bytes, label);
            store.setSetting(`link.seat.${b.seat}`, null);
            return send(res, 200, { seat: b.seat, wrote, id, saves: listSaves(cfg, store, savePathOf(cfg, store), mirrorPath(cfg, store)).saves });
          } catch (e) { return send(res, 502, { error: (e as Error).message }); }
        }
        return await linkRoute(res, linkHost(store.getSetting("link.host")), path, String(req.headers["accept-encoding"] ?? ""));
      }
      // ---- C-342: THE ENGINE ROOM's JOBS -- asked for here, taken and run by THE HANDS on the computer (jobs.ts) ----
      // C-596: who is asking THE HOARD -- the person a paired key is, or the hub's own machine; and from where
      const hoardCtx = () => ({ method: req.method ?? "", path, url, relayed, send, body,
        who: company ?? HOARD.who(bearer, phone?.name, isLoopback(req.socket.remoteAddress)), key: bearer && phone ? Hoard.keyOf(bearer) : null,
        asker: relayed ? "0.0.0.0" : (req.socket.remoteAddress ?? "").replace(/^::ffff:/, ""), device: validDeviceId(deviceId) ? deviceId : "" });
      if (isHoardSignIn(path)) {                                        // C-648: a member signs in to THE HOARD's site
        if (relayed) return send(res, 403, { error: "THE HOARD's site is signed into by its own name, the home network or the tailnet" });   // DRAFT
        const secure = hoardHost || String(req.headers["x-forwarded-proto"] ?? "") === "https";
        // through the proxy every visitor comes from its address: the tries are counted by the one it says it was asked by
        const from = proxied ? String(req.headers["x-forwarded-for"]).split(",")[0].trim() : (req.socket.remoteAddress ?? "").replace(/^::ffff:/, "");
        await hoardSignIn(SIGNIN, req, res, { ...hoardCtx(), asker: from, bearer: phone ? bearer ?? null : null, phoneName: phone?.name ?? null, host: String(req.headers.host ?? ""), secure });
        return;
      }
      if (isAetherFriend(path)) {                                       // C-613: a friend from outside, on THE AETHER's site
        const secure = hoardHost || String(req.headers["x-forwarded-proto"] ?? "") === "https";
        const from = proxied ? String(req.headers["x-forwarded-for"]).split(",")[0].trim() : (req.socket.remoteAddress ?? "").replace(/^::ffff:/, "");
        const token = String(req.headers[FRIEND_HEADER] ?? "") || null;
        await friendSiteApi(FRIENDS, FRIENDSIGNIN, HOARD, req, res, { method: req.method ?? "", path, send, body, relayed, token, asker: from,
                                                                     site: siteOf(String(req.headers.host ?? ""), secure) });
        return;
      }
      if (isHoardEngine(path)) { await hoardEngine(HOARD, req, res, hoardCtx(), SIGNIN); return; }   // C-600: THE ENGINE ROOM's HOARD
      if (isHoardApi(path)) { await hoardApi(HOARD, req, res, hoardCtx(), MAKINGS, PEOPLE); return; }   // C-598: the household's files; C-605: its makings
      // C-870: a browser's preflight is answered below, as every other route's is
      if (isDaevoApi(path) && req.method !== "OPTIONS") {               // C-860: DAEVO -- the TV's party and taste
        await daevoApi({ ...DAEVO, tv, away: () => awayKnown(ecfg), who: daevoWho(ecfg, store),
          home: !outside && !relayed, tvCode: () => pairCode("tv") }, req, res, hoardCtx()); return;
      }
      if (isAetherApi(path)) {                                          // C-673: THE AETHER -- C-644 its FRIENDS
        await aetherApi({ friends: FRIENDS, store, keeper: (w) => HOARD.keeper(w) !== null, find: () => {   // C-642: FIND MY DAEMON's inputs
          const away = awayNow(ecfg), { byDevice } = carryView(store, away);
          return { away, byDevice, fixes: fixesOf(store), devices: devices.list().map((r) => ({ id: r.id, kind: r.kind, lastSeen: r.lastSeen,
            name: deviceName({ id: r.id, kind: r.kind, owner: store.getSetting(`widget.owner.${r.id}`) }),
            battery: r.battery ? { percent: r.battery.percent, charging: r.battery.charging } : null })) };
        } }, req, res, hoardCtx()); return;
      }
      if (path.startsWith("/api/engine/")) {
        const who = phone?.name ?? (isLoopback(req.socket.remoteAddress) ? "this machine" : "");
        const name = path.slice("/api/engine/".length), b = req.method === "POST" ? await body(req) : {};
        if (req.method === "GET" && name === "jobs") return send(res, 200, { jobs: JOBS.list(store), kinds: JOBS.kinds(), hands: JOBS.hands(store) });
        if (req.method === "POST" && name === "jobs") { const r = JOBS.ask(store, b.name, b.arg, who); return send(res, "error" in r ? 400 : 200, r); }
        if (req.method === "POST" && name === "jobs/calloff") return JOBS.callOff(store, String(b.id ?? "")) ? send(res, 200, { ok: true }) : send(res, 400, { error: "only a waiting job is called off" });
        if (req.method === "POST" && name === "next") return send(res, 200, { job: JOBS.next(store, who) });   // THE HANDS
        if (req.method === "POST" && name === "report") {
          const id = String(b.id ?? "");
          if (!JOBS.report(store, id, typeof b.output === "string" ? b.output : "", typeof b.exit === "number" || b.exit === null ? b.exit : undefined))
            return send(res, 400, { error: "no such running job" });
          const j = JOBS.list(store).find((x) => x.id === id);
          if (j?.name === "boards-look" && j.state === "done") BOARDS.learnNever(store, j.output);   // C-475
          return send(res, 200, { ok: true });
        }
        // C-475: A BOARD FLASHED FROM A BROWSER -- what may be written to the board the page read, the build, and that it was
        if (req.method === "GET" && name === "boards") return send(res, 200, { https: PUBLIC_ADMIN_HOSTS[0] ?? null, never: BOARDS.never(store) !== null });
        if (req.method === "POST" && (name === "boards/ask" || name === "boards/build" || name === "boards/flashed")) {
          const board = BOARDS.readBoard(b.board), env = typeof b.env === "string" && b.env ? b.env : null;
          if (!board) return send(res, 400, { error: "the board was not read whole" });   // DRAFT
          try {
            const m = await BOARDS.manifest(), d = BOARDS.decide(board, env, m, BOARDS.never(store), BOARDS.kept(store));
            if (name === "boards/ask") return send(res, 200, "env" in d ? { ...d, commit: m.commit, build: m.boards[d.env] } : d);
            if ("error" in d) return send(res, 403, { error: d.error });
            if (name === "boards/flashed") { BOARDS.keep(store, board.mac, board.said ?? d.env, d.env); return send(res, 200, { ok: true }); }
            const bytes = await BOARDS.blob(firmwareDirOf(cfg), m, d.env);
            res.writeHead(200, { "content-type": "application/octet-stream", "content-length": bytes.length, "cache-control": "no-store" });
            return res.end(bytes);
          } catch (e) { return send(res, 500, { error: (e as Error).message }); }
        }
        if (req.method === "GET" && name === "site") return send(res, 200, siteView(cfg.siteDir ?? null));
        if (req.method === "POST" && name === "site") return send(res, 200, await siteUpdate(cfg.siteDir ?? null));
        return send(res, 404, { error: "not found" });
      }
      if (req.method === "OPTIONS") {
        res.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST",
                             "access-control-allow-headers": "content-type, authorization, x-daemons-key" });
        return res.end();
      }
      // ---- C-53: pairing ----
      if (req.method === "POST" && path === "/api/pair/code") {         // this machine only (the door above)
        return send(res, 200, pairCode(null));
      }
      if (req.method === "POST" && path === "/api/pair") {
        const b = await body(req);
        const name = typeof b.name === "string" && b.name.trim() ? b.name.trim().slice(0, 40) : "a phone";
        if (b.only !== undefined && b.only !== "think" && b.only !== "body" && b.only !== "tv") return send(res, 400, { error: "only: think, body or tv, or leave it out" });   // DRAFT
        if (b.only === "body" && !validDeviceId(b.device)) return send(res, 400, { error: "a body pairs with its device id" });   // DRAFT
        if (b.only === "tv" && !validDeviceId(b.device)) return send(res, 400, { error: "a TV pairs with its device id" });   // DRAFT
        if (b.only === "tv" && !isTv(store, b.device) && (devices.list().some((d) => d.id === b.device) || Object.hasOwn(carrying(store), b.device) || store.isBody(b.device)))
          return send(res, 400, { error: "that id is another device's" });   // DRAFT
        if (!pairing.take(b.code, isLoopback(req.socket.remoteAddress) ? "" : req.socket.remoteAddress ?? "?", Date.now(), b.only === "tv" ? "tv" : null)) return send(res, 403, { error: "that code is not right, or has run out -- show a new one on the site" });
        const token = randomBytes(24).toString("base64url");
        if (b.only === "think") return send(res, 200, { token, name: store.addThinker(token, name), away: null, tailnet: null });   // C-766
        if (b.only === "body") {                                        // C-571: the code was shown at home, so it may come back by the relay
          devices.seen(b.device, "wifi");                               // in YOUR DEVICES at once, to have a daemon put in it
          return send(res, 200, { token, name: store.addBody(token, b.device, name), device: b.device, away: store.getSetting("relay.url"), tailnet: null });
        }
        if (b.only === "tv") { addTv(store, token, b.device, name); return send(res, 200, { token, name }); }   // C-860
        store.addPhone(token, name);
        return send(res, 200, { token, name, away: store.getSetting("relay.url"), tailnet: tailnetHome(cfg.port) });   // C-56: the way back from anywhere
      }
      if (req.method === "GET" && path === "/api/pair/phones") return send(res, 200, store.phones());
      // C-337: a paired phone's own name on this companion -- read and changed by the phone itself, with its own key
      // (the QR pairs at once, past the name box); "/api/phone", not "/api/pair", so it is done away from home too
      if (path === "/api/phone/name" && (req.method === "GET" || req.method === "POST")) {
        if (!phone || !bearer) return send(res, 403, { error: "only a paired phone has a name here" });   // DRAFT
        if (req.method === "GET") return send(res, 200, { name: phone.name });
        const b = await body(req), name = typeof b.name === "string" ? b.name.trim().slice(0, 40) : "";
        if (!name) return send(res, 400, { error: "a name, up to 40 letters" });   // DRAFT
        store.renamePhone(bearer, name);
        return send(res, 200, { name });
      }
      if (req.method === "POST" && path === "/api/pair/forget") {
        const b = await body(req);
        if (typeof b.name !== "string") return send(res, 400, { error: "forget {name}" });
        store.forgetPhone(b.name);
        return send(res, 200, store.phones());
      }
      // C-56: the relay -- its public address (for the phones) and the secret n8n marks each request with (this machine only)
      if (req.method === "GET" && path === "/api/settings/relay")
        return send(res, 200, { url: store.getSetting("relay.url"), secret: relaySecret(store) });
      if (req.method === "POST" && path === "/api/settings/relay") {
        const b = await body(req);
        if (b.url !== undefined) {
          const url = typeof b.url === "string" ? b.url.trim() : "";
          if (url && !/^https:\/\/[^\s]+$/.test(url)) return send(res, 400, { error: "the relay's address starts with https://" });
          store.setSetting("relay.url", url || null);
        }
        if (b.renew === true) store.setSetting("relay.secret", null);
        return send(res, 200, { url: store.getSetting("relay.url"), secret: relaySecret(store) });
      }
      // ---- C-434: THE BACKUP -- every HOME and SHARED space, sealed, at THE VAULT (backup.ts). Turned on here or from a
      // paired ENGINE ROOM, never through the relay (LOCAL_ONLY); the recovery code is in the answer to turning it on, once.
      if (req.method === "GET" && path === "/api/settings/backup") return send(res, 200, backup.status());
      // C-693: TODAY's notice -- what went wrong with the backup, or null; to any device that shows TODAY (no address or key)
      if (req.method === "GET" && path === "/api/backup/notice") return send(res, 200, { notice: backup.notice() });
      if (req.method === "POST" && path === "/api/settings/backup/now") return send(res, 200, await backup.run());
      if (req.method === "POST" && path === "/api/settings/backup/prove") {   // C-662: PROVE NOW
        if (!backup.on) return send(res, 409, { error: "the backup is off", ...backup.status() });   // DRAFT
        const proof = await backup.prove();
        return send(res, 200, { ...backup.status(), proof, proofs: backup.proofs() });
      }
      if (req.method === "POST" && path === "/api/settings/backup/restore") {   // C-672: a new hub, everything back from the code
        if (backup.on) return send(res, 409, { error: "the backup is on: this hub is the household's already", ...backup.status() });   // DRAFT
        if (!freshHub(store)) return send(res, 409, { error: "this hub holds goals, journals or the like already: restore on a new hub", ...backup.status() });   // DRAFT
        const vault = cfg.vault ?? vaultOf(store);
        if (!vault) return send(res, 409, { error: "no vault is set for this hub", ...backup.status() });   // DRAFT
        const code = readCode(String((await body(req)).code ?? ""));
        if (!code) return send(res, 400, { error: "a recovery code is 28 letters, in seven groups of four" });   // DRAFT
        const host = store.getSetting("host");
        try {
          const restored = await restoreBeside({ database: cfg.database, vault, code, carry: host ? { host } : {} });
          send(res, 200, { restored, restarting: true });
          lifecycle.restart();                          // the server starts again (its supervisor), and takes it (main.ts)
          return;
        } catch (e) { return send(res, 409, { error: String((e as Error)?.message ?? e), ...backup.status() }); }
      }
      if (req.method === "POST" && path === "/api/settings/backup/vault") {   // where the vault is, and this household's token
        if (cfg.vault) return send(res, 409, { error: "this hub's config.json names its vault", ...backup.status() });   // DRAFT
        if (backup.on) return send(res, 409, { error: "the backup is on: its vault stays the one it began with", ...backup.status() });   // DRAFT
        const b = await body(req);
        try { setVault(store, String(b.url ?? "").trim(), String(b.token ?? "").trim()); }
        catch (e) { return send(res, 400, { error: String((e as Error)?.message ?? e) }); }
        return send(res, 200, backup.status());
      }
      if (req.method === "POST" && path === "/api/settings/backup/on") {
        try { return send(res, 200, { code: await backup.turnOn(), ...backup.status() }); }
        catch (e) { return send(res, 409, { error: String((e as Error)?.message ?? e), ...backup.status() }); }
      }
      // ---- C-139: HOME -- Home Assistant through this server (home.ts). Its address and token are set on this machine
      // only (LOCAL_ONLY); a paired phone, the Tab5 and the site see rooms and states, and ask for actions by name. ----
      if (req.method === "GET" && path === "/api/settings/home")
        return send(res, 200, { ...home.settings(), ...(await home.check()), agent: agentView(ecfg) });
      if (req.method === "POST" && path === "/api/settings/home") {
        const b = await body(req);
        try { home.set(b.url, b.token); } catch (e) { return send(res, 400, { error: (e as Error).message }); }
        if (b.renewAgentKey === true) agentKey(true);               // C-142: Home Assistant must be given the new address
        return send(res, 200, { ...home.settings(), ...(await home.check()), agent: agentView(ecfg) });
      }
      if (req.method === "GET" && path === "/api/home") return send(res, 200, await home.view());
      // ---- C-256: TV -- the TVs a device's remote presses (tv.ts): a Roku directly, the rest through Home Assistant ----
      if (req.method === "GET" && path === "/api/tvs") return send(res, 200, { tvs: tvs.list(), keys: tvs.forDevice().keys });
      if (req.method === "GET" && path === "/api/tvs/find") return send(res, 200, await tvs.find(await findRokus()));
      if (req.method === "POST" && path === "/api/tvs") {
        const b = await body(req);
        if (b.op === "remove") return send(res, 200, { ok: tvs.remove(b.id), tvs: tvs.list() });
        if (b.op === "rename") return send(res, 200, { ok: tvs.rename(b.id, b.name), tvs: tvs.list() });
        const r = tvs.add(b);
        return send(res, r.ok ? 200 : 400, { ...r, tvs: tvs.list() });
      }
      if (req.method === "POST" && path === "/api/tvs/press") { const b = await body(req); return send(res, 200, await tvs.press(b.id, b.key)); }
      if (req.method === "GET" && path === "/api/device/tvs") return send(res, 200, tvs.forDevice());
      if (req.method === "POST" && path === "/api/device/tv") { const b = await body(req); return send(res, 200, await tvs.press(b.id, b.key)); }
      if (req.method === "POST" && path === "/api/home/act") {
        const b = await body(req);
        return send(res, 200, await home.act(String(b.id ?? ""), String(b.action ?? "")));
      }
      if (req.method === "POST" && path === "/api/home/ask") {
        const b = await body(req);
        return send(res, 200, await home.ask(String(b.text ?? ""), typeof b.conversationId === "string" ? b.conversationId : null));
      }
      // C-56: where a paired phone goes when home does not answer
      if (req.method === "GET" && path === "/api/settings/away") return send(res, 200, { url: store.getSetting("relay.url") });
      // the server listens on the network (for the phone and the board) -- kept here, read at the next start
      if (req.method === "GET" && path === "/api/settings/network")
        return send(res, 200, { open: store.getSetting("host") === "0.0.0.0", now: cfg.host === "0.0.0.0", address: lanAddress(), name: bonjourName(), tailnet: tailnetName(), port: cfg.port });
      if (req.method === "POST" && path === "/api/settings/network") {
        const b = await body(req);
        store.setSetting("host", b.open ? "0.0.0.0" : "127.0.0.1");
        return send(res, 200, { open: b.open === true, now: cfg.host === "0.0.0.0", restart: (b.open === true) !== (cfg.host === "0.0.0.0") });
      }
      // C-219: TRADE -- this companion's player on the exchange (tradelink.ts), and the hub's address
      if (req.method === "POST" && path === "/api/trade/hub") {
        const r = setHub(store, (await body(req)).url);
        return typeof r === "string" ? send(res, 400, { error: r }) : send(res, 200, r);
      }
      // C-222: THE COMMONS -- this home linked to it (registered, then approved by its keeper), and its friends
      if (path === "/api/commons" || path.startsWith("/api/commons/friend")) {
        if (req.method === "GET" && path === "/api/commons") return send(res, 200, await commonsHome(store));
        const b = await body(req);
        if (path === "/api/commons") {                               // {url, name}: register this home; {url: ""}: unlink
          const r = await linkCommons(store, b);
          return "error" in r && r.error !== "unlinked" ? send(res, 400, r) : send(res, 200, await commonsHome(store));
        }
        const what = path.slice("/api/commons/".length);
        if (what !== "friend" && what !== "friend/accept" && what !== "friend/forget") return send(res, 404, { error: "not found" });
        const r = await commonsFriend(store, what, b);
        return send(res, r?.error ? 400 : 200, r);
      }
      // C-226: ACCOUNTS -- passed to the linked commons, the device's tokens with it (accountslink.ts)
      if (req.method === "POST" && path.startsWith("/api/accounts/")) { const r = await accountsRelay(store, path, await body(req)); return send(res, r.status, r.body); }
      // C-708: EUDAIMONIA's public board, for a device that cannot reach the site itself -- the Tab5 at home, where the house's
      // router does not loop *.daemons.codemusic.ca back in. Asked of the site where the hub reaches it (the tailnet's
      // roverbyteseer:4741, or the setting eudaimonia.url); read only, the same JSON anyone may read from the site
      if (req.method === "GET" && path === "/api/sites/board") {
        const at = (process.env.DAEMONS_EUDAIMONIA_URL ?? store.getSetting("eudaimonia.url") ?? "http://roverbyteseer:4741").replace(/\/+$/, "");
        try {
          const r = await fetch(`${at}/api/board`, { signal: AbortSignal.timeout(10000) });
          return send(res, r.ok ? 200 : 502, r.ok ? await r.json() : { error: `EUDAIMONIA answered ${r.status}` });   // DRAFT
        } catch (e) { return send(res, 502, { error: `EUDAIMONIA did not answer: ${(e as Error).message}` }); }   // DRAFT
      }
      if (req.method === "GET" && path === "/api/manual")   // C-233: the manual as words, for a device; C-581: ?book=textbook; C-137: any book on the app's shelves
        return send(res, 200, await fetchManualText(store, fetch, Date.now(), manualBookOf(url.searchParams.get("book"))));
      // C-328: BATTLE -- a request to any device online here (or a player on the exchange), turns, a winner (battleroute.ts)
      if (BATTLE_PATHS.includes(path)) {
        const h = hostOf(ecfg);
        return reply(res, await battleRoute({ save: h.save.read(), boards: () => devices.list(), link: tradeLink(store) }, store,
                                            req.method ?? "", path, deviceId, Object.fromEntries(url.searchParams), req.method === "POST" ? await body(req) : {}));
      }
      if (TRADE_PATHS.includes(path)) {
        const h = hostOf(ecfg);
        return reply(res, await tradeRoute(tradeLink(store), store, h.save.read(), h.edition, req.method ?? "", path, req.method === "POST" ? await body(req) : {},
                                           (p) => talkCard(ecfg, store, p)));   // C-329
      }
      if (req.method === "POST" && path === "/api/sync")             // C-219: what the exchange sent, fetched first; told after
        return reply(res, await runSync(ecfg, store, { deviceId, query: Object.fromEntries(url.searchParams), body: await body(req) }));
      if (req.method === "GET" && path === "/api/sync/heard") return send(res, 200, heardOf(store));   // C-261
      // C-484: a dream's SIGNS & SYMBOLS -- as they stand, and read by the house's mind if it has not yet (POST {id})
      if (req.method === "POST" && path === "/api/dreams/signs") {
        const id = Number((await body(req) as { id?: unknown } | null)?.id), d = dreamById(store, id);
        if (!d) return send(res, 404, { error: "no such dream" });   // DRAFT
        const reading = d.signs?.by !== "thinker" && house.any;
        if (reading) readDreamSignsJob(id);
        return send(res, 200, { id, signs: signsOfDream(store, d), reading: reading || dreamSigning.has(id) });
      }
      // C-484: THE SYMBOLS' INVENTORY, for THE ENGINE ROOM -- every symbol kept, and one made again (POST {sign})
      if (req.method === "GET" && path === "/api/symbols") return send(res, 200, { symbols: inventoryList(store) });
      if (req.method === "POST" && path === "/api/symbols/again") {
        const sign = String((await body(req) as { sign?: unknown } | null)?.sign ?? "");
        const w = house.any ? ledgered({ kind: "signs", title: `a symbol made again (${sign.slice(0, 40)})`, quick: true }) : null;   // DRAFT
        const r = await symbolAgain(store, sign, w ? w.write : null).catch((e) => (e as Error)?.message ?? "it could not be made again");
        w?.end(typeof r === "string" ? "failed" : "done", typeof r === "string" ? { error: r.slice(0, 120) } : {});
        return typeof r === "string" ? send(res, 404, { error: r }) : send(res, 200, { symbol: r, symbols: inventoryList(store) });
      }
      // C-631: NOTES on the hub -- answered as anywhere (routes.ts), then every note KEPT IN THE HOARD whose words changed
      // is written there again as a text file, owned by whoever is asking, and the old copy let go. A hub whose HOARD has
      // no room says so beside the answer; the note itself is kept either way.
      if (req.method === "POST" && path.startsWith("/api/notes")) {
        const r = route(hostOf(ecfg), store, { method: "POST", path, deviceId, query: {}, body: await body(req) });
        if (r.status >= 300) return reply(res, r);
        const who = HOARD.who(bearer, phone?.name, isLoopback(req.socket.remoteAddress));
        let hoard: string | null = null;
        for (const n of notesOf(store).notes.filter((x) => x.inHoard)) {
          if (!who) { hoard = "only a paired phone keeps a note in THE HOARD"; break; }   // DRAFT
          const f = noteFile(n), bytes = Buffer.from(f.text, "utf8"), sha = createHash("sha256").update(bytes).digest("hex");
          let had: { sha: string; name: string } | null = null;
          try { had = n.hoardFile ? HOARD.file(n.hoardFile, who) : null; } catch { had = null; }
          if (had && had.sha === sha && had.name === f.name) continue;
          try {
            const put = await HOARD.take(Readable.from([bytes]), { name: f.name, mime: "text/markdown", size: bytes.length, sha }, who);
            if (n.hoardFile && had) { try { HOARD.remove(n.hoardFile, who); } catch { /* not theirs to remove: left */ } }
            setHoardFile(store, n.id, put.file.id);
          } catch (e) { hoard = e instanceof HoardError ? e.message : "THE HOARD could not keep it just now"; break; }   // DRAFT
        }
        const out = r.body as { notes?: unknown; note?: { id: number } | null };
        const note = out?.note ? notesOf(store).notes.find((x) => x.id === out.note!.id) ?? out.note : out?.note;
        return reply(res, { ...r, body: { ...(r.body as object), notes: notesOf(store).notes, ...(note !== undefined ? { note } : {}), ...(hoard ? { hoard } : {}) } });
      }
      // C-454: a file kept as a study's source -- its bytes as a PRAXIS blob (by their SHA-256), its text read here beside it
      if (req.method === "POST" && path === "/api/research/source/file") {   // the hub only: a phone alone keeps typed sources
        const b = await body(req, 24 * 1024 * 1024);
        const bytes = new Uint8Array(Buffer.from(String(b.data ?? ""), "base64"));
        if (!bytes.length) return send(res, 400, { error: "the file came through empty" });   // DRAFT
        if (bytes.length > 20 * 1024 * 1024) return send(res, 413, { error: "a source file is at most 20 MB" });   // DRAFT
        const hash = sha256hex(bytes);
        blobs.put(hash, bytes);
        const name = String(b.name ?? "").slice(0, 120), mime = String(b.mime ?? "").slice(0, 80);
        const read = await sourceText(bytes, mime, name);
        const r = route(hostOf(ecfg), store, { method: "POST", path: "/api/research/source", deviceId, query: {},
          body: { study: b.study, sort: "file", name, mime, size: bytes.length, blob: hash, text: read.text } });
        return reply(res, r.status === 200 ? { ...r, body: { ...(r.body as object), read: { chars: read.text.length, how: read.how } } } : r);
      }
      // C-803: the daemon's bubbles, with the hub's voices: a speech key only once its words are said ahead (above)
      if (req.method === "GET" && path === "/api/daemon/bubble") {
        const h = hostOf(ecfg), d = carriedDaemon(ecfg, store, deviceId) ?? core.awayNow(h)[0];
        const species = d ? evolvedOf(store, d.personality)?.to ?? d.species : 0;
        const r = core.bubblesNow(h, store, deviceId, new Date(), bubbleVoiced(species));
        void voiceBubbles();
        return send(res, 200, r);
      }
      if (req.method === "GET" && path === "/api/daemon/bubble/voice") {   // ?id= -- its words in its voice, made already
        const id = url.searchParams.get("id") ?? "", p = Number(/^(\d+):/.exec(id)?.[1] ?? NaN);
        const h = hostOf(ecfg), d = core.awayNow(h).find((x) => x.personality >>> 0 === p);
        const told = bubbleWords.get(id) ?? (() => {
          const was = core.bubblesHeard(h, store, deviceId).find((x) => x.id === id);
          return was?.text && d ? { text: was.text, species: evolvedOf(store, d.personality)?.to ?? d.species } : null;
        })();
        const kept = told && bubbleBank ? bubbleBank.get(bubbleKey(told.text, told.species)) : null;
        if (!kept) return send(res, 404, { error: "Its voice for that is not made." });   // DRAFT
        return send(res, 200, { audioBase64: Buffer.from(kept.audio).toString("base64"), audioMime: "audio/mpeg", text: told!.text, final: true });
      }
      // C-111: what a phone hosting on its own answers too -- the same answers, from routes.ts
      if (handles(req.method ?? "", path) && path !== "/api/subtle/ask"   // C-229: answered below, with the module and the voice
          && !(path === "/api/learning/quiz/answer" && house.any)) {   // C-433: and a quiz, marked below by THE TUTOR
        const r = route(hostOf(ecfg), store, { method: req.method ?? "", path, deviceId, query: Object.fromEntries(url.searchParams),
                                               body: req.method === "POST" ? await body(req) : {} });
        const night = (r.body as { dream?: { id: number } } | null)?.dream;   // C-283: woken after a SLEEP -- its dream, told
        const kept = night ? dreamsOf(store).find((x) => x.id === night.id) : undefined;
        if (kept) tellDream(ecfg, kept, deviceId);
        const answering = (r.body as { answering?: number; study?: { id: number } | null } | null);   // C-454: an ask -- its answer, by the house's mind
        if (answering?.answering && answering.study) {
          answerResearch(answering.study.id, answering.answering);
          if (!house.any) return reply(res, { status: r.status, body: { ...(r.body as object), study: studyViewOf(store, answering.study.id) } });
        }
        const writing = (r.body as { writing?: number } | null)?.writing;   // C-298: a chapter closed -- its page, by the background thinker
        const signs = (r.body as { signing?: number } | null)?.signing;     // C-356: and its signs (a dream chapter's after its page)
        if (signs && !writing) readJournalSigns(signs);
        if (writing) {
          writeJournalPage(writing, signs && house.any ? () => readJournalSigns(signs) : undefined);
          if (signs && !house.any) readJournalSigns(signs);                 // the lexicon's reading, at once
          // no thinker: laid out plainly at once (writeChapter's plain path is synchronous) -- answered finished
          const id = (r.body as { id?: number }).id;
          if (!house.any && id) return reply(res, { status: r.status, body: { ...journalOf(store, id), writing, signing: signs } });
        }
        if (signs && !house.any) {                                         // read from the lexicon at once -- answered finished
          const id = (r.body as { id?: number }).id;
          if (id) return reply(res, { status: r.status, body: { ...journalOf(store, id), signing: signs } });
        }
        return reply(res, r);
      }
      if (req.method === "GET" && path === "/api/device/state") {
        hub.seen(via);
        const st = deviceState(ecfg, store, new Date(), deviceId, url.searchParams.get("expression"));   // C-121: ?expression= for bench.py
        // C-82: down the cable only, the relay's address and the board's own key, for when it is away on its own Wi-Fi
        const relay = store.getSetting("relay.url");
        // C-167: and the CASINO down the cable only as much as a board draws -- its line is read into a 4 KB buffer
        const out = via === "usb" ? { ...st, casino: casinoForCable(st.casino) } : st;
        // C-212: and the key even with no relay -- a meeting or a voice note is taken only from a board that proves itself
        if (via === "usb" && validDeviceId(deviceId)) return send(res, 200, { ...out, away: { url: relay ?? "", key: devices.keyFor(deviceId) } });
        return send(res, 200, out);
      }
      // C-138: a device that shows only pictures (the BOX-3, on ESPHome): its face's revision, and each phase's picture
      if (req.method === "GET" && path === "/api/device/face") return send(res, 200, boxFace(ecfg, store, deviceId).info);
      const facePic = path.match(/^\/art\/face\/([a-z]+)-(\d)\.png$/);
      if (req.method === "GET" && facePic) {
        const phase = facePic[1] as Phase, frame = Number(facePic[2]);
        if (!PHASES.includes(phase) || frame >= FRAMES) return send(res, 404, { error: `a face is ${PHASES.join(", ")}, frames 0..${FRAMES - 1}` });
        // Its length, said: ESPHome's online_image (2026.9) never finishes a chunked picture -- seen on the BOX-3, each
        // download waited out its timeout
        const png = facePng(ecfg, boxFace(ecfg, store, deviceId), phase, frame);
        res.writeHead(200, { "content-type": "image/png", "content-length": png.length, "cache-control": "no-cache" });
        return res.end(png);
      }
      // ---- C-32: the link. The device's side: its commands, its results, its routines. ----
      if (req.method === "GET" && path === "/api/device/commands") { hub.seen(via); return send(res, 200, { commands: hub.take(via, deviceId) }); }
      if (req.method === "POST" && path === "/api/device/results") {
        const b = await body(req);
        for (const r of Array.isArray(b.results) ? b.results : [b]) if (r && r.id != null) hub.answer(r);
        return send(res, 200, { ok: true });
      }
      if (req.method === "POST" && path === "/api/device/hello") {      // C-91: a device's build, without routines (the Tab5)
        const b = await body(req);
        if (!validDeviceId(deviceId) || typeof b.firmware !== "string") return send(res, 400, { error: "hello {firmware}, from a device" });
        devices.note(deviceId, { firmware: b.firmware.slice(0, 60) });
        return send(res, 200, { ok: true });
      }
      if (req.method === "POST" && path === "/api/device/routines") {
        const b = await body(req);
        if (!Array.isArray(b.types)) return send(res, 400, { error: "routines need {types: [...]}" });
        hub.routines = b.types.map((t: any) => ({ name: String(t.name), radio: String(t.radio),
                                                   routines: (t.routines ?? []).map(String) }));
        hub.firmware = String(b.firmware ?? "");
        if (validDeviceId(deviceId) && b.firmware)
          devices.note(deviceId, { firmware: String(b.firmware), ...(parseLoraRadio(b.lora) ? { lora: String(b.lora).trim() } : {}) });   // C-175
        return send(res, 200, { ok: true });
      }
      // ---- the site's side (this machine only): what the link is, and the commands it sends ----
      if (req.method === "GET" && path === "/api/device/link") {
        const v = devicesView();                                                                     // C-80
        return send(res, 200, { ...hub.link(), shared: nets.names().networks, lan: { address: lanAddress(), port: cfg.port, open: cfg.host === "0.0.0.0" },
                                battery: JSON.parse(store.getSetting("device.battery") ?? "null"),   // C-63
                                devices: v.devices, away: v.away });
      }
      if (req.method === "GET" && path === "/api/devices") return send(res, 200, devicesView());   // C-80
      // C-190: what this companion gives the one app beyond a phone alone -- the save it mirrors, its AI, its LoRa
      // C-175: the boards with LoRa, each with its chip and band, and a sentence when they are not all on one band
      const loraView = (heard: string | null) => {
        const boards = devices.list().filter((d) => LORA_KINDS.test(d.kind) || parseLoraRadio(d.lora))
          .map((d) => ({ id: d.id, kind: d.kind, here: d.here, radio: parseLoraRadio(d.lora) }));
        return { boards, heard, apart: loraApart(boards, (id) => id.toUpperCase()) };
      };
      if (req.method === "GET" && path === "/api/hub") {
        const mirrored = store.getSetting("save.mirror") === "on" && existsSync(mirrorPath(ecfg, store));
        const modules = (await house.view()).map((m) => ({ name: m.name, llm: m.llm, answering: !m.error && !!m.llm }));
        const since = new Date(Date.now() - 14 * 86400000);
        const heard = store.interactionsSince(since).filter((i) => i.kind === "msg" || (i.kind === "met" && / lora /.test(i.detail ?? ""))).at(-1)?.at ?? null;
        return send(res, 200, { hub: true, server: REPO_COMMIT, onHub: process.platform === "linux",
                                mirror: { on: mirrored, at: mirrored ? statSync(mirrorPath(ecfg, store)).mtime.toISOString() : null },
                                ai: { provider: talkProvider(), modules },
                                lora: loraView(heard),
                                // the hub on the tailnet, home or away: where the app opens THE ENGINE ROOM when home does not answer
                                tailnet: tailnetName() ? `http://${tailnetName()}:${cfg.port}` : null });
      }
      // C-91: which build the companion is, and -- given the phone's build -- whether the app has changed since it
      if (req.method === "GET" && path === "/api/version") {
        const build = url.searchParams.get("build") ?? "";
        return send(res, 200, { server: REPO_COMMIT, appChanged: /^[0-9a-f]{7,40}$/.test(build) ? appChangedSince(build) : null,
                                tailnet: tailnetHome(cfg.port) });   // the way home on the tailnet, for a phone paired at home
      }
      if (req.method === "POST" && path === "/api/devices/carry") {     // C-80: put this daemon in that device (null: none)
        const b = await body(req);
        const p = b.personality === null ? null : Number(b.personality);
        if (!validDeviceId(b.id) || isTv(store, b.id) || (p !== null && !awayNow(ecfg).some((d) => d.personality === p)))
          return send(res, 400, { error: "carry {id, personality}: a device to host it, and a daemon that is away (SEND it in the game, then SYNC)" });
        assign(store, b.id, p);
        return send(res, 200, devicesView());
      }
      if (req.method === "POST" && path === "/api/devices/yours") {     // C-470: your daemon, when no device is named
        const b = await body(req);
        const p = b.personality === null || b.personality === undefined ? null : Number(b.personality);
        if (p !== null && !awayNow(ecfg).some((d) => d.personality === p))
          return send(res, 400, { error: "yours {personality}: a daemon that is away, or null for the one in the device used last" });   // DRAFT
        setYours(store, p);
        return send(res, 200, devicesView());
      }
      if (req.method === "POST" && path === "/api/devices/forget") {
        const b = await body(req);
        if (!validDeviceId(b.id)) return send(res, 400, { error: "forget {id}" });
        devices.forget(b.id); assign(store, b.id, null); return send(res, 200, devicesView());
      }
      if (req.method === "POST" && path === "/api/device/run") {
        const b = await body(req);
        if (typeof b.routine !== "string" || !hub.hasRoutine(b.routine))
          return send(res, 400, { error: "the device has no such routine" });
        return send(res, 200, { id: hub.send({ ...aim(b), type: "run", routine: b.routine }) });
      }
      if (req.method === "POST" && path === "/api/device/wifi") {   // C-33: handed down the cable only
        const b = await body(req);
        if (typeof b.ssid !== "string" || !b.ssid || typeof b.password !== "string")
          return send(res, 400, { error: "Wi-Fi needs a network name and its password" });
        const addr = lanAddress();
        nets.learn(b.ssid, b.password);                           // C-93: and every other device, when next in touch
        return send(res, 200, { id: hub.send({ ...aim(b), type: "wifi", ssid: b.ssid, password: b.password,
                                               server: addr ? `http://${addr}:${cfg.port}` : "" }) });
      }
      // C-66: who answers when you talk -- "auto" (this computer's model, OpenRouter when it is busy), "local" only (the
      // words never leave home), or "openrouter". Only the words heard go to a model, never the recording.
      // C-180: or "module" -- the modules in the house first (ai/house.ts); and, beside it, who reads the INDEX aloud
      const talkView = async () => ({ provider: talkProvider(), first: talkFirstOf(store), health: { ...TALK_HEALTH, tiinyWell: TIINY_WELL, faults: house.faults, sets: { loaded: LANES.loadedNow(), day: LANES.state("day"), night: LANES.state("night") } }, connected: !!ecfg.talk.url, indexVoice: indexVoice(),
                                      modules: await house.view(), moduleAddresses: store.getSetting("ai.moduleAddresses") ?? "",
                                      tiiny: tiinyView((k) => store.getSetting(k)), voices: voiceGeneration((k) => store.getSetting(k)),
                                      endpoints: endpointsView((k) => store.getSetting(k)),   // C-280 (1): never a key, only keySet
                                      schoolAway: store.getSetting("school.away") !== "off",   // CALLOW SCHOOL's teacher may fall back to the world
                                      rings: { dream: "home" },   // C-307; C-670: always (an older app still asks)
                                      chooseMind: store.getSetting("mind.choose") === "1",   // C-480
                                      journalOut: journalOut(store.getSetting(JOURNAL_OUT_KEY)) });   // C-779
      if (req.method === "GET" && path === "/api/talk/settings") return send(res, 200, await talkView());
      // C-569: THE WIRE -- a wired person's line for any host (the playground, a Pi, mGBA), one persona table and one
      // checker (game/wire.ts); the Tiiny's quick thinker first, then the player's endpoints, then the house's boards
      if (req.method === "POST" && path === "/api/wire/line") {
        const a = lineAsk(await body(req));
        if (typeof a === "string") return send(res, 400, { error: a });
        return send(res, 200, await lineFor(a, wireThink, new Date(), denyOf((k) => store.getSetting(k))));
      }
      if (path === "/api/wire/settings" && req.method === "GET") return send(res, 200, { kinds: wireSettings((k) => store.getSetting(k)) });
      if (path === "/api/wire/settings" && (req.method === "PUT" || req.method === "POST"))
        return send(res, 200, { kinds: keepWireSettings((k) => store.getSetting(k), (k, v) => store.setSetting(k, v), await body(req)) });
      if (req.method === "POST" && path === "/api/wire/night") return send(res, 200, await wireNight().catch((e) => ({ ran: false, why: String((e as Error)?.message ?? e).slice(0, 120) })));
      if (req.method === "GET" && path === "/api/wire/queue") return send(res, 200, { queue: wireQueue((k) => store.getSetting(k)) });
      // C-190 (the user, 2026-11-12, by multiple choice): THE HUB card's CHECK EVERY BRAIN NOW -- the minute's health check
      // (C-211's dots: the AI board, n8n, the Tiiny, the endpoints) run at once, and the view with its answer
      if (req.method === "POST" && path === "/api/talk/check") { await Promise.all([checkTalk().catch(() => {}), checkWell().catch(() => {})]); return send(res, 200, await talkView()); }
      // C-303: the voices' generation (ai/voices.ts) -- a phone keeps its voices under it, and forgets them when it moves
      if (req.method === "GET" && path === "/api/voices/generation") return send(res, 200, { generation: voiceGeneration((k) => store.getSetting(k)) });
      // C-252: the daemon's self, exactly as a model is given it (the mind portal's SELF, C-254) -- this machine's own
      // C-307: THE MIND remembers how it thought -- each talk's trace (where heard, thought and said, how long), shared by
      // every phone and the site, and each mind's recent speed for the phone's hedge (ai/mindlog.ts)
      // C-533, C-518 night 7: THE BRAIN's connectome -- every machine's minds, their regions and record, names only (no
      // address, URL, key or model path: brain/connectome.ts); behind the gate /api/mind is (a paired phone or this machine)
      if (req.method === "GET" && path === "/api/brain/connectome") {
        const t = tiinyNow();
        return send(res, 200, { at: new Date().toISOString(), machines: connectome({
          module: modulesIn((k) => store.getSetting(k)).length > 0, cerebellum,   // the house's own module, not house.any (which counts the Tiiny)
          tiiny: t ? { model: t.model, quick: t.quick, asr: t.at.asr || undefined, tts: t.at.tts || undefined } : null,
          endpoints: endpointsNowAll(false).map((n) => ({ name: n.e.name, model: n.model, home: n.home })),
          phones: MESH.thinkers().map((p) => ({ name: p.name })) }) });
      }
      if (req.method === "GET" && path === "/api/mind") {
        const ts = traces((k) => store.getSetting(k));
        return send(res, 200, { traces: ts.slice(0, 20), speeds: speeds(ts), forgets: chats.deleted() });   // forgets: C-795, a phone hears of a deletion
      }
      // C-319: THE MIND AT WORK -- the ledger, the talks phones reported and the hub's talk queue as one list, with the
      // users and minds in it; ?user= keeps one user's, ?since= what began after it
      if (req.method === "GET" && path === "/api/mind/tasks") {
        const all = tasksView(TASKS.all(), traces((k) => store.getSetting(k)), talkJobs.list(),
                              { since: url.searchParams.get("since") ?? undefined });
        const user = url.searchParams.get("user");
        const minds = [...(tiinyIn((k) => store.getSetting(k)) ? [{ name: TALK_HEALTH.tiiny?.why ? `the Tiiny (${TALK_HEALTH.tiiny.why})` : "the Tiiny", ok: !!TALK_HEALTH.tiiny?.ok }] : []),
                       ...(TALK_HEALTH.modules ?? []).map((m) => ({ name: m.name, ok: m.ok })),
                       ...(TALK_HEALTH.endpoints ?? []).map((h) => ({ name: endpointsIn((k) => store.getSetting(k)).find((e) => e.id === h.id)?.name ?? h.id, ok: h.ok })),
                       ...(TALK_HEALTH.n8n ? [{ name: "n8n", ok: TALK_HEALTH.n8n.ok }] : [])];
        const now = new Date(), ps = plans((k) => store.getSetting(k));   // C-319 later: LATER -- each plan's next time
        const later = ps.filter((p) => p.on && !p.gate).map((p) => planTask(p, now, writerNow() ?? undefined));
        return send(res, 200, { tasks: [...(user ? all.filter((t) => t.user === user) : all).slice(0, 150), ...later], users: usersOf(all), minds,
                                kinds: TASK_KINDS,   // C-400: every kind's colour and name, from the one table
                                load: talkJobs.load, at: now.toISOString(),
                                plans: ps.map((p) => ({ id: p.id, kind: p.kind, title: p.title, said: p.said, on: p.on, last: p.last ?? null, next: nextDue(p, now).toISOString(),
                                                          every: p.every, times: p.times ?? 1, cadence: cadenceSaid(p), gate: !!p.gate })) });   // C-455
      }
      // C-455: a MENTIONS letter written now -- {span: "day" | "month" | "season" | "year"}; it comes into its book
      if (req.method === "POST" && path === "/api/mentions") {
        const b = await body(req), sp = String(b.span ?? "day") as Span;
        if (!SPANS.includes(sp)) return send(res, 400, { error: "a span is day, month, season or year" });   // DRAFT
        writeMentions(sp, "asked");
        return send(res, 202, { writing: sp });
      }
      // C-319: a task managed -- {id, act: "stop" | "retry" | "forget"}, or {act: "clear", user?} for the settled
      if (req.method === "POST" && path === "/api/mind/tasks") {
        const b = await body(req), id = String(b.id ?? "");
        if (b.act === "clear") { TASKS.clear(typeof b.user === "string" ? b.user : undefined); return send(res, 200, { ok: true }); }
        // C-319 later: {act: "plan", plan, on?: boolean, now?: true} -- a plan switched on or off, or run at once
        if (b.act === "plan") {
          if (relayed) return send(res, 403, { error: "that is THE ENGINE ROOM's, on the home network and the tailnet only" });   // C-330, DRAFT
          const pid = String(b.plan ?? "");
          if (typeof b.on === "boolean" && !keepPlan((k) => store.getSetting(k), (k, v) => store.setSetting(k, v), pid, { on: b.on })) return send(res, 404, { error: "no such plan" });
          // C-455: {every, times} -- the plan's cadence; {every: null} returns it to its own
          if (b.every !== undefined) {
            const c = b.every === null ? null : cadenceOk({ every: b.every, times: b.times });
            if (b.every !== null && !c) return send(res, 400, { error: "a cadence is day, week, month, quarter or year, and a number of times that fits in it" });   // DRAFT
            if (!keepPlan((k) => store.getSetting(k), (k, v) => store.setSetting(k, v), pid, { cadence: c })) return send(res, 404, { error: "no such plan" });
          }
          if (b.now === true && plans((k) => store.getSetting(k)).find((x) => x.id === pid)?.gate) return send(res, 400, { error: "that one is never run; it only picks the days" });   // C-455, DRAFT
          if (b.now === true && !runPlan(pid)) return send(res, 404, { error: "no such plan" });
          return send(res, 200, { plans: plans((k) => store.getSetting(k)) });
        }
        const t = TASKS.find(id);
        if (!t) return send(res, 404, { error: "only the hub's own tasks can be managed" });   // DRAFT
        if (b.act === "stop") {
          if (!t.can?.stop) return send(res, 400, { error: "that one cannot be stopped" });
          RUNNING.get(id)?.abort(); RUNNING.delete(id);        // C-319 next: the request itself is ended
          TASKS.update(id, { state: "stopped" });
          const d = digests((k) => store.getSetting(k)).find((x) => x.task === id);
          if (d && d.state === "thinking") keepDigest((k) => store.getSetting(k), (k, v) => store.setSetting(k, v), { ...d, state: "failed", error: "stopped" });
          return send(res, 200, { task: TASKS.find(id) });
        }
        if (b.act === "retry") {
          const d = digests((k) => store.getSetting(k)).find((x) => x.task === id);
          if (!t.can?.retry || !d) return send(res, 400, { error: "that one cannot be tried again" });
          return send(res, 200, tellSpan(d.from, d.to, t.user, t.device, d.id));
        }
        if (b.act === "forget") return TASKS.forget(id) ? send(res, 200, { ok: true }) : send(res, 400, { error: "stop it first" });
        return send(res, 400, { error: "act is stop, retry, forget or clear" });
      }
      // C-318: WHAT'S NEW's spans told by the hub's mind; POST {from, to, user, device} asks for one, in the background
      if (req.method === "GET" && path === "/api/whatsnew/digests") return send(res, 200, { digests: digests((k) => store.getSetting(k)), latest: NOTES.latest });
      if (req.method === "POST" && path === "/api/whatsnew/digest") {
        const b = await body(req), from = Number(b.from), to = Number(b.to);
        if (b.forget) { forgetDigest((k) => store.getSetting(k), (k, v) => store.setSetting(k, v), String(b.forget)); return send(res, 200, { ok: true }); }
        if (!Number.isInteger(from) || !Number.isInteger(to)) return send(res, 400, { error: "a span is {from, to}: two build numbers" });
        return send(res, 202, tellSpan(from, to, String(b.user ?? "").slice(0, 40) || "the house", String(b.device ?? "").slice(0, 40) || "a phone"));
      }
      if (req.method === "POST" && path === "/api/mind/trace") {
        const t = traceOf(await body(req), String(url.searchParams.get("from") ?? "phone"));
        if (!t) return send(res, 400, { error: "a trace is {kind, ring, heard, thought, said, ms}" });
        keepTrace((k) => store.getSetting(k), (k, v) => store.setSetting(k, v), t);
        return send(res, 200, { ok: true });
      }
      // C-254: the mind portal (GET /api/mind/portal; /api/mind is C-307's traces) -- NOW (each feeling, the room's weather, the event behind the strongest), the companion's
      // last dream beside the one the save carries, the voice it speaks in, and the words a model is given about it
      if (req.method === "GET" && path === "/api/mind/portal") {
        const now = new Date(), d = deviceState(ecfg, store, now, deviceId).daemon as Record<string, any> | null;
        if (!d) return send(res, 200, { daemon: null });
        const last = [...dreamsOf(store)].sort((a, b) => Date.parse(b.to) - Date.parse(a.to))[0] ?? null;
        let game = null;
        try { const file = hostOf(ecfg).save.read(); game = file ? gameDream(file) : null; } catch { /* no dream read */ }
        return send(res, 200, {
          daemon: { nickname: d.nickname, slot: d.slot, species: d.species, expression: core.daemonExpression(store, now, undefined, d.species)?.name ?? null },
          now: mindNow(core.daemonState(store, now, null, d.species)),
          held: workingMind(ecfg, store, deviceId, now)?.held() ?? [],                                            // C-469: what it has in mind
          dream: last ? { title: titleOf(last), text: last.text, at: last.to, quality: last.quality } : null, game,
          remembered: (() => { const c = carriedDaemon(ecfg, store, deviceId); return c ? memoryOf(ecfg, store, c.personality) : NO_MEMORY; })(),   // C-253, C-254 KEPT: its own
          voice: voiceFor(ecfg, store, deviceId, now), self: selfText(ecfg, store, deviceId, "full"),
          spirits: spiritsPortal(carriedDaemon(ecfg, store, deviceId)?.spirits ?? null, spiritTotalsNow(store, now)) });
      }
      // C-254: FORGET -- a kept moment ({kept: its line}), or yesterday or the month ({what}); what the daemon is told forgets it too
      if (req.method === "POST" && path === "/api/mind/forget") {
        const b = await body(req), c = carriedDaemon(ecfg, store, deviceId);   // the daemon this device carries: its own memory
        if (!(typeof b.kept === "string" || b.what === "yesterday" || b.what === "month")) return send(res, 400, { error: "forget {kept} or {what: yesterday | month}" });
        if (!c) return send(res, 200, NO_MEMORY);
        adoptOnce(ecfg, store);
        forgetRemembered((k) => store.getSetting(k), (k, v) => store.setSetting(k, v), c.personality,
                         typeof b.kept === "string" ? { kept: b.kept } : { what: b.what });
        const { yesterday, month, kept } = memoryOf(ecfg, store, c.personality);
        return send(res, 200, { yesterday, month, kept });
      }
      // TEXTING's settings, for THE ENGINE ROOM: the door's address, and who is the trainer or blocked (each kept only as
      // a hash: a handle given here is never read back). At home and on the tailnet only.
      if (path === "/api/text/settings") {
        if (req.headers[RELAY_HEADER] !== undefined || outside) return send(res, 403, { error: "texting is set at home" });   // DRAFT
        if (req.method === "POST") {
          const b = await body(req);
          if (b.renew === true) textKey(true);
          if (typeof b.trainer === "string" && b.trainer.trim()) texts.trust(b.trainer, b.remove !== true);
          if (typeof b.block === "string" && b.block.trim()) texts.block(b.block, b.remove !== true);
        }
        const n = (k: string) => { try { return (JSON.parse(store.getSetting(k) ?? "[]") as unknown[]).length; } catch { return 0; } };
        return send(res, 200, { path: `/text/${textKey()}`, trainers: n("text.senders"), blocked: n("text.blocked") });
      }
      // C-744 (daemons-hermes docs/HERMES.md): the HERMES book -- who may text the Hermes agent and at what level. The agent's plugin and
      // THE ENGINE ROOM read and write it; at home and on the tailnet only, never through the relay. Handles arrive raw,
      // are kept only as hashes, and are never sent back (people and requests carry `shown`).
      if (path.startsWith("/api/hermes/")) {
        if (req.headers[RELAY_HEADER] !== undefined || outside) return send(res, 403, { error: "the Hermes book is kept at home" });   // DRAFT
        const m = req.method ?? "", str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
        const bad = (e: string) => send(res, 400, { error: e });
        const tried = (fn: () => unknown, status = 400) => { try { return send(res, 200, fn() ?? { ok: true }); } catch (e) { return send(res, status, { error: (e as Error).message }); } };
        if (m === "GET" && path === "/api/hermes/who") {
          const handle = str(url.searchParams.get("handle")), chat = str(url.searchParams.get("chat"));
          if (!handle || !chat) return bad("who needs a handle and a chat");
          const members = (url.searchParams.get("members") ?? "").split(",").map((x) => x.trim()).filter(Boolean);
          // C-745: the sender's hash rides along, so the plugin can match a handle it saw to the person the owner added
          return send(res, 200, { ...hermes.who(handle, chat, members.length ? members : undefined), hash: texts.hash(handle) });
        }
        if (m === "GET" && path === "/api/hermes/state") {
          return send(res, 200, { version: hermes.version(), types: hermes.types(), commands: hermes.commands(),
            people: hermes.people().map(({ handles: _h, ...p }) => p), requests: hermes.requests() });
        }
        if (m === "POST" && path === "/api/hermes/request") {
          const b = await body(req), handle = str(b.handle), text = typeof b.text === "string" ? b.text : null;
          if (!handle || text === null) return bad("a request needs a handle and a text");
          return send(res, 200, hermes.hold(handle, text));
        }
        if (m === "GET" && path === "/api/hermes/notify") return send(res, 200, { people: hermes.notifyList() });
        if (m === "POST" && path === "/api/hermes/notify") {
          const b = await body(req), handle = str(b.handle);
          if (!handle || typeof b.on !== "boolean") return bad("notify needs a handle and on (true or false)");
          return hermes.setNotify({ raw: handle }, b.on) ? send(res, 200, { ok: true }) : send(res, 404, { error: "no person holds that handle" });   // DRAFT
        }
        if (m === "POST" && path === "/api/hermes/people") {
          const b = await body(req), name = str(b.name), type = str(b.type), hash = str(b.hash);
          if (!name || !type || !hash) return bad("a person needs a name, a type and a hash");
          return tried(() => hermes.addPerson(name, type, { hash }));
        }
        const pm = path.match(/^\/api\/hermes\/people\/([A-Za-z0-9_-]{1,64})$/);
        if (pm && m === "POST") {
          const b = await body(req), type = str(b.type), join = str(b.join), drop = str(b.drop);
          if (drop) return tried(() => hermes.dropHandle(pm[1], drop));   // C-792
          if (join) return tried(() => { hermes.joinPerson(pm[1], join, str(b.name) ?? undefined); });
          return type ? tried(() => hermes.setType(pm[1], type)) : bad("a type is needed");
        }
        if (pm && m === "DELETE") return tried(() => hermes.removePerson(pm[1]));
        if (m === "POST" && path === "/api/hermes/decline") {
          const hash = str((await body(req)).hash);
          return hash ? tried(() => hermes.decline(hash)) : bad("a hash is needed");
        }
        if (m === "POST" && path === "/api/hermes/types") {
          const b = await body(req), name = str(b.name), id = str(b.id);
          if (!id || !name) return bad("a type needs an id and a name");
          const t: HType = { id, name, tools: b.tools, memory: b.memory, notifyNewDaemon: b.notifyNewDaemon === true, canSwitchDaemon: b.canSwitchDaemon === true,
                             dailyLimit: typeof b.dailyLimit === "number" && b.dailyLimit >= 0 ? b.dailyLimit : null, web: b.web === true,
                             unknownReply: b.unknownReply === "line" ? "line" : "silent" };
          return tried(() => hermes.saveType(t), id === "owner" ? 409 : 400);
        }
        const tm = path.match(/^\/api\/hermes\/types\/([A-Za-z0-9_-]{1,64})$/);
        if (tm && m === "DELETE") return tried(() => hermes.deleteType(tm[1]), 409);
        if (m === "POST" && path === "/api/hermes/form") {
          const b = await body(req), chat = str(b.chat);
          if (!chat || !("species" in b) || (b.species !== null && typeof b.species !== "number")) return bad("a form needs a chat and a species (or null)");
          if (b.species !== null && b.species !== ROVERBYTE && !awayNow(ecfg).some((d) => d.species === b.species))
            return send(res, 409, { error: "that daemon is not sent to the companion" });   // DRAFT
          hermes.setForm(chat, b.species);
          return send(res, 200, { form: hermes.form(chat) });
        }
        // C-749: what Hermes's plugin can channel, and each one's card, sprite and own song. Only RoverByte and a daemon
        // sent to the companion; /api/hermes/speak is answered below, where the voice (readAloud) is in reach
        const channels = () => [ROVERBYTE, ...new Set(awayNow(ecfg).map((d) => d.species).filter((n) => n !== ROVERBYTE))];
        const channel = (): number | null => {
          const v = url.searchParams.get("species"), n = Number(v);
          return v !== null && /^\d{1,4}$/.test(v) && channels().includes(n) ? n : null;
        };
        const notHere = () => send(res, 404, { error: "that daemon is not sent to the companion" });   // DRAFT
        if (m === "GET" && path === "/api/hermes/daemons")
          return send(res, 200, { daemons: channels().map((species) => ({ species, name: String(SPECIES[String(species)]?.name ?? species) })) });
        if (m === "GET" && path === "/api/hermes/card") {
          const species = channel();
          if (species === null) return notHere();
          const row = SPECIES[String(species)];
          return send(res, 200, { species, name: row.name, types: row.types ?? [], category: row.category ?? "", entry: row.entry?.CONTENT ?? "", said: row.said || null });
        }
        if (m === "GET" && path === "/api/hermes/art") {
          const species = channel(), png = species === null ? null : speciesPng(String(species));
          if (species === null) return notHere();
          if (!png) return send(res, 404, { error: "no art for that daemon" });   // DRAFT
          res.writeHead(200, { "content-type": "image/png", "cache-control": "max-age=3600" });
          return res.end(scalePng(png, 4));
        }
        if (m === "GET" && path === "/api/hermes/song") {
          const species = channel();
          if (species === null) return notHere();
          const parts = songOf(species);
          if (!parts.length) return send(res, 404, { error: "that daemon has no song" });   // DRAFT
          const { share, shiny } = core.indexSongsWith(hostOf(ecfg), store, deviceId, new Date());
          const carried = core.songNow(hostOf(ecfg), store, deviceId, new Date());   // T-831: the carried one as it feels, any other by its nature
          const how = carried?.species === species ? core.songHowNow(hostOf(ecfg), store, deviceId, new Date()) : core.songHow(store, species);
          const own = share[species] ?? 1, wav = renderSong(species, own, !!shiny[species], instrumentFor(ecfg.edition), how);
          const m4a = await encodeM4a(wav, (a, i, o, w) => MESH.ffmpeg(a, i, o, w));
          return send(res, 200, { mime: m4a ? "audio/mp4" : "audio/wav", audioBase64: Buffer.from(m4a ?? wav).toString("base64"), share: own, stage: parts.length });
        }
        if (!(m === "POST" && path === "/api/hermes/speak")) return send(res, 404, { error: "not found" });
      }
      if (req.method === "GET" && path === "/api/self") {
        const length = (["short", "day", "full"] as const).find((l) => l === url.searchParams.get("length")) ?? "day";
        const words = robot ? learnedFor(ecfg, store, deviceId) : null;                                // C-572
        if (robot) return send(res, 200, { length, text: selfText(ecfg, store, deviceId, length) + (words ? `\n${speechLine(words.l)}` : "") });   // C-571: who it is, not the settings behind it
        return send(res, 200, { length, text: selfText(ecfg, store, deviceId, length), trainer: store.getSetting("self.trainer") ?? "",
                                box: store.getSetting("self.box") ?? "", instructions: store.getSetting("self.instructions") ?? "" });
      }
      // C-572: the words the daemon carried has learned. GET: them all, and `say`, what the house says ahead for a body to
      // keep, each `ready` or not yet. GET /api/self/said?line=: one of those, as sound, in its own voice. POST {word, how:
      // "shown" | "tried", keep?}: a word taught, or one it tried -- keep false, it did not land and is let go
      if (path === "/api/self/words" || (req.method === "GET" && path === "/api/self/said")) {
        const w = learnedFor(ecfg, store, deviceId);
        if (!w) return send(res, 404, { error: "no daemon is carried there" });   // DRAFT
        const at = (line: string) => VoiceBank.key(line, wordsVoice(store, w.l.species), voiceGeneration((k) => store.getSetting(k)));
        if (path === "/api/self/said") {
          const line = url.searchParams.get("line") ?? "", v = toSay(w.l).includes(line) ? voiceBank?.get(at(line)) : null;
          if (!v) return send(res, 404, { error: "that is not said yet" });   // DRAFT
          res.writeHead(200, { "content-type": "audio/wav", "content-length": v.audio.length, "cache-control": "no-store" });
          return res.end(v.audio);
        }
        if (req.method === "POST") {
          const b = await body(req), word = wordOf(b.word), how = (["shown", "tried"] as const).find((x) => x === b.how);
          if (!word || !how) return send(res, 400, { error: "a word, and how: shown or tried" });   // DRAFT
          w.l = learn(w.l, word, how, b.keep !== false);
          w.keep(w.l);
        } else if (req.method !== "GET") return send(res, 405, { error: "GET or POST" });
        return send(res, 200, { stage: stageOf(w.l), words: knownWords(w.l), line: speechLine(w.l), say: toSay(w.l).map((line) => ({ line, ready: !!voiceBank?.has(at(line)) })) });
      }
      // C-251: the carried daemon's voice recipe -- as said to the voice model, and the trainer's own words for it if any
      // C-334: sleep sounds made for the carried daemon. GET: tonight's recipe, its piece if made, and the pieces kept for it.
      // POST /api/sleep/make {again?, method?: "twilight"}: its piece for tonight's context (kept, or asked for now: about three minutes, on
      // roverbyteseer). /api/sleep/tracks: every piece (the watch's list). /api/sleep/track/<id>/<file>: a file.
      // C-506: REVERIE's drifts -- the library (THE LONG FALL first) and the one chosen; a drift's file to play
      if (req.method === "GET" && path === "/api/drifts") return send(res, 200, { drifts: driftList(), chosen: chosenDrift(store) });
      if (req.method === "GET" && path.startsWith("/api/drifts/")) {
        const f = driftFile(decodeURIComponent(path.slice("/api/drifts/".length)));
        return f ? send(res, 200, f) : send(res, 404, { error: "no such drift" });   // DRAFT
      }
      // C-507: a drift made on THE DOWNDRIFT STUDIO, checked and held in bounds (psyche/reverie.ts driftFrom), kept with
      // the drifts made here and chosen
      if (req.method === "POST" && path === "/api/drifts/save") {
        const b = await body(req).catch(() => ({})) as { drift?: Record<string, unknown> };
        const a = b.drift ?? null, kind = String(a?.kind ?? "");
        if (!["sleep", "meditation", "nature", "tinctures"].includes(kind)) return send(res, 400, { error: "a drift needs its kind" });   // DRAFT
        const d = driftFrom(a, { kind: kind as ReverieKind, side: a?.side === "daemon" ? "daemon" : "you", id: `made-${Date.now().toString(36)}`, extras: true,
                                 generation: { source: "studio", from: "DOWNDRIFT", by: phone?.name ?? (deviceId || "the studio") } });
        const id = d ? keepMadeDrift(d) : null;
        if (!d || !id) return send(res, 400, { error: "that is not a drift: it needs at least two points" });   // DRAFT
        chooseDrift(store, id);
        return send(res, 200, { id, name: d.meta.name, drift: d });
      }
      if (req.method === "POST" && path === "/api/drifts/choose") {
        const b = await body(req).catch(() => ({})) as { id?: string };
        return chooseDrift(store, String(b.id ?? "")) ? send(res, 200, { chosen: b.id }) : send(res, 404, { error: "no such drift" });   // DRAFT
      }
      if (req.method === "GET" && (path === "/api/sleep" || path === "/api/sleep/tracks")) {
        const c = sleepContextFor(ecfg, store, deviceId), all = path === "/api/sleep/tracks";
        const r = c ? sleepRecipe(c) : null, kept = sleepTracks().list(all ? null : c?.species ?? -1);
        return send(res, 200, { maker: !!sleepDoor((k) => store.getSetting(k)),
                                tonight: r && c ? { key: r.key, said: sleepSaid(r, c.nickname || "your daemon"), bpm: r.bpm, keyscale: r.keyscale } : null,
                                current: (() => { const t = r && kept.find((x) => x.key === r.key && x.state !== "failed"); return t ? trackOut(t) : null; })(),
                                tracks: kept.map(trackOut) });
      }
      if (req.method === "POST" && path === "/api/sleep/make") {
        const b = await body(req).catch(() => ({})) as { again?: boolean; method?: string };
        const c = sleepContextFor(ecfg, store, deviceId);
        if (!c) return send(res, 400, { error: "No daemon is carried." });   // DRAFT
        const first = sleepRecipe(c), have = sleepTracks().list(c.species).find((t) => t.key === first.key && t.state !== "failed");
        if (have && !(b.again && have.state === "ready")) return send(res, 200, { track: trackOut(have) });
        // a talker in the house picks one image from the INDEX entry to colour it (a few music words; never shown)
        // -- the Tiiny's quick thinker first (it answers in a few seconds), then the player's endpoints, then the house's
        // module, as DAEMONS IN DIALOGUE asks; none in 25 s, and the piece is made without it
        // C-386: from its MUSE -- everything it is tonight, not its entry alone -- so a piece made again feels new
        const carried = carriedDaemon(ecfgOf(cfg, store), store, deviceId);
        const got = carried ? personaNow(carried.personality >>> 0) : null;
        const { ask: asking, ...how }: MuseAsk = got ? museFrom(got.persona.text, "", new Date(), (muse) => sleepAsk(c, muse)) : { ask: sleepAsk(c, null) };
        const image = c.entry || got ? cleanImage(await mindSays(SLEEP_SYSTEM, asking, 40, undefined, how)) : null;
        const r = sleepRecipe(c, image);
        try {
          const t = sleepTracks().ask(r, { species: c.species ?? 0, nickname: c.nickname ?? "", said: sleepSaid(r, c.nickname || "your daemon"),
                                           by: phone?.name ?? (deviceId || "the site"), device: deviceId || undefined,   // C-358
                                           types: Array.isArray(c.types) ? c.types : typeof c.types === "string" ? c.types.split("/") : undefined,
                                           category: typeof c.category === "string" ? c.category : undefined }, !!b.again,
                                         b.method === "twilight" ? "twilight" : "sunlight");   // C-843: sunlight unless asked
          return send(res, 202, { track: trackOut(t) });
        }
        catch (e) { return send(res, 503, { error: (e as Error).message }); }
      }
      // C-554 (the user, 2026-11-24): REVERIE's MAKE -- yours or a daemon's, a kind, the daemon that makes it, and what you
      // describe of its sound and its style. The house's mind writes the drift from the sound, named in that daemon's voice
      // (psyche/reverie.ts checks it and holds it in bounds; with no mind, the kind's own drift from the library); its
      // music is made from the style over that daemon's sleep recipe, on the music maker, and painted a cover when ready
      // (as sleep sounds are). The drift becomes the one chosen. DRAFT.
      if (req.method === "POST" && path === "/api/reverie/make") {
        const b = await body(req).catch(() => ({})) as { side?: string; kind?: string; slot?: number; sound?: string; style?: string; twilight?: number };
        // C-562: a TWILIGHT drift asked for -- the beat it begins at, where the listener's mind is
        const twilight = typeof b.twilight === "number" && Number.isFinite(b.twilight) ? Math.min(START.quick, Math.max(START.slow, b.twilight)) : null;
        const kind = (["sleep", "meditation", "nature", "tinctures"].includes(String(b.kind)) ? b.kind : "sleep") as ReverieKind;
        const side: ReverieSide = b.side === "daemon" ? "daemon" : "you";
        const carried = sleepContextFor(ecfg, store, deviceId);
        if (!carried) return send(res, 400, { error: "No daemon is carried." });   // DRAFT
        let c: SleepContext = carried;
        if (Number.isInteger(b.slot)) {   // another of the party makes it: its own kind, name and entry; tonight's feelings and care stay
          try {
            const p = readSave(new Uint8Array(readFileSync(savePathOf(cfg, store) ?? ""))).party.find((d) => d.slot === b.slot);
            const sp = p ? SPECIES[String(p.species)] : null;
            if (p && sp) c = { ...carried, species: p.species, nickname: p.nickname || String(sp.name ?? ""), types: sp.types as string[],
                               category: (sp.category as string | undefined) ?? null, entry: (sp.entry as string | undefined) ?? null };
          } catch { /* the carried one makes it */ }
        }
        const sound = typeof b.sound === "string" ? b.sound.slice(0, 300) : null, style = typeof b.style === "string" ? b.style.slice(0, 120) : null;
        const said = await mindSays(REVERIE_SYSTEM, reverieAsk({ kind, side, sound, nickname: c.nickname, entry: c.entry, twilight }), 900, 45_000);
        const made = driftFromMind(said, { kind, side, id: `made-${Date.now().toString(36)}`, by: c.nickname, sound, style });
        const keptId = made ? keepMadeDrift(made) : null;
        // why the kind's own drift was chosen instead, when it was (DRAFT)
        const why = keptId ? null : said ? "the mind's answer was not a drift" : "no mind answered in time";
        const all = driftList();
        const chosen = keptId ?? (twilight ? TWILIGHT : null) ?? all.find((d) => d.kind === kind && (d.side ?? "you") === side && !d.made)?.id
                              ?? all.find((d) => d.kind === kind && !d.made)?.id ?? LONG_FALL;
        chooseDrift(store, chosen);
        const r = reverieRecipe(c, { kind, side, style });
        try {
          const t = sleepTracks().ask(r, { species: c.species ?? 0, nickname: c.nickname ?? "", said: made?.meta.description || sleepSaid(r, c.nickname || "your daemon"),
                                           by: phone?.name ?? (deviceId || "the site"), device: deviceId || undefined,
                                           types: Array.isArray(c.types) ? c.types : typeof c.types === "string" ? c.types.split("/") : undefined,
                                           category: typeof c.category === "string" ? c.category : undefined }, true);
          return send(res, 202, { chosen, wrote: !!keptId, name: made?.meta.name ?? null, why, track: trackOut(t) });
        } catch (e) {   // no music maker: the drift is still written and chosen, and the answer says why there is no music
          return send(res, 200, { chosen, wrote: !!keptId, name: made?.meta.name ?? null, why, track: null, music: (e as Error).message });
        }
      }
      // C-331 (1): a book's own recording, one chapter, as a board plays a voice (raw 16 kHz PCM) -- the Ultra keeps it on
      // its card. ?book=<shelf id>&title=<the chapter's title>. 404 when that chapter has no recording (the board reads it
      // in the INDEX voice instead).
      // C-335: a board's newest firmware -- kept here once (from this machine or a paired phone: the raw .bin), asked for by
      // the board, copied to its card, and installed from there when the site or app says UPDATE
      if (req.method === "GET" && path === "/api/firmware") {
        const img = firmwareImages.latest(String(url.searchParams.get("board") ?? ""));
        return img ? send(res, 200, img) : send(res, 404, { error: "no firmware kept for that board" });
      }
      if (req.method === "GET" && path === "/api/firmware/image") {
        const f = firmwareImages.file(String(url.searchParams.get("board") ?? ""));
        if (!f) return send(res, 404, { error: "no firmware kept for that board" });
        res.writeHead(200, { "content-type": "application/octet-stream", "content-length": statSync(f).size });
        return createReadStream(f).pipe(res);
      }
      if (req.method === "POST" && path === "/api/firmware") {
        if (board) return send(res, 403, { error: "a board does not hand the hub its firmware" });   // DRAFT
        const bin = await rawBody(req, 7 * 1024 * 1024);
        if (!bin) return send(res, 413, { error: "that is larger than the board's app partition" });   // DRAFT
        const r = firmwareImages.keep(String(url.searchParams.get("board") ?? ""), String(url.searchParams.get("build") ?? ""), bin);
        return send(res, "error" in r ? 400 : 200, r);
      }
      // C-335: to the one board named, never whichever checks in first (the app sends {device})
      if (req.method === "POST" && path === "/api/device/update") {
        if (board) return send(res, 403, { error: "a board does not update another" });   // DRAFT
        const b = await body(req);
        const to = String(b.device ?? "");
        if (!validDeviceId(to)) return send(res, 400, { error: "which device? send {device}" });   // DRAFT
        return send(res, 200, { id: hub.send({ type: "update", to }) });
      }
      // C-332: the game's music, as the books' recordings: the tracks published, and one as a board plays a voice
      if (req.method === "GET" && path === "/api/music") return send(res, 200, { tracks: await gameMusic.tracks() });
      if (req.method === "GET" && path === "/api/music/track") {
        const f = await gameMusic.pcm(String(url.searchParams.get("id") ?? ""));
        if (!f) return send(res, 404, { error: "that track is not published" });
        res.writeHead(200, { "content-type": "application/octet-stream", "content-length": statSync(f).size, "cache-control": "max-age=86400" });
        return createReadStream(f).pipe(res);
      }
      if (req.method === "GET" && path === "/api/book/recording") {
        const f = await bookRecordings.chapter(String(url.searchParams.get("book") ?? ""), String(url.searchParams.get("title") ?? ""));
        if (!f) return send(res, 404, { error: "no recording of that chapter" });
        res.writeHead(200, { "content-type": "application/octet-stream", "content-length": statSync(f).size, "cache-control": "max-age=86400" });
        return createReadStream(f).pipe(res);
      }
      // C-358: CREATIONS -- every made thing this hub keeps (?kind=sleep|painting), for MINE, HOUSEHOLD and COMMUNITY
      // C-361: THE ENGINE ROOM lets creations go -- {uids}: each one's files from the hub (a sleep piece's exports and cover
      // too, a painting's picture), and what this home shared of it from THE COMMONS. A piece still being made stays.
      if (req.method === "POST" && path === "/api/creations/forget") {
        const b = await body(req), uids: string[] = Array.isArray(b.uids) ? b.uids.map(String).slice(0, 200) : [];
        const all = creationsNow(), link = commonsOf(store), gone: string[] = [], kept: string[] = [];
        for (const uid of uids) {
          const c = all.find((x) => x.uid === uid);
          let ok = false;
          if (c?.kind === "sleep") ok = sleepTracks().forget(c.id);
          if (c?.kind === "song") ok = songs().forget(c.id);   // C-362
          if (c?.kind === "painting" && c.state !== "making") {
            store.setSetting("easel.paintings", JSON.stringify(paintings().filter((p) => p.id !== c.id)));
            if (existsSync(paintingFile(c.id))) unlinkSync(paintingFile(c.id)); dropSmall(paintingFile(c.id));
            ok = true;
          }
          (ok ? gone : kept).push(uid);
          if (ok && link) await fetch(`${link.url}/commons/creations/unshare`, { method: "POST", signal: AbortSignal.timeout(8000),
            headers: { "x-daemons-home": link.key, "content-type": "application/json" }, body: JSON.stringify({ uid }) }).catch(() => {});
        }
        return send(res, 200, { gone, kept });
      }
      // C-404: a failed creation asked again -- the same request, mode and style, by the daemon that made it (found among
      // those away by its species and nickname); the failed one forgotten once the new one is asked for. A song or a painting.
      if (req.method === "POST" && path === "/api/creations/again") {
        const b = await body(req), c = creationsNow().find((x) => x.uid === String(b.uid ?? ""));
        if (!c || c.state !== "failed") return send(res, 404, { error: "no such failed creation" });   // DRAFT
        if (c.kind !== "song" && c.kind !== "painting") return send(res, 400, { error: "only a song or a painting is asked again" });   // DRAFT
        const ecfg: Config = ecfgOf(cfg, store), away = awayNow(ecfg);
        const d = away.find((x) => x.species === c.daemon.species && (x.nickname || x.name) === c.daemon.nickname)
               ?? away.find((x) => x.species === c.daemon.species);
        if (!d) return send(res, 409, { error: `${c.daemon.nickname || "That daemon"} is not away from the game now` });   // DRAFT
        const m = c.meta, request = String(m.request ?? "");
        const r = c.kind === "painting" ? paint(d.personality, request, phone?.name ?? c.by ?? undefined)
          : sing(d.personality, (m.mode === "lyrics" || m.mode === "own" ? m.mode : "prompt") as SingMode,
                 m.mode === "lyrics" ? String(m.lyrics ?? request) : request, String(m.style ?? ""),
                 (namedRecipe(ecfg, store, deviceId, "daemon") ?? "a small bright voice").replace(/\s+/g, " ").slice(0, 160),
                 phone?.name ?? c.by ?? undefined);
        if ("error" in r) return send(res, 409, r);
        if (c.kind === "song") songs().forget(c.id);
        else { store.setSetting("easel.paintings", JSON.stringify(paintings().filter((p) => p.id !== c.id))); if (existsSync(paintingFile(c.id))) unlinkSync(paintingFile(c.id)); dropSmall(paintingFile(c.id)); }
        return send(res, 200, { asked: c.kind === "song" ? songCreation(r as Song, homeName()) : paintingCreation(r as PaintingRow, homeName()) });
      }
      if (req.method === "GET" && path === "/api/creations") {
        const kind = url.searchParams.get("kind");
        return send(res, 200, { home: homeName(), creations: creationsNow().filter((c) => !kind || c.kind === kind) });
      }
      // C-358: COMMUNITY -- what homes shared on THE COMMONS, through this hub's link to it (a home linked and approved is
      // the "account" for now). GET ?kind=: theirs, each file fetched through here. POST share {uid}: one of this home's
      // creations, its files with it; POST unshare {uid}. GET /api/community/file/<n>/<name>: a shared file.
      // C-362: THE DAEMON SINGS -- POST /api/sing {mode: prompt|lyrics|own, request?, style?, personality?}: the carried
      // daemon (or the one named) writes and sings it; the row at once, the song when sung (about two minutes). GET
      // /api/songs: every song, newest first. GET /api/song/<id>/(phone.m4a|cover.png|export.mp3): its files.
      if (req.method === "POST" && path === "/api/sing") {
        const b = await body(req);
        const mode: SingMode = b.mode === "lyrics" || b.mode === "own" ? b.mode : "prompt";
        const request = typeof b.request === "string" ? (mode === "lyrics" ? b.request.slice(0, 3000) : b.request.replace(/\s+/g, " ").trim().slice(0, 300)) : "";
        const styleGuide = typeof b.style === "string" ? b.style.replace(/\s+/g, " ").trim().slice(0, 200) : "";
        if (mode !== "own" && !request.trim()) return send(res, 400, { error: mode === "lyrics" ? "Your lyrics, to sing." : "What to sing about." });   // DRAFT
        const ecfg: Config = ecfgOf(cfg, store);
        const who = b.personality !== undefined ? Number(b.personality) : carriedDaemon(ecfg, store, deviceId)?.personality;
        if (who === undefined || !Number.isFinite(who)) return send(res, 400, { error: "Host a daemon for it to sing." });   // DRAFT
        const voice = (namedRecipe(ecfg, store, deviceId, "daemon") ?? "a small bright voice").replace(/\s+/g, " ").slice(0, 160);
        // C-843: sprouted by sunlight or grown through twilight; none chosen, the hour's own (sung into being is /api/sing/own)
        const method = methodOf(b.method, new Date(), nightWindow());
        if (method === "sung") return send(res, 400, { error: "A song sung into being is asked of its own song: /api/sing/own." });   // DRAFT
        const r = sing(who, mode, request, styleGuide, voice, phone?.name ?? (deviceId || undefined), method);
        return "error" in r ? send(res, 409, r) : send(res, 200, { song: r });
      }
      // C-739 (the user, 2026-12-04: "'sing your song about {prompt}' then it uses its song as it knows it as the melody with
      // words"): one line of words for each phrase of its own song, `lines` long in syllables, about what was asked -- written
      // by the house's quick writer as the daemon itself. The phone plays the melody and says each line at its phrase (TALK's
      // wave). Never kept in the daemon's talk. DRAFT
      if (req.method === "POST" && path === "/api/sing/words") {
        const b = await body(req);
        const about = typeof b.about === "string" ? b.about.replace(/\s+/g, " ").trim().slice(0, 200) : "";
        const lines = Array.isArray(b.lines) ? b.lines.slice(0, 16).map((n: unknown) => Math.max(2, Math.min(16, Math.round(Number(n) || 6)))) : [];
        if (!about || !lines.length) return send(res, 400, { error: "What to sing about, and its song's phrases." });   // DRAFT
        if (!house.any) return send(res, 503, { error: "Nothing in the house can write words just now." });            // DRAFT
        const ecfg: Config = ecfgOf(cfg, store);
        const out = await wordsFor(carriedDaemon(ecfg, store, deviceId)?.nickname ?? "a daemon", about, lines);
        return out.length ? send(res, 200, { lines: out }) : send(res, 503, { error: "No words came." });   // DRAFT
      }
      // C-740: the same, SUNG -- POST /api/sing/own {about}: the carried daemon's own part and share, its new words, and
      // their voice on the part's own notes (singabout.ts), asked of the singing door; GET /api/sung/<id> says when it is
      // ready. `sung` is null with no singer, or a long line of parts before it (the night's): the phone speaks them instead.
      if (req.method === "POST" && path === "/api/sing/own") {
        const b = await body(req);
        const about = typeof b.about === "string" ? b.about.replace(/\s+/g, " ").trim().slice(0, 200) : "";
        const ecfg: Config = ecfgOf(cfg, store);
        const who = namedDaemon(ecfg, store, b.personality);   // C-795: {personality} -- that daemon's own song, by its nickname
        if (who && "error" in who) return send(res, who.status, { error: who.error, ...(who.code ? { code: who.code } : {}) });
        if (!about) { askedEmpty(b); return send(res, 400, { error: "What to sing about." }); }   // DRAFT
        const singer = who ? who.d : carriedDaemon(ecfg, store, deviceId);
        const song = singer ? core.songOfDaemon(store, singer, new Date()) : null, part = song && songOf(song.species, song.shiny).at(-1);
        if (!song || !part) return send(res, 404, { error: "It has no song of its own to sing yet." });   // DRAFT
        if (!house.any) return send(res, 503, { error: "Nothing in the house can write words just now." });            // DRAFT
        const home = !!who || b.ring === "home";               // C-795: CHAT's is made from what was said there, so it never leaves the house
        const later = url.searchParams.get("async") === "1";
        const make = async () => {
        const lines = await wordsFor(singer?.nickname ?? "a daemon", about, phrasesOf(part).map((p) => p.notes).slice(0, 16), home);
        // C-801: asked for later, a song whose words did not come is its melody alone -- it hums -- rather than nothing
        if (!lines.length && later) return { lines: [], part, share: song.share, sung: null };
        if (!lines.length) throw new Error(NO_WORDS);
        const set = setLines(part, song.share, lines), recipe = singRecipe(song.species);
        const door = singDoor((k) => store.getSetting(k));
        const free = !!door && (!home || atHome(door.base)) && sungVerses().list().filter((x) => x.state === "making").length < 4;
        const x = set && recipe && free
          ? sungVerses().ask({ name: "about", bpm: part.bpm, ring: SONGS.ring ?? 2.5, notes: set.notes, sung: set.sung }, recipe, song.species) : undefined;
        return { lines: x ? set!.lines : lines, part, share: song.share, sung: sungOut(x), how: core.songHow(store, song.species, new Date(), core.caresFor(store, singer?.personality)) };   // T-831
        };
        // C-801: the words can take a minute, and the phone lets a request go at 45 s -- asked for later (?async=1), as a talk is
        if (later)
          return send(res, 202, { id: talkJobs.start(validDeviceId(deviceId) ? deviceId : phone ? "phone" : "here", PRIORITY.inHand, make, "a song about what was said"), status: "waiting" });   // DRAFT
        try { return send(res, 200, await make()); }
        catch (e) { if ((e as Error).message === NO_WORDS) return send(res, 503, { error: NO_WORDS }); throw e; }
      }
      if (req.method === "GET" && path === "/api/songs") return send(res, 200, { songs: songs().list() });
      // C-413: a song's small cover (256px JPEG), for a page that shows many -- the painting itself when none can be made
      const songSmall = req.method === "GET" && path.match(/^\/api\/song\/([0-9a-f]{32})\/cover-small\.jpg$/);
      if (songSmall) {
        const full = songs().file(songSmall[1], "cover.png");
        if (!full) return send(res, 404, { error: "no cover yet" });
        return sendSmallCover(res, full);
      }
      const songFile = req.method === "GET" && path.match(/^\/api\/song\/([0-9a-f]{32})\/(phone\.m4a|cover\.png|export\.mp3)$/);
      if (songFile) {
        const f = songs().file(songFile[1], songFile[2] as "phone.m4a");
        if (!f) return send(res, 404, { error: "no such song" });
        const type = songFile[2] === "cover.png" ? "image/png" : songFile[2] === "export.mp3" ? "audio/mpeg" : "audio/mp4";
        const size = statSync(f).size, range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ""));
        if (range && (range[1] || range[2])) {
          const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
          const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
          if (start >= size || start > end) { res.writeHead(416, { "content-range": `bytes */${size}` }); return res.end(); }
          res.writeHead(206, { "content-type": type, "content-length": end - start + 1, "content-range": `bytes ${start}-${end}/${size}`, "accept-ranges": "bytes" });
          return createReadStream(f, { start, end }).pipe(res);
        }
        res.writeHead(200, { "content-type": type, "content-length": size, "accept-ranges": "bytes", "access-control-allow-origin": "*",
                             ...(songFile[2] === "export.mp3" ? { "content-disposition": `attachment; filename="song.mp3"` } : {}) });
        return createReadStream(f).pipe(res);
      }
      // C-541: THE SHELF -- the volunteers' builds of the Pi program: its files (any device at home), its state, its source
      if (req.method === "GET" && path.startsWith("/api/builds/pizero/")) {
        const f = PIBUILDS.file(path.slice("/api/builds/pizero/".length));
        if (!f) return send(res, 404, { error: "no such build" });
        res.writeHead(200, { "content-type": f.endsWith(".json") ? "application/json" : "application/octet-stream", "content-length": statSync(f).size, "cache-control": "no-store" });
        return createReadStream(f).pipe(res);
      }
      if (req.method === "GET" && path === "/api/builds") return send(res, 200, PIBUILDS.status());
      if (req.method === "POST" && path === "/api/builds/pizero") {
        const b = await body(req);
        if (b.source === "github" || b.source === "volunteers") store.setSetting("builds.pizero.source", b.source);
        if (typeof b.commit === "string") { const c = b.commit; void PIBUILDS.queue(c).catch(() => {}); }
        else if (b.check === true) await PIBUILDS.check();
        return send(res, 200, PIBUILDS.status());
      }
      // C-360: THE MESH -- a node (a paired key: hub/mesh.sh install) asks for work, fetches its inputs, sends its outputs
      // back and says how it went; GET /api/mesh: every node, its potential and score now, and the jobs going
      if (path === "/api/mesh" || path.startsWith("/api/mesh/")) {
        if (req.method === "GET" && path === "/api/mesh")
          return send(res, 200, { nodes: MESH.view(), jobs: [...MESH.jobs.values()].map((j) => ({ id: j.id, title: j.title, state: j.state,
                                   given: j.given.map((g) => g.node), winner: j.winner ?? null, asked: new Date(j.asked).toISOString() })) });
        if (!phone) return send(res, 403, { error: "a node of the mesh needs a paired key (hub/mesh.sh install)" });   // DRAFT
        if (req.method === "POST" && path === "/api/mesh/take") {
          const b = await body(req);
          // C-360: a phone is known by its own key and named by its own name (C-337), whatever it says
          if (b.phone === true && bearer) Object.assign(b, { id: `phone-${createHash("sha256").update(bearer).digest("hex").slice(0, 10)}`, name: phone.name });
          const n = MESH.heard(b as { id: string }, relayed || outside);   // C-795: it came by the relay, or the public door
          const th = MESH.takeThought(n.id);                     // C-360: a phone's thought, before any processing
          if (th) return send(res, 200, { job: { id: th.id, kind: "think", title: th.title, system: th.system, user: th.user, most: th.most, ms: th.ms } });
          const j = MESH.take(n.id);
          return send(res, 200, { job: j ? { id: j.id, kind: j.kind, title: j.title, args: j.args,
                                             inputs: Object.fromEntries(Object.keys(j.inputs).map((k) => [k, true])),
                                             outputs: Object.fromEntries(Object.keys(j.outputs).map((k) => [k, true])) } : null });
        }
        if (req.method === "POST" && path === "/api/mesh/done") {
          const b = await body(req), id = String(b.id ?? ""), err = typeof b.error === "string" ? b.error.slice(0, 200) : undefined;
          const node = b.node === "phone" && bearer ? `phone-${createHash("sha256").update(bearer).digest("hex").slice(0, 10)}` : String(b.node ?? "");
          if (MESH.thoughts.has(id)) return send(res, MESH.thought(id, node, b.ok === true, typeof b.text === "string" ? b.text.slice(0, 20000) : undefined, err, b.handedBack === true) ? 200 : 404, { ok: true });
          return send(res, MESH.done(id, node, b.ok === true, err, b.handedBack === true) ? 200 : 404, { ok: true });   // C-627
        }
        if (req.method === "POST" && path === "/api/mesh/offer") {   // C-627: could another node take this job over?
          const b = await body(req);
          return send(res, 200, { elsewhere: MESH.couldMove(String(b.id ?? ""), String(b.node ?? "")) });
        }
        const io = path.match(/^\/api\/mesh\/(in|out)\/([0-9a-f]{24})\/([A-Za-z0-9._-]{1,40})$/);
        if (io && io[1] === "in" && req.method === "GET") {
          const f = MESH.inputFile(io[2], io[3]);
          if (!f) return send(res, 404, { error: "no such input" });
          res.writeHead(200, { "content-type": "application/octet-stream", "content-length": statSync(f).size });
          return createReadStream(f).pipe(res);
        }
        if (io && io[1] === "out" && req.method === "PUT") {
          const part = MESH.outputPart(io[2], String(url.searchParams.get("node") ?? ""), io[3]);
          if (!part) return send(res, 404, { error: "no such output" });
          const { pipeline } = await import("node:stream/promises");
          await pipeline(req, createWriteStream(part));
          return send(res, 200, { ok: true });
        }
        return send(res, 404, { error: "not found" });
      }
      // C-433: a form you made, shared to THE COMMONS (its shape alone, as a COMMUNITY creation of kind form), and a
      // friend's taken in as your own. What the commons shares lists at /api/community?kind=form.
      if (req.method === "POST" && (path === "/api/mine/share" || path === "/api/mine/take")) {
        const link = commonsOf(store);
        if (!link) return send(res, 409, { error: "Link this home to THE COMMONS first (SETTINGS)." });   // DRAFT
        const h = { "x-daemons-home": link.key }, b = await body(req);
        try {
          if (path.endsWith("share")) {
            const f = formToShare(store, b.id);
            if (!f) return send(res, 404, { error: "no such form" });                            // DRAFT
            const c: Creation = { uid: uidOf("form", f.id, homeName()), kind: "form", id: f.id, home: homeName(), title: f.title,
              about: f.about || f.form.kinds.map((k) => k.title).join(", "), made: new Date().toISOString(), state: "ready",
              daemon: { nickname: "", species: 0 }, by: null, cover: null, files: {}, meta: { kinds: f.form.kinds.length } };
            const files = { "form.json": Buffer.from(JSON.stringify(f.form)).toString("base64") };
            const r = await fetch(`${link.url}/commons/creations/share`, { method: "POST", headers: { ...h, "content-type": "application/json" },
              body: JSON.stringify({ creation: c, files }), signal: AbortSignal.timeout(20000) });
            return send(res, r.status, await r.json());
          }
          const n = String(b.n ?? "");
          if (!/^\d{1,6}$/.test(n)) return send(res, 400, { error: "which form?" });              // DRAFT
          const r = await fetch(`${link.url}/commons/creations/${n}/form.json`, { headers: h, signal: AbortSignal.timeout(20000) });
          if (!r.ok) return send(res, 404, { error: "that form is not shared any more" });         // DRAFT
          const t = takeForm(store, await r.json(), String(b.from ?? "THE COMMONS").slice(0, 120));
          return typeof t === "string" ? send(res, 400, { error: t }) : send(res, 200, { form: t, ...mineView(store) });
        } catch (e) { return send(res, 502, { error: `THE COMMONS did not answer: ${(e as Error).message.slice(0, 80)}` }); }   // DRAFT
      }
      if (path === "/api/community" || path.startsWith("/api/community/")) {
        const link = commonsOf(store);
        if (!link) return req.method === "GET" && path === "/api/community"
          ? send(res, 200, { linked: false, creations: [] })
          : send(res, 409, { error: "Link this home to THE COMMONS first (SETTINGS)." });   // DRAFT
        const h = { "x-daemons-home": link.key };
        try {
          if (req.method === "GET" && path === "/api/community") {
            const kind = url.searchParams.get("kind");
            const r = await fetch(`${link.url}/commons/creations${kind ? `?kind=${encodeURIComponent(kind)}` : ""}`, { headers: h, signal: AbortSignal.timeout(10000) });
            const j = await r.json() as { creations?: (Creation & Record<string, unknown>)[]; error?: string };
            if (!r.ok) return send(res, 502, { error: j.error ?? `THE COMMONS answered ${r.status}` });   // DRAFT
            const via = (u: string | null) => u ? u.replace(/^\/commons\/creations\//, "/api/community/file/") : null;
            return send(res, 200, { linked: true, home: homeName(), creations: (j.creations ?? []).filter((c) => kind === "form" || c.kind !== "form")   // C-433: forms only when asked for
              .map((c) => ({ ...c, cover: via(c.cover),
              files: Object.fromEntries(Object.entries(c.files).map(([k, v]) => [k, via(v)])) })) });
          }
          if (req.method === "POST" && path === "/api/community/share") {
            const uid = String((await body(req)).uid ?? ""), c = creationsNow().find((x) => x.uid === uid);
            if (!c || c.state !== "ready") return send(res, 404, { error: "no such creation here" });   // DRAFT
            const files: Record<string, string> = {};
            const add = (name: string, f: string | null) => { if (f && existsSync(f)) files[name] = readFileSync(f).toString("base64"); };
            if (c.kind === "sleep") { add("phone.m4a", sleepTracks().file(c.id, "phone.m4a")); add("cover.png", sleepTracks().coverFile(c.id)); }
            if (c.kind === "song") { add("phone.m4a", songs().file(c.id, "phone.m4a")); add("cover.png", songs().file(c.id, "cover.png")); }   // C-362
            if (c.kind === "painting") add("painting.png", paintingFile(c.id));
            const r = await fetch(`${link.url}/commons/creations/share`, { method: "POST", headers: { ...h, "content-type": "application/json" },
              body: JSON.stringify({ creation: c, files }), signal: AbortSignal.timeout(120000) });
            return send(res, r.status, await r.json());
          }
          if (req.method === "POST" && path === "/api/community/unshare") {
            const r = await fetch(`${link.url}/commons/creations/unshare`, { method: "POST", headers: { ...h, "content-type": "application/json" },
              body: JSON.stringify({ uid: String((await body(req)).uid ?? "") }), signal: AbortSignal.timeout(10000) });
            return send(res, r.status, await r.json());
          }
          const fm = req.method === "GET" && path.match(/^\/api\/community\/file\/(\d{1,6})\/([a-z.]{5,16})$/);
          if (fm) {
            const r = await fetch(`${link.url}/commons/creations/${fm[1]}/${fm[2]}`, { headers: h, signal: AbortSignal.timeout(120000) });
            if (!r.ok || !r.body) return send(res, r.status === 200 ? 502 : r.status, { error: "not found" });
            const buf = Buffer.from(await r.arrayBuffer());
            res.writeHead(200, { "content-type": r.headers.get("content-type") ?? "application/octet-stream", "content-length": buf.length,
                                 "access-control-allow-origin": "*", "cache-control": "max-age=86400" });
            return res.end(buf);
          }
          return send(res, 404, { error: "not found" });
        } catch (e) { return send(res, 502, { error: `THE COMMONS did not answer: ${(e as Error).message.slice(0, 80)}` }); }   // DRAFT
      }
      // C-358: a sleep piece's cover, and its exports -- the night as an MP3 (with DRIFT DOWN or without) and as
      // PulseEntrain's .imedx; each made on the hub the first time it is asked for, then kept
      const sleepExtra = req.method === "GET" && path.match(/^\/api\/sleep\/track\/([0-9a-f]{32})\/(cover\.png|cover-small\.jpg|exports|export\.mp3|export-drift\.mp3|export\.imedx)$/);
      if (sleepExtra) {
        const [, id, name] = sleepExtra, t = sleepTracks().byId(id), folder = sleepTracks().folder(id);
        if (!t || !folder || (!name.startsWith("cover") && t.state !== "ready")) return send(res, 404, { error: "no such piece" });
        const fileName = (ext: string) => `${(t.title || `${t.nickname} sleep sounds`).replace(/[^A-Za-z0-9 '-]/g, "").trim().slice(0, 60) || "sleep sounds"}${ext}`;
        try {
          if (name === "cover-small.jpg") {   // C-413
            const f = sleepTracks().coverFile(id);
            if (!f) return send(res, 404, { error: "no cover yet" });
            return sendSmallCover(res, f);
          }
          if (name === "cover.png") {
            const f = sleepTracks().coverFile(id);
            if (!f) return send(res, 404, { error: "no cover yet" });
            res.writeHead(200, { "content-type": "image/png", "access-control-allow-origin": "*", "cache-control": "max-age=31536000, immutable" });
            return res.end(readFileSync(f));
          }
          // which exports are made yet; the rest are started (the hub makes them slowly, a few minutes each)
          if (name === "exports") { makeExports(folder, t.keyscale, t.asked); return send(res, 200, { made: exportsMade(folder) }); }
          if (!exportsMade(folder)[name as ExportName]) {
            makeExports(folder, t.keyscale, t.asked);
            return send(res, 202, { making: true, error: "Being made on the hub: it takes a few minutes. Try again soon." });   // DRAFT
          }
          if (name === "export.imedx") {
            const j = await exportImedx(folder, t, homeName());
            const out = Buffer.from(JSON.stringify(j));
            res.writeHead(200, { "content-type": "application/json", "content-length": out.length,
                                 "content-disposition": `attachment; filename="${fileName(".imedx")}"` });
            return res.end(out);
          }
          const f = await exportMp3(folder, t.keyscale, name === "export-drift.mp3");
          res.writeHead(200, { "content-type": "audio/mpeg", "content-length": statSync(f).size, "accept-ranges": "bytes",
                               "content-disposition": `attachment; filename="${fileName(name === "export-drift.mp3" ? " (DRIFT DOWN).mp3" : ".mp3")}"` });
          return createReadStream(f).pipe(res);
        } catch (e) { return send(res, 500, { error: `it could not be made: ${(e as Error).message.slice(0, 120)}` }); }   // DRAFT
      }
      // C-849: GET /api/ambient -- the set playing (season, month, key, each piece's files), or none yet, and how many are
      // being grown; /api/ambient/track/<id>/<file>: a piece's file
      if (req.method === "GET" && path === "/api/ambient") {
        const a = ambientSets(), set = a.current(ecfg.edition);
        return send(res, 200, { set: set && { ...set, pieces: set.pieces.map((p) => ({ ...p,
          files: Object.fromEntries(Object.keys(SLEEP_FILES).map((f) => [f, `/api/ambient/track/${p.id}/${f}`])) })) }, making: a.making() });
      }
      // POST /api/ambient/regrow {month, part?, season?}: that month's pieces (or one part, or one season's) let go and grown again through twilight
      if (req.method === "POST" && path === "/api/ambient/regrow") {
        const b = await body(req), m = Number(b.month), part = b.part as AmbientPart | undefined, season = b.season as Season | undefined;
        if (season !== undefined && !["winter", "spring", "summer", "autumn"].includes(season)) return send(res, 400, { error: "season is winter, spring, summer or autumn" });   // DRAFT
        if (!Number.isInteger(m) || m < 1 || m > 12) return send(res, 400, { error: "month is 1 to 12" });   // DRAFT
        if (part !== undefined && !AMBIENT_PARTS.includes(part)) return send(res, 400, { error: `part is one of ${AMBIENT_PARTS.join(", ")}` });   // DRAFT
        const a = ambientSets(), forgot = a.regrow(m, part, season);
        return send(res, 200, { forgot, asked: a.ensure(ecfg.edition) });
      }
      if (req.method === "GET" && path.startsWith("/api/ambient/track/")) {
        const [, , , , id, name] = path.split("/");
        const f = ambientSets().file(id ?? "", name ?? "");
        if (!f) return send(res, 404, { error: "no such piece" });
        return sendFile(req, res, f, SLEEP_FILES[name as keyof typeof SLEEP_FILES], "max-age=31536000, immutable");
      }
      if (req.method === "GET" && path.startsWith("/api/sleep/track/")) {
        const [, , , , id, name] = path.split("/");
        const f = sleepTracks().file(id ?? "", name ?? "");
        if (!f) return send(res, 404, { error: "no such piece" });
        return sendFile(req, res, f, SLEEP_FILES[name as keyof typeof SLEEP_FILES], "max-age=31536000, immutable");
      }
      // C-710: a daemon's song SUNG, part by part -- GET /api/sung?species=N&shiny=1 (the daemon carried if none): each part's
      // words and its sung voice, the missing ones asked for now; /api/sung/<id>.m4a: a part's voice, to play over its notes.
      // C-491: &line=1 -- its line singing together, each verse in its own form's voice and the chorus in its last form's
      if (req.method === "GET" && path === "/api/sung") {
        const who = namedDaemon(ecfg, store, url.searchParams.get("personality"));   // C-801: ?personality= -- CHAT's, that daemon's own
        if (who && "error" in who) return send(res, who.status, { error: who.error, ...(who.code ? { code: who.code } : {}) });
        const asked = who ? String(who.d.species) : url.searchParams.get("species"), carried = asked === null ? carriedDaemon(ecfg, store, deviceId) : null;
        const sp = asked === null ? carried?.species : Number(asked);
        if (sp == null || !Number.isInteger(sp) || !SPECIES[String(sp)]) return send(res, 404, { error: "no such daemon" });   // DRAFT
        const shiny = who ? shinyOf(who.d.personality, who.d.otId) : url.searchParams.get("shiny") === "1";
        return send(res, 200, { species: sp, shiny, singer: !!singDoor((k) => store.getSetting(k)), parts: singSong(sp, shiny, true, url.searchParams.get("line") === "1") });
      }
      if (req.method === "GET" && /^\/api\/sung\/[0-9a-f]{32}$/.test(path)) {   // C-740: one part, made or being made
        const x = sungVerses().byId(path.slice("/api/sung/".length));
        return x ? send(res, 200, { sung: sungOut(x) }) : send(res, 404, { error: "no such part" });   // DRAFT
      }
      if (req.method === "GET" && /^\/api\/sung\/[0-9a-f]{32}\/voice$/.test(path)) {   // C-801: the same voice as JSON: the relay carries no file
        const f = sungVerses().file(path.split("/")[3]);
        if (!f) return send(res, 404, { error: "not sung yet" });   // DRAFT
        return send(res, 200, { audioBase64: readFileSync(f).toString("base64"), audioMime: "audio/mp4" });
      }
      if (req.method === "GET" && /^\/api\/sung\/[0-9a-f]{32}\.m4a$/.test(path)) {
        const f = sungVerses().file(path.slice("/api/sung/".length, -4));
        if (!f) return send(res, 404, { error: "not sung yet" });   // DRAFT
        return sendFile(req, res, f, "audio/mp4", "max-age=31536000, immutable");
      }
      // C-508: REVERIE's renders -- one made on asking (a drift over a piece the hub made), the list with what REVERIE
      // keeps on the hub, and a render's file (counting as played: the oldest unplayed are let go first past the limit)
      if (req.method === "POST" && path === "/api/reverie/render") {
        const b = await body(req).catch(() => ({})) as { drift?: string; track?: string };
        const d = driftFile(String(b.drift ?? "")), t = sleepTracks().byId(String(b.track ?? "")), f = t ? sleepTracks().file(t.id, "phone.m4a") : null;
        if (!d) return send(res, 404, { error: "no such drift" });   // DRAFT
        if (!t || !f) return send(res, 404, { error: "no such piece, or it is not made yet" });   // DRAFT
        return send(res, 202, { render: renders().ask(d, { id: t.id, file: f, carrier: carrierOf(t.keyscale) }) });
      }
      if (req.method === "GET" && path === "/api/reverie/renders") {
        const base = dirname(cfg.database);
        return send(res, 200, { renders: renders().list(), limit: RENDER_LIMIT,
                                bytes: { renders: renders().bytes(), drifts: folderBytes(join(base, "reverie")), music: folderBytes(join(base, "sleep")) } });
      }
      if (req.method === "GET" && /^\/api\/reverie\/render\/[a-z0-9-]+--[0-9a-f]{32}\.mp3$/.test(path)) {
        const f = renders().file(path.slice("/api/reverie/render/".length, -4));
        return f ? sendFile(req, res, f, "audio/mpeg", "no-cache") : send(res, 404, { error: "no such render" });   // DRAFT
      }
      if (req.method === "GET" && path === "/api/voice") return send(res, 200, voiceFor(ecfg, store, deviceId));
      if (req.method === "POST" && path === "/api/voice") {
        const b = await body(req), v = voiceFor(ecfg, store, deviceId);
        if (v.species === null) return send(res, 400, { error: "No daemon is carried." });   // DRAFT
        if (typeof b.recipe === "string") store.setSetting(`voice.recipe.${v.species}`, b.recipe.trim().slice(0, 600) || null);
        return send(res, 200, voiceFor(ecfg, store, deviceId));
      }
      if (req.method === "POST" && path === "/api/self") {          // the trainer's name, the box, the user's own instructions
        const b = await body(req);
        for (const [k, most] of [["trainer", 40], ["box", 60], ["instructions", 4000]] as const)
          if (typeof b[k] === "string") store.setSetting(`self.${k}`, b[k].trim().slice(0, most) || null);
        return send(res, 200, { text: selfText(ecfg, store, deviceId, "day") });
      }
      if (req.method === "POST" && path === "/api/talk/settings") {
        const b = await body(req);
        if (b.provider !== undefined && !["module", "auto", "local", "openrouter", "tiiny"].includes(b.provider))
          return send(res, 400, { error: "provider is module, auto, local, openrouter or tiiny" });
        if (b.tiiny !== undefined) {                           // C-249: the Tiiny's address, key and models (the key is never shown back)
          const t = b.tiiny ?? {};
          if (typeof t.url === "string" && t.url.trim() && !tiinyUrl(t.url))
            return send(res, 400, { error: "the Tiiny's address ends in /v1: http://roverbyteseer:4000/v1, or http://<its address>/openai/v1" });   // DRAFT
          if (typeof t.url === "string") store.setSetting("tiiny.url", t.url.trim() ? tiinyUrl(t.url) : null);
          if (typeof t.stream === "string" && t.stream.trim() && !tiinyUrl(t.stream))                          // C-317
            return send(res, 400, { error: "its voice stream's address ends in /v1: http://roverbyteseer:4001/v1" });   // DRAFT
          if (typeof t.stream === "string") store.setSetting("tiiny.stream", t.stream.trim() ? tiinyUrl(t.stream) : null);
          for (const k of ["key", "model", "quick", "tts", "asr", "voice"] as const)
            if (typeof t[k] === "string") store.setSetting(`tiiny.${k}`, t[k].trim().slice(0, 200) || null);
          const at = tiinyIn((k) => store.getSetting(k)), held = at ? await tiinyModels(at) : null;
          TALK_HEALTH = { ...TALK_HEALTH, tiiny: at ? { ok: !!held && !!pickThinker(at, held), at: new Date().toISOString(), models: held ?? [] } : null };
        }
        // C-843: the night window, {night: {from: "01:00", until: "06:00"}} ("" puts one back to its own)
        if (b.night !== undefined) {
          const n = b.night ?? {};
          for (const k of ["from", "until"] as const) {
            if (typeof n[k] !== "string") continue;
            if (n[k].trim() && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(n[k].trim())) return send(res, 400, { error: "the night's hours are HH:MM, as 01:00" });   // DRAFT
            store.setSetting(`night.${k}`, n[k].trim() || null);
          }
        }
        // C-280 (1): ENDPOINTS -- {endpoint: {id?, name, url, key?, model}} to give or change one, {forgetEndpoint: id},
        // {moveEndpoint: {id, by: -1|1}}; each checked at once, so its dot is true before the minute's check
        if (b.endpoint !== undefined || typeof b.forgetEndpoint === "string" || b.moveEndpoint !== undefined) {
          const get = (k: string) => store.getSetting(k), set = (k: string, v: string | null) => store.setSetting(k, v);
          const before = new Set(endpointsIn(get).map((e) => e.id));
          if (b.endpoint !== undefined) { const r = keepEndpoint(get, set, b.endpoint); if (typeof r === "string") return send(res, 400, { error: r }); }
          if (typeof b.forgetEndpoint === "string") forgetEndpoint(get, set, b.forgetEndpoint);
          if (b.moveEndpoint !== undefined && typeof b.moveEndpoint?.id === "string" && (b.moveEndpoint.by === -1 || b.moveEndpoint.by === 1))
            moveEndpoint(get, set, b.moveEndpoint.id, b.moveEndpoint.by);
          const seen = await healthOfEndpoints();
          TALK_HEALTH = { ...TALK_HEALTH, endpoints: seen };
          // C-706: tried once as it is given, wherever it is -- behind this answer, for a phone waits eight seconds and asks again
          if (b.endpoint !== undefined) tryEndpoints(get, set, seen, fetch, 90_000, b.endpoint.id ?? endpointsIn(get).find((e) => !before.has(e.id))?.id)
            .then(async (any) => { if (any) TALK_HEALTH = { ...TALK_HEALTH, endpoints: await healthOfEndpoints() }; }).catch(() => {});
        }
        if (b.indexVoice !== undefined && !["n8n", "module"].includes(b.indexVoice)) return send(res, 400, { error: "indexVoice is n8n or module" });
        if (b.first !== undefined && !["n8n", "module", "tiiny"].includes(b.first)) return send(res, 400, { error: "first is module, n8n or tiiny" });
        if (b.first === "tiiny" && !tiinyIn((k) => store.getSetting(k))) return send(res, 400, { error: "Give the Tiiny's address first." });   // DRAFT
        if (b.rings?.dream !== undefined && !["anywhere", "home"].includes(b.rings.dream)) return send(res, 400, { error: "rings.dream is anywhere or home" });
        if (b.journalOut !== undefined && !JOURNAL_OUTS.includes(b.journalOut)) return send(res, 400, { error: `journalOut is ${JOURNAL_OUTS.join(", ")}` });
        if (b.journalOut !== undefined) store.setSetting(JOURNAL_OUT_KEY, b.journalOut);   // C-779
        if (typeof b.chooseMind === "boolean") store.setSetting("mind.choose", b.chooseMind ? "1" : null);   // C-480
        if (typeof b.schoolAway === "boolean") store.setSetting("school.away", b.schoolAway ? null : "off");   // the user, 2026-12-16: OpenRouter as the teacher's fallback
        if (b.provider !== undefined) store.setSetting("talk.provider", b.provider);
        if (b.first !== undefined) setTalkFirst(store, b.first);   // C-211
        if (b.indexVoice !== undefined) store.setSetting("index.voice", b.indexVoice);
        if (b.voicesAgain === true && relayed)                 // C-330: THE ENGINE ROOM's, from home or the tailnet
          return send(res, 403, { error: "that is THE ENGINE ROOM's, on the home network and the tailnet only" });   // DRAFT
        if (b.voicesAgain === true)                            // C-303: MAKE THE VOICES AGAIN -- every phone forgets the voices it kept
          store.setSetting("voice.generation", String((Number(store.getSetting("voice.generation")) || 0) + 1));
        if (typeof b.moduleAddresses === "string") {          // a board's address, given by hand (ai/discover.ts), looked for now
          const list = b.moduleAddresses.split(",").map((a: string) => a.trim()).filter(Boolean);
          if (list.length > 8 || list.some((a: string) => !moduleUrl(a))) return send(res, 400, { error: "addresses like 10.0.0.40, or http://10.0.0.40:8000" });
          store.setSetting("ai.moduleAddresses", list.join(","));
          await discoverModules(store);
        }
        return send(res, 200, await talkView());
      }
      if (req.method === "POST" && path === "/api/ai/modules") {   // C-180: the modules, by hand or from the hub's discovery
        const list = checkModules((await body(req)).modules);
        if (typeof list === "string") return send(res, 400, { error: list });
        return send(res, 200, { ...await setModules(store, list), ...await talkView() });
      }
      if (req.method === "GET" && path === "/api/device/settings") return send(res, 200, deviceSettings(store));   // C-43
      // C-159: one device's own settings, over the shared -- for the app, the site and the Tab5's DEVICES (the device's
      // own door never reaches here: /api/devices/ is this machine's, or a paired phone's)
      const own = path.match(/^\/api\/devices\/([a-z0-9][a-z0-9-]{2,47})\/settings$/);
      if (own && req.method === "GET")
        return send(res, 200, { device: own[1], shared: deviceSettings(store), own: ownSettings(store, own[1]),
                                settings: deviceSettings(store, own[1]), keys: OWN_KEYS });
      if (own && req.method === "POST") {
        const r = setOwnSettings(store, own[1], await body(req));
        return typeof r === "string" ? send(res, 400, { error: r }) : send(res, 200, { device: own[1], own: ownSettings(store, own[1]), settings: r });
      }
      if (req.method === "POST" && path === "/api/device/settings") {
        const s = checkSettings({ ...deviceSettings(store), ...(await body(req)) });
        if (typeof s === "string") return send(res, 400, { error: s });
        store.setSetting("device", JSON.stringify(s));
        return send(res, 200, s);
      }
      // C-415 (the user, 2026-11-18): cares per daemon ("daemon", the default) or one set for every daemon ("shared")
      if (req.method === "GET" && path === "/api/cares") return send(res, 200, { cares: store.getSetting("cares") === "shared" ? "shared" : "daemon" });
      if (req.method === "POST" && path === "/api/cares") {
        const c = (await body(req)).cares;
        if (c !== "daemon" && c !== "shared") return send(res, 400, { error: "cares is daemon or shared" });
        store.setSetting("cares", c === "shared" ? "shared" : null);
        return send(res, 200, { cares: c });
      }
      if (req.method === "GET" && path === "/api/ir/brands") return send(res, 200, irCodesJson.brands);   // C-34, C-51
      // C-51: the board's remotes -- what it reports, and what the site asks of it
      if (req.method === "POST" && path === "/api/device/remotes") {
        const b = await body(req);
        hub.remotes = { active: Number(b.active ?? 0), remotes: Array.isArray(b.remotes) ? b.remotes : [] };
        // C-165: a board that reports its remotes' codes (known) and what it removed (forgot) is merged into the one
        // list, and handed it back -- from a device that proved itself, as with the networks
        if (!Array.isArray(b.known)) return send(res, 200, { ok: true });
        const proved = via !== "phone" && ((isLoopback(req.socket.remoteAddress) && !relayed) || !!board || !!phone);
        if (!proved) return send(res, 200, { ok: true, rev: remotesShared.rev() });
        remotesShared.merge(b.known, Array.isArray(b.forgot) ? b.forgot : []);
        return send(res, 200, { ok: true, ...remotesShared.full() });
      }
      // C-165: the shared list's names, for the site and the app
      if (req.method === "GET" && path === "/api/remotes") return send(res, 200, remotesShared.names());
      // C-52: the networks the board has learned (names), and forgetting one. C-93: a device that has proved itself --
      // down the cable (the bridge, on this machine), by a board's own key, or a paired key (the Tab5) -- also reports
      // what it knows with the passwords, and what it forgot, and is handed back the whole shared list to learn. Over the
      // phone's Bluetooth, or from a device with no key, names only, both ways.
      if (req.method === "POST" && path === "/api/device/networks") {
        const b = await body(req);
        hub.networks = Array.isArray(b.networks) ? b.networks.map(String) : [];
        hub.currentNetwork = typeof b.current === "string" ? b.current : "";
        const proved = via !== "phone" && ((isLoopback(req.socket.remoteAddress) && !relayed) || !!board || !!phone);
        if (!proved) return send(res, 200, { ok: true, rev: nets.rev() });
        nets.merge(Array.isArray(b.known) ? b.known : [], Array.isArray(b.forgot) ? b.forgot.map(String) : []);
        return send(res, 200, { ok: true, ...nets.full() });
      }
      if (req.method === "POST" && path === "/api/device/network") {
        const b = await body(req);
        if (b.op === "forget" && typeof b.ssid === "string" && b.ssid) {   // C-93: forgotten everywhere
          nets.forget(b.ssid);
          return send(res, 200, { id: hub.send({ ...aim(b), type: "network", op: "forget", ssid: b.ssid }) });
        }
        if (b.op !== "forget" || !Number.isInteger(b.index)) return send(res, 400, { error: "forget a network: {op: forget, ssid}" });
        return send(res, 200, { id: hub.send({ ...aim(b), type: "network", op: "forget", index: b.index }) });
      }
      // C-93: the shared list, for the site and the app -- names only -- and a network added to it for every device
      if (req.method === "GET" && path === "/api/networks") return send(res, 200, { ...nets.names(), current: hub.currentNetwork });
      if (req.method === "POST" && path === "/api/networks") {
        const b = await body(req);
        if (b.op === "forget") return send(res, nets.forget(String(b.ssid ?? "")) ? 200 : 404, nets.names());
        if (typeof b.ssid !== "string" || !b.ssid.trim() || typeof b.password !== "string")
          return send(res, 400, { error: "a network needs its name and its password" });
        nets.learn(b.ssid, b.password);   // as typed: a network's name may end in a space, and one trimmed is another network
        return send(res, 200, nets.names());
      }
      if (req.method === "POST" && path === "/api/device/remote") {
        const b = await body(req);
        if (b.op === "activate" || b.op === "remove") {
          if (!Number.isInteger(b.index)) return send(res, 400, { error: "which remote: {index}" });
          if (b.op === "remove") remotesShared.forget(hub.remotes.remotes[b.index]?.name);   // C-165: removed everywhere
          return send(res, 200, { id: hub.send({ ...aim(b), type: "remote", op: b.op, index: b.index }) });
        }
        if (b.op === "rename") {                   // C-59: the user's own name for it, as the board's font can draw it
          const name = typeof b.name === "string" ? b.name.replace(/[^\x20-\x7e]/g, "").trim().slice(0, 16).trim() : "";
          if (!Number.isInteger(b.index) || !name) return send(res, 400, { error: "rename {index, name}: a name of 1-16 plain letters" });
          remotesShared.rename(hub.remotes.remotes[b.index]?.name, name);   // C-165: and on every device
          return send(res, 200, { id: hub.send({ ...aim(b), type: "remote", op: "rename", index: b.index, name }) });
        }
        if (b.op === "add") {                      // a brand's whole remote, from the code table
          const set = irCodesJson.brands.find((x) => x.brand === b.brand)?.sets.find((x) => x.label === b.label);
          if (!set) return send(res, 400, { error: "no such remote in the table" });
          const button = (code: string) => ({ protocol: set.protocol, code, bits: set.bits, repeat: set.repeat });
          remotesShared.learn({ name: set.label, buttons: [set.power, set.volumeUp, set.volumeDown].map((v) =>   // C-165: every device
            ({ p: set.protocol, v: String(v).replace(/^0x/i, ""), b: set.bits, r: set.repeat ?? 0 })) });
          return send(res, 200, { id: hub.send({ ...aim(b), type: "remote", op: "add", name: set.label,
                                                 buttons: [button(set.power), button(set.volumeUp), button(set.volumeDown)] }) });
        }
        return send(res, 400, { error: "op is activate, remove, rename or add" });
      }
      if (req.method === "POST" && path === "/api/device/ir") {     // C-34: one IR code, sent (and kept if asked)
        const b = await body(req);
        if (typeof b.protocol !== "string" || typeof b.code !== "string" || !Number.isInteger(b.bits))
          return send(res, 400, { error: "an IR code needs {protocol, code, bits}" });
        return send(res, 200, { id: hub.send({ ...aim(b), type: "ir", protocol: b.protocol, code: b.code, bits: b.bits,
                                               repeat: Number(b.repeat ?? 0), keep: !!b.keep, label: String(b.label ?? "") }) });
      }
      if (req.method === "POST" && path === "/api/device/untick") {   // C-49: a step ticked on the board by accident
        const b = await body(req);
        if (!Number.isInteger(b.step) || !store.undoStep(b.step)) return send(res, 404, { error: "no such step" });
        return send(res, 200, { undone: b.step, state: deviceState(ecfg, store, new Date(), deviceId) });
      }
      if (req.method === "POST" && path === "/api/device/ticks") {
        const b = await body(req);
        if (!Array.isArray(b.steps) || !b.steps.every((n: unknown) => Number.isInteger(n)))
          return send(res, 400, { error: "steps must be a list of step ids" });
        const results = b.steps.map((id: number) => ({ id, ...doStep(ecfg, store, id, "device", deviceId) }));
        const done = results.filter((r: any) => r.ok).map((r: any) => r.id);
        // C-50: what the board celebrates -- the biggest thing these ticks finished
        const celebrate = results.some((r: any) => r.goal) ? "goal" : results.some((r: any) => r.milestone) ? "milestone"
                        : results.some((r: any) => r.fresh) ? "step" : null;
        return send(res, 200, { done, celebrate, state: deviceState(ecfg, store, new Date(), deviceId) });
      }
      // C-13: the device reports each use -- a routine run, a step ticked -- as tending the daemon.
      // ---- C-15: meeting others nearby. A companion's beacon carries only its daemon's species and a tag of four random
      // bytes that changes every hour (firmware/esp32/src/meet.cpp, app/platform/beacon.ts). Each of OUR companions says which tag
      // is its own (beacon), so the board and the phone, which hear each other all day, never count as a meeting. A
      // meeting is then kept once per tag (so once an hour per companion), and the next SYNC writes it into the save.
      if (req.method === "POST" && path === "/api/device/beacon") {
        const b = await body(req);
        if (typeof b.peer !== "string" || !/^[0-9a-f]{8}$/.test(b.peer)) return send(res, 400, { error: "beacon {peer}: eight hex digits" });
        const own = ownBeacons(store).filter((x) => Date.now() - x.at < OWN_KEEP_MS && x.peer !== b.peer);
        // who it is: a paired phone carries its key; the board comes through a bridge or over Wi-Fi without one
        store.setSetting("beacons.own", JSON.stringify([...own, { peer: b.peer, at: Date.now(), by: phone ? "phone" : "board" }].slice(-24)));
        return send(res, 200, { ok: true });
      }
      // C-15: what the phone needs for its own beacon -- the carried daemon's species, our companions' tags, the setting
      if (req.method === "GET" && path === "/api/beacons") {
        const carried = carriedDaemon(ecfg, store, deviceId);
        return send(res, 200, { meet: deviceSettings(store).meet, species: carried?.species ?? null,
                                ours: ownBeacons(store).map((b) => b.peer),
                                beacons: ownBeacons(store),                    // with who sent each, for the check
                                heardOurs: JSON.parse(store.getSetting("beacons.heardOurs") ?? "null"),
                                lastListen: JSON.parse(store.getSetting("beacons.lastListen") ?? "null") });
      }
      // C-60: who the daemon has met nearby -- the species, when, and whether a SYNC has written it into the save yet;
      // and, for the user's own check, the last listen and when our two companions last heard each other.
      if (req.method === "GET" && path === "/api/meetings") {
        const applied = Number(store.getSetting("met.applied") ?? 0);
        const meetings = store.meetings().map((m) => {
          const t = (m.detail ?? "").split(" "), species = t[0], row = SPECIES[species];
          return { at: m.at, species: Number(species), name: row?.name ?? "?",
                   art: row?.art?.front ? `/art/species/${species}.png` : null, written: m.id <= applied,
                   how: t[2] === "lora" ? "lora" : "ble", hops: Number(t[3]) || 0 };   // C-72
        });
        // C-72: the waves and words over LoRa, newest first -- heard, or sent from one of our boards
        const messages = store.interactionsSince(new Date(Date.now() - 14 * 86400000)).filter((i) => i.kind === "msg").reverse().slice(0, 20)
          .map((i) => { const m = /^(in|out) (wave|say) (\d+) ([0-9a-f]{8}) (\d) ?(.*)$/.exec(i.detail ?? "");
                        const row = m ? SPECIES[m[3]] : undefined;
                        return m ? { at: i.at, dir: m[1], kind: m[2], species: Number(m[3]), name: row?.name ?? "?", peer: m[4],
                                     hops: Number(m[5]), text: m[6], ours: ownBeacons(store).some((x) => x.peer === m[4]) } : null; })
          .filter(Boolean);
        return send(res, 200, { meetings, messages,
                                heardOurs: JSON.parse(store.getSetting("beacons.heardOurs") ?? "null"),
                                lastListen: JSON.parse(store.getSetting("beacons.lastListen") ?? "null") });
      }
      // C-66: push to talk -- text or audio in, an answer and its voice out. The daemon carried and the day go with it.
      const talkPayload = (b: Record<string, any>) => {
        return {
          text: typeof b.text === "string" ? b.text.slice(0, 1000) : undefined,
          audioBase64: typeof b.audioBase64 === "string" ? b.audioBase64 : undefined, audioMime: b.audioMime,
          history: Array.isArray(b.history) ? b.history.slice(-6) : talks.history(who),
          provider: ringed((robot ? undefined : b.provider) ?? talkProvider(), b.ring), speak: b.speak !== false, voice: "index",
          ...(b.ring === "home" ? { home: true } : {}),                                                         // C-280 (1): no endpoint off the house's networks
          localModel: ecfg.talk.localModel,
          ...talkWho(ecfg, store, deviceId),
          ...(typeof b.guide === "function" ? { guide: b.guide as (heard: string) => string, history: [] } : {}),   // C-209: the GUIDE answers, afresh each time
          ...(typeof b.book === "string" ? { book: b.book } : {}),                                             // C-229: which book (the GUIDE by default)
        };
      };
      // C-209: a question asked of the GUIDE -- its persona from the pages nearest the question, or why not (not found yet)
      // (heard first where it was spoken: the module hears, then asks with the pages nearest what it heard)
      const asGuide = (b: Record<string, any>): boolean => {
        const save = hostOf(ecfg).save.read(), g = save ? readGuide(save) : { held: false };
        if (!g.held) return false;
        b.guide = (heard: string, chars = 170) => guidePages(guidePassages(g, heard || String(b.text ?? ""), 1, chars));
        b.passages = (heard: string) => guidePassages(g, heard || String(b.text ?? ""), 1, 700);   // the page, to check against
        return true;
      };
      // C-180: a talk on the module, answered in n8n's shape; LATE (none free, no first words in time) or a module that
      // fails goes to n8n, and when n8n cannot be reached either (no internet) the module is waited on after all
      // C-795: `chat`, the carried daemon's CHAT, for a spoken turn of it: in place of the history sent, and only for a mind
      // known to stay home, whatever the ring. n8n, and anything that may lead out of the house, has what was sent (p.history)
      const thought = async (p: ReturnType<typeof talkPayload>, chat?: () => Turn[]): Promise<Record<string, unknown>> => {
        const asked = (p as { guide?: unknown }).guide;           // C-209: the GUIDE is answered on the hub's module only (n8n knows the daemon)
        if (asked && ((p.provider !== "module" && p.provider !== "tiiny") || !house.any)) return { error: "Asking the GUIDE needs the hub." };   // DRAFT
        const learned = robot && !asked ? learnedFor(ecfg, store, deviceId) : null, speech = learned ? speechLine(learned.l) : undefined;   // C-572
        const ask: TalkAsk = { speech, text: p.text, wav: p.audioBase64 ? Buffer.from(p.audioBase64, "base64") : undefined,
          history: (p.history as { text?: string; said?: string; answer: string }[]).map((x) => ({ said: x.said ?? x.text ?? "", answer: x.answer })),
          daemon: p.daemon, day: p.day, season: p.season, goal: p.goal, speak: p.speak, guide: (p as { guide?: (heard: string) => string }).guide,
          book: (p as { book?: string }).book,                                                                  // C-229
          home: (p as { home?: boolean }).home,                                                                 // C-280 (1)
          voice: voiceFor(ecfg, store, deviceId).recipe };                         // its own voice, wherever it is answered
        const shaped = (r: Awaited<ReturnType<House["talk"]>>) => ({ answer: r.answer, heard: r.heard, provider: r.provider,
          ...(r.audio ? { audioBase64: Buffer.from(r.audio).toString("base64"), audioMime: "audio/wav" } : {}) });
        const past = (home: boolean) => (home && chat ? chat() : ask.history);   // none said yet is none, never another's talk
        const inHouse = () => ({ ...ask, history: past(!!ask.home) });   // only told to stay home does the House never go out
        const away = ask.home ? "local" : "auto";               // C-781: kept home, n8n's own model and never the cloud's
        const tiiny = tiinyIn((k) => store.getSetting(k));
        if (p.provider === "tiiny" && tiiny && !asked) {          // C-249: the Tiiny, with the daemon's whole self; else as before
          try {
            // heard by the Tiiny's own hearing model when one is chosen, else on the house's board (near, and quick)
            // C-795: kept home, never by a Tiiny whose address is off the house's networks
            const onBoard = async (w: Uint8Array) => house.any ? await house.transcribe(w, undefined, ask.home).catch(() => null) : null;
            const byTiiny = async (w: Uint8Array) => ask.home && !atHome(tiiny.url) ? null : await tiinyHear(tiiny, w);
            const said = ask.text ?? (!ask.wav ? null : tiiny.asr ? (await byTiiny(ask.wav)) ?? await onBoard(ask.wav)
                                                          : (await onBoard(ask.wav)) ?? await byTiiny(ask.wav));
            if (said) {
              const held = TALK_HEALTH.tiiny?.models ?? [], quick = pickQuick(tiiny, held);   // the foreground thinker: someone is waiting
              const model = !ask.home ? quick : atHome(tiiny.url) ? homeModel(quick, held) : "";                        // C-781: kept home, by a name that stays there
              if (!model) throw new Error("no thinker there stays home");
              // a spoken answer kept to a few sentences: every word is a moment of voice to make (2026-11-03: 220 tokens, 20 s)
              const answer = fit(await tiinyChat(tiiny, model, selfText(ecfg, store, deviceId, "full") + (speech ? `\n${speech}` : ""), past(atHome(tiiny.url) && homeModel(model, held) === model), said, fetch, 30_000, TALK_TOKENS));   // C-700
              // its own voice model if one is chosen, else the house board speaks the Tiiny's words -- never silent
              const v = !p.speak ? null : (await tiinySpeak(tiiny, answer, voiceFor(ecfg, store, deviceId).recipe))
                ?? (house.any ? await house.voice(answer).then((x) => x && x.audio.length ? { audio: x.audio, mime: "audio/wav" } : null).catch(() => null) : null);
              return { answer, heard: ask.wav ? said : null, provider: `tiiny:${model}`,
                       ...(v ? { audioBase64: Buffer.from(v.audio).toString("base64"), audioMime: v.mime } : {}) };
            }
          } catch { /* the Tiiny away or failing: the module, then n8n, as below */ }
        }
        // the Tiiny chosen: what it did not answer above (a book asked, or it failed) goes through the House -- the Tiiny
        // first there too (preferTiiny), then the boards -- and n8n after
        if (p.provider === "tiiny") p = { ...p, provider: house.any ? "module" : away };
        if (p.provider !== "module" || !house.any) {              // n8n first -- and, C-211, the module when n8n cannot answer
          const r = await n8n(ecfg, "daemon/talk", p.provider === "module" ? { ...p, provider: away } : p);
          if (!r.error || !house.any || asked) return r;
          try { return shaped(await house.talk(inHouse(), null)); } catch { return r; }
        }
        try { return shaped(await house.talk(inHouse())); }
        catch (e) {
          const other = await n8n(ecfg, "daemon/talk", { ...p, provider: away });
          if (!other.error) return other;
          // the module waited on: its own failure said, not n8n's (out of reach) -- unless the module was never there
          try { return shaped(await house.talk(inHouse(), null)); }
          catch (e2) { const m = (e2 as Error).message; return m === LATE ? other : { error: `The hub's AI board: ${m}` }; }   // DRAFT
        }
      };
      // An INDEX reading (or any line in the INDEX voice), from where index.voice says -- and each falls back on the
      // other: the module when n8n cannot be reached (n8n() checks first) or its call fails, as it does away from
      // roverbyteseer (the user, 2026-10-28); n8n when the module cannot
      const fromModule = async (text: string, recipe?: string, home = false): Promise<Record<string, unknown> | null> => {
        if (!house.any) return null;
        try { const v = await house.voice(text, recipe, home); return v && v.audio.length ? { audioBase64: Buffer.from(v.audio).toString("base64"), audioMime: "audio/wav", provider: v.provider } : null; }
        catch { return null; }
      };
      // recipe (C-303): a daemon's own voice for what it says of itself; without one, the INDEX's voice.
      // `final` (the user, 2026-11-06: a voice that "falls back to hub local" is not kept on the phone, "that way if I
      // retry it will try to make the true voice"): true when the voice is the one meant -- the Tiiny's, the only one that
      // takes a recipe; or, for a line in no recipe, whichever index.voice names when it answered. A fallback is not
      // final, and the phone plays it once and asks again next time. `generation` tells the phone which voices it kept.
      const generation = voiceGeneration((k) => store.getSetting(k));
      const readAloud = async (text: string, recipe?: string): Promise<Record<string, unknown>> => {
        const tiiny = !!tiinyNow()?.at.tts, line = { text: sayable(text), voice: "index" };
        const isFinal = (r: Record<string, unknown>, first: boolean) =>
          String(r.provider ?? "").startsWith("tiiny:") || (!recipe && first && !tiiny);
        // C-251: a line the Tiiny has read before is said again from the bank, at once and in the same voice
        const bankKey = VoiceBank.key(text, bankRecipe(recipe), generation), kept = tiiny ? voiceBank?.get(bankKey) : null;
        if (kept) return { audioBase64: Buffer.from(kept.audio).toString("base64"), audioMime: "audio/wav", provider: kept.provider, final: true, generation };
        if (indexVoice() === "module" || tiiny) {              // C-249: the Tiiny's voice first
          const m = await fromModule(text, recipe);
          if (m && String(m.provider ?? "").startsWith("tiiny:") && typeof m.audioBase64 === "string")
            try { voiceBank?.put(bankKey, Buffer.from(m.audioBase64, "base64"), String(m.provider)); } catch { /* not kept */ }
          if (m) return { ...m, final: isFinal(m, true), generation };
          const r = await n8n(ecfg, "daemon/voice", line);
          return { ...r, final: false, generation };
        }
        const r = await n8n(ecfg, "daemon/voice", line);
        if (!r.error && r.audioBase64) return { ...r, final: !recipe, generation };
        const m = await fromModule(text, recipe);
        return m ? { ...m, final: false, generation } : r;
      };
      // C-700: what any mind answered, as it may be said; n8n's comes here unread, and its voice is made of its own words
      const talkOn = async (p: ReturnType<typeof talkPayload>, chat?: () => Turn[]) => fitTalk(await thought(p, chat), async (line) => {
        if (!p.speak) return {};
        const v = await readAloud(line, voiceFor(ecfg, store, deviceId).recipe);
        return typeof v.audioBase64 === "string" ? { audioBase64: v.audioBase64, audioMime: v.audioMime ?? "audio/wav" } : {};
      }, p.text);
      // C-749: a daemon speaking for Hermes's plugin, in its own voice (the recipe its trainer set, else its type's), as an m4a --
      // here, because readAloud is. Under /api/hermes/*'s gate above (that block lets this one path through to here)
      if (req.method === "POST" && path === "/api/hermes/speak") {
        const b = await body(req), species = typeof b.species === "number" ? b.species : NaN;
        const text = typeof b.text === "string" ? b.text.replace(/\s+/g, " ").trim() : "";
        if (!text || text.length > 300) return send(res, 400, { error: "a line to speak is one to 300 characters" });   // DRAFT
        const here = species === ROVERBYTE || awayNow(ecfg).some((d) => d.species === species), row = SPECIES[String(species)];
        if (!here || !row) return send(res, 404, { error: "that daemon is not sent to the companion" });   // DRAFT
        const recipe = voiceRecipe({ types: row.types, category: row.category, species }, null, store.getSetting(`voice.recipe.${species}`) ?? "");
        // C-762: what is in braces is answered, as the common persona has the daemon, and the answer said. {own: true}
        // (the trainer, alone with it) has its whole card; anyone else, nothing of the trainer's days, goals or dreams
        let line = text;
        if (/[{}]/.test(text)) {
          const d = b.own === true ? awayNow(ecfg).find((x) => x.species === species) : undefined;
          const facts: PersonaFacts = { ...((d && personaCard(ecfg, store, d.personality >>> 0)) || { ...speciesFacts(species, "", ecfg.edition), day: dayFacts() }),
                                        met: metOf(hostOf(ecfg).save.read(), species) };
          const system = systemOf(personaOf(facts, { roomy: true, person: b.own === true ? undefined : "your trainer, who is not the one asking" }), SAY_HOW);
          const think = async (ask: string) => {
            const said = await textThink(system, [], ask).catch(() => "");
            if (said.trim() || !house.any) return said;
            const r = await house.talk({ text: ask, history: [], daemon: { nickname: facts.nickname }, speak: false, fixed: { setup: system, question: ask } }, null).catch(() => null);
            return r?.answer ?? "";
          };
          line = (await sayLine(text, think)) ?? "";
          if (!line) return send(res, 502, { error: "no mind answered" });   // DRAFT
        }
        const v = await readAloud(line, recipe).catch(() => ({} as Record<string, unknown>));
        if (typeof v.audioBase64 !== "string" || !v.audioBase64) return send(res, 502, { error: "no voice answered" });   // DRAFT
        const raw = new Uint8Array(Buffer.from(v.audioBase64, "base64"));
        const out = await speechAnswer(raw, (a, i, o, w) => MESH.ffmpeg(a, i, o, w));
        if (!out) return send(res, 502, { error: "the voice could not be made an m4a" });   // DRAFT
        return send(res, 200, { mime: out.mime, audioBase64: Buffer.from(out.bytes).toString("base64") });
      }
      // who is talking: the device by its own name (C-80), else the phone, else this machine
      const who = validDeviceId(deviceId) ? deviceId : phone ? "phone" : "here";
      const deleted = chats.deleted();                           // C-795: a conversation deleted while this is thought about: it is not told again
      const remember = (b: Record<string, any>, r: Record<string, unknown>, hold = true) => {   // hold: C-795, false for a turn in mind already
        const said = typeof r.heard === "string" && r.heard ? r.heard : typeof b.text === "string" ? b.text : "";
        if (typeof r.answer === "string" && r.provider !== "written" && chats.deleted() === deleted) talks.add(who, said, r.answer);   // C-700: the written line is not its own words
        if (hold && typeof r.answer === "string" && said) try { workingMind(ecfg, store, deviceId)?.fromTalk(said); } catch { /* not held */ }   // C-469
        if (robot && typeof r.answer === "string" && said) {                                     // C-572: in a body, it learns from what is said to it
          const w = learnedFor(ecfg, store, deviceId);
          if (w) w.keep(heardIn(w.l, said, r.answer, new Date().toLocaleDateString("en-CA")));
        }
        return r;
      };
      // C-795: a spoken turn kept for the daemon carried as it was said -- `keptFor`, whose it is; null, no daemon is carried, so
      // none is kept; absent, the save could not be read, or there was no answer: the phone keeps it by /api/chat/keep
      const keepsTalk = (turn: string, b: Record<string, any>) => {
        try {
          const at = new Date().toISOString(), { held, read } = textHeld(ecfg), p = read ? carriedDaemon(ecfg, store, deviceId)?.personality : undefined;
          const d = p === undefined ? undefined : held.find((x) => x.personality === p >>> 0 && isOut(x)), was = d && chats.forgets(d.personality);
          const past = d && (() => { try { return chats.history(d.personality, turn).map(({ said, answer }) => ({ said, answer })); } catch { return []; } });
          const keep = (r: Record<string, unknown>): Record<string, unknown> => {
            const said = saidOf(r.heard || b.text);
            if (!read || r.error || !said || typeof r.answer !== "string" || !r.answer.trim()) return remember(b, r);
            if (!d) return { ...remember(b, r), keptFor: null };
            if (chats.forgets(d.personality) !== was) return { ...r, keptFor: null };   // deleted while it was thought about: answered, and let go
            let fresh = true;
            try { chats.meet(d); fresh = chats.keep(d.personality, turn, said, r.answer, at); }
            catch { return remember(b, r); }                     // a talk is never lost to its keeping
            return { ...remember(b, r, fresh), keptFor: chats.whose(turn) };
          };
          return { past, keep };
        } catch { return null; }
      };
      // A handheld's answer: the words, and its voice as a link to 16 kHz PCM it streams into its speaker (ai/voice.ts).
      const forDevice = async (r: Record<string, unknown>) => {
        let audio: string | null = null, ms = 0;
        if (typeof r.audioBase64 === "string" && r.audioBase64) {
          const raw = Buffer.from(r.audioBase64, "base64"), quick = devicePcmOf(raw);   // C-180: a WAV needs no ffmpeg
          const pcm = quick ? Buffer.from(quick) : await toDevicePcm(raw);
          if (pcm) { audio = `/api/device/voice/${voices.put(pcm)}`; ms = Math.round(pcm.length / 2 / DEVICE_RATE * 1000); }
        }
        return { answer: r.answer ?? null, heard: r.heard ?? null, provider: r.provider ?? null, error: r.error ?? null, audio, ms,
                 ...(r.command !== undefined ? { command: r.command } : {}) };   // C-244: the watch acts on it, then says answer
      };
      // Whatever was recorded (the phone's AAC, the handheld's WAV) goes on as a 16 kHz WAV, so speech to text is sent one kind.
      const heardAs = async (audio: Buffer, mime: string) => {
        const quick = devicePcmOf(audio);                    // C-180: a WAV (the handhelds') is made 16 kHz here, no ffmpeg
        if (quick) return { audioBase64: wavOf(Buffer.from(quick)).toString("base64"), audioMime: "audio/wav" };
        const w = await asWav(audio);
        return w ? { audioBase64: w.audio.toString("base64"), audioMime: w.mime } : { audioBase64: audio.toString("base64"), audioMime: mime };
      };
      // C-180: ?async=1 -- answered at once, {id}, and the answer fetched from GET /api/device/talk/<id> when it is ready;
      // without it the one request waits, as every board still does until the hardware lane moves it
      const later = !robot && url.searchParams.get("async") === "1";   // C-571: a body may not fetch one later, nor choose its mind (talkPayload)
      const answer = async (priority: number, work0: () => Promise<Record<string, unknown>>) => {
        const work = () => work0().then(phoneAudio);       // 2026-11-05: a WAV voice goes to the phone as MP3 (it plays .mp3 only)
        // C-319: what is waited on here is in no queue, and only a phone reports its own talks -- so a watch's command, its
        // talk (n8n's too) and a site's daemon are kept in the ledger as they are asked
        if (!later && phone && path !== "/api/ai/say") return send(res, 200, await work());
        if (!later) return send(res, 200, await seen(TASKS, { ...queuedAs(priority), device: path === "/api/ai/say" ? phone?.name ?? "a site" : who }, work,   // DRAFT
                                                     (r) => ({ by: r.provider, error: r.error })));
        return send(res, 202, { id: talkJobs.start(who, priority, work), status: "waiting" });
      };
      if (req.method === "GET" && path.startsWith("/api/device/talk/")) {
        const job = talkJobs.get(path.slice("/api/device/talk/".length));
        if (!job) return send(res, 404, { error: "that answer is gone; ask again" });
        return send(res, 200, { status: job.status, ahead: job.ahead ?? null, error: job.error ?? null, ...(job.result ?? {}) });
      }
      // C-244: INDEX, a spoken command -- read by the rules, else by the module's command prompt, checked against the list;
      // what it changes kept in the device's own settings (so the app shows it), and the line the watch says once it acts
      const asCommand = async (heard: string): Promise<Record<string, unknown>> => {
        const words = commandWords(heard) ?? "";
        let command = ruleCommand(words), by = "rules";
        if (!command && words && house.any) {
          const q = commandQuestion(words);
          const r = await house.talk({ text: q, history: [], daemon: { nickname: "INDEX" }, speak: false, fixed: { setup: COMMAND_SETUP, question: q } }, null).catch(() => null);
          command = r ? checkCommand(r.answer) : null; by = r?.provider ?? "module";
        }
        const patch = commandPatch(command);
        if (patch && validDeviceId(deviceId)) { const s = setOwnSettings(store, deviceId, patch); if (typeof s === "string") command = null; }
        const answer = commandSaid(command, words, new Date(), deviceSettings(store, deviceId).hours);
        const v = await readAloud(answer).catch(() => ({} as Record<string, unknown>));
        return { answer, heard, command, provider: command ? `command:${by}` : "command",
                 ...(typeof v.audioBase64 === "string" ? { audioBase64: v.audioBase64, audioMime: v.audioMime ?? "audio/wav" } : {}) };
      };
      // C-229: ASK THE SUBTLE LAYER -- its line and a question back (the module says the line in its own words where it is,
      // the book's own sentence where it is not), or TWO VOICES' asking voice; heard first when it was spoken, and the whole
      // of what it says read aloud in the INDEX voice. The GUIDE, once found, sets some answers in the day's virtue (guideAside).
      // C-229: the GUIDE's part of the day -- now and then its answer ends on the day's virtue over its shadow (shown; the
      // voice says the answer only)
      // C-209: the GUIDE's answer kept to its page (guideask.ts keptToPage) -- said again in the INDEX voice when it changed
      const toPage = async (b: Record<string, any>, r: Record<string, unknown>): Promise<Record<string, unknown>> => {
        if (typeof r.answer !== "string" || !r.answer || r.error || typeof b.passages !== "function") return r;
        const q = String(r.heard ?? b.text ?? ""), kept = keptToPage(r.answer, b.passages(q), q, groundedIn);
        if (kept === r.answer) return r;
        const { audioBase64: _a, audioMime: _m, ...rest } = r;
        const v = b.speak === false || !r.audioBase64 ? {} : await readAloud(kept).catch(() => ({} as Record<string, unknown>));
        return { ...rest, answer: kept, provider: "book", ...(typeof v.audioBase64 === "string" ? { audioBase64: v.audioBase64, audioMime: v.audioMime ?? "audio/wav" } : {}) };
      };
      const withAside = (b: Record<string, any>, r: Record<string, unknown>): Record<string, unknown> => {
        if (typeof r.answer !== "string" || !r.answer || r.error) return r;
        const t = today(ecfg, store), aside = guideAside(String(r.heard ?? b.text ?? ""), t.day.cue ?? "", t.date);
        return aside ? { ...r, answer: `${r.answer} ${aside}` } : r;
      };
      const askSubtle = async (b: Record<string, any>): Promise<Record<string, unknown>> => {
        const save = hostOf(ecfg).save.read(), s = save ? readSubtle(save) : null;
        if (!s?.held) return { error: "Find THE SUBTLE LAYER first." };                               // DRAFT
        const t = today(ecfg, store), day = dayOf(t);
        let text = typeof b.text === "string" ? b.text.trim() : "";
        if (!text && typeof b.audioBase64 === "string" && house.any)
          text = (await house.transcribe(new Uint8Array(Buffer.from(b.audioBase64, "base64"))).catch(() => null)) ?? "";
        if (!text) return { error: "Nothing was heard." };                                             // DRAFT
        const a = answerOf(s, text.slice(0, 200), b.mode === "voices" ? "voices" : "ask", Number(b.turn) || 0, day, t.date);
        let provider = "book";                                                                         // whose words the line is
        if (a.mode === "ask" && house.any && talkProvider() === "module") {
          const r = await talkOn(talkPayload({ text, guide: subtlePages(s), book: "THE SUBTLE LAYER", speak: false })).catch(() => null);
          const page = subtleLine(s, text.slice(0, 200), t.date)?.page ?? "";
          if (r && !r.error && typeof r.answer === "string" && groundedIn(r.answer, page)) { a.line = r.answer.trim(); provider = String(r.provider ?? "module"); }
        }
        const said = a.mode === "voices" ? a.asking : `${a.line} ${a.back}`.trim();
        const v = b.speak === false ? {} : await readAloud(said).catch(() => ({} as Record<string, unknown>));
        return { ...a, heard: text, answer: said, provider, ...(typeof v.audioBase64 === "string" ? { audioBase64: v.audioBase64, audioMime: v.audioMime ?? "audio/wav" } : {}) };
      };
      // C-230: today's question answered aloud on the watch -- heard, and kept in the journal with the day and the centre
      const keepSpoken = async (b: Record<string, any>): Promise<Record<string, unknown>> => {
        const save = hostOf(ecfg).save.read();
        if (!save || !readSubtle(save).held) return { error: "Find THE SUBTLE LAYER first." };     // DRAFT
        const text = typeof b.audioBase64 === "string" && house.any
          ? (await house.transcribe(new Uint8Array(Buffer.from(b.audioBase64, "base64"))).catch(() => null)) ?? "" : "";
        const t = today(ecfg, store), k = keepAnswer(store, todaysQuestion(t.date, dayOf(t)), text);
        return typeof k === "string" ? { error: "Nothing was heard.", heard: text } : { heard: text, answer: "Kept, with the day and the centre." };   // DRAFT
      };
      if (req.method === "POST" && path === "/api/subtle/ask") {
        const b = await body(req);
        return answer(PRIORITY.inHand, async () => {
          if (typeof b.audioBase64 === "string" && b.audioBase64)
            Object.assign(b, await heardAs(Buffer.from(b.audioBase64, "base64"), String(b.audioMime ?? "audio/mp4")));
          return askSubtle(b);
        });
      }
      if (req.method === "POST" && path === "/api/ai/talk") {
        const b = await body(req);
        // C-795: a phone's `turn`, its id -- what is said aloud to the daemon it carries is kept in that daemon's CHAT, once.
        // A board's is not, even one a phone carries (?via=phone), nor what is asked of the GUIDE or a book
        const turn = phone && asked !== "phone" && !b.guide && !b.book ? turnId(b.turn) : null, kept = turn ? keepsTalk(turn, b) : null;   // kept null: it only talks
        const work = async (): Promise<Record<string, unknown>> => {
          if (typeof b.audioBase64 === "string" && b.audioBase64)
            Object.assign(b, await heardAs(Buffer.from(b.audioBase64, "base64"), String(b.audioMime ?? "audio/mp4")));
          if (b.guide === true && !asGuide(b)) return { error: "Find the GUIDE first." };            // C-209, DRAFT
          if (b.guide) return withAside(b, await toPage(b, await talkOn(talkPayload(b))));
          // C-795: the talk it sent may be of a conversation deleted since, which it has not heard of: ours in its place. An older app, with neither, has no CHAT
          if ((b.turn !== undefined || b.forgets !== undefined) && Number(b.forgets ?? 0) !== chats.deleted()) delete b.history;
          const r = await talkOn(talkPayload(b), kept?.past);
          return kept ? kept.keep(r) : remember(b, r);
        };
        const once = turn && kept ? () => spokenTurns.do(`${who} ${turn}`, work) : work;
        return answer(PRIORITY.inHand, b.turn === undefined ? once : async () => { const r = await once(); return { ...r, forgets: chats.deleted() }; });
      }
      // C-739: only HEARD -- what was said, put right against the lexicon (hotwords.ts), nothing thought or spoken and never
      // kept in the daemon's talk. TALK's wave asks this where the phone cannot hear for itself, so it can read the first
      // word ("paint ...", "sing about ...", "open ...") before deciding whether it is a conversation at all.
      if (req.method === "POST" && path === "/api/ai/hear") {
        const b = await body(req);
        if (typeof b.audioBase64 !== "string" || !b.audioBase64) return send(res, 400, { error: "Nothing to hear." });   // DRAFT
        if (!house.any) return send(res, 503, { error: "Nothing in the house can hear just now." });                       // DRAFT
        return answer(PRIORITY.inHand, async () => {
          const w = await heardAs(Buffer.from(b.audioBase64, "base64"), String(b.audioMime ?? "audio/mp4"));
          const heard = ((await house.transcribe(new Uint8Array(Buffer.from(w.audioBase64, "base64")), undefined, b.ring === "home").catch(() => null)) ?? "").trim();
          return heard ? { heard } : { error: "Nothing was heard." };                                                       // DRAFT
        });
      }
      // C-586 (the user, 2026-11-26: "press and hold to ask a question with the MARK or root as context"): a question about
      // one MARK or root, spoken or typed -- heard first where it was spoken, then asked with that MARK's or root's own words
      // before it, answered by whoever answers a talk, never spoken here (the app asks the INDEX voice for the answer, so
      // its dots can show thinking, then the voice being made). Kept out of the daemon's talk. DRAFT.
      if (req.method === "POST" && path === "/api/ai/ask-about") {
        const b = await body(req);
        const kind = b.about?.kind === "root" ? "root" : b.about?.kind === "mark" ? "mark" : null, i = Number(b.about?.i);
        const M = marksJson as unknown as { marks: { title: string; lesson: string[] | null }[]; understandings: { name: string; lesson: string[] | null }[] };
        const it = kind === "mark" ? M.marks[i] : kind === "root" ? M.understandings[i] : undefined;
        if (!it || !Number.isInteger(i)) return send(res, 400, { error: "about: {kind: mark or root, i}" });
        return answer(PRIORITY.inHand, async () => {
          if (typeof b.audioBase64 === "string" && b.audioBase64)
            Object.assign(b, await heardAs(Buffer.from(b.audioBase64, "base64"), String(b.audioMime ?? "audio/mp4")));
          const asked = typeof b.text === "string" ? b.text.trim().slice(0, 400) : "";
          if (!asked) return { error: "Nothing was heard. Hold, ask, then let go." };   // DRAFT
          const name = "title" in it ? it.title : it.name, words = (it.lesson ?? []).join(" ").replace(/\s+/g, " ").slice(0, 900);
          const what = kind === "mark" ? "the MARK" : "the root";
          // the house's quick thinker, with the MARK or root as its whole brief -- a daemon's talk brings its own day and
          // persona, and answered about the weather (2026-11-30); the talk only when no thinker is home
          if (house.any) {
            const w = ledgered({ kind: "work", title: `a question asked of ${name}`, quick: true });   // DRAFT
            const system = `You are the INDEX of DAEMONS, speaking for ${what} ${name}. This is what it teaches:\n${words}\n` +
                           "Answer the player's question in two or three plain sentences, from what it teaches and in its spirit. " +
                           "No lists, no headings, nothing about the weather or the day.";
            const t = safeAnswer(await w.write(system, asked, 260).catch(() => null));   // C-700
            w.end(t?.trim() ? "done" : "failed", t?.trim() ? {} : { error: "no answer came" });
            if (t?.trim()) return { heard: asked, answer: t.trim(), provider: writerNow() ?? "the house", error: null };
          }
          const text = `You are asked about ${what} ${name}. What it teaches: ${words.slice(0, 700)}\n` +
                       `Answer this, in two or three sentences, from what it teaches: ${asked}`;
          const r = await talkOn({ ...talkPayload({ text, speak: false }), history: [] });
          return { heard: asked, answer: r.answer ?? null, provider: r.provider ?? null, error: r.error ?? null };
        });
      }
      // C-190 (the user, 2026-11-12, by multiple choice): THE HUB card's TRY THE AI -- one line through whoever answers
      // first, timed, and who answered. Never kept in the daemon's talk (no remember) and never spoken. DRAFT
      if (req.method === "POST" && path === "/api/ai/try") {
        const b = await body(req);
        const said = typeof b.text === "string" && b.text.trim() ? b.text.trim().slice(0, 200) : "Say hello in one short sentence.";
        return answer(PRIORITY.inHand, async () => {
          const t0 = Date.now(), r = await talkOn({ ...talkPayload({ text: said, speak: false }), history: [] });
          return { said, answer: r.answer ?? null, provider: r.provider ?? null, error: r.error ?? null, ms: Date.now() - t0 };
        });
      }
      // E-29 (EUDAIMONIA; the user, 2026-11-25, DAEMONS FRM/README.md "The dashboard's daemons speak"): any daemon's words in
      // its own persona -- personaOf from its species (its telling and its record), the HOW and what it knows said by the
      // caller -- so a lane's daemon on the dashboard is the same daemon the companion talks with. Thought by the house's
      // own thinkers only, the Tiiny and then the hub's board, never n8n's: a public page asks it. Its voice is
      // /api/ai/speak's {voice: "daemon:<species>"}. Never kept in a talk. {species, nickname?, how, about, ask?, tokens?, patient?,
      // history?: [{said, answer}] (T-662: a conversation the caller keeps), side?: "work" with lane? (DAEBOOK: THE MASK)}
      if (req.method === "POST" && path === "/api/ai/say") {
        const b = await body(req), species = Number(b.species);
        const how = typeof b.how === "string" ? b.how.trim().slice(0, 2000) : "", about = typeof b.about === "string" ? b.about.trim().slice(0, 8000) : "";
        if (!Number.isInteger(species) || !SPECIES[String(species)] || !how)
          return send(res, 400, { error: "say {species, how, about?, ask?}: a daemon of the INDEX, and how it is to answer" });
        const me = speciesFacts(species, typeof b.nickname === "string" ? b.nickname : "", ecfg.edition);
        // DAEBOOK stage 3.1: ON THE CLOCK the same mind wears THE MASK (psyche/mask.ts); a lane's mood, read and not kept, leaks through
        // THE DIALECT (psyche/dialect.ts; Chris 2026-12-14: light, all three layers): every daemon talks it, lightly, unless
        // the caller asks for plain words ({dialect: false}); a lane's mood, read and not kept, sets its cadence today
        const side = b.side === "work" ? "work" as const : "life" as const, plainAsked = b.dialect === false;
        const lane = typeof b.lane === "string" && LANE_NAME.test(b.lane) ? b.lane : "";
        const types: string[] = Array.isArray(SPECIES[String(species)]?.types) ? SPECIES[String(species)].types : [];
        const kept = lane ? keptFromJson(store.getSetting(`mind.lane.${lane}`)) : null;
        const mood = kept ? laneLitMind(kept, natureOfSpecies(species), laneWho(lane, types), [], Date.now()).state.mood : null;
        let worn = plainAsked ? how : `${dialectWords({ nature: natureOfSpecies(species), types, mood, side })}\n\n${how}`;
        if (side === "work") worn = `${maskWords(natureOfSpecies(species), mood)}\n\n${worn}`;
        const setup = systemOf(personaOf(me, { roomy: true, person: "the people who read the site's dashboard" }),
                               about ? `${worn}\n\nWhat you know just now:\n${about}` : worn);
        const ask = typeof b.ask === "string" && b.ask.trim() ? b.ask.trim().slice(0, 600) : "Say it now.";
        const patient = b.patient === true;   // C-763: nobody is waiting on it (a letter), so the thinker and not the quick one, and time to think
        const tokens = Math.max(40, Math.min(patient ? 1200 : 600, Math.round(Number(b.tokens) || 160)));
        // T-662 (DAEMONS' COPILOT in Redmine): a conversation so far, its last six turns, so the daemon answers in one
        const history = (Array.isArray(b.history) ? b.history : []).slice(-6)
          .filter((t: unknown) => t && typeof (t as { said?: unknown }).said === "string" && typeof (t as { answer?: unknown }).answer === "string")
          .map((t: { said: string; answer: string }) => ({ said: t.said.slice(0, 2000), answer: t.answer.slice(0, 2000) }));
        return answer(patient ? PRIORITY.chatter : PRIORITY.inHand, async () => {
          const r = await thinkAs(setup, ask, history, tokens, patient, me.nickname);
          // light means light: a piece that overdid the dialect is asked once more, plainer (spec section 3)
          if (plainAsked || !("answer" in r) || typeof r.answer !== "string" || !overdone(r.answer, side)) return r;
          const again = await thinkAs(setup, PLAINER, [...history, { said: ask, answer: r.answer }], tokens, patient, me.nickname);
          return "answer" in again && typeof again.answer === "string" && again.answer.trim() ? again : r;
        });
      }
      // CALLOW SCHOOL stage 4 (DAEMONS apps-suite plan): a teacher's words, in the house style (lifemanagement/teaching.ts).
      // POST {species, nickname?, ask, ...}: ask "syllabus" {subject, plan?, part?} -> {plan}; "lesson" {course, module,
      // lesson} -> {lesson}; "paper" {course, lessons, size, shorts} -> {questions}; "mark" {question, key, given} -> {right};
      // "chat" {briefing, said, history?, exam?} -> {answer, lesson}. Words only: the site keeps the course and every mark.
      if (req.method === "POST" && path === "/api/ai/school") {
        const b = await body(req), species = Number(b.species), kind = String(b.ask ?? "");
        if (!Number.isInteger(species) || !SPECIES[String(species)] || !SCHOOL_ASKS.includes(kind))
          return send(res, 400, { error: `school {species, ask: ${SCHOOL_ASKS.join("|")}}` });
        if (kind === "chat" && b.exam === true) return send(res, 409, { error: "The teacher is closed during an exam." });   // DRAFT
        const me = speciesFacts(species, typeof b.nickname === "string" ? b.nickname : "", ecfg.edition);
        const recipe = houseRecipe(me.nickname, natureOfSpecies(species));
        const t = schoolTask(kind, b);
        if (!t) return send(res, 400, { error: "that ask is missing what it needs" });            // DRAFT
        const setup = systemOf(personaOf(me, { roomy: true, person: "a learner at CALLOW SCHOOL" }), `${recipe}\n\n${t.how}`);
        const history = kind === "chat" ? (Array.isArray(b.history) ? b.history : []).slice(-6)
          .filter((x: unknown) => x && typeof (x as { said?: unknown }).said === "string" && typeof (x as { answer?: unknown }).answer === "string")
          .map((x: { said: string; answer: string }) => ({ said: x.said.slice(0, 2000), answer: x.answer.slice(0, 2000) })) : [];
        return answer(PRIORITY.chatter, async () => {
          const r = await schoolThink(setup, t.ask, history, t.tokens, t.read, me.nickname);
          return "error" in r ? { error: r.error } : { ...r.value, provider: r.by, rung: r.rung };
        });
      }
      // EUDAIMONIA SOCIAL stage 3: a lane's daemon's mind (psyche/lanemind.ts), kept as mind.lane.<lane>. GET ?species=N reads
      // it; POST {species, events: [{kind, at, why?, tags?}], bonds?: {partner?, family?}} folds in what happened in SOCIAL (only
      // kinds the core's PUSHES name; FAMILIES stage 3: the bonds SOCIAL keeps, 0..10). A lane's daemon of another species is a
      // new mind. Answers {state}.
      if (path.startsWith("/api/mind/lane/") && (req.method === "GET" || req.method === "POST")) {
        const lane = path.slice("/api/mind/lane/".length);
        if (!LANE_NAME.test(lane)) return send(res, 404, { error: "no such lane" });   // DRAFT
        const b = req.method === "POST" ? await body(req) : {};
        const species = Number(req.method === "POST" ? b.species : url.searchParams.get("species"));
        if (!Number.isInteger(species) || !SPECIES[String(species)]) return send(res, 400, { error: "a lane's mind needs its daemon: species, of the INDEX" });   // DRAFT
        const now = Date.now(), key = `mind.lane.${lane}`;
        // T-831: felt through its memory, kept beside the mind ({mind, memory}; a bare mind kept before reads with none)
        const types: string[] = Array.isArray(SPECIES[String(species)]?.types) ? SPECIES[String(species)].types : [];
        const { kept, state } = laneLitMind(keptFromJson(store.getSetting(key)), natureOfSpecies(species), laneWho(lane, types), laneEvents(b.events, now), now,
          undefined, laneBonds(b.bonds));
        store.setSetting(key, JSON.stringify(kept));
        return send(res, 200, { lane, species, state });
      }
      // EUDAIMONIA SOCIAL stage 3: a picture for a post. POST {species, scene, self?} -> {id}; GET .../<id> -> {state, error?};
      // GET .../<id>.png the picture once done.
      if (req.method === "POST" && path === "/api/ai/social/picture") {
        const b = await body(req), species = Number(b.species);
        const scene = typeof b.scene === "string" ? b.scene.replace(/\s+/g, " ").trim().slice(0, 600) : "";
        if (!Number.isInteger(species) || !SPECIES[String(species)] || !scene) return send(res, 400, { error: "a picture {species, scene, self?}" });   // DRAFT
        return send(res, 202, { id: socialPicture(species, scene, b.self === true) });
      }
      if (req.method === "GET" && path.startsWith("/api/ai/social/picture/")) {
        const rest = path.slice("/api/ai/social/picture/".length), png = rest.endsWith(".png"), id = png ? rest.slice(0, -4) : rest;
        if (png) {
          if (!existsSync(socialFile(id))) return send(res, 404, { error: "no such picture" });   // DRAFT
          res.writeHead(200, { "content-type": "image/png", "cache-control": "private, max-age=86400" });
          return void res.end(readFileSync(socialFile(id)));
        }
        const j = SOCIAL_JOBS.get(id) ?? (existsSync(socialFile(id)) ? { state: "done" as const } : null);
        if (!j) return send(res, 404, { error: "no such picture, or the hub restarted while it painted" });   // DRAFT
        return send(res, 200, { id, state: j.state, ...("error" in j && j.error ? { error: j.error } : {}) });
      }
      // C-795: CHAT (damagotchi/chat.ts) -- a written conversation with each daemon out. A paired phone's or the site's
      if (path === "/api/chats" || path === "/api/chat" || path.startsWith("/api/chat/")) {
        if (board) return send(res, 403, { error: "a chat is the paired phone's and the site's" });   // DRAFT
        const { held, rec, read } = textHeld(ecfg), of = (p: number) => held.find((d) => d.personality === p);
        const quiet = { error: "no mind is answering right now", code: "quiet" };                    // DRAFT
        const gone = () => read ? send(res, 404, { error: "that daemon is not with you", code: "gone" })   // DRAFT
          : send(res, 503, { ...quiet, error: "the save could not be read just now" });               // DRAFT: only a save that was read says who is gone
        if (req.method === "GET" && path === "/api/chats") return send(res, 200, { chats: chats.list(held, read) });
        if (req.method === "GET" && path === "/api/chat") {
          const num = (k: string) => { const v = url.searchParams.get(k); return v !== null && /^\d{1,15}$/.test(v) ? Number(v) : null; };
          const p = daemonId(num("daemon")), before = num("before");
          if (p === null || (before === null && url.searchParams.has("before"))) return send(res, 400, { error: "a chat is read by {daemon, before?}" });
          const d = of(p) ?? (read ? null : p);
          return d !== null ? send(res, 200, chats.page(d, before ?? undefined)) : gone();
        }
        if (req.method === "POST" && path === "/api/chat/forget") {
          const p = daemonId((await body(req)).daemon);
          if (p === null) return send(res, 400, { error: "forget takes {daemon}" });
          talks.clear();                                         // and what was said aloud lately, to any: a device may have changed whose it is since
          const forgot = chats.forget(p);
          return send(res, 200, { forgot, forgets: chats.deleted() });
        }
        if (req.method === "POST" && path === "/api/chat/keep") {
          const b = await body(req), p = daemonId(b.daemon), turn = turnId(b.turn), said = saidOf(b.said);
          if (p === null || !turn || !said || typeof b.answer !== "string" || !b.answer.trim()) return send(res, 400, { error: "keep takes {daemon, turn, said, answer, at}" });
          const d = of(p);
          if (!d) return gone();
          chats.meet(d);
          const kept = chats.keep(p, turn, said, b.answer, b.at);
          if (kept && typeof b.at === "string" && new Date(b.at).toDateString() === new Date().toDateString())   // held in mind, if it was today's
            try { store.workingMemory(p).fromTalk(said); } catch { /* not held */ }
          return send(res, 200, { kept });
        }
        if (req.method === "POST" && path === "/api/chat/say") {
          const b = await body(req), p = daemonId(b.daemon), turn = turnId(b.turn), text = saidOf(b.text);
          if (p === null || !turn || !text) { askedEmpty(b); return send(res, 400, { error: "say takes {daemon, text, turn}" }); }
          const whose = chats.whose(turn), kept = chats.kept(turn), d = of(p);
          if (whose !== null && whose !== p) return send(res, 400, { error: "that turn is another daemon's" });
          if (kept) return send(res, 200, kept);
          if (whose === null && !d) return gone();
          if (whose === null && !isOut(d!)) return send(res, 409, { error: "it is home, in the game", code: "home" });   // DRAFT
          if (d) chats.meet(d);
          const work = async (): Promise<Record<string, unknown>> =>
            await chats.say(p, turn, text, async () => d ? thinkChat(chatMinds(ecfg, d, rec.get(p), text), text) : null,
                            () => store.workingMemory(p).fromTalk(text))
              ?? quiet;
          if (later) return send(res, 202, { id: talkJobs.start(who, PRIORITY.inHand, work), status: "waiting" });
          const r = await seen(TASKS, { kind: "talk", title: "a daemon asked in writing", device: phone?.name ?? "a site" }, work, (x) => ({ by: x.by, error: x.error }));   // DRAFT
          return send(res, r.code === "quiet" ? 503 : 200, r);
        }
        return send(res, 404, { error: "not found" });
      }
      // C-329: words dictated on a watch -- its recording heard, and the words handed back, nothing answered (the opening of
      // a dialogue between two daemons, said on the wrist rather than typed)
      if (req.method === "POST" && path === "/api/device/hear") {
        const audio = await rawBody(req);
        if (!audio || audio.length < 44) return send(res, 400, { error: "hear takes a recording (up to 2 MB)" });
        if (!house.any) return send(res, 503, { error: "nothing here can hear yet" });                              // DRAFT
        return answer(PRIORITY.inHand, async () => {
          const b: Record<string, any> = await heardAs(audio, String(req.headers["content-type"] ?? "audio/wav"));
          const heard = typeof b.audioBase64 === "string"
            ? ((await house.transcribe(new Uint8Array(Buffer.from(b.audioBase64, "base64"))).catch(() => null)) ?? "").trim() : "";
          return heard ? { heard } : { error: "Nothing was heard." };                                                 // DRAFT
        });
      }
      if (req.method === "POST" && path === "/api/device/talk") {     // C-66: a handheld's recording, raw
        const audio = await rawBody(req);
        if (!audio || audio.length < 44) return send(res, 400, { error: "talk takes a recording (up to 2 MB)" });
        const mime = String(req.headers["content-type"] ?? "audio/wav");
        const guide = url.searchParams.get("guide") === "1";            // C-209: ASK THE GUIDE, from the watch
        const subtle = url.searchParams.get("subtle") === "1";          // C-229: ASK THE SUBTLE LAYER, from the watch
        return answer(PRIORITY.inHand, async () => {
          const b: Record<string, any> = await heardAs(audio, mime);
          if (subtle && url.searchParams.get("today") === "1") return forDevice(await keepSpoken(b));   // C-230: today's answer, aloud
          if (subtle) return forDevice(await askSubtle({ ...b, mode: url.searchParams.get("mode") === "voices" ? "voices" : "ask",
                                                         turn: Number(url.searchParams.get("turn")) || 0 }));
          if (!guide) {
            // C-244: heard first where the hub's module can hear (in ten seconds, or as before) -- words that begin INDEX are
            // a command for the watch, not a word to the daemon
            const words = house.any && typeof b.audioBase64 === "string"
              ? await Promise.race([house.transcribe(new Uint8Array(Buffer.from(b.audioBase64, "base64"))).catch(() => null),
                                    new Promise<null>((r) => setTimeout(() => r(null), 10_000))]) : null;
            if (words && commandWords(words) !== null) return forDevice(await asCommand(words));
            if (words) return forDevice(remember({}, { ...await talkOn(talkPayload({ text: words })), heard: words }));
            const r = remember({}, await talkOn(talkPayload(b)));
            if (typeof r.heard === "string" && commandWords(r.heard) !== null) return forDevice(await asCommand(r.heard));   // heard by n8n
            return forDevice(r);
          }
          if (!asGuide(b)) return { error: "Find the GUIDE first." };                                 // DRAFT
          const r = await talkOn(talkPayload(b));
          return forDevice(withAside(b, await toPage(b, { ...r, heard: r.heard ?? b.text })));   // heard by the module, where the watch sent a recording
        });
      }
      // ---- C-212: a meeting, from the watch's RECORD to its write-up -------------------------------------------------------
      // The recording comes in parts (half a minute of 16 kHz WAV each), kept on disk beside the database (meetings/<id>/<n>.wav)
      // and heard one by one as they arrive; when every part is heard and the meeting has ended, it is written up. All on
      // the hub's module (hearing and thinking); without one it waits, failed, to be tried again (POST /api/meeting/retry).
      const meetDir = (id: number) => join(dirname(cfg.database), "meetings", String(id));
      const meetWho = (device: string) => { const d = deviceState(ecfg, store, new Date(), device).daemon;
        return d ? { nickname: d.nickname, name: d.name, types: (d.types as string[]).join("/") } : { nickname: "your daemon" }; };
      const meetHear = async (id: number, n: number) => {
        const f = join(meetDir(id), `${n}.wav`);
        if (!existsSync(f)) return;
        const words = await house.transcribe(new Uint8Array(readFileSync(f)));
        if (words === null) { setState(store, id, "failed", "No module can hear: the hub's module is needed."); return; }   // DRAFT
        partHeard(store, id, n, words);
        await meetWriteIfReady(id);
      };
      const meetWriteIfReady = async (id: number) => {
        const m = meetingOf(store, id);
        if (!m || !allHeard(m) || m.state !== "hearing") return;
        const w = ledgered({ kind: "meeting", title: "a meeting written up", device: m.device });   // C-319 next, DRAFT
        try {
          const told = persp(w, "meetings");   // C-588: each side heard, then the whole
          await writeUp(store, id, async (system, user, most) => {
            const t = await told(system, user, most);
            if (t === null) throw new Error("No module can write: the hub's module is needed.");   // DRAFT
            return t;
          }, meetWho(m.device));
          w.end(meetingOf(store, id)?.state === "failed" ? "failed" : "done");
        } catch (e) { w.end("failed", { error: (e as Error)?.message?.slice(0, 120) }); throw e; }
        meetTidy();
      };
      // the recordings kept to 1.5 GB: the oldest meetings' audio goes first (their words stay)
      const meetTidy = () => {
        const root = join(dirname(cfg.database), "meetings");
        if (!existsSync(root)) return;
        const size = (d: string) => readdirSync(d).reduce((t, f) => t + statSync(join(d, f)).size, 0);
        const ids = readdirSync(root).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
        let total = ids.reduce((t, i) => t + size(join(root, String(i))), 0);
        for (const i of ids) {
          if (total <= 1.5 * 1024 ** 3) break;
          const d = join(root, String(i)); total -= size(d);
          for (const f of readdirSync(d)) unlinkSync(join(d, f));
          audioGone(store, i);
        }
      };
      if (req.method === "POST" && path === "/api/device/meeting/start") {
        const m = startMeeting(store, validDeviceId(deviceId) ? deviceId : "here", meetWho(deviceId).nickname);
        mkdirSync(meetDir(m.id), { recursive: true });
        return send(res, 200, { id: m.id });
      }
      if (req.method === "POST" && path === "/api/device/meeting/part") {
        const id = Number(url.searchParams.get("id")), n = Number(url.searchParams.get("n"));
        // at most four hours of half-minute parts, and a meeting's recordings at most 500 MB, refused as they come
        if (!meetingOf(store, id) || !Number.isInteger(n) || n < 0 || n >= 480) return send(res, 404, { error: "no such meeting, or past four hours" });
        if (existsSync(meetDir(id)) && readdirSync(meetDir(id)).reduce((t, f) => t + statSync(join(meetDir(id), f)).size, 0) > 500 * 1024 ** 2)
          return send(res, 413, { error: "this meeting's recording is full" });                                              // DRAFT
        const wav = await rawBody(req);
        if (!wav || wav.length < 44) return send(res, 400, { error: "a part is a WAV of up to 2 MB" });
        mkdirSync(meetDir(id), { recursive: true });
        writeFileSync(join(meetDir(id), `${n}.wav`), wav);
        meetTidy();                                                     // kept to its limit as it comes, not only after a write-up
        meetHear(id, n).catch((e) => setState(store, id, "failed", (e as Error).message));   // heard in the background
        return send(res, 200, { ok: true });
      }
      if (req.method === "POST" && path === "/api/device/meeting/end") {
        const b = await body(req), id = Number(b.id);
        if (!endMeeting(store, id, Number(b.parts) || 0, new Date(), Array.isArray(b.lost) ? b.lost.map(Number) : [])) return send(res, 404, { error: "no such meeting" });
        markSame(store, id);                                  // C-697: the phone or an Omi heard it too
        meetWriteIfReady(id).catch((e) => setState(store, id, "failed", (e as Error).message));
        return send(res, 200, { ok: true });
      }
      if (req.method === "GET" && path === "/api/device/meeting") {
        const mine = meetingsOf(store).filter((x) => x.device === deviceId || (phone !== null && !board));   // a board sees its own
        const m = url.searchParams.get("id") ? mine.find((x) => x.id === Number(url.searchParams.get("id"))) : mine[0];
        return m ? send(res, 200, meetingForWatch(m)) : send(res, 404, { error: "no meeting yet" });
      }
      if (req.method === "GET" && path === "/api/meeting/list") return send(res, 200, { meetings: meetingsOf(store) });   // the app's list (/api/meetings is C-60's: who was met nearby)
      if (req.method === "GET" && path === "/api/meeting/audio") {    // one part's recording, while it is kept
        const f = join(meetDir(Number(url.searchParams.get("id"))), `${Number(url.searchParams.get("n"))}.wav`);
        if (!existsSync(f)) return send(res, 404, { error: "that recording is gone" });
        const wav = readFileSync(f);
        res.writeHead(200, { "content-type": "audio/wav", "content-length": wav.length });
        return res.end(wav);
      }
      // C-316 (the user, 2026-11-10: "from the meetings tab you should be able to trigger one from the phone, or even import
      // from voice memo, it then does the same pipeline as the watch"): a whole recording -- the phone's own, or a voice memo
      // given to it -- sent as it is (m4a, mp3, wav...), up to 300 MB. Answered at once with its id; then made 16 kHz here
      // (ffmpeg), cut into the watch's half-minute parts, and heard and written up exactly as the watch's are.
      // ?from=phone|memo, ?at=<ms> when it began (a memo's own date), ?name= a memo's name until the write-up names it.
      const meetSource = (id: number) => join(meetDir(id), "source");
      // ?ended=<ms> instead of ?at: when a memo ended (its file's date) -- it began its length before that
      const meetCut = async (id: number) => {                 // the recording given, cut into parts and heard in turn
        const m = meetingOf(store, id), src = meetSource(id);
        if (!m || !existsSync(src)) return;
        const pcm = await toDevicePcm(readFileSync(src));
        if (!pcm || pcm.length < DEVICE_RATE) { setState(store, id, "failed", "That recording could not be read, or is under a second long."); return; }   // DRAFT
        const parts = partsOfPcm(pcm, DEVICE_RATE);
        parts.forEach((p, n) => writeFileSync(join(meetDir(id), `${n}.wav`), wavOf(Buffer.from(p))));
        unlinkSync(src);
        const ms = Math.round((Math.min(pcm.length, parts.length * DEVICE_RATE * 60) / (DEVICE_RATE * 2)) * 1000);
        const ended = meetEnded.get(id);                        // a memo's date is when it ended: it began its length before
        meetEnded.delete(id);
        if (ended) beganAt(store, id, new Date(ended.getTime() - ms));
        endMeeting(store, id, parts.length, ended ?? new Date(new Date(m.startedAt).getTime() + ms));
        markSame(store, id);                                  // C-697: the watch or another phone heard it too
        meetTidy();
        for (let n = 0; n < parts.length && meetingOf(store, id)?.state === "hearing"; n++) await meetHear(id, n);   // stopped by a failure, TRY AGAIN goes on
      };
      if (req.method === "POST" && path === "/api/meeting/import") {
        const asked = url.searchParams.get("from"), from = asked === "memo" || asked === "omi" ? asked : "phone";
        const when = (k: string) => { const t = Number(url.searchParams.get(k)); return Number.isFinite(t) && t > 0 && t <= Date.now() + 60_000 ? new Date(t) : null; };
        const ended = when("ended"), began = when("at") ?? ended ?? new Date();
        let audio = await rawBody(req, 300 * 1024 ** 2);
        if (!audio || audio.length < 1000) return send(res, 413, { error: "a recording is up to 300 MB" });   // DRAFT
        // C-697: an Omi's capture (its frames as the pendant sent them) made a WAV or an Ogg Opus stream first
        if (isCapture(audio)) {
          const media = mediaOfCapture(audio);
          if (!media) return send(res, 422, { error: "That Omi recording could not be read: no audio in a codec it should send." });   // DRAFT
          audio = Buffer.from(media.data);
        }
        const m = startMeeting(store, validDeviceId(deviceId) ? deviceId : "here", meetWho(deviceId).nickname, began, from,
                               (url.searchParams.get("name") ?? "").replace(/\.[a-z0-9]{2,4}$/i, ""));
        mkdirSync(meetDir(m.id), { recursive: true });
        writeFileSync(meetSource(m.id), audio);
        if (ended && !when("at")) meetEnded.set(m.id, ended);
        setState(store, m.id, "hearing");
        meetCut(m.id).catch((e) => setState(store, m.id, "failed", (e as Error).message));
        return send(res, 200, { id: m.id });
      }
      if (req.method === "POST" && path === "/api/meeting/retry") {   // heard again where it was not, then written up
        const id = Number((await body(req)).id), m = meetingOf(store, id);
        if (!m) return send(res, 404, { error: "no such meeting" });
        setState(store, id, "hearing");
        if (existsSync(meetSource(id))) {                      // C-316: a recording given that was never cut -- cut it now
          meetCut(id).catch((e) => setState(store, id, "failed", (e as Error).message));
          return send(res, 200, { ok: true });
        }
        (async () => { for (let n = 0; n < m.parts.length; n++) if (m.parts[n] === null) await meetHear(id, n); await meetWriteIfReady(id); })()
          .catch((e) => setState(store, id, "failed", (e as Error).message));
        return send(res, 200, { ok: true });
      }
      // ---- C-199 (5): a voice note -- the recording whole, heard on the hub's module, the words the note ------------------
      const noteWav = (id: number) => join(dirname(cfg.database), "voicenotes", `${id}.wav`);
      const noteHear = async (id: number) => {
        const f = noteWav(id);
        if (!existsSync(f)) return;
        const words = await house.transcribe(new Uint8Array(readFileSync(f)));
        noteHeard(store, id, words, "No module can hear: the hub's module is needed.");   // DRAFT
        if (words !== null) unlinkSync(f);                                     // heard: the words are the note
      };
      if (req.method === "POST" && path === "/api/device/voicenote") {
        const wav = await rawBody(req);
        if (!wav || wav.length < 44) return send(res, 400, { error: "a voice note is a WAV of up to 2 MB" });
        const said = Number(url.searchParams.get("at"));
        const n = newVoiceNote(store, validDeviceId(deviceId) ? deviceId : "here", Number.isFinite(said) && said > 0 ? new Date(said * 1000) : null);
        mkdirSync(dirname(noteWav(n.id)), { recursive: true });
        writeFileSync(noteWav(n.id), wav);
        noteHear(n.id).catch((e) => noteHeard(store, n.id, null, (e as Error).message));
        return send(res, 200, { id: n.id });
      }
      if (req.method === "GET" && path === "/api/voicenotes") return send(res, 200, { notes: voiceNotesOf(store) });
      if (req.method === "POST" && path === "/api/voicenote/retry") {
        const id = Number((await body(req)).id);
        noteHear(id).catch((e) => noteHeard(store, id, null, (e as Error).message));
        return send(res, 200, { ok: true });
      }
      if (req.method === "POST" && path === "/api/voicenote/forget") {
        const id = Number((await body(req)).id);
        if (existsSync(noteWav(id))) unlinkSync(noteWav(id));
        forgetVoiceNote(store, id);
        return send(res, 200, { ok: true });
      }
      // C-433: LEARNING's TUTOR -- a course made and its syllabus asked of the household's mind (the Tiiny first), proposed
      // for the person to accept, edit or decline; asked again; a lesson's words written when it is first opened. With no
      // mind, a course is made and everything is added by hand.
      if (req.method === "POST" && (path === "/api/learning/course" || path === "/api/learning/tutor")) {
        const b = await body(req);
        const c = path.endsWith("course") ? newCourse(store, b.subject) : store.life.px.item(String(b.course ?? ""));
        if (typeof c === "string") return send(res, 400, { error: c });
        if (!c || c.kind !== "course") return send(res, 404, { error: "no such course" });   // DRAFT
        if (!house.any) { tutorState(store, c.id, "none"); return send(res, 200, learningView(store)); }
        tutorState(store, c.id, "asking");
        const subject = String(c.fields.subject ?? c.title);
        const w = ledgered({ kind: "tutor", title: `a syllabus for ${subject.slice(0, 40)}` });   // DRAFT
        w.write(SYLLABUS_ASK, `The subject: ${subject}`, 900)
          .then((t) => {
            const syl = t ? readSyllabus(t) : [];
            if (!syl.length) { tutorState(store, c.id, "failed", "The tutor gave no syllabus this time. Ask again."); w.end("failed", { error: "no syllabus" }); return; }   // DRAFT
            proposeSyllabus(store, c.id, syl); w.end("done");
          }, (e) => { tutorState(store, c.id, "failed", (e as Error)?.message ?? "It could not be asked."); w.end("failed", { error: (e as Error)?.message?.slice(0, 120) }); });   // DRAFT
        return send(res, 200, learningView(store));
      }
      // C-433: a quiz's answers marked by THE TUTOR (for meaning, kindly), at most 45 s; plainly when it cannot
      if (req.method === "POST" && path === "/api/learning/quiz/answer" && house.any) {
        const b = await body(req), qs = quizQuestions(store, b.quiz);
        if (!qs) return send(res, 404, { error: "no such quiz" });                             // DRAFT
        const given = (Array.isArray(b.answers) ? b.answers : []).map((a: unknown) => String(a ?? "").slice(0, 300));
        const w = ledgered({ kind: "tutor", title: "a quiz marked", quick: true });             // DRAFT
        let marks: Mark[] | null = null;
        try {
          const t = await Promise.race([w.write(MARK_ASK, markAsk(qs, given), 300), new Promise<null>((r) => setTimeout(() => r(null), 45000))]);
          marks = t ? readMarks(t, qs.length) : null;
          w.end(marks ? "done" : "failed", marks ? undefined : { error: "no marks" });
        } catch (e) { w.end("failed", { error: (e as Error)?.message?.slice(0, 120) }); }
        const r = markQuiz(store, b.quiz, given, marks, marks ? "tutor" : "plain");
        return typeof r === "string" ? send(res, 400, { error: r }) : send(res, 200, { quiz: r });
      }
      if (req.method === "POST" && path === "/api/learning/lesson/write") {
        const id = String((await body(req)).id ?? ""), l = lessonOf(store, id);
        if (!l) return send(res, 404, { error: "no such lesson" });                           // DRAFT
        if (l.body || l.writing || !house.any) return send(res, 200, l);
        lessonWriting(store, id, true);
        const w = ledgered({ kind: "tutor", title: `the lesson ${l.title.slice(0, 40)}` });     // DRAFT
        w.write(LESSON_ASK, `The course: ${l.subject || l.course}. The module: ${l.module}. The lesson: ${l.title}.`, 500)
          .then((t) => { if (t && t.trim()) { lessonWritten(store, id, t); w.end("done"); } else { lessonWriting(store, id, false); w.end("failed", { error: "nothing written" }); } },
                (e) => { lessonWriting(store, id, false); w.end("failed", { error: (e as Error)?.message?.slice(0, 120) }); });
        return send(res, 200, lessonOf(store, id));
      }
      // C-433: a recipe page's link read -- fetched here (a phone alone cannot), its schema.org Recipe laid out to be kept.
      // Only a page on the open web: never this machine, the home network or the tailnet, and at most 3 MB, in 15 s.
      if (req.method === "POST" && path === "/api/recipes/read") {
        const raw = String((await body(req)).url ?? "").trim();
        let u: URL;
        try { u = new URL(raw); } catch { return send(res, 400, { error: "a recipe page's address, http or https" }); }   // DRAFT
        const host = u.hostname.toLowerCase();
        const near = /^(localhost|.*\.local|.*\.ts\.net|.*\.internal)$/.test(host) || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|0\.)/.test(host) || host.includes(":") || !host.includes(".");
        if (!/^https?:$/.test(u.protocol) || near) return send(res, 400, { error: "only a recipe page on the open web can be read" });   // DRAFT
        try {
          const stop = new AbortController(), t = setTimeout(() => stop.abort(), 15000);
          const r = await fetch(u, { signal: stop.signal, redirect: "follow", headers: { "user-agent": "DAEMONS-companion (recipe reader)", accept: "text/html" } });
          clearTimeout(t);
          const text = (await r.text()).slice(0, 3_000_000);
          const found = readRecipePage(text, u.toString());
          return found ? send(res, 200, { recipe: found }) : send(res, 422, { error: "no recipe was found on that page -- type it in instead" });   // DRAFT
        } catch (e) { return send(res, 502, { error: `the page did not answer (${(e as Error).message})` }); }   // DRAFT
      }
      if (req.method === "POST" && path === "/api/meeting/action") {  // C-432: an action item done, or open again -- {meeting, action, done}
        const b = await body(req);
        const m = actionDone(store, Number(b.meeting), Number(b.action), b.done !== false);
        return m ? send(res, 200, { meeting: m }) : send(res, 404, { error: "no such action item" });   // DRAFT
      }
      if (req.method === "POST" && path === "/api/meeting/forget") {  // the meeting and its recording, gone
        const id = Number((await body(req)).id);
        if (existsSync(meetDir(id))) for (const f of readdirSync(meetDir(id))) unlinkSync(join(meetDir(id), f));
        forgetMeeting(store, id);
        return send(res, 200, { ok: true });
      }
      if (req.method === "POST" && path === "/api/device/speak") {    // C-65: the carried daemon's INDEX entry, aloud
        // C-99: or any species' entry, {species} -- the Tab5's INDEX reads each one aloud as the phone's LISTEN does
        const b = await body(req);
        const told = ownTelling(ecfg, store, deviceId, b);   // C-303: {own: true} -- what it says of itself, in its own voice
        if (told) return answer(PRIORITY.reading, async () => forDevice({ ...await readAloud(told.text, told.recipe), answer: told.text }));
        // the user, 2026-10-28: or any words the device shows, {text} -- a dream read aloud on the watch
        const row = b.species !== undefined ? SPECIES[String(b.species)] : null;
        const text = typeof b.text === "string" && b.text.trim() ? b.text : row ? row.entry?.[ecfg.edition] : deviceState(ecfg, store, new Date(), deviceId).daemon?.entry;
        if (!text) return send(res, 400, { error: b.species !== undefined ? "no entry for that species" : "host a daemon to hear its entry" });
        // C-303: an INDEX entry is read in the device's voice; any other words in the reader's, as before
        // C-331 (2): {as: "daemon"} -- the words in the carried daemon's own voice (a dream it told, re-heard on the watch)
        const his = b.as === "daemon" ? voiceFor(ecfg, store, deviceId)?.recipe : undefined;
        const how = his ?? (typeof b.text === "string" && b.text.trim() ? undefined : store.getSetting("voice.recipe.entry") || ENTRY_VOICE);
        return answer(PRIORITY.reading, async () =>          // C-180: a reading -- the hub's Module LLM's first work
          forDevice({ ...await readAloud(entryLine(String(text)), how), answer: text }));
      }
      if (req.method === "GET" && path.startsWith("/api/device/voice/")) {
        const pcm = voices.get(path.slice("/api/device/voice/".length));
        if (!pcm) return send(res, 404, { error: "that voice is gone; ask again" });
        res.writeHead(200, { "content-type": "application/octet-stream", "content-length": pcm.length,
                             "x-sample-rate": String(DEVICE_RATE) });
        return res.end(pcm);
      }
      // C-317: a voice streamed -- what is made so far, then the rest as it comes (MP3, played as it arrives)
      if (req.method === "GET" && path.startsWith("/api/ai/voice/")) {
        const id = path.slice("/api/ai/voice/".length);
        if (!streams.has(id)) return send(res, 404, { error: "that voice is gone; ask again" });
        const whole = streams.whole(id);
        res.writeHead(200, { "content-type": "audio/mpeg", "cache-control": "no-store", "access-control-allow-origin": "*",
                             ...(whole ? { "content-length": whole.length } : {}) });
        if (whole) return res.end(whole);
        const un = streams.follow(id, (c) => res.write(c), () => res.end());
        req.on("close", () => { if (un) un(); });
        return;
      }
      if (req.method === "POST" && path === "/api/ai/speak") {       // C-65: an INDEX entry (or a line) in the INDEX voice
        const b = await body(req);
        // C-795: {text, personality} -- said in that daemon's own voice, shaded by its own feelings; it wins over daemon, reader
        // and voice, and is checked before anything is queued
        const who = namedDaemon(ecfgOf(cfg, store), store, b.personality);
        if (who && "error" in who) return send(res, who.status, { error: who.error, ...(who.code ? { code: who.code } : {}) });
        const asNamed = who ? namedVoice(store, who.d) : null, namedText = asNamed !== null && typeof b.text === "string" && !!b.text.trim();
        if (who && asNamed !== null && b.own === true && !namedText) {   // {own: true, personality}: what that daemon says of itself
          const said = SPECIES[String(who.d.species)]?.said;
          if (!said) return send(res, 404, { error: "It has nothing to say of itself yet." });   // DRAFT
          return answer(PRIORITY.reading, async () => ({ ...await readAloud(String(said), asNamed), answer: String(said) }));
        }
        // C-317 (the user, 2026-11-10: "look into the 23 s voice"): {stream: true} -- a talk's answer in the Tiiny's voice,
        // sent as it is made: the link at once, the first words in about two seconds. Not through the relay (it carries a
        // whole answer, not a stream), and only the Tiiny streams; anything else is said whole, as below.
        if (b.stream === true && !relayed && (b.daemon === true || b.reader === true || namedText) && typeof b.text === "string" && b.text.trim()) {
          const near = (url: string) => b.ring !== "home" || atHome(url);   // C-795: a Tiiny's address may be given anywhere
          const now = tiinyNow(), t = now && near(now.at.url) ? now : null;
          const recipe = asNamed ?? (b.daemon === true ? voiceFor(ecfg, store, deviceId).recipe : store.getSetting("voice.recipe.index") || INDEX_VOICE);
          // where a voice stream is named (roverbyteseer's forwarder past LiteLLM), all of it at once, streamed straight
          // through; else, or when that will not start, all of it at once through LiteLLM (handed on only when whole).
          // C-323 (the user, 2026-11-11: "Tiiny only for now"): never in parts -- the Tiiny's voice-design model makes a
          // new speaker for every request (measured: the same line twice, two voices; a seed does not hold it), so a
          // talk asked a sentence at a time changed voice between sentences
          const whole = b.text.slice(0, 600), at = t?.at;
          if (at?.tts && at.stream && near(at.stream)) {
            const id = streams.open(), enc = mp3Into(streams, id);          // the encoder starting while the Tiiny begins
            const st = await tiinySpeakStream({ ...at, url: at.stream }, whole, recipe, fetch, STREAM_FIRST_MS);
            // C-831: a stream that will not start hands back at once -- the phone speaks it in its own voice -- never a whole
            // file made after it (2026-12-22: 119 s of silence)
            if (!st) { enc.kill(); return send(res, 200, { error: "The Tiiny's voice did not start.", provider: null, final: false }); }   // DRAFT
            else {
              streamParts(streams, id, enc, st, [], async () => null).catch(() => streams.end(id, true));
              return send(res, 200, { stream: `/api/ai/voice/${id}`, provider: `tiiny:${at.tts}`, final: true,
                                      generation: voiceGeneration((k) => store.getSetting(k)) });
            }
          }
          const parts = [whole];
          const ask = (part: string) => at ? tiinySpeakStream(at, part, recipe, fetch, 30_000) : Promise.resolve(null);
          const id = at?.tts && parts.length ? streams.open() : null, enc = id ? mp3Into(streams, id) : null;
          const s = id ? await ask(parts[0]) : null;
          if (!s && enc) enc.kill();
          if (s && id && enc) {
            streamParts(streams, id, enc, s, parts.slice(1), ask).catch(() => streams.end(id, true));
            return send(res, 200, { stream: `/api/ai/voice/${id}`, provider: `tiiny:${t!.at.tts}`, final: true,
                                    generation: voiceGeneration((k) => store.getSetting(k)) });
          }
        }
        const told = ownTelling(ecfg, store, deviceId, b);   // C-303: {own: true} -- what it says of itself, in its own voice
        if (told) return answer(PRIORITY.reading, async () => ({ ...await readAloud(told.text, told.recipe), answer: told.text }));
        // C-307: {text, daemon: true} -- a talk's answer thought elsewhere (this phone, an endpoint), said in the carried daemon's
        // own voice; {ring: "home"}: only the house's voices (the Tiiny, the boards), never n8n's
        // ({reader: true}: the same in the reader's voice -- the GUIDE's answers)
        if ((b.daemon === true || b.reader === true || namedText) && typeof b.text === "string" && b.text.trim()) {
          const text = b.text.replace(/\n/g, " ").slice(0, 600), recipe = asNamed ?? (b.daemon === true ? voiceFor(ecfg, store, deviceId).recipe : undefined);
          if (b.ring === "home") return answer(PRIORITY.reading, async () => (await fromModule(text, recipe, true)) ?? { error: "No voice in the house could say it." });   // DRAFT
          return answer(PRIORITY.reading, () => readAloud(text, recipe));
        }
        // C-323: {voice} -- whose voice reads the words: "daemon", "player", "index", "entry", "book:<id>"
        const named = namedRecipe(ecfg, store, deviceId, b.voice, b.recipe, { species: b.species, side: b.side }) ?? undefined;   // C-329: {voice: "daemon:<n>", recipe?}
        // 2026-11-07: {text, whole: true} -- all of it (a dream, a journal's chapter), read in parts and joined into one voice
        if (b.whole === true && typeof b.text === "string" && b.text.trim()) {
          // C-323: in the Tiiny's longer pieces when it speaks; a long piece another voice answered (it says 600 at most) is
          // asked again in the short ones
          const parts = voicePieces(b.text.slice(0, WHOLE_MOST), tiinyNow()?.at.tts ? TIINY_PIECE_MOST : PIECE_MOST);
          return answer(PRIORITY.reading, async () => {
            const got: Buffer[] = []; let provider = "", short = false;
            for (const p of parts) {
              // once the Tiiny has not answered a long part, the rest go in short parts from the start
              let rs = short && p.length > PIECE_MOST ? [] : [await readAloud(p, named)];
              if (rs.length && p.length > PIECE_MOST && !String(rs[0].provider ?? "").startsWith("tiiny:")) short = true;
              if (short && p.length > PIECE_MOST)
                { rs = []; for (const q of voicePieces(p, PIECE_MOST)) rs.push(await readAloud(q, named)); }
              for (const r of rs) {
                if (typeof r.audioBase64 !== "string" || !r.audioBase64) return { error: String(r.error ?? "a part of it could not be voiced") };   // DRAFT
                got.push(Buffer.from(r.audioBase64, "base64")); provider ||= String(r.provider ?? "");
              }
            }
            const one = await joinVoices(got);
            return one ? { audioBase64: one.toString("base64"), audioMime: one.toString("latin1", 0, 4) === "RIFF" ? "audio/wav" : "audio/mpeg", provider, parts: parts.length }
                       : { error: "its voice could not be put together" };   // DRAFT
          });
        }
        const row = b.species !== undefined ? SPECIES[String(b.species)] : null;
        const carried = b.species === undefined && b.text === undefined ? deviceState(ecfg, store, new Date(), deviceId).daemon : null;
        const text = typeof b.text === "string" ? b.text : row ? row.entry?.[ecfg.edition] : carried?.entry;
        if (!text) return send(res, 400, { error: "speak {species} or {text}, or host a daemon" });
        // C-303: an INDEX entry is read in the device's voice; any other words in the reader's, as before
        const how = typeof b.text === "string" ? named : store.getSetting("voice.recipe.entry") || ENTRY_VOICE;
        return answer(PRIORITY.reading, () => readAloud(String(text).replace(/\n/g, " ").slice(0, 600), how));
      }
      if (req.method === "POST" && path === "/api/device/battery") {   // C-63: the handheld's charge, when it changes
        const b = await body(req);
        const pct = Number(b.percent);
        if (!Number.isFinite(pct) || pct < 0 || pct > 100) return send(res, 400, { error: "battery {percent 0-100}" });
        const battery = { percent: Math.round(pct), mv: Number(b.mv) || null,
                          charging: !!b.charging, full: !!b.full, usb: !!b.usb, at: new Date().toISOString() };
        store.setSetting("device.battery", JSON.stringify(battery));
        if (validDeviceId(deviceId)) devices.note(deviceId, { battery });                   // C-80: and the device's own
        return send(res, 200, { ok: true });
      }
      if (req.method === "POST" && path === "/api/device/listen") {   // C-15: the board's last listen, for the check
        const b = await body(req);
        store.setSetting("beacons.lastListen", JSON.stringify({ at: new Date().toISOString(), started: !!b.started,
                                                               devices: Number(b.devices) || 0, beacons: Number(b.beacons) || 0,
                                                               mode: Number(b.mode) || 0 }));
        const log = JSON.parse(store.getSetting("beacons.listens") ?? "[]");
        store.setSetting("beacons.listens", JSON.stringify([...log, { at: new Date().toISOString(), started: !!b.started,
          devices: Number(b.devices) || 0, beacons: Number(b.beacons) || 0, mode: Number(b.mode) || 0 }].slice(-12)));
        return send(res, 200, { ok: true });
      }
      if (req.method === "POST" && path === "/api/device/met") {
        const b = await body(req);
        const species = String(b.species ?? ""), peer = String(b.peer ?? "");
        if (!SPECIES[species] || !/^[0-9a-f]{8}$/.test(peer)) return send(res, 400, { error: "met {species, peer}" });
        if (ownBeacons(store).some((x) => x.peer === peer)) {     // never counted; noted, as proof both radios work
          const whose = ownBeacons(store).find((x) => x.peer === peer) as { by?: string } | undefined;
          store.setSetting("beacons.heardOurs", JSON.stringify({ at: new Date().toISOString(), peer, heard: whose?.by ?? "?",
                                                                 by: phone ? "phone" : "board" }));
          return send(res, 200, { counted: false, why: "one of yours" });
        }
        if (b.how !== "lora" && b.how !== "card") noteClose(store, peer);   // C-203: a stranger heard close -- a read's landing
        const hour = new Date(Date.now() - 3600000);
        if (store.interactionsSince(hour).some((i) => i.kind === "met" && i.detail?.split(" ")[1] === peer))
          return send(res, 200, { counted: false, why: "already met this hour" });
        // C-72: over LoRa the frame says how many boards passed it on (0: heard directly); Bluetooth is always direct
        const lora = b.how === "lora", hops = lora ? Math.min(2, Math.max(0, Number(b.hops) || 0)) : 0;
        const card = b.how === "card";                            // C-124: a stranger's daemon, on a card held to the board
        const touch = b.how === "nfc";                            // C-176: two companions touched -- a meeting, closer
        store.logInteraction("met", `${species} ${peer}${lora ? ` lora ${hops}` : card ? " card" : touch ? " nfc" : ""}`);
        if (touch) { const d = core.carriedDaemon(hostOf(ecfg), store, deviceId); if (d) bondAdd(store, d.personality, "cares"); }   // the bond, a little
        // C-240: on Halloween, with THE HERMETIC LAYER held, every daemon met leaves a treat -- once each, that day
        const treat = readHermetic(hostOf(ecfg).save.read(), store).held ? trickOrTreat(store, peer, SPECIES[species].name) : null;
        return send(res, 200, { counted: true, name: SPECIES[species].name, how: lora ? "lora" : card ? "card" : touch ? "nfc" : "ble", hops,
                                ...(treat ? { treat: treat.text } : {}) });
      }
      // C-72: a wave or a word over LoRa -- heard ("in") from a daemon nearby, or sent ("out") to one (or to everyone,
      // peer 00000000). Kept as the daemon's life is kept, and shown under MET NEARBY. A word is forty letters at most.
      if (req.method === "POST" && path === "/api/device/message") {
        const b = await body(req);
        const dir = b.dir === "out" ? "out" : b.dir === "in" ? "in" : "", kind = b.kind === "wave" ? "wave" : b.kind === "say" ? "say" : "";
        const species = String(b.species ?? ""), peer = String(b.peer ?? "");
        if (!dir || !kind || !SPECIES[species] || !/^[0-9a-f]{8}$/.test(peer)) return send(res, 400, { error: "message {dir in|out, kind wave|say, species, peer}" });
        const hops = Math.min(2, Math.max(0, Number(b.hops) || 0));
        const text = typeof b.text === "string" ? b.text.replace(/[^\x20-\x7e]/g, "").slice(0, 80) : "";   // C-123: eighty
        store.logInteraction("msg", `${dir} ${kind} ${species} ${peer} ${hops} ${text}`);
        return send(res, 200, { ok: true, name: SPECIES[species].name });
      }
      // C-124: a card held to a board -- read what each holds, PUT the board's daemon onto it, TAKE the card's, or SWAP.
      // A card is a host (cards.ts); the answer carries what the card now holds, for the board to write onto it, this
      // companion's id, and the board's own new state.
      if (req.method === "POST" && path === "/api/device/card") {
        const b = await body(req);
        const op = ["read", "put", "take", "swap"].includes(b.op) ? b.op as CardOp : null;
        if (!validUid(b.uid) || !op || !validDeviceId(deviceId)) return send(res, 400, { error: "card {uid: hex, op: read|put|take|swap}" });
        const r = cardOp(store, awayNow(ecfg), deviceId, b.uid, op);
        const brief = (d: (typeof r)["card"]) => d && { personality: d.personality, species: d.species, name: d.name,
                                                        nickname: d.nickname || d.name, level: d.level };
        if (!r.error && op !== "read") store.logInteraction("card", `${op} ${b.uid}`);
        return send(res, r.error ? 409 : 200, { ok: !r.error, error: r.error ?? null, card: brief(r.card), board: brief(r.board),
                                                companion: companionId(store), state: deviceState(ecfg, store, new Date(), deviceId) });
      }
      // C-124: a note for a card, typed on the T-Deck; kept until a reader has written it (and says so)
      if (req.method === "POST" && path === "/api/device/note") {
        const b = await body(req);
        const t = keepNote(store, typeof b.text === "string" ? b.text : "", deviceId || "board");
        return send(res, t ? 200 : 400, t ? { ok: true, note: t } : { error: "note {text}" });
      }
      // C-180: a hello from the daemon, from the written lines (no model), by its mood and the day
      if (req.method === "GET" && path === "/api/device/greet") return send(res, 200, saying(careLine("hello"), bookHeld(ecfg)));   // C-204: and under it
      if (req.method === "POST" && path === "/api/device/note/written") { noteWritten(store); return send(res, 200, { ok: true }); }
      // C-188: the paired app's save, mirrored here (a paired phone only, never a board)
      // C-216 (the user, by multiple choice: the DEBUG patches stay private): the testing builds' patches, kept on this
      // companion only (./syncCompanion.sh debug), given to a paired phone or this machine -- never a board, never
      // through the relay, never published. The manifest, then one patch by its file name as the manifest names it.
      if (path.startsWith("/api/game/debug") && req.method === "GET") {
        if (!(phone || isLoopback(req.socket.remoteAddress)) || board || relayed) return send(res, 403, { error: "the testing builds are for a paired phone at home" });
        const dir = debugDirOf(cfg), manifest = dir ? join(dir, "debug_patches.json") : null;
        if (!manifest || !existsSync(manifest)) return send(res, 404, { error: "no testing builds on this companion" });
        const m = JSON.parse(readFileSync(manifest, "utf8")) as { patches?: { file: string }[] };
        if (path === "/api/game/debug") return send(res, 200, m);
        const name = url.searchParams.get("file") ?? "";
        if (path !== "/api/game/debug/file" || !(m.patches ?? []).some((x) => x.file === name) || name.includes("/") || name.includes(".."))
          return send(res, 404, { error: "no such testing build" });
        return send(res, 200, { b64: readFileSync(join(dir!, name)).toString("base64") });
      }
      // C-478: THE GAMES IN PLAY -- a game's heartbeat {id, source, device?, user?, edition?, save? (base64, when it
      // changed)}, its screen now and then (a JPEG or PNG body), the list THE ENGINE ROOM draws, and ending one (asked
      // of it at its next heartbeat). A paired phone or key, or this machine; never a board's key (its own door only).
      if ((path === "/api/games" || path.startsWith("/api/games/")) && (phone || isLoopback(req.socket.remoteAddress)) && !board) {
        if (req.method === "GET" && path === "/api/games") return send(res, 200, { ...INPLAY.view(), sources: SOURCES, at: new Date().toISOString() });
        if (req.method === "POST" && path === "/api/games/beat") {
          const b = await body(req);
          const save = typeof b.save === "string" && b.save ? new Uint8Array(Buffer.from(b.save, "base64")) : null;
          const r = INPLAY.beat({ ...b, device: b.device ?? phone?.name, save: save && save.length >= 0x10000 ? save : null });
          return "error" in r ? send(res, 400, r) : send(res, 200, r);
        }
        const one = path.match(/^\/api\/games\/([A-Za-z0-9._-]{1,64})\/(frame|end|over)$/);
        if (one && one[2] === "frame" && req.method === "POST") {
          const bytes = await rawBody(req, FRAME_MOST + 1);
          if (!bytes) return send(res, 413, { error: `a frame is at most ${FRAME_MOST / 1024} KB` });
          const r = INPLAY.frame(one[1], new Uint8Array(bytes), String(req.headers["content-type"] ?? ""));
          return "error" in r ? send(res, 400, r) : send(res, 200, r);
        }
        if (one && one[2] === "frame" && req.method === "GET") {
          const f = INPLAY.frameOf(one[1]);
          if (!f) return send(res, 404, { error: "no screen yet" });
          res.writeHead(200, { "content-type": f.type, "content-length": f.bytes.length, "cache-control": "no-store", "access-control-allow-origin": "*" });
          return res.end(f.bytes);
        }
        if (one && one[2] === "end" && req.method === "POST") return INPLAY.end(one[1]) ? send(res, 200, { ok: true }) : send(res, 404, { error: "no such game in play" });
        if (one && one[2] === "over" && req.method === "POST") return INPLAY.over(one[1]) ? send(res, 200, { ok: true }) : send(res, 404, { error: "no such game in play" });
        return send(res, 404, { error: "not found" });
      }
      // C-215: every save the companion knows, one chosen as the one it reads; and a save kept here by name (a new game
      // begun in the app, say -- the mirror refuses another game's, and this keeps it beside the others instead)
      if (path.startsWith("/api/saves") && (phone || isLoopback(req.socket.remoteAddress)) && !board) {
        const known = () => listSaves(cfg, store, savePathOf(cfg, store), mirrorPath(cfg, store));
        if (req.method === "GET" && path === "/api/saves") return send(res, 200, { saves: known().saves });
        if (req.method === "POST" && path === "/api/saves/choose") {
          const b = await body(req), { saves, paths } = known(), e = saves.find((x) => x.id === b.id);
          if (!e) return send(res, 404, { error: "no such save" });
          if (e.kind === "mirror") store.setSetting("save.mirror", "on");
          else { store.setSetting("savePath", paths.get(e.id)!); store.setSetting("save.mirror", null); }
          return send(res, 200, { saves: known().saves });
        }
        // C-364: the trail of every save that moved, and going back to one; C-365: which copy is the truth
        if (req.method === "GET" && path === "/api/saves/history") return send(res, 200, { trail: trail(cfg), truth: truthOf(store) });
        // C-711: one save of the trail, whole, for a DAEMONS Server host that keeps the household's saves backed up
        const one = req.method === "GET" ? /^\/api\/saves\/history\/(\d+)$/.exec(path) : null;
        if (one) {
          const bytes = savedBytes(cfg, Number(one[1]));
          if (!bytes) return send(res, 404, { error: "no such save in the trail" });
          res.writeHead(200, { "content-type": "application/octet-stream", "content-length": bytes.length, "cache-control": "no-store" });
          return void res.end(Buffer.from(bytes));
        }
        if (req.method === "POST" && path === "/api/saves/history") {             // a device's own save, set aside (C-365)
          const b = await body(req);
          const bytes = typeof b.b64 === "string" ? new Uint8Array(Buffer.from(b.b64, "base64")) : null;
          if (!bytes || bytes.length < 0x10000) return send(res, 400, { error: "{b64, note?}, a whole save" });
          const e = recordSave(cfg, bytes, "set-aside", phone?.name ?? "this machine", typeof b.note === "string" ? b.note : "", isGame(b.game) ? b.game : placedOf(store));
          return send(res, 200, { kept: !!e });
        }
        if (req.method === "POST" && path === "/api/saves/history/back") {
          const b = await body(req), bytes = typeof b.id === "number" ? savedBytes(cfg, b.id) : null;
          if (!bytes) return send(res, 404, { error: "no such save in the trail" });
          const was = trail(cfg).find((x) => x.id === b.id), slot = was?.slot ?? placedOf(store);
          // C-837: one kept by name, refused, or from before the places never held that place: never over another trainer's
          if (slot && (!was?.slot || was.kind === "set-aside") && otherIn(mirrorPath(cfg, store, slot), bytes)) return send(res, 409, { error: "that save is another game's than the one in its place", code: "other" });   // DRAFT
          const e = recordSave(cfg, bytes, "back", phone?.name ?? "this machine", `went back to #${b.id}`, slot);
          if (slot && slot !== followedOf(store)) { writeAt(mirrorPath(cfg, store, slot), bytes); return send(res, 200, { wrote: "mirror", game: slot, event: e }); }   // C-837
          const wrote = await writeCurrent(cfg, store, bytes);
          if (!wrote) return send(res, 409, { error: "not the game the companion reads, or the computer's game has it open -- close it and try again", event: e });   // DRAFT
          return send(res, 200, { wrote, event: e });
        }
        if (req.method === "POST" && path === "/api/saves/truth") {
          const b = await body(req);
          if (b.truth !== "companion" && b.truth !== "device") return send(res, 400, { error: "companion or device" });
          store.setSetting("save.truth", b.truth === "device" ? "device" : null);
          return send(res, 200, { truth: truthOf(store) });
        }
        if (req.method === "POST" && path === "/api/saves/keep") {
          const b = await body(req);
          const bytes = typeof b.b64 === "string" ? new Uint8Array(Buffer.from(b.b64, "base64")) : null;
          if (!bytes || bytes.length < 0x10000) return send(res, 400, { error: "keep {b64, label?}, a whole save" });
          try {
            const id = keepSave(cfg, store, bytes, typeof b.label === "string" ? b.label : "");
            recordSave(cfg, bytes, "kept", phone?.name ?? "this machine", typeof b.label === "string" ? b.label : "");   // C-364
            return send(res, 200, { id, saves: known().saves });
          }
          catch (e) { return send(res, 400, { error: `not a save: ${(e as Error).message}` }); }
        }
      }
      // C-837: the four games' saves, and which of them the one save there was is
      if (path.startsWith("/api/save/games") && (phone || isLoopback(req.socket.remoteAddress)) && !board) {
        if (req.method === "GET" && path === "/api/save/games") return send(res, 200, gamesView(cfg, store));
        if (req.method === "POST" && path === "/api/save/games/follow") {
          const r = await followGame(cfg, store, (await body(req)).game);
          return send(res, r.status, r.body);
        }
        if (req.method === "POST" && path === "/api/save/games/place") {
          const b = await body(req);
          if (!isGame(b.game)) return send(res, 400, { error: `a game is one of ${GAMES.join(", ")}` });
          const r = placeSave(cfg, store, b.game, b.follow);
          return send(res, r.status, r.body);
        }
      }
      // C-837: each of the four at an address of its own, /api/save/games/<game> -- which a companion older than this does
      // not have, so it can never take one game's save for another's. /api/save/mirror is the one save there was, as an
      // app older than this keeps it: once that has its place, the game it was placed in, whichever is followed
      const its = path.startsWith("/api/save/games/") ? path.slice("/api/save/games/".length) : null;
      if ((path === "/api/save/mirror" || isGame(its)) && (phone || isLoopback(req.socket.remoteAddress)) && !board) {
        if (its && !placedOf(store)) return send(res, 409, { error: "say first which game the save here is", code: "unplaced" });   // DRAFT
        const slot = isGame(its) ? its : placedOf(store);
        if (req.method === "GET") {
          const m = getMirror(cfg, store, slot);
          return m ? send(res, 200, { sha1: m.sha1, b64: Buffer.from(m.bytes).toString("base64"), truth: truthOf(store) }) : send(res, 404, { error: "no mirror here" });
        }
        if (req.method === "POST") {
          const b = await body(req);
          const bytes = typeof b.b64 === "string" ? new Uint8Array(Buffer.from(b.b64, "base64")) : null;
          if (!bytes || bytes.length < 0x10000) return send(res, 400, { error: "a mirror is {b64}, a whole save" });
          const from = phone?.name ?? "this machine", base = typeof b.base === "string" ? b.base : undefined;
          if (b.startOver === true && slot && slot === followedOf(store))
            return send(res, 409, { error: "Your companion follows the other adventure in this game, so its save stays. This device's stays on this device.", code: "followed" });   // DRAFT
          try {
            const id = slot && slot !== followedOf(store) ? putGame(cfg, store, slot, bytes, base, b.chosen === true, b.startOver === true)
              : putMirror(cfg, store, bytes, base, b.chosen === true);
            followFirst(cfg, store, slot);
            if (b.chosen === true) recordSave(cfg, bytes, "back", from, "the player chose this device's save", slot);   // C-838: the trail goes on from here
            else recordSave(cfg, bytes, "game", from, "", slot);                   // C-364
            return send(res, 200, { sha1: id });
          } catch (e) {
            if (e instanceof OtherGame) {
              recordSave(cfg, bytes, "set-aside", from, e.message, slot);
              return send(res, 409, { error: e.message, ...(/another game/.test(e.message) ? { code: "other" } : {}) });
            }
            if (e instanceof OlderSave) {
              recordSave(cfg, bytes, "set-aside", from, e.message, slot);
              return send(res, 409, { error: e.message, code: "older", yours: e.yours, newest: e.newest });
            }
            return send(res, 400, { error: `not a save: ${(e as Error).message}` });
          }
        }
      }
      if (req.method === "POST" && path === "/api/device/interact") {
        const b = await body(req);
        const kind = typeof b.kind === "string" ? b.kind.slice(0, 32) : "";
        if (!kind) return send(res, 400, { error: "an interaction needs a kind" });
        if (!phone && !isLoopback(req.socket.remoteAddress) && !NETWORK_KINDS.includes(kind))
          return send(res, 403, { error: "a board does not log that" });
        // C-159: a board's own setting, changed on the board -- "sound on|off [device]" -- kept as its own, not as tending it;
        // C-243: and "low on|off [device]", the watch's low-power mode switched on the watch (or ended by its charger)
        if (kind === "setting") {
          const m = /^(sound|low) (on|off)(?: ([a-z0-9][a-z0-9-]{2,47}))?$/.exec(typeof b.detail === "string" ? b.detail : "");
          const who = m?.[3] ?? deviceId;
          if (!m || !validDeviceId(who)) return send(res, 400, { error: "a setting is sound or low, on|off, from a device" });
          const r = setOwnSettings(store, who, m[1] === "low" ? { power: { low: m[2] === "on" } } : { sound: m[2] === "on" });
          return typeof r === "string" ? send(res, 400, { error: r }) : send(res, 200, { settings: r });
        }
        // C-200: a night ended on the watch -- "night <from> <to> <stirs> <tucked>" (seconds since 1970), so it travels as
        // every interaction does (Wi-Fi, the outbox, the cable's INTERACT, the phone). Kept with a written dream at once;
        // the module asked for its own telling after (it replaces the written one, and the watch shows it from its next
        // state); a rested night is the bond's. Not logged as tending: sleeping is not a care.
        // C-174: a watch's fix -- "where <lat> <lon> <metres>" -- kept for the app's map, never logged as tending
        if (kind === "glass") {                                   // C-262: the T-Glass's own button -- "home", "dark" or "daemon"
          const r = glassShow(store, { show: b.detail });
          return typeof r === "string" ? send(res, 400, { error: r }) : send(res, 200, { glass: r });
        }
        if (kind === "spellcraft") {                              // C-238: the hour's first sight, acknowledged on a board
          ackSpellcraft(store, deviceId);
          return send(res, 200, { hermetic: { held: 1, first: 0 } });
        }
        if (kind === "read" || kind === "lean") {                 // C-203: a read given, a lean told -- the log's, not tending
          const r = takeSubtle(store, kind, typeof b.detail === "string" ? b.detail : "", deviceId);
          return send(res, r.status, r.body);
        }
        // C-211: who answers a talk first, chosen on a board -- "talkfirst module|n8n"
        if (kind === "talkfirst") {
          if (b.detail !== "module" && b.detail !== "n8n") return send(res, 400, { error: "talkfirst is module or n8n" });
          setTalkFirst(store, b.detail);
          return send(res, 200, { talk: talkNow(store) });
        }
        // C-175: a fix or a night passed on by another of the user's boards over LoRa -- `for` is the watch it came from
        const teller = (kind === "where" || kind === "night") && validDeviceId(b.for) ? b.for : deviceId;
        if (kind === "where") {
          const f = takeFix(store, typeof b.detail === "string" ? b.detail : "", teller);
          return typeof f === "string" ? send(res, 400, { error: f }) : send(res, 200, { fix: f });
        }
        if (kind === "night") {
          const r = takeNight(hostOf(ecfg), store, typeof b.detail === "string" ? b.detail : "", teller);
          if (typeof r === "string") return send(res, 400, { error: r });
          const { dream } = r;
          tellDream(ecfg, dream, teller);                         // C-283: the talk AI, with the day (was the house's module only)
          return send(res, 200, { dream: { id: dream.id, text: dream.text, by: dream.by, quality: dream.quality } });
        }
        // C-293: a daemon put to bed on another device (the phone, the widget) and woken from this one has had its night too
        const woke = WAKING_KINDS.includes(kind) ? appNight(hostOf(ecfg), store, deviceId, new Date(), undefined) : null;
        if (woke) tellDream(ecfg, woke, deviceId);
        // C-635: a board's FEED or DRINK with a meal chosen from the day's three -- kept just before the care, as the app's.
        // `meal`, or in the detail as "device meal:<id>" (how a handheld's outbox, card and cable carry it unchanged)
        const mealId = typeof b.meal === "string" ? b.meal : typeof b.detail === "string" ? /(?:^|\s)meal:([a-z0-9_-]{1,40})/.exec(b.detail)?.[1] : undefined;
        const meal = mealId ? foodOf(mealId) : null;
        if (meal && fitsMeal(kind, meal))
          store.logInteraction("meal", meal.id, new Date(Date.now() - 1), core.careOwner(hostOf(ecfg), store, kind, deviceId));
        store.logInteraction(kind, typeof b.detail === "string" ? b.detail.slice(0, 80) : null, new Date(),
                             core.careOwner(hostOf(ecfg), store, kind, deviceId));   // C-415: the daemon it was for
        core.careGiven(hostOf(ecfg), store, kind, deviceId);                // C-185: a care given is the bond's
        // C-479: a board's TRAIN is a lesson as the app's is (C-418) -- it teaches, and the board sings it
        const taught = kind === "train" ? core.trainSong(hostOf(ecfg), store, deviceId) : null;
        const song = taught ? boardSong(taught) : null;
        return send(res, 200, { last: store.lastInteraction(), ...(isLineKind(kind) ? saying(careLine(kind), bookHeld(ecfg)) : {}),
                                ...(song ? { song } : {}) });   // C-180: its answer, at once; C-204: and under it
      }
      // C-29: the save path -- read it, set it, open a native file picker (Mac), or reveal the folder in Finder.
      if (req.method === "GET" && path === "/api/settings") return send(res, 200, settingsView(ecfg, store, isLoopback(req.socket.remoteAddress)));
      if (req.method === "POST" && path === "/api/settings") {
        const b = await body(req);
        const p = typeof b.savePath === "string" ? b.savePath.trim() : "";
        store.setSetting("savePath", p || null); store.setSetting("save.mirror", null);   // C-188: a path chosen ends the mirror
        return send(res, 200, settingsView({ ...ecfgOf(cfg, store), savePath: p || cfg.savePath }, store, isLoopback(req.socket.remoteAddress)));
      }
      if (req.method === "POST" && path === "/api/settings/pick") {
        const picked = await pickSaveFile();
        if (picked) { store.setSetting("savePath", picked); store.setSetting("save.mirror", null); }
        return send(res, 200, { picked, ...settingsView({ ...ecfgOf(cfg, store), savePath: picked ?? ecfg.savePath }, store) });
      }
      if (req.method === "POST" && path === "/api/settings/reveal") {
        revealInFinder(ecfg.savePath);
        return send(res, 200, { ok: true });
      }
      // C-59: the same pictures as JSON, so they cross the user's n8n relay (which carries /api/ and JSON only) -- one
      // party daemon, one species, or every species the INDEX draws in a single request, so a phone away from home
      // runs the relay once for the whole INDEX rather than once a picture.
      if (req.method === "GET" && path === "/api/art") {
        const q = url.searchParams, b64 = (b: Buffer | null) => b?.toString("base64");
        if (q.has("party")) {
          // C-119: in an expression's shade -- the body's colours only, so it is the same daemon, feeling something
          const e = EXPRESSIONS[q.get("expression") ?? ""], raw = partyPng(ecfg, (p) => p.slot === Number(q.get("party")));
          const face = q.get("mouth") === "open" ? partyFace(ecfg, Number(q.get("party"))) : null;   // C-213: speaking, away too
          const png = b64(raw && face ? mouthPng(raw, e ?? EXPRESSIONS.awake, face)
                          : raw && e ? repaint(raw, (pal) => shadePalette(pal, e), SHADED.first) : raw);
          return png ? send(res, 200, { png }) : send(res, 404, { error: "no art for that slot" });
        }
        if (q.has("story")) {   // C-633: a STORYBOOK page's picture, small, for the Tab5 (storypics.ts)
          const small = await smallStory(storyPicture(String(q.get("story")), Number(q.get("page") ?? 0)), TAB5_PX, TAB5_COLOURS);
          return small ? send(res, 200, { png: readFileSync(small).toString("base64") }) : send(res, 404, { error: "no such picture" });
        }
        if (q.has("species")) {
          const season = q.get("season");   // C-310: a seasonal form's picture
          if (season !== null && !SEASON_NAMES.includes(season)) return send(res, 400, { error: "season: winter, spring, summer or autumn" });
          const png = b64(speciesPng(String(q.get("species")), season));
          return png ? send(res, 200, { png }) : send(res, 404, { error: "no art for that species" });
        }
        // C-131: the player as the game draws them (REASON, INSTINCT; the card's picture or the walking frame) and the
        // trainer card's MARK badges -- for the Tab5, which keeps no copy of the app's bundled pictures
        if (q.has("symbol")) {   // C-315: a SYMBOL form, for a phone away
          const f = q.get("symbol") ?? "", file = join(ART_DIR, "symbol", `${/^([a-z]|exclamation_mark|question_mark)$/.test(f) ? f : "-"}.png`);
          return existsSync(file) ? send(res, 200, { png: readFileSync(file).toString("base64") }) : send(res, 404, { error: "no such form" });
        }
        if (q.has("daysymbol")) {   // DAEMONS T-531: a day's symbol, for a phone away
          const f = q.get("daysymbol") ?? "", file = join(ART_DIR, "daysymbol", `${/^(sun|mon|tue|wed|thu|fri|sat)_(light|dark)$/.test(f) ? f : "-"}.png`);
          return existsSync(file) ? send(res, 200, { png: readFileSync(file).toString("base64") }) : send(res, 404, { error: "no such day" });
        }
        if (q.has("painting")) {   // C-338: a painting, for a phone away
          const file = paintingFile(q.get("painting") ?? "");
          return existsSync(file) ? send(res, 200, { png: readFileSync(file).toString("base64") }) : send(res, 404, { error: "no such painting" });
        }
        if (q.has("book")) {   // C-320: a book's cover on the LIBRARY's shelf, for a phone away
          const file = join(ART_DIR, "books", `${/^[a-z]{1,16}$/.test(q.get("book") ?? "") ? q.get("book") : "-"}.png`);
          return existsSync(file) ? send(res, 200, { png: readFileSync(file).toString("base64") }) : send(res, 404, { error: "no such cover" });
        }
        const bookQ = BOOKS_WITH_ART.find((k) => q.has(k));   // T-423: ?subtle=<picture>_<frame>|cover; C-299: ?hermetic=, ?eudaimon=, ?unity= alike; T-533: ?origin=
        if (q.has("player") || q.has("mark") || q.has("guide") || bookQ || q.has("arcana")) {   // C-145: ?guide=cover; C-232: ?arcana=<face>
          const sub = bookQ ? q.get(bookQ) ?? "" : "", face = q.get("arcana") ?? "";
          const name = q.has("arcana") ? (/^((reason|instinct|above|below|spellcraft|dawn)(_shiny)?|back)$/.test(face) ? `arcana_${face}.png` : "") : bookQ ? (/^([a-z][a-z_]{0,23}_\d{1,2}|cover)$/.test(sub) ? `${bookQ}_${sub}.png` : "") : q.has("guide") ? "guide_cover.png" : q.has("player")
            ? `player_${q.get("player") === "instinct" ? "instinct" : "reason"}${q.get("walk") ? "_walk" : ""}.png`
            : `mark_${Math.max(1, Math.min(8, Number(q.get("mark")) || 1))}.png`;
          const file = join(ART_DIR, name);
          return existsSync(file) ? send(res, 200, { png: readFileSync(file).toString("base64") }) : send(res, 404, { error: "no such picture" });
        }
        if (q.get("all") === "species") {
          const all: Record<string, string> = {};
          for (const n of Object.keys(SPECIES)) {
            const png = b64(speciesPng(n)); if (png) all[n] = png;
            for (const s of Object.keys(SPECIES[n]?.seasons ?? {})) { const p = b64(speciesPng(n, s)); if (p) all[`${n}_${s}`] = p; }   // C-310
          }
          return send(res, 200, { species: all });
        }
        return send(res, 400, { error: "art for ?party=<slot>, ?species=<id> or ?all=species" });
      }
      const partyArt = path.match(/^\/art\/party\/(\d{1,3})\.png$/);   // C-103: a box's away daemon is 100 on
      if (req.method === "GET" && partyArt) {
        const raw = partyPng(ecfg, (p) => p.slot === Number(partyArt[1])), e = EXPRESSIONS[url.searchParams.get("expression") ?? ""];
        const face = url.searchParams.get("mouth") === "open" ? partyFace(ecfg, Number(partyArt[1])) : null;   // C-213: speaking
        const body = raw && face ? mouthPng(raw, e ?? EXPRESSIONS.awake, face)
                   : raw && e ? repaint(raw, (pal) => shadePalette(pal, e), SHADED.first) : raw;   // C-119: in its shade
        if (!body) return send(res, 404, { error: "no art for that slot" });
        res.writeHead(200, { "content-type": "image/png", "access-control-allow-origin": "*" });
        return res.end(body);
      }
      // T-423: THE SUBTLE LAYER's pictures -- /art/subtle/<picture>_<frame>.png, and /art/subtle/cover.png; C-299: the third
      // book's three forms' alike, /art/hermetic/..., /art/eudaimon/..., /art/unity/... (data/art/<book>_<picture>_<frame>.png);
      // DAEMONS T-533: THE ORIGIN OF A DAEMON's, /art/origin/...
      const bookArt = path.match(/^\/art\/(subtle|hermetic|eudaimon|unity|origin|shadow|lore|daemicom|familiars|talismans)\/([a-z][a-z_]{0,23}_\d{1,2}|cover)\.png$/) ?? path.match(/^\/art\/(arcana)\/((?:reason|instinct|above|below|spellcraft|dawn)(?:_shiny)?|back)\.png$/);   // C-232: a card's face; C-273: ABOVE, BELOW, the back
      if (req.method === "GET" && bookArt) {
        const file = join(ART_DIR, `${bookArt[1]}_${bookArt[2]}.png`);
        if (!existsSync(file)) return send(res, 404, { error: "no such picture" });
        res.writeHead(200, { "content-type": "image/png", "access-control-allow-origin": "*", "cache-control": "max-age=86400" });
        return res.end(readFileSync(file));
      }
      // C-315: SYMBOL's letter forms, one for each card that deals it (data/art/symbol/<form>.png)
      const symbolArt = path.match(/^\/art\/symbol\/([a-z]|exclamation_mark|question_mark)\.png$/);
      if (req.method === "GET" && symbolArt) {
        const file = join(ART_DIR, "symbol", `${symbolArt[1]}.png`);
        if (!existsSync(file)) return send(res, 404, { error: "no such form" });
        res.writeHead(200, { "content-type": "image/png", "access-control-allow-origin": "*", "cache-control": "max-age=86400" });
        return res.end(readFileSync(file));
      }
      // DAEMONS T-531: a day's symbol, ring and horizon (data/art/daysymbol/<day>_<light|dark>.png, tools/gendaysymbol.py)
      const daySymbolArt = path.match(/^\/art\/daysymbol\/((?:sun|mon|tue|wed|thu|fri|sat)_(?:light|dark))\.png$/);
      if (req.method === "GET" && daySymbolArt) {
        const file = join(ART_DIR, "daysymbol", `${daySymbolArt[1]}.png`);
        if (!existsSync(file)) return send(res, 404, { error: "no such day" });
        res.writeHead(200, { "content-type": "image/png", "access-control-allow-origin": "*", "cache-control": "max-age=86400" });
        return res.end(readFileSync(file));
      }
      // C-413: a painting's small copy, for a page that shows many
      const paintingSmall = path.match(/^\/art\/paintings\/([0-9a-f]{16})-small\.jpg$/);
      if (req.method === "GET" && paintingSmall) {
        const file = paintingFile(paintingSmall[1]);
        if (!existsSync(file)) return send(res, 404, { error: "no such painting" });
        return sendSmallCover(res, file);
      }
      // C-633: a story's page picture, by an id nobody can guess
      const storyArt = path.match(/^\/art\/stories\/([0-9a-f]{16})-(\d{1,2})\.png$/);
      if (req.method === "GET" && storyArt) {
        const file = storyPicture(storyArt[1], Number(storyArt[2]));
        if (!existsSync(file)) return send(res, 404, { error: "no such picture" });
        res.writeHead(200, { "content-type": "image/png", "access-control-allow-origin": "*", "cache-control": "max-age=31536000, immutable" });
        return res.end(readFileSync(file));
      }
      // C-338: a painting, by an id nobody can guess
      const paintingArt = path.match(/^\/art\/paintings\/([0-9a-f]{16})\.png$/);
      if (req.method === "GET" && paintingArt) {
        const file = paintingFile(paintingArt[1]);
        if (!existsSync(file)) return send(res, 404, { error: "no such painting" });
        res.writeHead(200, { "content-type": "image/png", "access-control-allow-origin": "*", "cache-control": "max-age=31536000, immutable" });
        return res.end(readFileSync(file));
      }
      // C-338: THE EASEL -- {prompt, personality?}: the daemon carried (or the one named) paints it; the row at once, the
      // picture when it is made (GET /api/paintings/<id> to look). GET /api/paintings: every painting, newest first.
      if (req.method === "POST" && path === "/api/paint") {
        const b = await body(req);
        const request = typeof b.prompt === "string" ? b.prompt.replace(/\s+/g, " ").trim().slice(0, 300) : "";
        if (!request) return send(res, 400, { error: "paint {prompt}: what to paint" });   // DRAFT
        const ecfg: Config = ecfgOf(cfg, store);
        const who = b.personality !== undefined ? Number(b.personality) : carriedDaemon(ecfg, store, deviceId)?.personality;
        if (who === undefined || !Number.isFinite(who)) return send(res, 400, { error: "Host a daemon for it to paint." });   // DRAFT
        const r = paint(who, request, phone?.name ?? (deviceId || undefined));   // C-358: who asked
        return "error" in r ? send(res, 409, r) : send(res, 200, { painting: r });
      }
      if (req.method === "GET" && path === "/api/paintings") return send(res, 200, { paintings: paintings() });
      if (req.method === "GET" && path.startsWith("/api/paintings/")) {
        const p = paintings().find((x) => x.id === path.slice("/api/paintings/".length));
        return p ? send(res, 200, { painting: p }) : send(res, 404, { error: "no such painting" });
      }
      if (req.method === "POST" && path === "/api/paintings/forget") {
        const id = String((await body(req)).id ?? "");
        if (!paintings().some((p) => p.id === id)) return send(res, 404, { error: "no such painting" });
        store.setSetting("easel.paintings", JSON.stringify(paintings().filter((p) => p.id !== id)));
        if (existsSync(paintingFile(id))) unlinkSync(paintingFile(id)); dropSmall(paintingFile(id));   // C-413
        return send(res, 200, { ok: true });
      }
      // C-633: STORYBOOK -- {kind, prompt?, personality?}: the daemon carried (or the one named) plans a story and tells its
      // first page; the row at once, each page and its picture when made (GET /api/stories/<id> to look). {id} to
      // /api/story/next for the page after. GET /api/stories: every story, newest first.
      if (req.method === "POST" && path === "/api/story") {
        const b = await body(req);
        const kind = typeof b.kind === "string" && (storyKindOf(b.kind) || b.kind === OWN_KIND) ? b.kind : "";
        const prompt = typeof b.prompt === "string" ? b.prompt.replace(/\s+/g, " ").trim().slice(0, STORY_PROMPT_MOST) : "";
        if (!kind && !prompt) return send(res, 400, { error: "story {kind} or {prompt}: what kind of story" });   // DRAFT
        if (kind === OWN_KIND && !prompt) return send(res, 400, { error: "Say what the story should be about." });   // DRAFT
        const ecfg: Config = ecfgOf(cfg, store);
        const who = b.personality !== undefined ? Number(b.personality) : carriedDaemon(ecfg, store, deviceId)?.personality;
        if (who === undefined || !Number.isFinite(who)) return send(res, 400, { error: "Host a daemon to tell you a story." });   // DRAFT
        const r = tellStory(who, kind || OWN_KIND, prompt, phone?.name ?? (deviceId || undefined));
        return "error" in r ? send(res, 409, r) : send(res, 200, { story: r, pages: STORY_PAGES });
      }
      if (req.method === "POST" && path === "/api/story/next") {
        const r = nextPage(String((await body(req)).id ?? ""));
        return "error" in r ? send(res, r.error === "no such story" ? 404 : 409, r) : send(res, 200, { story: r });
      }
      if (req.method === "GET" && path === "/api/stories") {   // and who would tell one here: the daemon this device carries
        const teller = carriedDaemon(ecfgOf(cfg, store), store, deviceId)?.nickname ?? null;
        // C-633: ?brief=1, small enough for a handheld -- the newest story whole, the five before it by title only
        if (url.searchParams.get("brief") === "1") {
          const [story, ...rest] = stories();
          return send(res, 200, { teller, story: story ?? null, others: rest.slice(0, 5).map((r) => ({ id: r.id, title: r.title, nickname: r.nickname,
                                  pages: r.pages.filter((p) => p.state === "done").length, of: r.outline.length })) });
        }
        return send(res, 200, { stories: stories(), teller });
      }
      if (req.method === "GET" && path.startsWith("/api/stories/")) {
        const r = storyOf(path.slice("/api/stories/".length));
        return r ? send(res, 200, { story: r }) : send(res, 404, { error: "no such story" });
      }
      if (req.method === "POST" && path === "/api/stories/forget") {
        const id = String((await body(req)).id ?? "");
        if (!storyOf(id)) return send(res, 404, { error: "no such story" });
        forgetStory(id);
        return send(res, 200, { ok: true });
      }
      // C-338: the persona of the day, as talk, voices and paintings read it -- {personality?}: the daemon carried
      if (req.method === "GET" && path === "/api/persona") {
        const ecfg: Config = ecfgOf(cfg, store);
        const q = url.searchParams.get("personality"), who = q !== null ? Number(q) : carriedDaemon(ecfg, store, deviceId)?.personality;
        const got = who === undefined || !Number.isFinite(who) ? null : personaNow(who);
        return got ? send(res, 200, { persona: got.persona }) : send(res, 404, { error: "no daemon here" });
      }
      // C-320: every book's cover on the LIBRARY's shelf (DAEMONS tools/shelfcovers.py writes data/art/books/<book>.png)
      const shelfArt = path.match(/^\/art\/books\/([a-z]{1,16})\.png$/);
      if (req.method === "GET" && shelfArt) {
        const file = join(ART_DIR, "books", `${shelfArt[1]}.png`);
        if (!existsSync(file)) return send(res, 404, { error: "no such cover" });
        res.writeHead(200, { "content-type": "image/png", "access-control-allow-origin": "*", "cache-control": "max-age=3600" });
        return res.end(readFileSync(file));
      }
      // C-158: where a daemon's head is in its picture (a party slot's, or a species'), for THE CASINO's holiday hats
      if (req.method === "GET" && path === "/art/head") {
        const slot = url.searchParams.get("slot"), sp = url.searchParams.get("species") ?? "";
        const png = slot !== null && /^\d{1,3}$/.test(slot) ? partyPng(ecfg, (p) => p.slot === Number(slot)) : /^\d{1,4}$/.test(sp) ? speciesPng(sp) : null;
        if (!png) return send(res, 404, { error: "no such picture" });
        try { return send(res, 200, headOf(Buffer.from(png))); } catch { return send(res, 404, { error: "not a picture with a head" }); }
      }
      // C-158: THE CASINO's drawn pieces and hats as the boards draw them (firmware/common/casino_art.py), in the day's
      // colours: ?a= and ?b= the holiday's or the season's two, ?day= the day's (each RRGGBB; left out, the picture's own)
      const casinoArt = path.match(/^\/art\/casino\/([a-z_]{1,24})\.png$/);
      if (req.method === "GET" && casinoArt) {
        const file = join(ART_DIR, "casino", `${casinoArt[1]}.png`);
        if (!existsSync(file)) return send(res, 404, { error: "no such piece" });
        const hex = (k: string) => { const v = url.searchParams.get(k) ?? ""; return /^[0-9a-fA-F]{6}$/.test(v) ? [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16)) : null; };
        const body = repaint(readFileSync(file), (pal) => [hex("a") ?? pal[1], hex("b") ?? pal[2], hex("day") ?? pal[3]], 1);
        res.writeHead(200, { "content-type": "image/png", "access-control-allow-origin": "*", "cache-control": "max-age=86400" });
        return res.end(body);
      }
      // C-24: as the INDEX draws it, in its type's colours; C-310: /art/species/<id>_<season>.png, a seasonal form
      const speciesArt = path.match(/^\/art\/species\/(\d+)(?:_(winter|spring|summer|autumn))?\.png$/);
      if (req.method === "GET" && speciesArt) {
        const body = speciesPng(speciesArt[1], speciesArt[2] ?? null);
        if (!body) return send(res, 404, { error: "no art for that species" });
        res.writeHead(200, { "content-type": "image/png", "access-control-allow-origin": "*", "cache-control": "max-age=86400" });
        return res.end(body);
      }
      // C-158: the CASINO's admin page -- the day's luck and why, and everyone at the reels with the odds they play at
      if (req.method === "GET" && path === "/api/casino") {
        const bytes = ecfg.savePath && existsSync(ecfg.savePath) ? new Uint8Array(readFileSync(ecfg.savePath)) : null;
        const st = deviceState(ecfg, store, new Date(), "") as any;
        const ctx = st.casino?.context ?? { luck: 0, rtp: 0.95, reasons: [] };
        let away: any[] = []; try { away = bytes ? readAway(bytes) : []; } catch { away = []; }
        return send(res, 200, { ...casinoAdmin(store, away, ctx), world: st.world, holiday: st.holiday,
                                house: houseTake(store) });   // C-167: what the house has kept
      }
      // C-158: the real weather -- the city set here (a place Open-Meteo knows), and the weather there now
      if (req.method === "GET" && path === "/api/weather") return send(res, 200, { place: weatherPlace(store), now: weatherNow(store) });
      if (req.method === "POST" && path === "/api/weather") {
        const b = await body(req);
        try { const place = await setWeatherCity(store, typeof b.city === "string" ? b.city : ""); return send(res, 200, { place, now: weatherNow(store) }); }
        catch (e) { return send(res, 400, { error: (e as Error).message }); }
      }
      if (req.method === "GET" && path === "/api/device/art" && url.searchParams.get("species") !== null) {   // C-158: a reel's daemon by its species
        const sp = url.searchParams.get("species") ?? "";
        const body = /^\d{1,4}$/.test(sp) ? speciesPng(sp) : null;
        if (!body) return send(res, 404, { error: "no art for that species" });
        return send(res, 200, { species: Number(sp), ...deviceArt(body) });
      }
      if (req.method === "GET" && path === "/api/device/art") {   // C-36: the carried daemon, as a device draws it
        if (url.searchParams.has("story")) {   // C-633: a STORYBOOK page, sixteen colours, as a board draws a sprite
          const id = String(url.searchParams.get("story")), page = Math.max(0, Number(url.searchParams.get("page") ?? 0) | 0);
          const small = await smallStory(storyPicture(id, page), BOARD_PX, BOARD_COLOURS);
          if (!small) return send(res, 404, { error: "no such picture" });
          try { return send(res, 200, { artKey: `story-${id.slice(0, 16)}-${page}`, ...deviceArt(readFileSync(small)) }); }
          catch { return send(res, 404, { error: "that picture could not be made small" }); }
        }
        const slot = url.searchParams.get("slot");                          // C-149: or a party daemon, for the CASINO's reels
        if (slot !== null) {
          const n = Number(slot);
          const body = /^[0-5]$/.test(slot) ? partyPng(ecfg, (p) => p.slot === n) : null;
          if (!body) return send(res, 404, { error: "no daemon in that party slot" });
          return send(res, 200, { slot: n, artKey: partyArtKey(ecfg, (p) => p.slot === n), ...deviceArt(body) });
        }
        const mine = carriedDaemon(ecfg, store, deviceId);                  // C-80: this device's own
        const body = mine && partyPng(ecfg, (p) => p.away && p.personality === mine.personality);
        if (!body) return send(res, 404, { error: "no daemon is on the device" });
        return send(res, 200, { artKey: partyArtKey(ecfg, (p) => p.away && p.personality === mine.personality), ...deviceArt(body) });
      }
      if (req.method === "POST" && path === "/api/goals") {
        const b = await body(req);
        if (!b.title || typeof b.title !== "string") return send(res, 400, { error: "a goal needs a title" });
        const think = cfg.ai.enabled && cfg.ai.model   // C-387: the thinker made here, handed to the goal's breakdown
          ? plainChat(cfg.ai.baseUrl, cfg.ai.model, cfg.ai.apiKeyEnv ? process.env[cfg.ai.apiKeyEnv] : undefined) : null;
        const bd = b.breakdown ? await breakdown(b.title, think) : null;
        const goal = store.addGoal(b.title, bd?.plan);
        return send(res, 201, { goal, breakdown: bd });
      }
      const art = path.match(/^\/art\/([a-z0-9_]+_(?:front|back)\.png)$/);   // a plain file name, never a path
      if (req.method === "GET" && art) {
        const file = join(cfg.artDir, art[1]);
        if (!existsSync(file)) return send(res, 404, { error: "no such art" });
        res.writeHead(200, { "content-type": "image/png", "access-control-allow-origin": "*", "cache-control": "max-age=86400" });
        return res.end(readFileSync(file));
      }
      send(res, 404, { error: "not found" });
    } catch (e) {
      const status = (e as { status?: number }).status;
      send(res, status === 413 || status === 400 ? status : 500, { error: (e as Error).message });
    }
  });
  if (cfg.database === ":memory:") server.once("close", forgetHoard);   // C-673: a test's hoard folder goes with its server
  return server;
}
