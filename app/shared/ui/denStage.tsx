// C-113: the daemon in its den, on TODAY -- its type's place, as the widget (targets/widget/Den.swift), the boards and
// the Tab5 draw it, from the same description (server/src/damagotchi/dens.ts). No SVG here: the wall is bands, the motif small
// views (a line is a thin rotated bar), so it needs nothing native and draws the same on the site. The daemon walks it
// side to side and faces the way it goes; asleep, it stays put with a z; `hop` changes when it is tended.
import type { Thrive } from "../../../server/src/damagotchi/thrive";
import { AuroraSky, DawnLight, DawnRim, HourPie, WitchShimmer } from "../pages/Witching";   // C-305 the aurora
import { SingNotes, singingMs, type Singing } from "./singNotes";   // C-418: TRAIN sings
import { Served, type Serving } from "./served";   // C-302   // C-236, C-237; T-519 the creator's hour
import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Platform, StyleSheet, Text, View } from "react-native";
import speciesJson from "../../../server/data/species.json";
import { den as denOf } from "../../../server/src/damagotchi/dens";
import type { Drawn } from "../../../server/src/damagotchi/expressions";

const SPECIES = speciesJson as unknown as Record<string, { types?: string[] }>;
const PIXELATED = Platform.OS === "web" ? ({ imageRendering: "pixelated" } as object) : {};
const NATIVE = Platform.OS !== "web";
const FLOOR_AT = 0.8;

type Shape =
  | { k: "dot"; x: number; y: number; r: number; faint?: boolean }
  | { k: "line"; x0: number; y0: number; x1: number; y1: number; w: number }
  | { k: "oval"; x: number; y: number; rx: number; ry: number; fill: boolean; w?: number; faint?: boolean }
  | { k: "diamond"; x: number; y: number; a: number }
  | { k: "rect"; x: number; y: number; w: number; h: number; lw: number };

// The same scatter every time for a motif, as the widget and the boards seed theirs.
function scatter(seed: string) {
  let s = 2166136261;
  for (const c of seed) s = Math.imul(s ^ c.charCodeAt(0), 16777619) >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return (s >>> 8) / 16777216; };
}

