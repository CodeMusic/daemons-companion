// C-696: a PDF on Android, whose web view draws none itself: PDF.js, in a page written beside the file, draws each page as
// it comes near the screen. The file is the one kept on the device; only PDF.js is fetched, so the first book needs the
// internet once.
import { useMemo } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";
import { writeBeside } from "../../state/manual";
import { useWebPad } from "../pad/web";

const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/";
const page = (name: string) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>html,body{margin:0;background:#525659;font:14px sans-serif;color:#e6e8ee}canvas{display:block;width:100%;background:#fff}
.p{margin:0 auto 8px;max-width:900px;background:#fff}#say{padding:24px;text-align:center}</style></head><body><div id="say">Opening the book…</div>
<script src="${PDFJS}pdf.min.js" onerror="document.getElementById('say').textContent='The reader could not be fetched. Connect to the internet once, or use SHARE.'"></script>
<script>(async function(){ if(!window.pdfjsLib) return; const say=document.getElementById("say");
try { pdfjsLib.GlobalWorkerOptions.workerSrc="${PDFJS}pdf.worker.min.js";
const data=await new Promise((ok,no)=>{const x=new XMLHttpRequest();x.open("GET",${JSON.stringify(name)});x.responseType="arraybuffer";x.onload=()=>ok(x.response);x.onerror=no;x.send();});
const doc=await pdfjsLib.getDocument({data}).promise, one=(await doc.getPage(1)).getViewport({scale:1}); say.remove();
const drawn=new Set(), draw=async (el)=>{const n=+el.dataset.n; if(drawn.has(n)) return; drawn.add(n);
const p=await doc.getPage(n), v=p.getViewport({scale:1}), scale=el.clientWidth/v.width*Math.min(2.5,window.devicePixelRatio||1), at=p.getViewport({scale});
const c=document.createElement("canvas"); c.width=at.width; c.height=at.height; el.style.aspectRatio=v.width+"/"+v.height; el.replaceChildren(c);
await p.render({canvasContext:c.getContext("2d"),viewport:at}).promise;};
const near=new IntersectionObserver((es)=>es.forEach((e)=>{const n=+e.target.dataset.n; if(e.isIntersecting) draw(e.target); else if(drawn.has(n)){drawn.delete(n); e.target.replaceChildren();}}),{rootMargin:"1500px"});
for(let n=1;n<=doc.numPages;n++){const d=document.createElement("div"); d.className="p"; d.dataset.n=n; d.style.aspectRatio=one.width+"/"+one.height; document.body.appendChild(d); near.observe(d);}
} catch(e) { say.textContent="This book could not be opened: "+(e&&e.message||e); if(!say.isConnected) document.body.prepend(say); } })();</script></body></html>`;   // DRAFT

export function PdfPages({ uri }: { uri: string }) {
  const at = useMemo(() => {
    const name = decodeURIComponent(uri.split("/").pop() ?? "");
    return writeBeside(`${name}.html`, page(encodeURIComponent(name)));
  }, [uri]);
  const pad = useWebPad();
  return (
    <View {...pad.frame} style={{ flex: 1 }}>
      <WebView {...pad.web} source={{ uri: at }} originWhitelist={["*"]} allowFileAccess allowFileAccessFromFileURLs allowUniversalAccessFromFileURLs
               nestedScrollEnabled style={{ flex: 1, backgroundColor: "#525659" }} />
    </View>
  );
}
