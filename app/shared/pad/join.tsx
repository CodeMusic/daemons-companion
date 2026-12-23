// C-696: how a control joins the button focus. Where the buttons cannot be used (PAD_READY is false: the iPhone, the iPad,
// the site) every wrapper here hands back the plain component it was given, so nothing there changes.
import { createContext, forwardRef, isValidElement, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { PAD_READY } from "../../state/padmode";
import { LAYER, newScope, ROOT, type Acts, type Entry, type Node, type Scope, type Scroller } from "./layer";

export const ScopeContext = createContext<Scope>(ROOT);
const HiddenContext = createContext(false);
const BarContext = createContext(false);
const ScrollContext = createContext<Scroller | null>(null);

/** A sheet, a dialog or an overlay: while it is open the buttons stay inside it, and B closes it (`back`, or the control in
 *  it that says so). */
function Scoped({ back, children }: { back?: () => void; children?: ReactNode }) {
  const hidden = useContext(HiddenContext), latest = useRef(back);
  latest.current = back;
  const [scope] = useState(() => newScope(back ? () => latest.current?.() : undefined));
  useEffect(() => (hidden ? undefined : LAYER.open(scope)), [scope, hidden]);
  return <ScopeContext.Provider value={scope}><ScrollContext.Provider value={null}>{children}</ScrollContext.Provider></ScopeContext.Provider>;
}
export const PadScope: (p: { back?: () => void; children?: ReactNode }) => ReactNode = PAD_READY ? Scoped : ({ children }) => children;

/** A screen kept mounted while another is shown (the game): the buttons never reach into it. */
export const PadHidden: (p: { hidden: boolean; children?: ReactNode }) => ReactNode = PAD_READY
  ? ({ hidden, children }) => <HiddenContext.Provider value={useContext(HiddenContext) || hidden}>{children}</HiddenContext.Provider>
  : ({ children }) => children;

/** What stands over every page (the header and its tabs): the buttons reach it, but no page opens on it. */
export const PadBar: (p: { children?: ReactNode }) => ReactNode = PAD_READY
  ? ({ children }) => <BarContext.Provider value={true}>{children}</BarContext.Provider>
  : ({ children }) => children;

// the words on a control, for B: its label, or the text inside it
function wordsIn(n: ReactNode, deep = 0): string {
  if (typeof n === "string" || typeof n === "number") return String(n);
  if (Array.isArray(n)) return n.map((c) => wordsIn(c, deep)).filter(Boolean).join(" ");
  if (!isValidElement(n) || deep > 4) return "";
  const p = n.props as { label?: unknown; children?: ReactNode };
  return typeof p.label === "string" ? p.label : wordsIn(p.children, deep + 1);
}
const touchLike = () => ({ stopPropagation() {}, preventDefault() {}, persist() {}, nativeEvent: { locationX: 0, locationY: 0, pageX: 0, pageY: 0, touches: [], changedTouches: [] } });
const give = (ref: any, n: any) => { if (typeof ref === "function") ref(n); else if (ref) ref.current = n; };

/** Joins one control to the layer; gives back its ref and whether the ring is on it. */
export function useJoin(on: boolean, acts: () => Acts, words: () => string, o: { typed?: boolean; button?: () => boolean } = {}) {
  const node = useRef<Node>(null), [ringed, setRinged] = useState(false);
  const scope = useContext(ScopeContext), hidden = useContext(HiddenContext), scroller = useContext(ScrollContext), bar = useContext(BarContext);
  const now = useRef({ acts, words, button: o.button });
  now.current = { acts, words, button: o.button };
  const entry = useRef<Entry | null>(null);
  const typed = !!o.typed;
  useEffect(() => {
    if (!on || hidden) return;
    const e: Entry = { node: () => node.current, acts: () => now.current.acts(), words: () => now.current.words(), button: () => now.current.button?.() ?? false, typed, scope, scroller, bar, ring: setRinged };
    entry.current = e;
    const leave = LAYER.join(e);
    return () => { leave(); entry.current = null; setRinged(false); };
  }, [on, hidden, scope, scroller, bar, typed]);
  return { node, ringed, entry };
}

let colour = "#d9a74a";
export const setRingColour = (c: string) => { colour = c; };
export const ringStyle = () => ({ outlineColor: colour, outlineWidth: 3, outlineStyle: "solid" as const, outlineOffset: 2 });
const withRing = (style: any, on: boolean) => (!on ? style : typeof style === "function" ? (s: any) => [style(s), ringStyle()] : style ? [style, ringStyle()] : ringStyle());

/** A stack, a text or a button: with something to press it can be focused, and A presses it as a finger does. */
export function pressable<C>(Raw: C): C {
  if (!PAD_READY) return Raw;
  const R = Raw as any;
  const One = forwardRef<any, any>((p, ref) => {
    const live = !p.disabled && !!(p.onPress || p.onLongPress || p.onPressIn);
    const { node, ringed } = useJoin(live, () => ({
      press: p.onPress && (() => p.onPress(touchLike())), long: p.onLongPress && (() => p.onLongPress(touchLike())), longMs: p.delayLongPress,
      down: p.onPressIn && (() => p.onPressIn(touchLike())), up: p.onPressOut && (() => p.onPressOut(touchLike())),
    }), () => p["aria-label"] ?? p.accessibilityLabel ?? wordsIn(typeof p.children === "function" ? null : p.children),
    { button: () => /^(button|tab|link|switch|checkbox|radio)$/.test(p.role ?? p.accessibilityRole ?? "") });
    return <R {...p} ref={(n: any) => { node.current = n; give(ref, n); }} style={withRing(p.style, ringed)} />;
  });
  One.displayName = `PadOne(${R.displayName ?? R.name ?? "Control"})`;
  const Joined = forwardRef<any, any>((p, ref) => (p.role === "dialog" ? <PadScope><One {...p} ref={ref} /></PadScope> : <One {...p} ref={ref} />));
  Joined.displayName = `Pad(${R.displayName ?? R.name ?? "Control"})`;
  if (R.staticConfig) (Joined as any).staticConfig = R.staticConfig;
  return Joined as unknown as C;
}

/** A field: A opens the keyboard on it, B puts the keyboard away. */
export function typable<C>(Raw: C): C {
  if (!PAD_READY) return Raw;
  const R = Raw as any;
  const Joined = forwardRef<any, any>((p, ref) => {
    const live = !p.disabled && p.editable !== false && p.readOnly !== true;
    const { node, ringed, entry } = useJoin(live, () => ({ press: () => node.current?.focus?.() }), () => "", { typed: true });
    return <R {...p} ref={(n: any) => { node.current = n; give(ref, n); }} style={withRing(p.style, ringed)}
              onFocus={(e: any) => { LAYER.typing = entry.current; p.onFocus?.(e); }}
              onBlur={(e: any) => { if (LAYER.typing === entry.current) LAYER.typing = null; p.onBlur?.(e); }} />;
  });
  Joined.displayName = `Pad(${R.displayName ?? R.name ?? "Field"})`;
  if (R.staticConfig) (Joined as any).staticConfig = R.staticConfig;
  return Joined as unknown as C;
}

/** A page or a row that scrolls: what is focused is brought into view, and the right stick moves it. */
export function scrollable<C>(Raw: C): C {
  if (!PAD_READY) return Raw;
  const R = Raw as any;
  const Joined = forwardRef<any, any>((p, ref) => {
    const node = useRef<any>(null), up = useContext(ScrollContext), scope = useContext(ScopeContext), hidden = useContext(HiddenContext);
    const across = !!p.horizontal;
    const [s] = useState<Scroller>(() => ({ node: () => node.current, across, at: 0, whole: 0, seen: 0, up,
      to: (at, animated) => node.current?.scrollTo?.(across ? { x: at, y: 0, animated } : { x: 0, y: at, animated }) }));
    useEffect(() => (hidden ? undefined : LAYER.scrolls(s, scope)), [s, scope, hidden]);
    const size = across ? "width" : "height";
    return (
      <ScrollContext.Provider value={s}>
        {/* every step, whatever the page asked: Android drops what comes sooner, the last one too, and `at` would stay short */}
        <R {...p} scrollEventThrottle={16} ref={(n: any) => { node.current = n; give(ref, n); }}
           onLayout={(e: any) => { console.info(`PADLOG layout ${across} ${e.nativeEvent.layout[size]}`); s.seen = e.nativeEvent.layout[size]; p.onLayout?.(e); }}
           onContentSizeChange={(w: number, h: number) => { console.info(`PADLOG size ${across} ${w}x${h}`); s.whole = across ? w : h; p.onContentSizeChange?.(w, h); }}
           onScroll={(e: any) => { const n = e.nativeEvent; console.info(`PADLOG heard ${across} ${JSON.stringify(n.contentOffset)} ${JSON.stringify(n.contentSize)}`); s.at = n.contentOffset[across ? "x" : "y"]; if (n.contentSize) s.whole = n.contentSize[size]; if (n.layoutMeasurement) s.seen = n.layoutMeasurement[size]; p.onScroll?.(e); }} />
      </ScrollContext.Provider>
    );
  });
  Joined.displayName = "Pad(ScrollView)";
  return Joined as unknown as C;
}