// The motif as shapes, in the den's own pixels -- Den.swift's drawing, step for step.
function motif(m: string, w: number, h: number): Shape[] {
  const fy = h * FLOOR_AT, u = Math.min(w, h) / 40, r = scatter(m), out: Shape[] = [];
  const curve = (f: (x: number) => number, lw: number, step = 8) => {
    for (let x = step; x <= w + step; x += step) out.push({ k: "line", x0: x - step, y0: f(x - step), x1: x, y1: f(x), w: lw });
  };
  switch (m) {
    case "waves": for (let row = 0; row < 4; row++) { const y = fy - row * 6 * u - 3 * u; curve((x) => y + Math.sin(x / (5 * u) + row) * 1.6 * u, Math.max(1, u * (1.2 - row * 0.2))); } break;
    case "grass": for (let i = 0, n = Math.floor(w / (2.2 * u)); i < n; i++) { const x = r() * w, t = (3 + r() * 6) * u, lean = (r() - 0.5) * 3 * u; out.push({ k: "line", x0: x, y0: fy, x1: x + lean, y1: fy - t, w: Math.max(1, u * 0.7) }); } break;
    case "strata": for (let i = 0; i < 5; i++) { const y = fy - i * 4.5 * u; curve((x) => y - Math.sin(x / (13 * u) + i * 1.7) * u, u * (1.6 - i * 0.25), 10); } break;
    case "cairn": { let sw = 9 * u, y = fy; for (let i = 0; i < 5; i++) { const sh = sw * 0.45; out.push({ k: "oval", x: w * 0.84, y: y - sh / 2, rx: sw / 2, ry: sh / 2, fill: true }); y -= sh * 0.9; sw *= 0.78; } break; }
    case "specks": for (let i = 0; i < 70; i++) out.push({ k: "dot", x: r() * w, y: r() * fy, r: (0.5 + r()) * u / 2 }); break;
    case "rings": for (let i = 1; i <= 6; i++) out.push({ k: "oval", x: w / 2, y: fy * 0.55, rx: i * 5 * u, ry: i * 5 * u, fill: false, w: u * 0.6 }); break;
    case "embers": for (let i = 0; i < 40; i++) { const y = fy * (1 - r() ** 0.6); out.push({ k: "dot", x: r() * w, y, r: (0.4 + 1.2 * y / fy) * u / 2 }); } break;
    case "drips": for (let i = 0, n = Math.floor(w / (4 * u)); i < n; i++) { const x = r() * w, l = (3 + r() * 12) * u; out.push({ k: "line", x0: x, y0: 0, x1: x, y1: l, w: u * 0.9 }, { k: "dot", x, y: l, r: u }); } break;
    case "carrier": for (const [f, a] of [[1, 4], [0.5, 2]]) curve((x) => fy * 0.45 + Math.sin(x / (4 * u) * f) * a * u, u * 0.8 * f + 0.5, 6); break;
    case "grid":
      for (let x = 0; x <= w; x += 6 * u) out.push({ k: "line", x0: x, y0: 0, x1: x, y1: fy, w: 0.6 });
      for (let y = 0; y <= fy; y += 6 * u) out.push({ k: "line", x0: 0, y0: y, x1: w, y1: y, w: 0.6 });
      break;
    case "plates":
      for (let x = 0; x <= w; x += 12 * u) {
        out.push({ k: "line", x0: x, y0: 0, x1: x, y1: fy, w: u * 0.8 });
        for (let y = 3 * u; y < fy; y += 9 * u) out.push({ k: "dot", x: x + 2.2 * u, y, r: 0.7 * u }, { k: "dot", x: x + 9.8 * u, y, r: 0.7 * u });
      }
      break;
    case "flecks": for (let i = 0; i < 26; i++) { const x = r() * w, y = r() * fy, a = (0.8 + r()) * u;
      for (let k = 0; k < 3; k++) { const t = (k * Math.PI) / 3; out.push({ k: "line", x0: x - Math.cos(t) * a, y0: y - Math.sin(t) * a, x1: x + Math.cos(t) * a, y1: y + Math.sin(t) * a, w: 0.7 }); } } break;
    case "facets": for (let i = 0; i < 18; i++) out.push({ k: "diamond", x: r() * w, y: r() * fy, a: (1 + r() * 1.6) * u }); break;
    case "box": for (let i = 1; i <= 3; i++) { const k = i * 3.5 * u; out.push({ k: "rect", x: k, y: k, w: w - 2 * k, h: fy - k, lw: u * 0.5 }); } break;
    case "fog": for (let i = 0; i < 8; i++) { const x = r() * w, y = r() * fy, a = (6 + r() * 10) * u; out.push({ k: "oval", x, y, rx: a, ry: a / 2, fill: true, faint: true }); } break;
    case "streaks": for (let i = 0; i < 14; i++) { const x = r() * w, y = r() * fy, l = (6 + r() * 14) * u; out.push({ k: "line", x0: x, y0: y, x1: x + l, y1: y - l * 0.35, w: u * 0.6 }); } break;
    default: for (let i = 0; i < 3; i++) { const a = (14 - i * 3) * u; out.push({ k: "oval", x: w / 2, y: fy, rx: a, ry: a * 0.22, fill: false, w: u * 0.8 }); }   // CONTENT, the nest
  }
  return out;
}

