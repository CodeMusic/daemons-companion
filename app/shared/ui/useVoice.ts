// useVoice (C-752: out of damagotchi/Daemon.tsx, where TALK first played it; the LIBRARY, ASK THE SUBTLE LAYER and both
// MINDs play a voice with it too).
import { useAudioPlayer } from "expo-audio";
import { File } from "expo-file-system";
import { voiceFile } from "../../platform/voiceFile";
import { followVoice } from "../../sound/speaking";   // C-213

// a voice to play: the hub's base64, a kept file (platform/voiceFile.ts) played from where it is, or (C-317) a voice
// streamed from the hub, played from its link as it is made
export function useVoice() {
  const player = useAudioPlayer(null);
  return (v?: string | File | { stream: string } | null) => {
    if (!v) return;
    const uri = typeof v === "string" ? voiceFile("voice", v).uri : v instanceof File ? v.uri : v.stream;
    player.replace({ uri }); player.play();
    followVoice(player);                                   // C-213: its mouth moves while it speaks
  };
}
