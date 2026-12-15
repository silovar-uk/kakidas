import { normalizeQuery } from "./commandRegistry.js";
export function buildJumpRows(rows){
 const byId=new Map(rows.map(r=>[r.id,r]));
 return rows.filter(r=>r.deleted_at===null && r.content.trim()).map(row=>{
  const ancestors=[];const seen=new Set([row.id]);let parent=byId.get(row.parent_id);
  while(parent&&!seen.has(parent.id)){seen.add(parent.id);ancestors.unshift(parent.content);parent=byId.get(parent.parent_id);}
  const label=row.content.replace(/\*\*/g,"");
  return {id:row.id,kind:"row",label:(row.outline_number?row.outline_number+"　":"")+label,detail:ancestors.join(" › ")||"アウトライン",updatedAt:""};
 });
}
export function rankJumpTargets(targets,query){
 const terms=normalizeQuery(query).split(/\s+/).filter(Boolean);
 return targets.map((target,index)=>{
  const title=normalizeQuery(target.label),detail=normalizeQuery(target.detail);
  if(!terms.every(t=>title.includes(t)||detail.includes(t)))return null;
  return {target,index,score:terms.reduce((sum,t)=>sum+(title.startsWith(t)?30:title.includes(t)?15:1),0)};
 }).filter(Boolean).sort((a,b)=>b.score-a.score || (a.target.kind==="memo"&&b.target.kind==="memo"?b.target.updatedAt.localeCompare(a.target.updatedAt):0)||a.index-b.index).map(x=>x.target);
}
