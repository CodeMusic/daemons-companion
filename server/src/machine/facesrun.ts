// BRAIN: visual (see) -- a face model on a node of THE MESH, shown the household's own pictures; what it reads goes home
// C-577: HOW A NODE CALLS ITS FACE READER. A node of THE MESH that has a face model (a python with insightface and the
// model already on the machine, named to the node as MESH_FACES_PY) says "faces" in its caps and takes THE MESH's faces
// jobs (procmesh.ts). It runs one thing for them: its OWN copy of server/tools/faces_read.py, on the job's own pictures,
// writing one file. The hub names nothing to run and no path. MACHINE: what the reading means is hoard/faces.ts.
import { execFile, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const FACES_SCRIPT = fileURLToPath(new URL("../../tools/faces_read.py", import.meta.url));
/** the reader's arguments: its script, where to write, then each picture as <its plain name>=<where it is here> */
export function facesArgv(pictures: Record<string, string>, out: string): string[] {
  const names = Object.keys(pictures);
  if (!names.length || names.some((n) => !/^[a-z0-9]{1,40}$/.test(n))) throw new Error("a faces job's pictures are plainly named");
  return [FACES_SCRIPT, "--out", out, ...names.map((n) => `${n}=${pictures[n]}`)];
}
/** does this python have a face reader ready: the libraries, and the model already on the machine (nothing is fetched) */
export function hasFaceReader(py: string): boolean {
  if (!py) return false;
  try { execFileSync(py, [FACES_SCRIPT, "--ready"], { stdio: "ignore", timeout: 60_000 }); return true; } catch { return false; }
}
/** read the pictures' faces: resolves when the reader has written `out` */
export const runFaces = (py: string, pictures: Record<string, string>, out: string, cwd: string) => new Promise<void>((done, fail) =>
  execFile("nice", ["-n", "15", py, ...facesArgv(pictures, out)], { timeout: 9 * 60_000, cwd, maxBuffer: 4 << 20 },
           (e, _o, err) => (e ? fail(new Error(String(err || e.message).trim().split("\n").pop()!.slice(-200))) : done())));
