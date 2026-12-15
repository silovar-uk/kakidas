import { createContext, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { FORMAT_STORAGE_KEY, normalizeFormatRules, resolveFormat, applyQuickBatch, splitQuickKeywords, type QuickFormatProperty, type FormatRule, type FormatStyle, type FormatTarget, type FormatOperator } from "../lib/conditionalFormat.js";

import { BRUSH_KEY, readBrush, brushInput, type Brush } from "../lib/colorBrush.js";

const targetLabels: Record<FormatTarget,string> = {outline:"アウトライン行",paragraphHeading:"段落見出し",paragraphBody:"段落本文"};
const operatorLabels: Record<FormatOperator,string> = {contains:"含む",startsWith:"から始まる",equals:"と完全一致",notContains:"含まない"};
const palette = ["#a03932","#95500c","#78600b","#28664c","#285b98","#754b97","#64748b"];
const colorFields = [["backgroundColor","背景色","#fff3d6"],["color","文字色","#285b98"],["borderColor","左罫線","#a03932"]] as const;
type DialogInfo = {memoId:string; target:FormatTarget; focus:HTMLElement|null; mode?:"quick"|"advanced"; keyword?:string};
type Context = {rules:FormatRule[]; open:(info:DialogInfo)=>void};
const FormatContext = createContext<Context>({rules:[],open:()=>{}});
export const useConditionalFormat = () => useContext(FormatContext);
function readRules(): FormatRule[] {
  try { return normalizeFormatRules(JSON.parse(localStorage.getItem(FORMAT_STORAGE_KEY) ?? "[]")); } catch { return []; }
}
export function formatVariables(style:FormatStyle): CSSProperties {
  return {
    "--cf-bg":style.backgroundColor,"--cf-color":style.color,
    "--cf-border":style.borderColor,"--cf-weight":style.fontWeight,
  } as CSSProperties;
}
export function formatFlags(style:FormatStyle): string|undefined {
  return Object.keys(style).join(" ") || undefined;
}
export function ConditionalFormatProvider({children}:{children:ReactNode}) {
  const [rules,setRules] = useState(readRules);
  const [info,setInfo] = useState<DialogInfo|null>(null);
  const [brush,setBrush]=useState<Brush|null>(()=>readBrush(localStorage));
  useEffect(()=>{
    const sync = (event:StorageEvent) => { if (event.key === FORMAT_STORAGE_KEY || event.key === null) setRules(readRules()); if(event.key===BRUSH_KEY||event.key===null)setBrush(readBrush(localStorage)); };
    window.addEventListener("storage",sync);
    return ()=>window.removeEventListener("storage",sync);
  },[]);
  const context = useMemo(()=>({rules,open:setInfo}),[rules]);
  const commitBatch = (inputs:QuickInput[])=>{
    const next=applyQuickBatch(readRules(),inputs.map(input=>({...input,id:crypto.randomUUID()})));
    localStorage.setItem(FORMAT_STORAGE_KEY,JSON.stringify(next));
    setRules(next);
    const first=inputs[0];
    if(first&&inputs.every(item=>item.property===first.property&&item.color===first.color&&item.memoId===first.memoId)){
      const nextBrush:Brush={property:first.property,color:first.color,memoOnly:first.memoId!==null};
      setBrush(nextBrush);try{localStorage.setItem(BRUSH_KEY,JSON.stringify(nextBrush));}catch{/* optional preference */}
    }
  };
  useEffect(()=>{
    const openQuick=()=>{
      if(info||document.querySelector('dialog[open], [aria-modal="true"]'))return false;
      const active=document.activeElement instanceof HTMLElement?document.activeElement:null;
      const selected=readFormatSelection();
      const column=selected?.column??active?.closest<HTMLElement>("[data-cf-memo]")??Array.from(document.querySelectorAll<HTMLElement>("[data-cf-memo]")).find(el=>el.getClientRects().length&&!el.classList.contains("entry-column--collapsed"));
      const memoId=column?.dataset.cfMemo;
      if(!column||!memoId)return false;
      setInfo({memoId,target:selected?.target??formatTargetFor(active)??(column.classList.contains("entry-column--paragraph")?"paragraphHeading":"outline"),focus:active,keyword:selected?.keyword});
      return true;
    };
    const shortcut=(event:KeyboardEvent)=>{
      if(event.defaultPrevented||event.repeat||event.isComposing||event.key==="Process"||event.keyCode===229||event.getModifierState("AltGraph")||!(event.ctrlKey||event.metaKey)||event.shiftKey||!event.altKey||event.code!=="KeyF")return;
      if(openQuick()){event.preventDefault();event.stopPropagation();}
    };
    const openFromPalette=()=>{openQuick();};
    window.addEventListener("keydown",shortcut,true);
    window.addEventListener("kakidas:open-quick-format",openFromPalette);
    return()=>{window.removeEventListener("keydown",shortcut,true);window.removeEventListener("kakidas:open-quick-format",openFromPalette);};
  },[info]);
  const close = () => { const focus = info?.focus; setInfo(null); requestAnimationFrame(()=>{ if(focus?.isConnected) focus.focus({preventScroll:true}); }); };
  return <FormatContext.Provider value={context}>
    {children}
    {!info && <SelectionFormatPalette onAdd={commitBatch} onOpen={setInfo} brush={brush}/>}
    {info && info.mode !== "advanced" && <QuickFormatDialog info={info} rules={rules} brush={brush} onClose={close} onAdvanced={()=>setInfo({...info,mode:"advanced"})} onAdd={commitBatch}/>} 
    {info && info.mode === "advanced" && <FormatDialog info={info} rules={rules} onClose={close} onSave={next=>{
      // Keep other memo-specific rules, which are not editable in this dialog.
      const others = readRules().filter(r=>r.memoId !== null && r.memoId !== info.memoId);
      const all = [...next,...others];
      if(all.length>200) throw new Error("ルールは端末全体で200件までです。");
      localStorage.setItem(FORMAT_STORAGE_KEY,JSON.stringify(all));
      setRules(all);
      close();
    }}/>}
  </FormatContext.Provider>;
}
export function FormatMenuItem({memoId,target,onClose}:{memoId:string;target:FormatTarget;onClose:()=>void}) {
  const {open} = useConditionalFormat();
  return <button type="button" role="menuitem" onClick={event=>{
    const focus = event.currentTarget.closest(".entry-column__header-menu")?.querySelector<HTMLElement>(".entry-column__more") ?? null;
    onClose(); open({memoId,target,focus});
  }}>条件付き書式</button>;
}
export function FormatQuickButton({memoId,target}:{memoId:string;target:FormatTarget}) {
  const {open}=useConditionalFormat();
  return <button type="button" className="cf-quick-trigger" aria-keyshortcuts="Control+Alt+F Meta+Alt+F" aria-label={`${targetLabels[target]}の色分けルールを追加`} title="色分けルールを追加（Ctrl/⌘ + Alt + F）" onClick={e=>open({memoId,target,focus:e.currentTarget})}>
    <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><rect x="3" y="4" width="8" height="7" rx="2" fill="#a03932"/><rect x="3" y="13" width="8" height="7" rx="2" fill="#285b98"/><rect x="13" y="4" width="8" height="7" rx="2" fill="#28664c"/><path d="M17 14v6m-3-3h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
    <span className="cf-quick-trigger-label">色分け</span>
  </button>;
}

const quickPalette=[
  {name:"赤",ink:"#a03932",wash:"#fce5e3"},
  {name:"橙",ink:"#95500c",wash:"#ffead2"},
  {name:"黄",ink:"#78600b",wash:"#fff3c4"},
  {name:"緑",ink:"#28664c",wash:"#dff2e6"},
  {name:"青",ink:"#285b98",wash:"#e0edff"},
  {name:"紫",ink:"#754b97",wash:"#efe4fa"},
  {name:"灰",ink:"#64748b",wash:"#e9edf2"},
];
type QuickInput={keyword:string;memoId:string|null;target:FormatTarget;property:QuickFormatProperty;color:string};
const propertyLabels:Record<QuickFormatProperty,string>={backgroundColor:"背景",color:"文字",borderColor:"左罫線"};

const formatPresets:{name:string;items:[string,number][]}[]=[
  {name:"論証（トゥールミン）",items:[["主張",5],["根拠",3],["論拠",4],["反証",0],["限定",2]]},
  {name:"空雨傘",items:[["空：",4],["雨：",1],["傘：",3]]},
  {name:"論点思考",items:[["問い",4],["仮説",1],["根拠",3],["結論",5],["TODO",0]]},
];
type FormatSelection={keyword:string;target:FormatTarget;column:HTMLElement;anchor:DOMRect;focus:HTMLElement|null};
function formatTargetFor(element:Element|null):FormatTarget|null {
  if(element?.closest(".outline__content,.outline__edit"))return "outline";
  if(element?.closest(".entry-item__heading,.entry-item__paragraph-heading-input"))return "paragraphHeading";
  if(element?.closest(".paragraph-markdown-card__body,.entry-item__paragraph-editor-stack textarea"))return "paragraphBody";
  if(element?.closest(".entry-column--sentence"))return "outline";
  if(element?.closest(".entry-column--paragraph"))return "paragraphHeading";
  return null;
}
export function hasFormatTextSelection(element:HTMLElement):boolean {
  const s=window.getSelection();
  return Boolean(s&&!s.isCollapsed&&s.anchorNode&&s.focusNode&&element.contains(s.anchorNode)&&element.contains(s.focusNode)&&s.toString().trim());
}
function readFormatSelection():FormatSelection|null{
  const active=document.activeElement instanceof HTMLElement?document.activeElement:null;
  const editor=active instanceof HTMLInputElement||active instanceof HTMLTextAreaElement?active:null;
  const eligible=".outline__content,.outline__edit,.entry-item__heading,.entry-item__paragraph-heading-input,.paragraph-markdown-card__body,.entry-item__paragraph-editor-stack textarea";
  let source:Element|null=null,keyword="",anchor:DOMRect;
  if(editor?.matches(eligible)&&editor.selectionStart!==null&&editor.selectionEnd!==null&&editor.selectionStart!==editor.selectionEnd){
    source=editor;keyword=editor.value.slice(editor.selectionStart,editor.selectionEnd).trim();anchor=editor.getBoundingClientRect();
  }else{
    const selection=window.getSelection();
    if(!selection||selection.isCollapsed||selection.rangeCount!==1)return null;
    const range=selection.getRangeAt(0);
    const start=(range.startContainer instanceof Element?range.startContainer:range.startContainer.parentElement)?.closest(eligible);
    const end=(range.endContainer instanceof Element?range.endContainer:range.endContainer.parentElement)?.closest(eligible);
    if(!start||start!==end)return null;
    source=start;keyword=selection.toString().trim();anchor=range.getBoundingClientRect();
  }
  const column=source?.closest<HTMLElement>("[data-cf-memo]");
  const target=formatTargetFor(source);
  if(!column||!target||!keyword||keyword.length>200||/[\n\r]/.test(keyword)||anchor.width<=0||anchor.height<=0)return null;
  return {keyword,target,column,anchor,focus:active};
}
function SelectionFormatPalette({onAdd,onOpen,brush}:{onAdd:(inputs:QuickInput[])=>void;onOpen:(info:DialogInfo)=>void;brush:Brush|null}){
  const [selection,setSelection]=useState<FormatSelection|null>(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const dismissed=useRef("");
  useEffect(()=>{
    let frame=0;
    const refresh=()=>{
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        if(document.querySelector('dialog[open], [aria-modal="true"]')){setSelection(null);return;}
        const next=readFormatSelection();
        const signature=next?next.column.dataset.cfMemo+":"+next.target+":"+next.keyword:"";
        if(!next){dismissed.current="";setSelection(null);return;}
        setSelection(signature===dismissed.current?null:next);
      });
    };
    const hide=()=>{setSelection(null);};
    const escape=(event:KeyboardEvent)=>{if(event.key==="Escape"){const next=readFormatSelection();if(next)dismissed.current=next.column.dataset.cfMemo+":"+next.target+":"+next.keyword;setSelection(null);}};
    document.addEventListener("selectionchange",refresh);
    document.addEventListener("select",refresh,true);
    document.addEventListener("pointerup",refresh);
    document.addEventListener("keyup",refresh);
    document.addEventListener("keydown",escape);
    window.addEventListener("resize",hide);window.addEventListener("scroll",hide,true);
    return()=>{cancelAnimationFrame(frame);document.removeEventListener("selectionchange",refresh);document.removeEventListener("select",refresh,true);document.removeEventListener("pointerup",refresh);document.removeEventListener("keyup",refresh);document.removeEventListener("keydown",escape);window.removeEventListener("resize",hide);window.removeEventListener("scroll",hide,true);};
  },[]);
  const applyBrush=(selected:FormatSelection)=>{
    const input=brushInput(brush,{keyword:selected.keyword,memoId:selected.column.dataset.cfMemo??"",target:selected.target});
    if(!input)return false;
    try{
      onAdd([input]);setNotice("「"+selected.keyword+"」に前回の書式を適用しました");
      dismissed.current=(selected.column.dataset.cfMemo??"")+":"+selected.target+":"+selected.keyword;
      setSelection(null);setError("");return true;
    }catch(cause){setNotice(cause instanceof Error?cause.message:"保存できませんでした。");return false;}
  };
  useEffect(()=>{
    const onKey=(event:KeyboardEvent)=>{
      if(event.defaultPrevented||event.repeat||event.isComposing||event.key==="Process"||event.keyCode===229||event.getModifierState("AltGraph")||!brush||!(event.ctrlKey||event.metaKey)||!event.altKey||event.shiftKey||event.code!=="KeyR"||document.querySelector('dialog[open], [aria-modal="true"]'))return;
      const selected=readFormatSelection();if(!selected)return;
      event.preventDefault();applyBrush(selected);
    };
    window.addEventListener("keydown",onKey,true);
    return()=>window.removeEventListener("keydown",onKey,true);
  });
  if(!selection)return notice?<div className="cf-selection-notice" role="status">{notice}<button type="button" onClick={()=>setNotice("")} aria-label="通知を閉じる">×</button></div>:null;
  const memoId=selection.column.dataset.cfMemo;
  if(!memoId)return null;
  const left=Math.max(8,Math.min(selection.anchor.left,window.innerWidth-296));
  const estimatedHeight=brush?116:72;
  const top=Math.max(8,Math.min(selection.anchor.top>estimatedHeight?selection.anchor.top-estimatedHeight:selection.anchor.bottom+8,window.innerHeight-estimatedHeight-8));
  const close=()=>{dismissed.current=memoId+":"+selection.target+":"+selection.keyword;setSelection(null);setError("");};
  return <div className="cf-selection-palette" style={{left,top}} role="group" aria-label="選択した言葉を色分け" onMouseDown={e=>e.preventDefault()}>
    <div className="cf-selection-title"><span title={selection.keyword}>「{selection.keyword}」を含む行</span><button type="button" onClick={close} aria-label="色分けパレットを閉じる">×</button></div>
    <div className="cf-selection-colors">{quickPalette.map(c=><button key={c.name} type="button" style={{backgroundColor:c.wash,borderColor:c.ink,color:c.ink}} aria-label={c.name+"の背景色で登録"} title={c.name+"の背景色で登録"} onClick={()=>{try{onAdd([{keyword:selection.keyword,memoId:null,target:selection.target,property:"backgroundColor",color:c.wash}]);setNotice("「"+selection.keyword+"」の色分けを保存しました");close();}catch(cause){setError(cause instanceof Error?cause.message:"保存できませんでした。");}}}>●</button>)}<button type="button" onClick={()=>{onOpen({memoId,target:selection.target,keyword:selection.keyword,focus:selection.focus});close();}} aria-label="選択した言葉の詳細色分け">…</button></div>
    {brush&&<button type="button" className="cf-repeat-brush" onClick={()=>applyBrush(selection)} title="Ctrl/⌘ + Alt + R"><span className="cf-brush-dot" style={{backgroundColor:brush.color}}/> 前回の{propertyLabels[brush.property]}色 · {brush.memoOnly?"このメモ":"全メモ"} <kbd>↻</kbd></button>}
    {error&&<p role="alert">{error}</p>}
  </div>;
}

