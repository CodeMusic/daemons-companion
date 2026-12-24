// THE MEALS (docs/MEALS.md; the user, 2026-11-29, their picks by multiple choice). C-635: hold FEED or DRINK and the day's
// three choices open, by the companion's clock -- breakfasts, lunches or dinners, and DESSERT beside them; morning,
// daytime or evening drinks -- the same three on every device (the hub's GET /api/meals). Each shows what it gives and
// what it costs up front (the user's pick): HEALTH, ENERGY and MANA, a price with when it comes due. A tap stays the plain
// care; this is the second way in, never a step in the way. Every word and number DRAFT.
import { Modal, Pressable } from "../shared/pad/native";
import { Text, XStack, YStack } from "../shared/pad/controls";
import { useApi } from "../platform/useApi";
import { Card, Eyebrow, Small } from "../shared/ui/ui";

type Measure = "health" | "energy" | "mana";
export type FoodT = { id: string; name: string; emoji: string; kind: "food" | "drink"; line: string;
                      gives: Record<Measure, number>; price?: { measure: Measure; amount: number; after: number } };
type MealsT = { feed: { menu: string; choices: FoodT[] }; dessert: FoodT; water: { menu: string; choices: FoodT[] } };

const SHORT: Record<Measure, string> = { health: "HEALTH", energy: "ENERGY", mana: "MANA" };
const marks = (n: number) => (n > 0 ? "+".repeat(n) : n < 0 ? "−".repeat(-n) : "");
/** What a meal gives and costs, said plainly: "HEALTH ++ · ENERGY + · then ENERGY −− in 3 h". */
export function mealSaid(f: FoodT): string {
  const g = (Object.keys(SHORT) as Measure[]).filter((k) => f.gives[k]).map((k) => `${SHORT[k]} ${marks(f.gives[k])}`).join(" · ");
  const p = f.price ? `then ${SHORT[f.price.measure]} ${marks(f.price.amount)} in ${f.price.after} h` : "no price";
  return `${g || "nothing much"} · ${p}`;
}

function Choice({ f, onPick }: { f: FoodT; onPick: (f: FoodT) => void }) {
  return (
    <Pressable onPress={() => onPick(f)} accessibilityLabel={f.name}>
      <XStack gap={12} alignItems="center" paddingVertical={10} borderTopWidth={1} borderColor="$color5">
        <Text fontSize={34}>{f.emoji}</Text>
        <YStack flex={1} gap={2}>
          <Text fontFamily="$mono" fontSize={14} fontWeight="700" letterSpacing={1} color="$color12">{f.name}</Text>
          <Text fontFamily="$mono" fontSize={11} color={f.price ? "$color11" : "$color10"}>{mealSaid(f)}</Text>
          <Small color="$color10">{f.line}</Small>
        </YStack>
      </XStack>
    </Pressable>
  );
}

export function MealPicker({ care, onPick, onClose }: { care: "feed" | "water"; onPick: (f: FoodT) => void; onClose: () => void }) {
  const [m] = useApi<MealsT>("/api/meals");
  const side = m ? (care === "feed" ? m.feed : m.water) : null;
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "center", padding: 16 }}>
        <Pressable onPress={() => {}} style={{ maxWidth: 520, width: "100%", alignSelf: "center" }}>
          <Card>
            <XStack justifyContent="space-between" alignItems="center">
              <Eyebrow>{side ? `${care === "feed" ? "FEED" : "DRINK"} · ${side.menu.toUpperCase()}` : care === "feed" ? "FEED" : "DRINK"}</Eyebrow>
              <Text fontSize={22} color="$color11" cursor="pointer" role="button" aria-label="close" onPress={onClose} paddingHorizontal={6}>✕</Text>
            </XStack>
            {!side ? <Small>Reading the menu…</Small> : (<>
              {side.choices.map((f) => <Choice key={f.id} f={f} onPick={onPick} />)}
              {care === "feed" && m?.dessert ? (<>
                <Text fontFamily="$mono" fontSize={11} letterSpacing={2} color="$color10" marginTop={10}>DESSERT</Text>
                <Choice f={m.dessert} onPick={onPick} />
              </>) : null}
              <Small color="$color10">{"The same three on every device today. A plain tap still just feeds or gives a drink."}</Small>
            </>)}
          </Card>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
