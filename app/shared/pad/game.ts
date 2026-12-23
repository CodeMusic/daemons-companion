// C-696: what the shell and the game say to each other on a handheld: whether the game is on screen and playing (it then
// fills the screen and has the buttons), and the way back to its title for the menu.
let shown = false, title: (() => Promise<void>) | null = null;
const heard = new Set<() => void>();
export const gameShown = () => shown;
export const onGameShown = (f: () => void) => { heard.add(f); return () => { heard.delete(f); }; };
export function sayGame(on: boolean, toTitle: (() => Promise<void>) | null) { title = toTitle; if (on !== shown) { shown = on; heard.forEach((f) => f()); } }
export const toGameTitle = async () => { await title?.(); };