function QuickFormatDialog({info,rules,brush,onClose,onAdvanced,onAdd}:{info:DialogInfo;rules:FormatRule[];brush:Brush|null;onClose:()=>void;onAdvanced:()=>void;onAdd:(inputs:QuickInput[])=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const input=useRef<HTMLInputElement>(null);
  const [keyword,setKeyword]=useState(info.keyword??"");
  const [bulk,setBulk]=useState(false);
  const [property,setProperty]=useState<QuickFormatProperty>("backgroundColor");
  const [target,setTarget]=useState<FormatTarget>(info.target);
  const [memoOnly,setMemoOnly]=useState(false);
  const [lastColor,setLastColor]=useState(4);
  const [custom,setCustom]=useState<string|null>(null);
  const [status,setStatus]=useState("");
  const [error,setError]=useState("");
  const [filterColor,setFilterColor]=useState("");
  const composing=useRef(false);
  useEffect(()=>{const el=dialog.current;if(el&&!el.open)el.showModal();input.current?.focus();return()=>{if(el?.open)el.close();};},[]);
  const colorAt=(index:number)=>property==="backgroundColor"?quickPalette[index].wash:quickPalette[index].ink;
  const currentColor=custom??colorAt(lastColor);
  const words=splitQuickKeywords(keyword,bulk);
  const add=(color:string,index?:number)=>{
    if(!keyword.trim()||composing.current)return;
    setError("");
    try{
      if(!words.length)return;
      onAdd(words.map(keyword=>({keyword,memoId:memoOnly?info.memoId:null,target,property,color})));
      if(index!==undefined){setLastColor(index);setCustom(null);}
      setStatus(words.length===1?`「${words[0]}」の${propertyLabels[property]}色を設定しました`:`${words.length}語の${propertyLabels[property]}色をまとめて設定しました`);
      setKeyword("");input.current?.focus();
    }catch(cause){setError(cause instanceof Error?cause.message:"設定を保存できませんでした。");}
  };
  const allVisibleRules=rules.filter(r=>r.target===target&&(r.memoId===null||r.memoId===info.memoId));
  const availableColors=[...new Set(allVisibleRules.flatMap(r=>[r.style.backgroundColor,r.style.color,r.style.borderColor].filter((v):v is string=>Boolean(v))))];
  const visibleRules=allVisibleRules.filter(r=>!filterColor||Object.values(r.style).includes(filterColor));
  const preview:FormatStyle={[property]:currentColor};
  return <dialog ref={dialog} aria-modal="true" className="cf-dialog cf-quick-dialog" aria-labelledby="cf-quick-title" onCancel={e=>{e.preventDefault();onClose();}}>
    <header className="cf-header"><div><h2 id="cf-quick-title">言葉で色分け</h2><p>言葉を書いて、色を押すだけ。</p></div><button type="button" onClick={onClose} aria-label="閉じる">×</button></header>
    <div className="cf-scroll">
      <form className="cf-quick-form" onSubmit={e=>{e.preventDefault();add(currentColor);}}>
        <div className="cf-quick-options cf-bulk-switch"><label htmlFor="cf-quick-keyword" className="cf-quick-label">この言葉を含む行</label><label><input type="checkbox" checked={bulk} onChange={e=>setBulk(e.target.checked)}/> 一括登録</label></div>
        <input id="cf-quick-keyword" ref={input} type="text" maxLength={bulk?4000:200} placeholder={bulk?"例：仮説、推測、想定":"例：仮説"} value={keyword} onChange={e=>setKeyword(e.target.value)} onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;}} onKeyDown={e=>{if(e.nativeEvent.isComposing||composing.current||e.keyCode===229){if(e.key==="Enter")e.preventDefault();return;}if(e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.getModifierState("AltGraph")&&/^Digit[1-7]$/.test(e.code)){e.preventDefault();const i=Number(e.code.slice(-1))-1;add(colorAt(i),i);}}}/>
        <div className="cf-quick-segments" role="group" aria-label="色をつける場所">{(Object.keys(propertyLabels) as QuickFormatProperty[]).map(key=><button type="button" key={key} aria-pressed={property===key} onClick={()=>{setProperty(key);setCustom(null);}}>{propertyLabels[key]}</button>)}</div>
        <div className="cf-quick-palette" role="group" aria-label="色を選んで即追加">{quickPalette.map((c,i)=><button type="button" key={c.name} disabled={!keyword.trim()} title={`${c.name}で追加`} aria-label={`${c.name}でルールを追加`} onClick={()=>add(colorAt(i),i)}><span className="cf-quick-swatch" style={{backgroundColor:c.wash,color:c.ink,borderColor:c.ink}}>{property==="color"?"Aa":property==="borderColor"?"▎":"●"}</span><small>{c.name}<kbd>{i+1}</kbd></small></button>)}</div>
        {brush&&<button type="button" className="cf-repeat-brush" onClick={()=>{setProperty(brush.property);setCustom(brush.color);setMemoOnly(brush.memoOnly);input.current?.focus();}}><span className="cf-brush-dot" style={{backgroundColor:brush.color}}/> 前回の書式を呼び出す · {brush.memoOnly?"このメモ":"全メモ"}</button>}
        <div className="cf-quick-extra"><label className="cf-quick-custom">自由色<input type="color" aria-label="自由色" value={currentColor} onChange={e=>setCustom(e.target.value)}/></label><button type="submit" className="primary-button" disabled={!keyword.trim()}>追加 <span aria-hidden="true">↵</span></button></div>
        <div className="cf-preview-line cf-quick-preview" data-cf={formatFlags(preview)} style={formatVariables(preview)}>{words[0]||"キーワード"}：こんな風に表示されます{bulk&&words.length>1?`（${words.length}語）`:""}</div>
      </form>
      <div className="cf-quick-options"><label>対象 <select aria-label="適用対象" value={target} onChange={e=>{setTarget(e.target.value as FormatTarget);setFilterColor("");}}>{Object.entries(targetLabels).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label><label><input type="checkbox" checked={memoOnly} onChange={e=>setMemoOnly(e.target.checked)}/> このメモだけ</label></div>
      <p className="cf-hint">全メモ・部分一致が既定。色タップ／Enter／Alt+1〜7で即保存。一括登録は読点・カンマ・セミコロンで区切ります。</p>
      <details className="cf-presets"><summary>書式セットを適用</summary><p className="cf-hint">選択中の対象・範囲・背景／文字／左罫線でまとめて登録します。同じ条件は更新します。</p>{formatPresets.map(preset=><div key={preset.name} className="cf-preset"><div><strong>{preset.name}</strong><div className="cf-preset-chips">{preset.items.map(([word,index])=><span key={word} style={{backgroundColor:quickPalette[index].wash,color:quickPalette[index].ink}}>{word}</span>)}</div></div><button type="button" onClick={()=>{setError("");try{onAdd(preset.items.map(([keyword,index])=>({keyword,memoId:memoOnly?info.memoId:null,target,property,color:colorAt(index)})));setStatus(preset.name+"を適用しました");}catch(cause){setError(cause instanceof Error?cause.message:"設定を保存できませんでした。");}}}>適用</button></div>)}</details>
      <p className="cf-quick-status" role="status">{status}</p>{error&&<p role="alert" className="cf-quick-error">{error}</p>}
      <div className="cf-quick-list"><div className="cf-preview-head"><strong>登録済み {visibleRules.length}/{allVisibleRules.length}件</strong><button type="button" onClick={onAdvanced}>詳細設定・編集 ›</button></div>
      {availableColors.length>1&&<div className="cf-rule-filter" role="group" aria-label="登録ルールを色で絞る"><button type="button" aria-pressed={!filterColor} onClick={()=>setFilterColor("")}>すべて</button>{availableColors.map(color=><button key={color} type="button" aria-label={"色 "+color} aria-pressed={filterColor===color} onClick={()=>setFilterColor(filterColor===color?"":color)}><span className="cf-brush-dot" style={{backgroundColor:color}}/></button>)}</div>}
      {visibleRules.length===0?<p className="cf-empty">まだルールはありません。</p>:<div className="cf-quick-chips">{visibleRules.map(r=><button type="button" key={r.id} title="この言葉を入力欄へ" onClick={()=>{setKeyword(r.keyword);setMemoOnly(r.memoId!==null);input.current?.focus();}}><span className="cf-preview-line" data-cf={r.enabled?formatFlags(r.style):undefined} style={r.enabled?formatVariables(r.style):undefined}>{r.keyword}</span>{!r.enabled&&<small>OFF</small>}{r.operator!=="contains"&&<small>{operatorLabels[r.operator]}</small>}{r.caseSensitive&&<small>Aa</small>}{r.memoId!==null&&<small>このメモ</small>}</button>)}</div>}
      </div>
    </div>
    <footer className="cf-footer"><button type="button" onClick={onClose}>閉じる</button></footer>
  </dialog>;
}

