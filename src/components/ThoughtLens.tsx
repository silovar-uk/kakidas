import {useEffect,useRef} from "react";
import type {ThoughtLensModel} from "../lib/thoughtLens.js";
import {getOpenableLinkUrl} from "../types/memo";
type Props={model:ThoughtLensModel;onClose:()=>void;onInspect:(id:string)=>void;onLocate:(kind:"sentence"|"paragraph"|"word",id:string)=>void;onGrow:(id:string)=>void;onBranch:(id:string)=>void;onCheck:(id:string)=>void};
const clean=(value:string)=>value.replace(/\*\*/g,"");
export function ThoughtLens({model,onClose,onInspect,onLocate,onGrow,onBranch,onCheck}:Props){
 const {row,parent,children,descendants,openDescendants,paragraphs,references,duplicateHeading}=model;
 const close=useRef<HTMLButtonElement>(null);
 useEffect(()=>{const frame=requestAnimationFrame(()=>close.current?.focus({preventScroll:true}));return()=>cancelAnimationFrame(frame);},[]);
 const url=getOpenableLinkUrl(row.link_url);
 return <aside className="thought-lens" role="region" aria-label="思考のレンズ" onKeyDown={event=>{if(event.key==="Escape"&&!event.nativeEvent.isComposing&&!event.defaultPrevented){event.stopPropagation();onClose();}}}>
   <header className="thought-lens__head"><span>THOUGHT LENS <small>保存済みの関係</small></span><button ref={close} type="button" aria-label="思考のレンズを閉じる" onClick={onClose}>×</button></header>
   <div className="thought-lens__scroll">
     {parent&&<button type="button" className="thought-lens__parent" onClick={()=>onInspect(parent.id)}>↑ {clean(parent.content)}</button>}
     <h2>{row.outline_number&&<small>{row.outline_number}　</small>}{clean(row.content)||"空行"}</h2>
     <div className="thought-lens__stats"><span>{row.is_completed?"完了済み":"未完了"}</span><span>子孫 {descendants}件</span><span>未完了 {openDescendants}件</span></div>
     <button type="button" className="thought-lens__locate" onClick={()=>onLocate("sentence",row.id)}>元の論点へ移動 ↗</button>
     <div className="thought-lens__work-actions"><button type="button" onClick={()=>onBranch(row.id)}>別案を作る</button><button type="button" onClick={()=>onCheck(row.id)}>論証チェック</button></div>
     {row.note.trim()&&<section><h3>備考</h3><p className="thought-lens__note">{row.note}</p></section>}
     <section><h3>子論点 <span>{children.length}</span></h3>
       {children.length?children.map(child=><button type="button" className="thought-lens__item" key={child.id} onClick={()=>onInspect(child.id)}><span className="thought-lens__item-main">{child.is_completed?"✓":"○"}　{clean(child.content)||"空行"}</span><small>›</small></button>):<p>直接の子論点はありません。</p>}
     </section>
     <section><h3>結びついた段落 <span>{paragraphs.length}</span></h3>
       {paragraphs.length?paragraphs.map(p=><button type="button" className="thought-lens__item thought-lens__item--stack" key={p.id} onClick={()=>onLocate("paragraph",p.id)}><strong>{p.heading}</strong><span className="thought-lens__excerpt">{p.content||"本文なし"}</span><small>段落へ移動 ↗</small></button>):<><p>{duplicateHeading?"同名の論点が複数あるため、段落を自動で結びません。":"一致する見出しの段落はありません。"}</p><button type="button" className="thought-lens__locate" onClick={()=>onGrow(row.id)}>この論点を段落にする ¶</button></>}
     </section>
     <section><h3>参考URL <span>{references.length}</span></h3>
       {url&&<a className="thought-lens__url" href={url} target="_blank" rel="noreferrer">論点のリンク ↗ <small>{url}</small></a>}
       {references.map(r=><button type="button" className="thought-lens__item thought-lens__item--stack" key={r.id} onClick={()=>onLocate("word",r.id)}><strong>{r.content||r.link_url}</strong><small>参考URL欄へ移動 ↗</small></button>)}
       {!url&&!references.length&&<p>この論点にはURLが登録されていません。</p>}
     </section>
     <footer>親子関係・見出し一致・登録URLのみ。関連性や論証の妥当性を自動判定していません。</footer>
   </div>
 </aside>;
}
