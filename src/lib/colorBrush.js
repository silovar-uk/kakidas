import {isHexColor} from "./conditionalFormat.js";
export const BRUSH_KEY="kakidas.color-brush.v1";
export function normalizeBrush(raw){
 if(!raw||!["backgroundColor","color","borderColor"].includes(raw.property)||!isHexColor(raw.color)||typeof raw.memoOnly!=="boolean")return null;
 return {property:raw.property,color:raw.color.toLowerCase(),memoOnly:raw.memoOnly};
}
export function readBrush(storage){
 try{return normalizeBrush(JSON.parse(storage.getItem(BRUSH_KEY)??"null"));}catch{return null;}
}
export function brushInput(brush,selection){
 if(!normalizeBrush(brush)||!selection.keyword.trim()||!selection.memoId)return null;
 return {keyword:selection.keyword,memoId:brush.memoOnly?selection.memoId:null,target:selection.target,property:brush.property,color:brush.color};
}