function ShapeView({ s, ink }: { s: Shape; ink: string }) {
  switch (s.k) {
    case "dot": return <View style={{ position: "absolute", left: s.x - s.r, top: s.y - s.r, width: 2 * s.r, height: 2 * s.r, borderRadius: s.r, backgroundColor: ink }} />;
    case "line": {
      const dx = s.x1 - s.x0, dy = s.y1 - s.y0, len = Math.hypot(dx, dy) + s.w / 2;
      return <View style={{ position: "absolute", left: (s.x0 + s.x1) / 2 - len / 2, top: (s.y0 + s.y1) / 2 - s.w / 2, width: len, height: s.w,
                            backgroundColor: ink, borderRadius: s.w / 2, transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }] }} />;
    }
    case "oval": return <View style={{ position: "absolute", left: s.x - s.rx, top: s.y - s.ry, width: 2 * s.rx, height: 2 * s.ry, borderRadius: Math.max(s.rx, s.ry),
                                       ...(s.fill ? { backgroundColor: ink, opacity: s.faint ? 0.45 : 1 } : { borderWidth: s.w ?? 1, borderColor: ink }) }} />;
    case "diamond": return <View style={{ position: "absolute", left: s.x - s.a * 0.6, top: s.y - s.a * 0.6, width: s.a * 1.2, height: s.a * 1.2, backgroundColor: ink,
                                          transform: [{ scaleY: 1.6 }, { rotate: "45deg" }] }} />;
    case "rect": return <View style={{ position: "absolute", left: s.x, top: s.y, width: s.w, height: s.h, borderWidth: s.lw, borderBottomWidth: 0, borderColor: ink }} />;
  }
}

