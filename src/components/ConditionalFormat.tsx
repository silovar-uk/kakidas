import { createContext, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { FORMAT_STORAGE_KEY, normalizeFormatRules, resolveFormat, type FormatRule, type FormatStyle, type FormatTarget, type FormatOperator } from "../lib/conditionalFormat.js";

const targetLabels: Record<FormatTarget,string> = {outline:"アウトライン行",paragraphHeading:"段落見出し",paragraphBody:"段落本文"};
const operatorLabels: Record<FormatOperator,string> = {contains:"含む",startsWith:"から始まる",equals:"と完全一致",notContains:"含まない"};
const palette = ["#a03932","#95500c","#78600b","#28664c","#285b98","#754b97","#64748b"];
const colorFields = [["backgroundColor","背景色","#fff3d6"],["color","文字色","#285b98"],["borderColor","左罫線","#a03932"]] as const;
type DialogInfo = {memoId:string; target:FormatTarget; focus:HTMLElement|null};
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
  useEffect(()=>{
    const sync = (event:StorageEvent) => { if (event.key === FORMAT_STORAGE_KEY || event.key === null) setRules(readRules()); };
    window.addEventListener("storage",sync);
    return ()=>window.removeEventListener("storage",sync);
  },[]);
  const context = useMemo(()=>({rules,open:setInfo}),[rules]);
  const close = () => { const focus = info?.focus; setInfo(null); requestAnimationFrame(()=>{ if(focus?.isConnected) focus.focus({preventScroll:true}); }); };
  return <FormatContext.Provider value={context}>
    {children}
    {info && <FormatDialog info={info} rules={rules} onClose={close} onSave={next=>{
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
  return <dialog ref={dialog} className="cf-dialog" aria-labelledby="cf-title" onCancel={event=>{event.preventDefault();onClose();}}>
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