function FormatDialog({info,rules,onClose,onSave}:{info:DialogInfo;rules:FormatRule[];onClose:()=>void;onSave:(rules:FormatRule[])=>void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft,setDraft] = useState(()=>rules.filter(r=>r.memoId===null||r.memoId===info.memoId));
  const [sample,setSample] = useState("問い：何を解決するか\n仮説：自動撮影で差別化する\n根拠：撮影の手間が大きい\nTODO：検証する");
  const [previewTarget,setPreviewTarget] = useState(info.target);
  const [error,setError] = useState("");
  useEffect(()=>{const el=dialog.current; if(el&&!el.open) el.showModal(); return ()=>{if(el?.open) el.close();};},[]);
  const patch = (id:string,update:Partial<FormatRule>)=>setDraft(old=>old.map(r=>r.id===id?{...r,...update}:r));
  const move=(i:number,delta:number)=>setDraft(old=>{const j=i+delta;if(j<0||j>=old.length)return old;const next=[...old];[next[i],next[j]]=[next[j],next[i]];return next;});
  const add=()=>setDraft(old=>[...old,{id:crypto.randomUUID(),enabled:true,memoId:null,target:info.target,operator:"contains",keyword:"",caseSensitive:false,style:{backgroundColor:"#fff3d6"}}]);
  const valid=normalizeFormatRules(draft);
  const save=()=>{setError(""); if(valid.length!==draft.length){setError("空のキーワード、200文字超、または書式未指定のルールを修正してください。");return;}try{onSave(valid);}catch(cause){setError(cause instanceof Error?cause.message:"書式設定を保存できませんでした。");}};
  return <dialog ref={dialog} aria-modal="true" className="cf-dialog" aria-labelledby="cf-title" onCancel={event=>{event.preventDefault();onClose();}}>
    <header className="cf-header"><div><h2 id="cf-title">条件付き書式</h2><p>文章に合わせて自動で色を変える</p></div><button type="button" onClick={onClose} aria-label="閉じる">×</button></header>
    <div className="cf-scroll">
      <p className="cf-hint">このメモ専用のルールを先に判定。同じ範囲では上から順に、背景・文字・罫線ごとに優先します。設定はこの端末に保存されます。</p>
      {draft.length===0&&<p className="cf-empty">まだルールがありません。好きな言葉で色分けを始めましょう。</p>}
      {draft.map((rule,i)=><section className="cf-rule" key={rule.id} aria-label={`ルール ${i+1}`}>
        <div className="cf-rule-head"><strong>ルール {i+1}</strong><label><input type="checkbox" checked={rule.enabled} onChange={e=>patch(rule.id,{enabled:e.target.checked})}/> 有効</label><span className="cf-spacer"/><button type="button" disabled={i===0} onClick={()=>move(i,-1)} aria-label={`ルール ${i+1} を上へ`}>↑</button><button type="button" disabled={i===draft.length-1} onClick={()=>move(i,1)} aria-label={`ルール ${i+1} を下へ`}>↓</button><button type="button" onClick={()=>setDraft(old=>old.filter(r=>r.id!==rule.id))} aria-label={`ルール ${i+1} を削除`}>削除</button></div>
        <div className="cf-fields">
          <label>適用範囲<select value={rule.memoId===null?"global":"memo"} onChange={e=>patch(rule.id,{memoId:e.target.value==="global"?null:info.memoId})}><option value="global">全メモ</option><option value="memo">このメモだけ</option></select></label>
          <label>適用対象<select value={rule.target} onChange={e=>patch(rule.id,{target:e.target.value as FormatTarget})}>{Object.entries(targetLabels).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
          <label>判定条件<select value={rule.operator} onChange={e=>patch(rule.id,{operator:e.target.value as FormatOperator})}>{Object.entries(operatorLabels).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
          <label>キーワード<input type="text" maxLength={200} value={rule.keyword} placeholder="例：仮説" onChange={e=>patch(rule.id,{keyword:e.target.value})}/></label>
        </div>
        <label className="cf-check"><input type="checkbox" checked={rule.caseSensitive} onChange={e=>patch(rule.id,{caseSensitive:e.target.checked})}/> 英字の大文字・小文字を区別</label>
        <div className="cf-colors">{colorFields.map(([key,label,initial])=><div key={key} className="cf-color-row">
          <label><input type="checkbox" checked={Boolean(rule.style[key])} onChange={e=>{const style={...rule.style};if(e.target.checked)style[key]=initial;else delete style[key];patch(rule.id,{style});}}/> {label}</label>
          <input type="color" aria-label={`${label}を指定`} value={rule.style[key]??initial} disabled={!rule.style[key]} onChange={e=>patch(rule.id,{style:{...rule.style,[key]:e.target.value}})}/>
          <span className="cf-hex">{rule.style[key]??"—"}</span>
          <div className="cf-palette">{palette.map(c=><button type="button" key={c} disabled={!rule.style[key]} aria-label={`${label} ${c}`} aria-pressed={rule.style[key]===c} style={{backgroundColor:c}} onClick={()=>patch(rule.id,{style:{...rule.style,[key]:c}})}/>)}</div>
        </div>)}</div>
        <label className="cf-check"><input type="checkbox" checked={rule.style.fontWeight===700} onChange={e=>{const style={...rule.style};if(e.target.checked)style.fontWeight=700;else delete style.fontWeight;patch(rule.id,{style});}}/> 太字</label>
      </section>)}
      <button type="button" className="cf-add" onClick={add} disabled={draft.length>=200}>＋ ルールを追加</button>
      <section className="cf-preview"><div className="cf-preview-head"><strong>プレビュー</strong><select aria-label="プレビュー対象" value={previewTarget} onChange={e=>setPreviewTarget(e.target.value as FormatTarget)}>{Object.entries(targetLabels).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></div>
      <textarea aria-label="プレビュー文章" rows={4} value={sample} onChange={e=>setSample(e.target.value)}/>
      {sample.split("\n").map((line,i)=>{const s=resolveFormat(valid,line,previewTarget,info.memoId);return <div key={i} className="cf-preview-line" data-cf={formatFlags(s)} style={formatVariables(s)}>{line||"　"}</div>;})}</section>
    </div>
    <footer className="cf-footer">{error&&<p role="alert">{error}</p>}<button type="button" onClick={onClose}>キャンセル</button><button type="button" className="primary-button" onClick={save}>保存して適用</button></footer>
  </dialog>;
}
