// Who answers a talk. (C-753: out of Settings.tsx.)
import { useState } from "react";
import { Input, XStack, YStack } from "../../shared/pad/controls";
import { api } from "../../platform/net";
import { EngineRoom } from "../../shared/ui/engineRoom";   // C-330: MAKE THE VOICES AGAIN moved there
import { Action, Card, Choice, Eyebrow, Pending, Small } from "../../shared/ui/ui";
import { useApi } from "../../platform/useApi";
const TALK_H: [number, number] = [1180, 773];

// C-66: who answers when you talk to your daemon -- a privacy choice, so it is said plainly. C-180: or the modules in the
// house (the hub's Module LLM, an AX630 board), and, beside it, the one voice that reads the INDEX aloud.
type Provider = "module" | "auto" | "local" | "openrouter" | "tiiny";
type Tiiny = { url: string; keySet: boolean; model: string; quick?: string; tts: string; asr: string; voice: string; stream?: string };   // C-249, C-317
type HouseModule = { url: string; name: string; busy: boolean; llm: string | null; tts: string | null; stt: string | null; error: string | null };
export function TalkSettingsCard({ ink }: { ink: string }) {
  const [t, setT, failed] = useApi<{ provider: Provider; connected: boolean; indexVoice?: "n8n" | "module"; modules?: HouseModule[];
                            moduleAddresses?: string; tiiny?: Tiiny; voices?: string;
                            health?: { tiiny?: { ok: boolean; models: string[] } | null } }>("/api/talk/settings");
  const [tiinyTyped, setTiinyTyped] = useState<{ url?: string; key?: string; model?: string; quick?: string; asr?: string; tts?: string; stream?: string } | null>(null);
  const [tiinyNote, setTiinyNote] = useState("");
  const [typed, setTyped] = useState<string | null>(null);
  const [looking, setLooking] = useState("");
  if (!t) return failed ? null : <Pending title="WHO ANSWERS WHEN YOU TALK" height={TALK_H} />;   // C-344
  const look = async () => {
    setLooking("Looking...");   // DRAFT
    try { setT(await api<typeof t>("/api/talk/settings", { moduleAddresses: typed ?? t.moduleAddresses ?? "" })); setTyped(null); setLooking(""); }
    catch (e) { setLooking((e as Error).message); }
  };
  const pick = async (provider: Provider) => setT(await api<typeof t>("/api/talk/settings", { provider }));
  const voice = async (indexVoice: "n8n" | "module") => setT(await api<typeof t>("/api/talk/settings", { indexVoice }));
  const modules = t.modules ?? [], house = modules.length > 0 || t.provider === "module";
  const tiinyOn = !!t.tiiny?.url, tiinyHealth = t.health?.tiiny;
  const saveTiiny = async () => {                                     // C-249: its address, key and model, then a look
    setTiinyNote("Looking...");   // DRAFT
    try { setT(await api<typeof t>("/api/talk/settings", { tiiny: tiinyTyped ?? {} })); setTiinyTyped(null); setTiinyNote(""); }
    catch (e) { setTiinyNote((e as Error).message); }
  };
  return (
    <Card>
      <Eyebrow>WHO ANSWERS WHEN YOU TALK</Eyebrow>
      <Choice value={t.provider} onPick={pick} ink={ink}
              options={[...(tiinyOn ? [["tiiny", "The Tiiny"] as [Provider, string]] : []),
                        ...(house ? [["module", "In the house"] as [Provider, string]] : []),
                        ["auto", "Mine, then OpenRouter"], ["local", "Only mine"], ["openrouter", "OpenRouter"]]} />
      <Small>{t.provider === "tiiny" ? "Your daemon thinks on the Tiiny in your house, with everything it knows about itself. "
          + "If the Tiiny is away, the talk goes to the house boards, then your own model."   /* DRAFT */
        : t.provider === "module" ? "The daemons think, speak and listen on the AI boards in your house; nothing you say leaves it. "
          + "When every board is busy, the talk goes to your own model so nobody waits."   /* DRAFT */
        : t.provider === "local" ? "Your words stay on your own machines. If your model is busy or off, the daemon says it cannot answer."
        : t.provider === "openrouter" ? "The words heard go to OpenRouter to be answered. The recording itself never leaves home."
        : "Your own model answers; when it is busy, the words heard go to OpenRouter so nobody waits. The recording never leaves home."}</Small>
      {modules.map((m) => (
        <Small key={m.url} color={m.error ? "$color9" : "$color10"}>
          {`${m.name}: ${m.error ? "not answering" : [m.llm ? "thinks" : "", m.tts ? "speaks" : "", m.stt ? "listens" : ""].filter(Boolean).join(", ") || "holds no model yet"}${m.busy ? " (answering now)" : ""}`}
        </Small>   /* DRAFT */
      ))}
      {t.moduleAddresses !== undefined ? (
        <YStack gap={6} marginTop={6}>
          <Eyebrow>AN AI BOARD ON YOUR NETWORK</Eyebrow>
          <XStack gap={8} flexWrap="wrap" alignItems="center">
            <Input flexGrow={1} minWidth={180} value={typed ?? t.moduleAddresses} onChangeText={setTyped} onSubmitEditing={look}
                   placeholder="10.0.0.40" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
            <Action label="Look for it" ink={ink} onPress={look} />
          </XStack>
          <Small>{looking || "Its address on your network (more than one: commas). The hub's own board is found by itself."}</Small>{/* DRAFT */}
        </YStack>
      ) : null}
      <YStack gap={6} marginTop={6}>
        <Eyebrow>THE TIINY</Eyebrow>
        <Input value={tiinyTyped?.url ?? t.tiiny?.url ?? ""} onChangeText={(url) => setTiinyTyped({ ...tiinyTyped, url })}
               placeholder="http://<the house computer>:4000/v1" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
        <XStack gap={8} flexWrap="wrap" alignItems="center">
          <Input flexGrow={1} minWidth={140} value={tiinyTyped?.key ?? ""} onChangeText={(key) => setTiinyTyped({ ...tiinyTyped, key })}
                 placeholder={t.tiiny?.keySet ? "its key is kept" : "its key"} secureTextEntry autoCapitalize="none" autoCorrect={false} />
          <Input flexGrow={1} minWidth={140} value={tiinyTyped?.model ?? t.tiiny?.model ?? ""} onChangeText={(model) => setTiinyTyped({ ...tiinyTyped, model })}
                 placeholder="its thinker, for slow work (or the first)" autoCapitalize="none" autoCorrect={false} />
          <Action label="Look for it" ink={ink} onPress={saveTiiny} />
        </XStack>
        {/* the user, 2026-11-05: a quick model when someone is talking, the big one for work that can take a while */}
        <Input value={tiinyTyped?.quick ?? t.tiiny?.quick ?? ""} onChangeText={(quick) => setTiinyTyped({ ...tiinyTyped, quick })}
               placeholder="its quick thinker, for talking (or the same one)" autoCapitalize="none" autoCorrect={false} />{/* DRAFT */}
        <XStack gap={8} flexWrap="wrap" alignItems="center">
          <Input flexGrow={1} minWidth={140} value={tiinyTyped?.asr ?? t.tiiny?.asr ?? ""} onChangeText={(asr) => setTiinyTyped({ ...tiinyTyped, asr })}
                 placeholder="its hearing model (or the board's)" autoCapitalize="none" autoCorrect={false} />
          <Input flexGrow={1} minWidth={140} value={tiinyTyped?.tts ?? t.tiiny?.tts ?? ""} onChangeText={(tts) => setTiinyTyped({ ...tiinyTyped, tts })}
                 placeholder="its voice model (or the board's)" autoCapitalize="none" autoCorrect={false} />
        </XStack>
        {/* C-317: its voice streamed past LiteLLM, which holds a voice back until it is whole */}
        <Input value={tiinyTyped?.stream ?? t.tiiny?.stream ?? ""} onChangeText={(stream) => setTiinyTyped({ ...tiinyTyped, stream })}
               placeholder="its voice, streamed: http://<the house computer>:4001/v1 (or through the address above)" autoCapitalize="none" autoCorrect={false} keyboardType="url" />{/* DRAFT */}
        <Small color={tiinyHealth ? (tiinyHealth.ok ? "$color10" : "$color9") : undefined}>
          {tiinyNote || (!tiinyOn ? "Its address: the house computer's (its LiteLLM), which lists the Tiiny's models with its own, or the Tiiny's own, ending /openai/v1."
            : tiinyHealth?.ok ? `Answering: ${tiinyHealth.models.length} models.` : "Not answering yet.")}
        </Small>{/* DRAFT */}
      </YStack>
      {/* C-303: the voices kept on every phone are made again -- MAKE THE VOICES AGAIN is THE ENGINE ROOM's now (C-330);
          a phone forgets its kept voices when it sees the hub's generation move (platform/voiceFile.ts) */}
      <YStack gap={6} marginTop={6}>
        <Eyebrow>THE VOICES</Eyebrow>
        <EngineRoom page="voices" ink={ink} what={`Generation ${t.voices ?? "?"}. A voice heard once is kept on the phone; making them all again is the hub's.`} />
      </YStack>
      {house ? (
        <YStack gap={6} marginTop={6}>
          <Eyebrow>THE INDEX READS IN</Eyebrow>
          <Choice value={t.indexVoice ?? "n8n"} onPick={voice} ink={ink}
                  options={[["n8n", "Its own voice"], ["module", "A house voice"]]} />
          <Small>{(t.indexVoice ?? "n8n") === "n8n" ? "The INDEX keeps the voice made for it, from your voice server."
            : "The INDEX reads in one of the house boards' voices, without the voice server."}</Small>{/* DRAFT */}
        </YStack>
      ) : null}
      {!t.connected && t.provider !== "module" && t.provider !== "tiiny" ? <Small color="$color8">Talking is not set up yet: add "talk" to server/config.json (README, Talk to your daemon).</Small> : null}
    </Card>
  );
}