// C-119: the expression the server describes -- its pose moves the daemon here (still, a slower breath, a shake, lower and
// squashed), its eye patches and its mark are drawn over the sprite in the sprite's own pixels; the shade is in `art`.
export function DenStage({ species, art, asleep, hop, height = 180, expression, thrive, witching, shimmer = 1, dawn = 0, serving = null, singing = null, aurora = null, both = false, together = null, veiled = null, spiral = null, look = false, overlay = null }:
  { species: number; art: React.ReactNode; asleep: boolean; hop: number; height?: number; expression?: Drawn | null; thrive?: Thrive | null;
    witching?: boolean; shimmer?: number; dawn?: number; serving?: Serving | null; singing?: Singing | null; aurora?: string | null; both?: boolean;
    together?: Together | null; veiled?: [number, number, number, number][] | null; spiral?: Spiral | null;
    look?: boolean; overlay?: React.ReactNode }) {   // C-803: it stops in the den's left third and turns to its bubble, drawn over the den   // C-555: a reverie plays -- spirals in its eyes   // C-357, THE MASK: a week unanswered, a small mask over its eyes   // C-327: another household device's daemon in the same space   // C-305: the edition whose line the sky takes; C-306: both lines   // C-302: what it was just given   // T-519: the shimmer as strong as the hour is now; the creator's hour's light   // C-236, C-237: in the witching hour no shadow; the hour's pie behind it, its shimmer about it
  // C-418: it stands where it is to sing, and the notes stream toward the open side of the den
  const [singOn, setSingOn] = useState(false), [ahead, setAhead] = useState<1 | -1>(-1);
  const pose = expression?.pose, still = (pose ? pose.still : asleep) || singOn || !!spiral || look;   // C-555: entranced, it stands still
  const [w, setW] = useState(0);
  const d = useMemo(() => denOf(SPECIES[String(species)]?.types ?? []), [species]);
  const shapes = useMemo(() => (w ? motif(d.motif, w, height) : []), [d.motif, w, height]);
  // C-327: two in one den -- each smaller, this one walking its own half, the other standing in the other half facing it
  const side = together ? Math.min(Math.round(height * 0.62), w ? Math.floor(w / 2) - 8 : 192) : Math.min(Math.round(height * 0.8), 192), fy = height * FLOOR_AT;
  const x = useRef(new Animated.Value(0.5)).current, bob = useRef(new Animated.Value(0)).current, up = useRef(new Animated.Value(0)).current;
  const [right, setRight] = useState(false);

  const shake = useRef(new Animated.Value(0)).current;
  useEffect(() => {                                           // it walks: one leg, then back, facing the way it goes
    if (look) {                                               // C-803: to the left third, facing its bubble on the right
      x.stopAnimation(); setRight(true);
      Animated.timing(x, { toValue: 0.2, duration: 700, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }).start();
      return;
    }
    if (still) { if (!singOn) x.setValue(0.5); return; }   // singing, it stops where it is
    let on = true, to = 1;
    const leg = () => {
      if (!on) return;
      setRight(to === 1);
      Animated.timing(x, { toValue: to, duration: 5200, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }).start(({ finished }) => { if (finished) { to = 1 - to; leg(); } });
    };
    leg();
    const deep = pose?.bob ?? 1;                              // a glad breath is bigger, a low one smaller and slower
    const breath = Animated.loop(Animated.sequence([
      Animated.timing(bob, { toValue: -4 * deep, duration: 840 / Math.max(0.5, Math.min(1.4, deep)), easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }),
      Animated.timing(bob, { toValue: 0, duration: 840 / Math.max(0.5, Math.min(1.4, deep)), easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE })]));
    breath.start();
    const tremble = pose?.shake ? Animated.loop(Animated.sequence([
      Animated.timing(shake, { toValue: 1.5, duration: 70, useNativeDriver: NATIVE }),
      Animated.timing(shake, { toValue: -1.5, duration: 70, useNativeDriver: NATIVE })])) : null;
    tremble?.start();
    return () => { on = false; x.stopAnimation(); breath.stop(); tremble?.stop(); shake.setValue(0); };
  }, [still, look, pose?.bob, pose?.shake, x, bob, shake]);

  useEffect(() => {                                           // C-418: stopped where it is (read once, as it stops)
    if (!singing?.lesson.part) return;
    x.stopAnimation((v) => { setAhead(v < 0.5 ? 1 : -1); setSingOn(true); });
    const t = setTimeout(() => setSingOn(false), singingMs(singing.lesson));
    return () => clearTimeout(t);
  }, [singing, x]);

  useEffect(() => {                                           // tended: a hop
    if (!hop) return;
    Animated.sequence([
      Animated.timing(up, { toValue: -side * 0.16, duration: 160, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE }),
      Animated.spring(up, { toValue: 0, bounciness: 12, useNativeDriver: NATIVE })]).start();
  }, [hop, up, side]);

  const room = Math.max(0, w - side);
  const half = Math.max(0, w / 2 - side), from = together?.mine === "right" ? w / 2 : 0;   // C-327: its own half
  const px = Math.max(2, Math.round(side / 48));
  const ink = d.glow, faintInk = d.glow;
  return (
    <View onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}
          style={{ height, borderRadius: 10, overflow: "hidden", backgroundColor: d.deep }} accessibilityElementsHidden={!overlay} importantForAccessibility={overlay ? "auto" : "no-hide-descendants"}>
      {Array.from({ length: 16 }, (_, i) => (                 // the wall over its deep, in bands
        <View key={i} style={{ position: "absolute", left: 0, right: 0, top: (fy * i) / 16, height: fy / 16 + 1, backgroundColor: mix(d.wall, d.deep, i / 15) }} />
      ))}
      {aurora ? <AuroraSky w={w} fy={fy} edition={aurora} both={both} /> : null}{/* C-305: a night of light, the book mended; C-306 */}
      <View style={[StyleSheet.absoluteFill, { opacity: 0.22 }]}>{shapes.map((s, i) => <ShapeView key={i} s={s} ink={ink} />)}</View>
      {thrive ? <WeekMarks thrive={thrive} w={w} fy={fy} ink={d.glow} /> : null}
      <View style={{ position: "absolute", left: 0, right: 0, top: fy, bottom: 0, backgroundColor: d.floor, borderTopWidth: 1.5, borderTopColor: mix(d.floor, faintInk, 0.25) }} />
      <DawnLight w={w} height={height} level={dawn} />{/* T-519: 4:24 to 5:12, light from the floor up, motes rising */}
      {w ? (
        <Animated.View style={{ position: "absolute", left: 0, top: fy - side + side * 0.06, width: side, height: side,
                                transform: [{ translateX: Animated.add(x.interpolate({ inputRange: [0, 1], outputRange: together ? [from, from + half] : [0, room] }), shake) }, { translateY: Animated.add(bob, up) }] }}>
          {thrive && thrive.glow > 0 ? [0.84, 0.68, 0.52].map((r, i) => (   // C-207: a good week, a soft light about it -- rings
            <View key={i} style={{ position: "absolute", left: side * (0.5 - r / 2), top: side * (0.52 - r / 2), width: side * r, height: side * r,   // that fade
                                   borderRadius: side, backgroundColor: ink, opacity: 0.045 * Math.min(1, thrive.glow / 100) }} />)) : null}
          {witching ? <HourPie side={side} />
            : <View style={{ position: "absolute", left: side * 0.22, top: side * 0.9, width: side * 0.55, height: side * 0.09, borderRadius: side, backgroundColor: "rgba(0,0,0,0.28)" }} />}
          <View style={[{ width: side, height: side, transform: [{ translateY: ((pose?.dy ?? 0) * side) / 64 + (side * (1 - (pose?.squash ?? 1))) / 2 },
                                                                  { scaleY: pose?.squash ?? 1 }, { scaleX: (right ? -1 : 1) * (pose?.girth ?? 1) }] }, PIXELATED as any]}>{/* C-266: as wide as it has been fed and trained */}
            {art}
            {(expression?.patch ?? []).map((p, i) => (               // its eyes, as it feels: rectangles of the sprite's own pixels
              <View key={i} style={{ position: "absolute", left: (p.x * side) / 64, top: (p.y * side) / 64, width: (p.w * side) / 64 + 0.5,
                                     height: (p.h * side) / 64 + 0.5, backgroundColor: `rgb(${p.rgb.join(",")})` }} />
            ))}
            {veiled ? <Veil eyes={veiled.length ? veiled : (expression?.patch ?? []).map((p) => [p.x, p.y, p.w, p.h] as [number, number, number, number])} side={side} /> : null}
            {spiral ? <SpiralEyes spiral={spiral} side={side} mirrored={right}
                                  eyes={spiral.eyes?.length ? spiral.eyes : (expression?.patch ?? []).map((p) => [p.x, p.y, p.w, p.h] as Box)} /> : null}
          </View>
          {witching ? <WitchShimmer side={side} level={shimmer} /> : null}
          <DawnRim side={side} level={dawn} />
          {together ? null : <SingNotes singing={singing} side={side} right={right} ahead={ahead} />}{/* C-418: the notes from its mouth, then the binary back */}
          {/* C-302: what it was given, on the floor in front of it -- the way it faces */}
          {together ? null : <Served serving={serving} px={px}
                  style={{ top: side * 0.95 - 12 * px, ...(right ? { right: -side * 0.06 } : { left: -side * 0.06 }) }} />}
          {expression?.mark ? <Mark mark={expression.mark} size={Math.round(side * 0.2)} style={{ position: "absolute", right: side * 0.04, top: side * 0.02 }} />
            : asleep && !expression ? <Text allowFontScaling={false} style={{ position: "absolute", right: side * 0.02, top: side * 0.05, color: d.glow, fontWeight: "700", fontSize: Math.max(11, side * 0.13), fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace" }}>z  z</Text> : null}
        </Animated.View>
      ) : null}
      {w && together ? (
        <>
          <View style={{ position: "absolute", left: (together.mine === "left" ? w * 0.75 : w * 0.25) - side / 2, top: fy - side + side * 0.06, width: side, height: side }}>
            <View style={{ position: "absolute", left: side * 0.22, top: side * 0.9, width: side * 0.55, height: side * 0.09, borderRadius: side, backgroundColor: "rgba(0,0,0,0.28)" }} />
            <View style={[{ width: side, height: side, transform: [{ scaleX: together.mine === "left" ? 1 : -1 }] }, PIXELATED as any]}>{together.art}</View>
          </View>
          {/* C-327: what either device gave, in the middle, the two either side of it */}
          <Served serving={serving} px={px} style={{ left: w / 2 - 6 * px, top: fy - 12 * px + side * 0.06 }} />
        </>
      ) : null}
      {overlay ? <View style={StyleSheet.absoluteFill} pointerEvents="box-none">{overlay}</View> : null}
    </View>
  );
}

// C-327: the other daemon in this den -- its picture, and which side THIS device's own daemon stands on
export type Together = { art: React.ReactNode; mine: "left" | "right" };

// C-207 (the user, 2026-10-28: "it reflects in the way your daemon appears ... subtly"): the week, on the den's wall -- a
// small star for each goal finished (at most five), and a crescent after a vivid night. Pixels in the den's own light.
const STAR = ["..#..", ".###.", "#####", ".###.", "..#.."], MOON = ["..###.", ".##...", "##....", "##....", ".##...", "..###."];
function Pixels({ rows, px, colour, style }: { rows: string[]; px: number; colour: string; style: object }) {
  return (
    <View style={[{ position: "absolute", width: rows[0].length * px, height: rows.length * px }, style]}>
      {rows.flatMap((row, y) => [...row].map((c, x) => c === "." ? null :
        <View key={`${x}-${y}`} style={{ position: "absolute", left: x * px, top: y * px, width: px + 0.3, height: px + 0.3, backgroundColor: colour }} />))}
    </View>
  );
}
// C-357, THE MASK (the user's pick, 2026-11-17): a daemon whose reads and leans have gone a week unanswered wears a small
// mask -- a dark band across its eyes with the eyes left open, drawn in the sprite's own 64 x 64 frame from the eye boxes a
// person checked (server data/faces.json), or the expression's eye patches. With neither, a band where a face's eyes
// usually are. Answer one in READS, and it comes off. DRAFT.
const VEIL = "#211a26";
type Box = [number, number, number, number];
function Veil({ eyes, side }: { eyes: Box[]; side: number }) {
  const u = side / 64;
  const rect = (x: number, y: number, w: number, h: number, k: string) => w > 0 && h > 0
    ? <View key={k} style={{ position: "absolute", left: x * u, top: y * u, width: w * u + 0.5, height: h * u + 0.5, backgroundColor: VEIL, opacity: 0.94 }} />
    : null;
  if (!eyes.length) return rect(18, 20, 28, 7, "band");
  const row = [...eyes].sort((a, b) => a[0] - b[0]);
  const ey0 = Math.min(...row.map((e) => e[1])), ey1 = Math.max(...row.map((e) => e[1] + e[3]));
  const x0 = row[0][0] - 3, x1 = Math.max(...row.map((e) => e[0] + e[2])) + 3, y0 = ey0 - 2, y1 = ey1 + 2;
  const parts = [rect(x0, y0, x1 - x0, ey0 - y0, "top"), rect(x0, ey1, x1 - x0, y1 - ey1, "bottom")];
  let from = x0;                                               // across the eyes' row: everything but the eyes
  row.forEach((e, i) => { parts.push(rect(from, ey0, e[0] - from, ey1 - ey0, `gap${i}`)); from = Math.max(from, e[0] + e[2]); });
  parts.push(rect(from, ey0, x1 - from, ey1 - ey0, "end"));
  return <>{parts}</>;
}

// C-555 (the user, 2026-11-24: "as it plays u will see sprials in its eyes rotating either clockwise or counterclockwise,
// and in a specific color (depending on type) with the spiral outlines in black"): a spiral over each eye, in the sprite's
// own 64 x 64 frame -- a pale disc ringed in black, and on it an arm of pixel dots in the reverie's colour, each dot laid
// on a larger black one so the arm is outlined. It turns counterclockwise while the beat falls (winding down: SLEEP,
// SUSPEND), clockwise while it rises, a turn a second at 10 Hz. The eyes are the boxes a person checked (data/faces.json),
// else the expression's eye patches, else where a face's eyes usually are. DRAFT.
export type Spiral = { eyes: Box[] | null; colour: string; trend: -1 | 1; beat: number };
const EYES_USUALLY: Box[] = [[20, 21, 7, 7], [37, 21, 7, 7]];
const ARM = Array.from({ length: 44 }, (_, i) => i / 43);       // along the arm, from the centre out (1.75 turns)
function SpiralEyes({ spiral, eyes, side, mirrored }: { spiral: Spiral; eyes: Box[]; side: number; mirrored: boolean }) {
  const u = side / 64, turn = useRef(new Animated.Value(0)).current;
  const rps = Math.max(0.08, Math.min(1.5, spiral.beat / 10));
  // facing right the sprite is mirrored, which would turn the spiral the other way: turn it back
  const dir = spiral.trend * (mirrored ? -1 : 1);
  useEffect(() => {
    turn.setValue(0);
    const loop = Animated.loop(Animated.timing(turn, { toValue: 1, duration: 1000 / rps, easing: Easing.linear, useNativeDriver: NATIVE }));
    loop.start();
    return () => loop.stop();
  }, [turn, rps]);
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", dir > 0 ? "360deg" : "-360deg"] });
  return (
    <>
      {(eyes.length ? eyes : EYES_USUALLY).map(([x, y, w, h], i) => {
        // at least 4.5 sprite pixels out, so a small eye's spiral still reads (seen on EMERGENCE's 4 x 4 eye)
        const r = Math.max(Math.max(w, h) / 2 + 2, 4.5), d = 2 * r * u, dot = Math.max(1.2, 0.75 * u), rim = dot + Math.max(1.2, 0.7 * u);
        const at = (t: number, s: number) => {
          const a = t * 1.75 * 2 * Math.PI, rr = t * (r - 1.1) * u;
          return { position: "absolute" as const, left: d / 2 + rr * Math.cos(a) - s / 2, top: d / 2 + rr * Math.sin(a) - s / 2, width: s, height: s, borderRadius: s / 2 };
        };
        return (
          <Animated.View key={i} style={{ position: "absolute", left: (x + w / 2 - r) * u, top: (y + h / 2 - r) * u, width: d, height: d,
                                          borderRadius: d / 2, backgroundColor: "#f4f2ea", borderWidth: Math.max(1, 0.6 * u), borderColor: "#0d0d0d",
                                          transform: [{ rotate }] }}>
            {ARM.map((t) => <View key={`o${t}`} style={[at(t, rim), { backgroundColor: "#0d0d0d" }]} />)}
            {ARM.map((t) => <View key={`c${t}`} style={[at(t, dot), { backgroundColor: spiral.colour }]} />)}
          </Animated.View>
        );
      })}
    </>
  );
}

function WeekMarks({ thrive, w, fy, ink }: { thrive: Thrive; w: number; fy: number; ink: string }) {
  if (!w) return null;
  const px = Math.max(1.5, Math.round(fy / 70));
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {thrive.moon ? <Pixels rows={MOON} px={px} colour={ink} style={{ left: w * 0.08, top: fy * 0.12, opacity: 0.7 }} /> : null}
      {Array.from({ length: thrive.stars }, (_, i) => (
        <Pixels key={i} rows={STAR} px={px * 0.8} colour={ink}
                style={{ left: w * (0.62 + 0.07 * i), top: fy * (0.1 + 0.07 * (i % 2)), opacity: 0.55 }} />
      ))}
    </View>
  );
}

// C-119: the expression's 8x8 mark -- zz, a heart, a drop -- in the game's own pixels; never mirrored
function Mark({ mark, size, style }: { mark: NonNullable<Drawn["mark"]>; size: number; style: object }) {
  const px = size / 8;
  return (
    <View style={[{ width: size, height: size }, style]}>
      {mark.rows.flatMap((row, y) => [...row].map((c, x) => c === "." ? null : (
        <View key={`${x}-${y}`} style={{ position: "absolute", left: x * px, top: y * px, width: px + 0.3, height: px + 0.3,
                                         backgroundColor: c === "o" ? "#ffffff" : `rgb(${mark.rgb.join(",")})` }} />)))}
    </View>
  );
}

function mix(a: string, b: string, k: number) {
  const p = (h: string, i: number) => parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16);
  return "#" + [0, 1, 2].map((i) => Math.round(p(a, i) * (1 - k) + p(b, i) * k).toString(16).padStart(2, "0")).join("");
}
