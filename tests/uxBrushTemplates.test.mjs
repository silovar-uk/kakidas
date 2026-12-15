import test from "node:test";
import assert from "node:assert/strict";
import {TEMPLATES,templateFromSlash,templateFromCommand} from "../src/lib/outlineTemplates.js";
import {BRUSH_KEY,readBrush,normalizeBrush,brushInput} from "../src/lib/colorBrush.js";
import {rankCommands,COMMANDS} from "../src/lib/commandRegistry.js";
test("only exact slash aliases expand",()=>{
 assert.equal(templateFromSlash("／守破離").id,"shuhari");assert.equal(templateFromSlash("/argument").id,"argument");
 assert.equal(templateFromSlash("/論証を調べる"),null);assert.equal(templateFromSlash("論証"),null);
 assert.deepEqual(templateFromSlash("/論証").items.map(i=>i.content),["主張","根拠","論拠","反証","追加検証"]);
});
test("all templates have valid relative depths and searchable commands",()=>{
 for(const t of TEMPLATES){assert.equal(t.items[0].depth,0);t.items.forEach((item,i)=>{assert.ok(item.content.trim());if(i)assert.ok(item.depth<=t.items[i-1].depth+1);});assert.equal(templateFromCommand("template-"+t.id),t);assert.ok(rankCommands(COMMANDS,t.name).some(c=>c.id==="template-"+t.id));}
});
test("brush validation, scope and target",()=>{
 const b={property:"borderColor",color:"#A03932",memoOnly:true};
 assert.deepEqual(readBrush({getItem:key=>key===BRUSH_KEY?JSON.stringify(b):null}),{...b,color:"#a03932"});
 assert.equal(normalizeBrush({...b,color:"red"}),null);
 assert.deepEqual(brushInput(b,{keyword:"反証",memoId:"m2",target:"outline"}),{keyword:"反証",memoId:"m2",target:"outline",property:"borderColor",color:"#A03932"});
 assert.equal(brushInput({...b,memoOnly:false},{keyword:"仮説",memoId:"m2",target:"paragraphBody"}).memoId,null);
 assert.equal(brushInput(b,{keyword:"",memoId:"m2",target:"outline"}),null);
});
