// C-696: a page in a web view, moved with the buttons: down and up when nothing else is in that direction, and the right
// stick. It is one of its screen's scrollers, as a ScrollView is; the page says how long it is and where it stands.
import { useContext, useEffect, useRef, useState } from "react";
import type { WebView, WebViewMessageEvent, WebViewProps } from "react-native-webview";
import { PAD_READY } from "../../state/padmode";
import { ScopeContext } from "./join";
import { LAYER, type Node, type Scroller } from "./layer";

const SAYS = `(function(){var last="";setInterval(function(){var e=document.scrollingElement||document.documentElement;
var m=JSON.stringify({pad:{at:e.scrollTop,whole:e.scrollHeight,seen:window.innerHeight}});
if(m!==last){last=m;window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(m);}},250);})();true;`;

/** Spread `web` on the WebView, and `frame` on the native View around it. */
export function useWebPad(heard?: (e: WebViewMessageEvent) => void): { web: Partial<WebViewProps> & { ref?: React.Ref<WebView> }; frame: { ref?: React.Ref<any>; collapsable?: boolean } } {
  const view = useRef<WebView>(null), frame = useRef<Node>(null), scope = useContext(ScopeContext);
  const [s] = useState<Scroller>(() => ({ node: () => frame.current, across: false, at: 0, whole: 0, seen: 0, up: null,
    to: (at, smooth) => view.current?.injectJavaScript(`window.scrollTo({top:${Math.round(at)},behavior:"${smooth ? "smooth" : "auto"}"}); true;`) }));
  useEffect(() => (PAD_READY ? LAYER.scrolls(s, scope) : undefined), [s, scope]);
  if (!PAD_READY) return { web: heard ? { onMessage: heard } : {}, frame: {} };
  return {
    frame: { ref: frame, collapsable: false },
    web: { ref: view, injectedJavaScript: SAYS, onMessage: (e) => {
      try { const p = JSON.parse(e.nativeEvent.data)?.pad; if (p) { Object.assign(s, p); return; } } catch { /* the page's own words */ }
      heard?.(e);
    } },
  };
}
