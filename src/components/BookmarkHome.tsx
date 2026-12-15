import {useEffect,useState} from "react";
import {BOOKMARK_KEY,readBookmarks,type ThoughtBookmark} from "../lib/thoughtBookmark.js";
import type {MemoListItem} from "../types/memo";
export function BookmarkHome({memos}:{memos:MemoListItem[]}){
 const [bookmarks,setBookmarks]=useState<ThoughtBookmark[]>(()=>readBookmarks(localStorage));
 const [expanded,setExpanded]=useState(false);
 const [error,setError]=useState("");
 useEffect(()=>{
  const refresh=()=>setBookmarks(readBookmarks(localStorage));
  const storage=(e:StorageEvent)=>{if(e.key===BOOKMARK_KEY||e.key===null)refresh();};
  window.addEventListener("storage",storage);window.addEventListener("kakidas:bookmarks-changed",refresh);
  return()=>{window.removeEventListener("storage",storage);window.removeEventListener("kakidas:bookmarks-changed",refresh);};
 },[]);
 const remove=(memoId:string)=>{try{const next=readBookmarks(localStorage).filter(b=>b.memoId!==memoId);localStorage.setItem(BOOKMARK_KEY,JSON.stringify(next));setBookmarks(next);window.dispatchEvent(new Event("kakidas:bookmarks-changed"));setError("");}catch{setError("しおりを外せませんでした。");}};
 if(!bookmarks.length)return null;
 return <section className="thought-bookmark-home" aria-label="思考のしおり">
  <header><div><small>THOUGHT BOOKMARK</small><strong>考えの続きから</strong></div>{bookmarks.length>1&&<button type="button" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?"閉じる":"すべて "+bookmarks.length+"件"}</button>}</header>
  {(expanded?bookmarks:bookmarks.slice(0,1)).map(b=>{
   const memo=memos.find(m=>m.id===b.memoId);
   return <div key={b.memoId} className="thought-bookmark-home__row"><button type="button" className="thought-bookmark-home__resume" onClick={()=>window.dispatchEvent(new CustomEvent("kakidas:resume-bookmark",{detail:b}))}><strong>{memo?.title||b.title}</strong><span>{b.label||({sentence:"アウトライン",paragraph:"段落",word:"参考URL"}[b.kind])} · {new Date(b.savedAt).toLocaleString("ja-JP",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"})}</span><small>続きを開く ↗</small></button><button type="button" className="thought-bookmark-home__remove" aria-label={b.title+"のしおりを外す"} onClick={()=>remove(b.memoId)}>×</button></div>;
  })}
  {error&&<p role="alert">{error}</p>}
 </section>;
}
