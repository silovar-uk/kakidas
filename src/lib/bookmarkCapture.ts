import {fingerprint,normalizeBookmark,type ThoughtBookmark,type BookmarkCursor} from "./thoughtBookmark.js";
import type {EntryKind} from "../types/memo";
export function captureBookmark(memoId:string,field:HTMLElement|null,selectedRow:HTMLElement|null):ThoughtBookmark|null{
 const page=document.querySelector<HTMLElement>(".editor-page[data-bookmark-kind]");
 if(!page||page.dataset.bookmarkMemo!==memoId||page.classList.contains("editor-page--seisho"))return null;
 const active=field?.isConnected&&page.contains(field)?field:null;
 const column=active?.closest<HTMLElement>("[data-cf-memo]");
 const kind:EntryKind=active?.closest(".entry-column--paragraph")?"paragraph":active?.closest(".entry-column--word")?"word":active?.closest(".entry-column--sentence")?"sentence":page.dataset.bookmarkKind==="paragraph"?"paragraph":page.dataset.bookmarkKind==="word"?"word":"sentence";
 const title=page.querySelector<HTMLInputElement>(".memo-title-input")?.value||"無題";
 const row=active?.closest<HTMLElement>("[data-outline-id]")??(kind==="sentence"&&selectedRow?.isConnected?selectedRow:null);
 const item=active?.closest<HTMLElement>("[data-entry-id]");
 let anchor:ThoughtBookmark["anchor"]="memo",entryId:string|null=null,label="";
 let cursorField:BookmarkCursor["field"]|null=null;
 if(active?.matches(".memo-title-input")){anchor="title";cursorField="title";label="タイトル";}
 else if(active?.matches(".outline__edit--pending")){anchor="draft";cursorField="pending";label="アウトラインの下書き";}
 else if(active?.closest(".entry-composer--desk")&&active.matches(".entry-composer__textarea,.entry-composer__paragraph-title")){
  anchor="draft";cursorField=active.matches(".entry-composer__paragraph-title")?"heading":"body";label=kind==="paragraph"?"段落の下書き":kind==="word"?"参考URLの下書き":"アウトラインの下書き";
 }else if(row?.dataset.outlineId&&kind==="sentence"){anchor="row";entryId=row.dataset.outlineId;label=row.querySelector(".outline__content")?.textContent??row.querySelector<HTMLTextAreaElement>(".outline__edit")?.value??"論点";if(active?.matches(".outline__edit"))cursorField="row-edit";}
 else if(item?.dataset.entryId&&column&&kind!=="sentence"){anchor="entry";entryId=item.dataset.entryId;label=item.querySelector(".entry-item__heading,.entry-item__reference-link")?.textContent??"項目";}
 let cursor:BookmarkCursor|null=null;
 if(cursorField&&(active instanceof HTMLInputElement||active instanceof HTMLTextAreaElement)&&active.selectionStart!==null&&active.selectionEnd!==null){
  cursor={field:cursorField,start:active.selectionStart,end:active.selectionEnd,fingerprint:fingerprint(active.value)};
 }
 return normalizeBookmark({memoId,kind,anchor,entryId,title,label,savedAt:new Date().toISOString(),cursor});
}
