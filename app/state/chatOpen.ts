// C-795: the conversation that is open. CHAT's list is a page in the DAEMON tab, but a conversation scrolls by itself with its
// box held above the keyboard, so Shell draws it over the companion's column (never over the game beside it) and this says which.
import { useSyncExternalStore } from "react";
import type { Who } from "./chatRoom";

let open: { who: Who; begun: boolean } | null = null;
const heard = new Set<() => void>();
const tell = () => heard.forEach((f) => f());
export function openChat(who: Who, begun: boolean) { open = { who, begun }; tell(); }
export function closeChat() { if (open) { open = null; tell(); } }
const listen = (f: () => void) => { heard.add(f); return () => { heard.delete(f); }; }, look = () => open;
export const useChatOpen = () => useSyncExternalStore(listen, look, look);
