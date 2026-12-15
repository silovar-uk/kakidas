import {useEffect,useRef,useState} from "react";
import {MAX_BRANCH_ROWS,makeBranchItems,assertBranchGuard,type BranchSource,type ArgumentCheck} from "../lib/thoughtBranch.js";
import type {EntryRow} from "../types/memo";
import type {OutlinePasteItem} from "../lib/outlinePaste.js";
type Props={mode:"branch"|"check";source:BranchSource|null;entries:EntryRow[];check:ArgumentCheck|null;checkAll:ArgumentCheck|null;onClose:()=>void;onSave:(items:OutlinePasteItem[],source:BranchSource)=>Promise<void>};
export function ThoughtBranchDialog({mode,source,entries,check,checkAll,onClose,onSave}:Props){
 const dialog=useRef<HTMLDialogElement>(null);
 const [name,setName]=useState("別案A");
 const [values,setValues]=useState(()=>source?.rows.map(r=>r.content)??[]);
 const [scope,setScope]=useState<"branch"|"memo">(check?"branch":"memo");
 const [busy,setBusy]=useState(false);
 const inFlight=useRef(false);
 const [error,setError]=useState("");
 const dirty=name!=="別案A"||values.some((v,i)=>v!==source?.rows[i]?.content);
 const close=()=>{if(inFlight.current)return;if(mode==="branch"&&dirty&&!window.confirm("未保存の別案を閉じますか？ 元の論点は変更されません。"))return;onClose();};
 useEffect(()=>{const el=dialog.current;if(el&&!el.open)el.showModal();return()=>{if(el?.open)el.close();};},[]);
 let preview:OutlinePasteItem[]|null=null,validation="";
 if(mode==="branch"&&source){try{preview=makeBranchItems(source,name,values);assertBranchGuard(entries,preview,source.parentId,{sourceId:source.sourceId,stamp:source.stamp});}catch(cause){validation=cause instanceof Error?cause.message:"別案を確認してください。";}}
 const save=async()=>{if(inFlight.current||!source||!preview||validation)return;inFlight.current=true;setBusy(true);setError("");try{await onSave(preview,source);}catch(cause){setError(cause instanceof Error?cause.message:"保存できませんでした。");}finally{inFlight.current=false;setBusy(false);}};
 const result=scope==="branch"?check:checkAll;
 return <dialog ref={dialog} className="thought-branch-dialog" aria-modal="true" aria-labelledby="thought-branch-title" onCancel={event=>{event.preventDefault();close();}}>
  <header><div><small>{mode==="branch"?"THOUGHT BRANCH":"LOGIC CHECK"}</small><h2 id="thought-branch-title">{mode==="branch"?"別の仮説を試す":"論証の記入チェック"}</h2></div><button type="button" onClick={close} disabled={busy} aria-label="閉じる">×</button></header>
  <div className="thought-branch-scroll">
   {mode==="branch"?<>
    <p>元の枝はそのまま。文章と階層だけを複製し、別案名を各行に付けて同じ階層に挿入します。段落・URL・備考・完了状態は引き継ぎません。</p>
    {source&&source.rows.length<=MAX_BRANCH_ROWS?<><label className="thought-branch-name">別案名<input value={name} maxLength={32} disabled={busy} onChange={event=>setName(event.target.value)}/></label>
    <div className="thought-branch-columns"><strong>元の枝（変更なし）</strong><strong>別案（編集可能）</strong></div>
    {source.rows.map((row,i)=><div key={row.id} className="thought-branch-pair">
      <div className="thought-branch-original" style={{paddingInlineStart:Math.min(row.depth,6)*9}}><small>{i+1} / 深さ {row.depth+1}</small><p>{row.content||"空行"}</p></div>
      <div className="thought-branch-alternative"><small>{preview?.[i]?.content.slice(0,160)||"別案 "+(i+1)}</small><textarea rows={2} aria-label={"別案の行 "+(i+1)} disabled={busy} value={values[i]} onChange={event=>setValues(previous=>previous.map((v,j)=>j===i?event.target.value:v))}/></div>
    </div>)}
    </>:<p>この枝は複製できません。80行以下の枝を選んでください。</p>}
    <p>同名の既存見出しへの衝突は保存前に検査します。別案の編集中はこの画面だけに保持されます。</p>
    {validation&&<p role="alert" className="thought-branch-error">{validation}</p>}
   </>:<>
    <div className="thought-branch-scope" role="group" aria-label="検査範囲">{check&&<button type="button" aria-pressed={scope==="branch"} onClick={()=>setScope("branch")}>選択した枝</button>}<button type="button" aria-pressed={scope==="memo"} onClick={()=>setScope("memo")}>メモの最上位</button></div>
    {result&&<><h3>{result.scope}</h3><p className="thought-branch-count">必須3項目の記入：{result.requiredFilled} / 3</p>
     {result.roles.map(role=><div className="thought-branch-role" key={role.role}><strong>{role.role}{!role.required&&<small>（任意）</small>}</strong><span data-state={role.status}>{role.status==="filled"?"記入あり":role.status==="empty"?"本文未記入":"見出しなし"}</span></div>)}
    </>}
    <p>「主張：〜」「根拠：〜」「論拠：〜」「反証：〜」または同名の見出しと直下の記述を対象にします。未検討・TODOなどの空欄表記は記入と見なしません。</p>
    <p>内容の真偽、根拠の質、論拠の妥当性は判定しません。記入状況だけのチェックです。</p>
   </>}
   {error&&<p className="thought-branch-error" role="alert">{error}</p>}
  </div>
  <footer><button type="button" disabled={busy} onClick={close}>{mode==="branch"?"キャンセル":"閉じる"}</button>{mode==="branch"&&<button type="button" className="primary-button" disabled={busy||!preview||!!validation} onClick={()=>void save()}>{busy?"保存中…":"別案を挿入"}</button>}</footer>
 </dialog>;
}
