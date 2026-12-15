/** A branch is a text/structure copy, not a copy of evidence or completion. */
export const MAX_BRANCH_ROWS=80;
const liveRows=entries=>entries.filter(r=>r.deleted_at===null&&r.kind==="sentence");
const cmp=(a,b)=>a.sort_order-b.sort_order||a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id);
export function buildBranchSource(entries,sourceId){
 const rows=liveRows(entries),root=rows.find(r=>r.id===sourceId);
 if(!root)return null;
 const byParent=new Map();
 for(const row of rows){const siblings=byParent.get(row.parent_id)??[];siblings.push(row);byParent.set(row.parent_id,siblings);}
 for(const siblings of byParent.values())siblings.sort(cmp);
 const result=[],seen=new Set(),stack=[{row:root,depth:0}];
 while(stack.length){const {row,depth}=stack.pop();if(seen.has(row.id))continue;seen.add(row.id);result.push({id:row.id,depth,content:row.content});for(const child of [...(byParent.get(row.id)??[])].reverse())stack.push({row:child,depth:depth+1});}
 const stamp=JSON.stringify(result.map(item=>[item.id,item.depth,item.content,rows.find(r=>r.id===item.id)?.parent_id]));
 return {sourceId,parentId:root.parent_id,rows:result,stamp};
}
export function makeBranchItems(source,name,values){
 const clean=name.trim();
 if(!clean||clean.length>32||/[【】\r\n]/u.test(clean))throw new Error("別案名を1〜32文字で入力してください（【】・改行不可）。");
 if(!source||!source.rows.length||source.rows.length>MAX_BRANCH_ROWS||values.length!==source.rows.length)throw new Error("分岐は80行までです。");
 if(values.some(v=>typeof v!=="string"||!v.trim()||v.length>20000))throw new Error("空欄を埋めてください（各行20,000文字まで）。");
 return source.rows.map((row,i)=>({depth:row.depth,content:"【"+clean+"】"+values[i].trim()}));
}
export function assertBranchGuard(entries,items,parentId,guard){
 const source=buildBranchSource(entries,guard.sourceId);
 if(!source||source.stamp!==guard.stamp||source.parentId!==parentId)throw new Error("元の枝が変更されました。閉じて開き直してください。");
 if(items.length!==source.rows.length||items.some((item,i)=>item.depth!==source.rows[i].depth))throw new Error("別案の階層が元の枝と一致しません。");
 // Exact heading collisions can break pre-existing paragraph bindings.
 const names=new Set(entries.filter(r=>r.deleted_at===null&&(r.kind==="sentence"||r.kind==="paragraph")).map(r=>(r.kind==="sentence"?r.content:r.heading).trim()));
 if(items.some(item=>names.has(item.content.trim())))throw new Error("同じ見出しが既にあります。別案名または本文を変えてください。");
 return source;
}
const roles=["主張","根拠","論拠","反証"];
const placeholder=/^(?:[-—…・.。\s]*|TODO|TBD|未記入|未検討|未確認|要検証|なし|未定|検討中|（未記入）|\(未記入\))$/iu;
function parseRole(text){
 const value=text.trim().replace(/^【[^】]+】/u,"").trim();
 const match=value.match(/^(主張|根拠|論拠|反証)(?:\s*[：:｜|]\s*(.*))?$/su);
 return match?{role:match[1],body:(match[2]??"").trim()}:null;
}
const substantive=value=>!placeholder.test(value.trim().replace(/^【[^】]+】/u,"").trim())&&!parseRole(value);
export function checkArgument(entries,sourceId=null){
 const rows=liveRows(entries);
 const root=sourceId?rows.find(r=>r.id===sourceId):null;
 if(sourceId&&!root)return null;
 const direct=rows.filter(r=>r.parent_id===sourceId);
 // A selected explicit role is checked together with its direct children.
 const candidates=root&&parseRole(root.content)?[root,...direct]:direct;
 const result=roles.map(role=>{
  const matches=candidates.filter(r=>parseRole(r.content)?.role===role);
  const filled=matches.some(r=>{
   const body=parseRole(r.content)?.body??"";
   return !!body&&!placeholder.test(body)||rows.some(child=>child.parent_id===r.id&&substantive(child.content));
  });
  return {role,required:role!=="反証",status:!matches.length?"missing":filled?"filled":"empty",rowIds:matches.map(r=>r.id)};
 });
 return {scope:root?.content??"メモの最上位",roles:result,requiredFilled:result.filter(r=>r.required&&r.status==="filled").length};
}
