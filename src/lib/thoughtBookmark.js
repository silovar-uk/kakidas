export const BOOKMARK_KEY="kakidas.thought-bookmarks.v1";
export const MAX_BOOKMARKS=8;
const kinds=["sentence","paragraph","word"];
const anchors=["memo","title","row","entry","draft"];
const fields=["body","heading","pending","row-edit","title"];
export function fingerprint(value){
 let hash=2166136261;
 for(let i=0;i<value.length;i++){hash^=value.charCodeAt(i);hash=Math.imul(hash,16777619);}
 return value.length+":"+(hash>>>0).toString(16);
}
export function normalizeBookmark(raw){
 if(!raw||typeof raw.memoId!=="string"||!raw.memoId||raw.memoId.length>160||!kinds.includes(raw.kind)||!anchors.includes(raw.anchor)||typeof raw.savedAt!=="string"||!Number.isFinite(Date.parse(raw.savedAt)))return null;
 const entryId=typeof raw.entryId==="string"&&raw.entryId.length<=160?raw.entryId:null;
 if((raw.anchor==="row"||raw.anchor==="entry")&&!entryId)return null;
 if(raw.anchor==="row"&&raw.kind!=="sentence")return null;
 const c=raw.cursor;
 const cursor=c&&fields.includes(c.field)&&Number.isSafeInteger(c.start)&&Number.isSafeInteger(c.end)&&c.start>=0&&c.end>=c.start&&typeof c.fingerprint==="string"&&/^\d+:[a-f0-9]+$/.test(c.fingerprint)?{field:c.field,start:c.start,end:c.end,fingerprint:c.fingerprint}:null;
 return {memoId:raw.memoId,kind:raw.kind,anchor:raw.anchor,entryId,title:typeof raw.title==="string"?raw.title.slice(0,160):"無題",label:typeof raw.label==="string"?raw.label.slice(0,180):"",savedAt:raw.savedAt,cursor};
}
export function normalizeBookmarks(raw){
 if(!Array.isArray(raw))return [];
 const seen=new Set();
 return raw.map(normalizeBookmark).filter(Boolean).sort((a,b)=>b.savedAt.localeCompare(a.savedAt)).filter(b=>{if(seen.has(b.memoId))return false;seen.add(b.memoId);return true;}).slice(0,MAX_BOOKMARKS);
}
export function readBookmarks(storage){
 try{return normalizeBookmarks(JSON.parse(storage.getItem(BOOKMARK_KEY)??"[]"));}catch{return [];}
}
export function putBookmark(previous,bookmark){return normalizeBookmarks([bookmark,...previous.filter(b=>b.memoId!==bookmark.memoId)]);}
export function cursorRange(cursor,value){
 if(!cursor||cursor.fingerprint!==fingerprint(value)||cursor.end>value.length)return null;
 return [cursor.start,cursor.end];
}
