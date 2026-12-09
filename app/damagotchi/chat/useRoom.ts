// C-795: the conversations, held while the app runs -- each with the hub's pages, what was typed and not yet answered, and the
// box's draft, the last two kept on this device (state/place.ts) and gone with the household (net.ts leaving).
import { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import { chatPage, forget, newTurn, sayTo } from "../../platform/chat";
import { leaving, ON_PHONE } from "../../platform/net";
import { useFresh } from "../../platform/useApi";
import { chatTheme, type ChatTheme } from "../../shared/ui/chatTheme";
import { ChatRoom, type Kept, type Room, type Who } from "../../state/chatRoom";
import { forgetPlaces, placeOf, setPlace } from "../../state/place";

const rooms = new Map<number, ChatRoom>();
leaving.add({ send: async () => {}, clear: () => { rooms.forEach((r) => r.close()); rooms.clear(); forgetPlaces("chat"); } });

function roomOf(who: Who, begun: boolean): ChatRoom {
  let r = rooms.get(who.daemon);
  if (!r) {
    r = new ChatRoom(who, begun, {
      page: chatPage, forget, id: newTurn, onPhone: ON_PHONE,
      say: (w, text, history, turn) => sayTo({ ...w, last: null }, text, history, turn),
      load: (d) => placeOf<Kept | null>(`chat.${d}`, null), keep: (d, k) => setPlace(`chat.${d}`, k),
    });
    rooms.set(who.daemon, r);
  }
  return r;
}

/** a conversation, read as it opens and again when there is a fresher answer */
export function useRoom(who: Who, begun: boolean): [ChatRoom, Room] {
  const room = useMemo(() => { const r = roomOf(who, begun); r.met(who, begun); return r; }, [who, begun]);
  const fresh = useFresh();
  useEffect(() => { room.refresh(); }, [room, fresh]);
  return [room, useSyncExternalStore(room.subscribe, room.look, room.look)];
}

/** the colours of the conversation this is in */
export const ChatColours = createContext<ChatTheme>(chatTheme(0, "light"));
export const useColours = () => useContext(ChatColours);
