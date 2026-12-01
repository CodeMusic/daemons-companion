// The hub's only (it runs ffmpeg and keeps files): never imported by core.ts or routes.ts.
// C-633: a STORYBOOK page's picture as a device draws it. The painting is kept at its full size for the app; a device
// asks for a small copy made the first time it is wanted, kept beside the painting as <id>-<page>-<px>c<colours>.png:
// the Tab5 a 256px PNG of 64 colours (its LVGL decodes PNG), the handhelds and the Pi boards a 96px one of sixteen
// (art.ts deviceArt packs it four bits a pixel, as every board's sprite is). One at a time, as thumbs.ts makes covers.
import { existsSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { runFfmpeg } from "./machine/procmesh.js";

type Make = (argv: string[]) => Promise<void>;
export const TAB5_PX = 256, TAB5_COLOURS = 64, BOARD_PX = 96, BOARD_COLOURS = 16;
export const smallStoryOf = (full: string, px: number, colours: number) => full.replace(/\.png$/i, "") + `-${px}c${colours}.png`;

const making = new Map<string, Promise<string | null>>();
let queue: Promise<unknown> = Promise.resolve();

/** The small copy of a page's painting, made if missing or older than it; null when it cannot be. */
export function smallStory(full: string, px: number, colours: number, make: Make = runFfmpeg): Promise<string | null> {
  if (!existsSync(full)) return Promise.resolve(null);
  const small = smallStoryOf(full, px, colours);
  if (existsSync(small) && statSync(small).mtimeMs >= statSync(full).mtimeMs) return Promise.resolve(small);
  const was = making.get(small);
  if (was) return was;
  const part = `${small}.part.png`;
  const run = queue.then(async () => {
    try {
      await make(["-i", full, "-filter_complex",
        `scale=${px}:${px}:force_original_aspect_ratio=decrease:flags=lanczos,split[a][b];` +
        `[a]palettegen=max_colors=${colours}:reserve_transparent=0[p];[b][p]paletteuse=dither=bayer:bayer_scale=3`,
        "-frames:v", "1", part]);
      if (!existsSync(part)) return null;
      renameSync(part, small);
      return small;
    } catch {
      rmSync(part, { force: true });
      return null;
    }
  }).finally(() => making.delete(small));
  queue = run;
  making.set(small, run);
  return run;
}

/** A page's small copies go with it. */
export function dropSmallStories(full: string) {
  const dir = dirname(full), stem = basename(full).replace(/\.png$/i, "") + "-";
  try { for (const n of readdirSync(dir)) if (n.startsWith(stem) && /-\d+c\d+\.png$/.test(n)) rmSync(join(dir, n), { force: true }); } catch { /* gone already */ }
}
