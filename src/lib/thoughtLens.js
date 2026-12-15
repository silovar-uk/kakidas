/** Read-only graph projection. Exact bindings and URL normalization are supplied by existing Kakidas logic. */
export function buildThoughtLens(rows,entries,bindings,rowId,urlKey){
 const live=entries.filter(entry=>entry.deleted_at===null);
 const liveIds=new Set(live.map(entry=>entry.id));
 const outline=rows.filter(row=>liveIds.has(row.id)&&row.kind==="sentence");
 const byId=new Map(outline.map(row=>[row.id,row]));
 const row=byId.get(rowId);if(!row)return null;
 const parent=byId.get(row.parent_id)??null;
 const children=outline.filter(r=>r.parent_id===rowId&&r.id!==rowId);
 const byParent=new Map();
 for(const item of outline){const list=byParent.get(item.parent_id)??[];list.push(item);byParent.set(item.parent_id,list);}
 const seen=new Set([rowId]),stack=[...children];let descendants=0,openDescendants=0;
 while(stack.length){const child=stack.pop();if(seen.has(child.id))continue;seen.add(child.id);descendants++;if(!child.is_completed)openDescendants++;for(const next of byParent.get(child.id)??[])stack.push(next);}
 const paragraphs=(bindings.paragraphsByRowId.get(rowId)??[]).filter(p=>liveIds.has(p.id)&&p.kind==="paragraph");
 const key=urlKey(row.link_url);
 const references=key?live.filter(r=>r.kind==="word"&&urlKey(r.link_url)===key):[];
 const duplicateHeading=!!row.content.trim()&&outline.some(r=>r.id!==rowId&&r.content.trim()===row.content.trim());
 return {row,parent,children,descendants,openDescendants,paragraphs,references,duplicateHeading};
}
