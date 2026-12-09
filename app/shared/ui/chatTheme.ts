// C-795: the colours a daemon's CHAT is drawn in, taken from its own sprite (art/daemonColours.ts, written by
// tools/daemon-colours.py: the two colours that lead it) and made here into a page, a card, the bubbles and their words,
// in light and dark, as the Tiiny app does (its theme.ts and copy_daemons.py `palettes`). Lightness moves, hue never does,
// so every word reads at 4.5:1 on what it sits on and the daemon is still the colour it is. Pure: no react-native, so the
// server's tests import it.
import { DAEMON_COLOURS } from "../../art/daemonColours";

export type ChatScheme = "light" | "dark";
export type ChatTheme = Record<"page" | "card" | "text" | "soft" | "line" | "stage" | "tint" | "onTint" | "mine" | "mineText" | "theirs" | "theirsText", string>;

const READABLE = 4.5;
const MARGIN = READABLE + 0.05;   // a little over, so that rounding to eight bits never lands under
const CHROMA_MAX = 0.2;

// ---- colour: OKLCH, so that lightness can move and hue and chroma stay (one outside sRGB loses chroma, never hue) ----
const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const unlin = (x: number) => { x = Math.max(0, Math.min(1, x)); return 255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055); };
const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (c: number[]) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

function linearRgb(L: number, a: number, b: number): number[] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
}

/** sRGB (0..255) of an OKLCH colour; one outside the gamut keeps its lightness and hue and gives up chroma. */
function fromLch(L: number, C: number, h: number): number[] {
  L = clamp(L, 0, 1);
  const at = (c: number) => linearRgb(L, c * Math.cos(h * Math.PI / 180), c * Math.sin(h * Math.PI / 180));
  const inGamut = (v: number[]) => v.every((x) => x >= -1e-6 && x <= 1 + 1e-6);
  if (!inGamut(at(C))) {
    let lo = 0, hi = C;
    for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (inGamut(at(mid))) lo = mid; else hi = mid; }
    C = lo;
  }
  return at(C).map(unlin);
}
const lchHex = (L: number, C: number, h: number) => hex(fromLch(L, C, h));

function luminance(colour: string): number {
  const [r, g, b] = rgb(colour).map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The WCAG contrast of two #rrggbb colours, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/** `a`, with this much of `b` in it: 0 to 1. */
function mix(a: string, b: string, part: number): string {
  const to = rgb(b);
  return hex(rgb(a).map((v, i) => v + (to[i] - v) * part));
}

/** The colour, made darker or lighter until it can be read on all of these. */
function readable(colour: string, on: string[]): string {
  const worst = (c: string) => Math.min(...on.map((o) => contrast(c, o)));
  const end = worst("#000000") > worst("#ffffff") ? "#000000" : "#ffffff";
  for (let part = 0; part < 1; part += 0.04) {
    const tried = mix(colour, end, part);
    if (worst(tried) >= MARGIN) return tried;
  }
  return end;
}

/** (L, C, h), moved in lightness only -- as little as it takes -- until it reaches the contrast against every colour in `on`. */
function fitLightness(L: number, C: number, h: number, on: string[]): string {
  const reach = (l: number): [string, number] => { const x = lchHex(l, C, h); return [x, Math.min(...on.map((o) => contrast(x, o)))]; };
  const [first, ok] = reach(L);
  if (ok >= MARGIN) return first;
  const black = Math.min(...on.map((o) => contrast("#000000", o))), white = Math.min(...on.map((o) => contrast("#ffffff", o)));
  for (const step of black >= white ? [-0.004, 0.004] : [0.004, -0.004]) {
    for (let l = L + step; l >= 0 && l <= 1; l += step) {
      const [x, c] = reach(l);
      if (c >= MARGIN) return x;
    }
  }
  return black >= white ? "#000000" : "#ffffff";
}

// ---- a daemon's palette, from the two colours its sprite leads with ----------------------------------------------
type Palette = { bg: string; card: string; text: string; accent: string; mine: string; mineText: string; theirs: string; theirsText: string };

function paletteOf(base: number[], light: boolean): Palette {
  const [L1, c1, h1] = base, hasTwo = base.length >= 6;
  const C1 = Math.min(c1, CHROMA_MAX);
  const [h2, C2] = hasTwo ? [base[5], Math.min(base[4], CHROMA_MAX)] : [h1, C1];
  const f1 = clamp(C1 / 0.02, 0, 1), f2 = clamp(C2 / 0.02, 0, 1);   // a grey stays grey: no tint where there is no hue
  const bg = lchHex(light ? 0.965 : 0.19, clamp(C1 * 0.2, 0.012 * f1, 0.035), h1);
  const card = lchHex(light ? 0.925 : 0.25, clamp(C1 * 0.3, 0.02 * f1, 0.06), h1);
  const text = fitLightness(light ? 0.22 : 0.94, Math.min(C1 * 0.3, 0.04), h1, [bg, card]);
  const accent = fitLightness(light ? clamp(L1, 0.35, 0.55) : clamp(L1, 0.68, 0.85), C1, h1, [bg, card]);
  const mine = lchHex(light ? clamp(L1, 0.42, 0.7) : clamp(L1, 0.4, 0.68), C1, h1);
  const wantLight = contrast("#ffffff", mine) >= contrast("#000000", mine);
  const mineText = fitLightness(wantLight ? 0.97 : 0.14, Math.min(C1 * 0.2, 0.03), h1, [mine]);
  const theirs = lchHex(light ? 0.9 : 0.31, clamp(C2 * 0.3, 0.025 * f2, 0.07), h2);
  const theirsText = fitLightness(light ? 0.22 : 0.94, Math.min(C2 * 0.3, 0.04), h2, [theirs]);
  return { bg, card, text, accent, mine, mineText, theirs, theirsText };
}

// no daemon (or one with no sprite): neutral greys, a little cool
const PLAIN: Record<ChatScheme, Palette> = {
  dark: { bg: "#0e0e11", card: "#1c1c21", text: "#f2f2f5", accent: "#b4b4c6", mine: "#4a4a55", mineText: "#ffffff", theirs: "#26262d", theirsText: "#f2f2f5" },
  light: { bg: "#f5f5f7", card: "#e8e8ec", text: "#1c1c21", accent: "#4a4a5e", mine: "#4a4a55", mineText: "#ffffff", theirs: "#e0e0e6", theirsText: "#1c1c21" },
};

const made = new Map<string, ChatTheme>();

/** The colours this daemon's chat is drawn in, by its species number; a number with no sprite behind it gets the plain theme. */
export function chatTheme(species: number, scheme: ChatScheme): ChatTheme {
  const base = Number.isInteger(species) ? DAEMON_COLOURS[species] : undefined;
  const key = `${base ? species : 0}:${scheme}`;
  let theme = made.get(key);
  if (!theme) {
    const { bg: page, card, text, accent: tint, mine, mineText, theirs, theirsText } = base ? paletteOf(base, scheme === "light") : PLAIN[scheme];
    const fill = mix(card, text, 0.08);
    theme = {
      page, card, text, tint, onTint: page, mine, mineText, theirs, theirsText,
      soft: readable(mix(text, card, 0.3), [page, card, fill]),
      line: mix(card, text, 0.18),
      stage: scheme === "dark" ? mix(card, text, 0.36) : card,   // what a sprite stands on: some are nearly black
    };
    made.set(key, theme);
  }
  return theme;
}
