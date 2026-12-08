// C-795: the big picture of a first meeting, shrinking to its place beside its first line (the Tiiny app's). Straight there
// with Reduce Motion.
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { AccessibilityInfo, Animated, Easing, Platform, View } from "react-native";
import { Sprite } from "./Face";

type Box = { x: number; y: number; size: number };
const MS = 450, WAIT_MS = 800;         // WAIT_MS: for its place to be drawn
const MEASURE_MS = 120;                // what is said does not wait longer than this on the measuring

const boxOf = (view: View | null, tell: (box: Box) => void) => view?.measureInWindow((x, y, width) => { if (width) tell({ x, y, size: width }); });

export function useCalm(): boolean {
  const [calm, setCalm] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setCalm, () => {});
    const s = AccessibilityInfo.addEventListener("reduceMotionChanged", setCalm);
    return () => s?.remove();
  }, []);
  return calm;
}

/** `begin` as the first thing is said, which `then` says. From then until `going` is null: `place` goes round the picture it is
 *  to become, and hides it, and `going` goes under what is said, over whatever else there is. */
export function useShrink(species: number, stage: string, all: RefObject<View | null>, big: RefObject<View | null>) {
  const [from, setFrom] = useState<Box | null>(null), [to, setTo] = useState<Box | null>(null);
  const calm = useCalm();
  const at = useRef(new Animated.Value(0)).current;
  const small = useRef<View>(null);

  useEffect(() => {
    if (!from) return;
    const end = () => { setFrom(null); setTo(null); };
    if (!to) {
      const t = setTimeout(end, WAIT_MS);
      return () => clearTimeout(t);
    }
    at.setValue(0);
    const move = Animated.timing(at, { toValue: 1, duration: MS, easing: Easing.inOut(Easing.cubic), useNativeDriver: Platform.OS !== "web" });
    move.start(({ finished }) => { if (finished) end(); });
    return () => move.stop();
  }, [from, to, at]);

  const inside = useCallback((view: View | null, tell: (box: Box) => void) =>
    boxOf(all.current, (o) => boxOf(view, (b) => tell({ ...b, x: b.x - o.x, y: b.y - o.y }))), [all]);
  const begin = useCallback((then: () => void) => {
    if (calm) return then();
    let gone = false;
    const go = () => { if (!gone) { gone = true; then(); } };
    const t = setTimeout(go, MEASURE_MS);
    inside(big.current, (b) => { if (gone) return; clearTimeout(t); setFrom(b); go(); });
  }, [calm, inside, big]);

  const shrinking = from !== null;
  const place = useCallback((face: ReactNode) => (shrinking
    ? <View ref={small} collapsable={false} style={{ opacity: 0 }} onLayout={() => inside(small.current, (b) => setTo((was) => was ?? b))}>{face}</View>
    : face), [shrinking, inside]);

  let going: ReactNode = null;
  if (from && !to) going = <View style={{ position: "absolute", left: from.x, top: from.y, pointerEvents: "none" }}><Sprite species={species} size={from.size} stage={stage} /></View>;
  if (from && to) {
    const between = (a: number, b: number) => at.interpolate({ inputRange: [0, 1], outputRange: [a, b] });
    const middle = (b: Box) => b.size / 2;
    going = (
      <Animated.View style={{ position: "absolute", left: to.x, top: to.y, pointerEvents: "none", transform: [
        { translateX: between(from.x + middle(from) - to.x - middle(to), 0) }, { translateY: between(from.y + middle(from) - to.y - middle(to), 0) },
        { scale: between(from.size / to.size, 1) }] }}>
        <Sprite species={species} size={to.size} stage={stage} />
      </Animated.View>
    );
  }
  return { begin, place, going };
}
