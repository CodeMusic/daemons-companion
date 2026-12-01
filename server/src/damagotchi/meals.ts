// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// THE MEALS (docs/MEALS.md; the user, 2026-11-29, their picks by multiple choice): what you give, and what it costs.
// C-635: the day's three choices by the companion's clock -- breakfasts, lunches or dinners for FEED and DESSERT beside
// them, morning, daytime or evening drinks for DRINK -- picked from a menu of nine by the date, so every device shows the
// same three. C-636: HEALTH, ENERGY and MANA, worked out from the last two days of meals, each meal's gift fading at its
// own pace and its price (coffee's crash, a candy bar's) coming due when it says. Every name, line and number DRAFT, to be
// tuned by play.
import mealsJson from "../../data/meals.json" with { type: "json" };

export type Measure = "health" | "energy" | "mana";
export type Menu = "breakfast" | "lunch" | "dinner" | "dessert" | "morning" | "day" | "evening";
export interface Food {
  id: string; name: string; emoji: string; kind: "food" | "drink"; line: string;
  gives: Record<Measure, number>;
  price?: { measure: Measure; amount: number; after: number };   // a measure owed, `after` hours later
}
const M = mealsJson as unknown as { menus: Record<Menu, Food[]> };
export const MENUS = M.menus;
const BY_ID = new Map(Object.values(MENUS).flat().map((f) => [f.id, f]));
export const foodOf = (id: string) => BY_ID.get(id) ?? null;

/** Which menu the clock offers for a care: 05--11 breakfast, 11--17 lunch, 17--05 dinner (and their drinks). */
export function menuNow(care: "feed" | "water", now: Date): Menu {
  const h = now.getHours(), part = h >= 5 && h < 11 ? 0 : h >= 11 && h < 17 ? 1 : 2;
  return (care === "feed" ? ["breakfast", "lunch", "dinner"] : ["morning", "day", "evening"])[part] as Menu;
}

// a day's seed: the same three on every device all day (the date, then the menu's name)
function seeded(key: string) {
  let s = 2166136261;
  for (let i = 0; i < key.length; i++) s = Math.imul(s ^ key.charCodeAt(i), 16777619) >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
const dayOf = (now: Date) => `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
function threeOf(menu: Menu, now: Date, n = 3): Food[] {
  const r = seeded(`${dayOf(now)}:${menu}`), pool = [...MENUS[menu]];
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, n);
}

/** The choices now: FEED's three and its DESSERT, DRINK's three. */
export function choicesNow(now: Date) {
  const feed = menuNow("feed", now), water = menuNow("water", now);
  return { feed: { menu: feed, choices: threeOf(feed, now) }, dessert: threeOf("dessert", now, 1)[0],
           water: { menu: water, choices: threeOf(water, now) } };
}

/** Whether a food may be given for a care: FEED gives food (a dessert any time), DRINK a drink. */
export const fits = (care: string, f: Food) => (care === "feed" ? f.kind === "food" : care === "water" ? f.kind === "drink" : false);

// How each measure moves: a unit is POINTS, and a gift fades over its measure's hours (ENERGY quickly, HEALTH slowly);
// a price comes due `after` hours on and fades the same way. 50 is where each rests with nothing given.
export const POINTS = 8, REST = 50;
const FADE: Record<Measure, number> = { energy: 6, mana: 24, health: 48 };
const MEASURES: Measure[] = ["health", "energy", "mana"];
const faded = (hours: number, over: number) => (hours < 0 || hours >= over ? 0 : 1 - hours / over);

export interface Measures { health: number; energy: number; mana: number;
                            owed: { measure: Measure; amount: number; at: string; food: string }[] }   // prices still to come
/** HEALTH, ENERGY and MANA now, from the meals given (each its food's id and when). */
export function measuresOf(meals: { id: string; at: string }[], now: Date): Measures {
  const v: Record<Measure, number> = { health: REST, energy: REST, mana: REST }, owed: Measures["owed"] = [];
  for (const m of meals) {
    const f = foodOf(m.id), t = Date.parse(m.at);
    if (!f || !Number.isFinite(t)) continue;
    const h = (now.getTime() - t) / 3600000;
    if (h < 0) continue;
    for (const k of MEASURES) v[k] += f.gives[k] * POINTS * faded(h, FADE[k]);
    if (f.price) {
      const due = h - f.price.after;
      if (due < 0) owed.push({ measure: f.price.measure, amount: f.price.amount, at: new Date(t + f.price.after * 3600000).toISOString(), food: f.name });
      else v[f.price.measure] += f.price.amount * POINTS * faded(due, FADE[f.price.measure]);
    }
  }
  const clamp = (x: number) => Math.max(0, Math.min(100, Math.round(x)));
  return { health: clamp(v.health), energy: clamp(v.energy), mana: clamp(v.mana), owed: owed.sort((a, b) => a.at.localeCompare(b.at)) };
}

/** The meals in a care log: an interaction of kind "meal", its detail the food's id. */
export const mealsIn = (log: { at: string; kind: string; detail: string | null }[]) =>
  log.filter((i) => i.kind === "meal" && i.detail && foodOf(i.detail)).map((i) => ({ id: i.detail!, at: i.at }));
