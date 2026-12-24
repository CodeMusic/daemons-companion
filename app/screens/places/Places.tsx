// PLACES -- the devices under their makers, each one's settings, routines and remotes; the handheld's link. (C-157: out of App.tsx.)
import { InPlayCard } from "../game/InPlay";   // C-493
import { YStack } from "../../shared/pad/controls";
import { GlassCard } from "./Glass";   // C-262
import { HomeScreen } from "./Home";
import { TvCard } from "./Tv";
import { DeviceScreen } from "./Devices";

// C-287: the PLACES tab -- the devices, the glass, the home and the TV, as one page (it was put together in App.tsx)
export function PlacesScreen({ ink, goSettings }: { ink: string; goSettings: () => void }) {
  return <YStack gap={14}><InPlayCard />{/* C-493: the games in play, as the hub knows them */}<DeviceScreen ink={ink} /><GlassCard ink={ink} /><HomeScreen ink={ink} goSettings={goSettings} /><TvCard ink={ink} goSettings={goSettings} /></YStack>;
}
