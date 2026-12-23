// The settings every device shares. (C-753: out of Places.tsx.)
import { Text, YStack } from "../../shared/pad/controls";
import { setPalette } from "../../state/look";
import { api } from "../../platform/net";
import { DeviceSettings } from "../../state/types";
import { Card, Choice, Eyebrow, Pending, Small } from "../../shared/ui/ui";
import { useApi } from "../../platform/useApi";

// a shared setting's row (a component of its own, so a redraw never builds the rows again)
const Row = (p: { label: string; children: React.ReactNode }) =>
  <YStack gap={4} marginTop={6}><Text fontFamily="$mono" fontSize={11} letterSpacing={1} color="$color10">{p.label}</Text>{p.children}</YStack>;
export function DeviceSettingsCard({ ink }: { ink: string }) {
  const [s, setS, failed] = useApi<DeviceSettings>("/api/device/settings");
  if (!s) return failed ? null : <Pending title="EVERY DEVICE'S SETTINGS" height={[698, 635]} />;   // C-344
  const set = async (patch: Partial<DeviceSettings>) => {
    const r = await api<DeviceSettings>("/api/device/settings", patch);
    setS(r); setPalette(r.palette);                                 // C-90: the app wears it at once
  };
  return (
    <Card>
      <Eyebrow>EVERY DEVICE'S SETTINGS</Eyebrow>
      <Small>Set here and carried to every board the next time it is linked; it keeps them when it is not. A device's own (tap it in YOUR DEVICES) win over these.</Small>
      <Row label="HOME, WHERE IT WAKES">
        <Choice<DeviceSettings["home"]> value={s.home} options={[["daemon", "The daemon"], ["today", "Today's step"]]} onPick={(home) => set({ home })} ink={ink} />
      </Row>
      <Row label="SLEEP WHEN LEFT ALONE">
        <Choice value={s.sleepAfter} options={[[30, "30 s"], [60, "1 min"], [120, "2 min"], [300, "5 min"], [0, "Never"]]}
                onPick={(sleepAfter) => set({ sleepAfter })} ink={ink} />
      </Row>
      <Row label="SOUND">
        <Choice value={s.sound ? s.volume : 0} options={[[0, "Off"], [20, "Quiet"], [40, "Middle"], [70, "Loud"]]}
                onPick={(v) => set(v === 0 ? { sound: false } : { sound: true, volume: v })} ink={ink} />
      </Row>
      <Row label="THE RING AT REST">
        <Choice value={s.ring} options={[[0, "Off"], [15, "Dim"], [33, "A third"], [60, "Bright"]]} onPick={(ring) => set({ ring })} ink={ink} />
        </Row>
        <Row label="THE DAY'S COLOURS -- EVERY SCREEN">
          <Choice<DeviceSettings["palette"]> value={s.palette ?? "checkpoint"} options={[["checkpoint", "The site's"], ["rainbow", "Rainbow"]]}
                  onPick={(palette) => set({ palette })} ink={ink} />
        </Row>
        <Row label="MEET OTHERS NEARBY">
          <Choice value={s.meet} options={[[true, "On"], [false, "Off"]]} onPick={(meet) => set({ meet })} ink={ink} />
      </Row>
        <Row label="LORA BAND -- THE WATCH AND THE T-DECK, AS BOUGHT">
          <Choice value={s.band ?? 433} options={[[433, "433 MHz"], [868, "868 MHz"], [915, "915 MHz"], [920, "920 MHz"]]} onPick={(band) => set({ band })} ink={ink} />
      </Row>
    </Card>
  );
}
