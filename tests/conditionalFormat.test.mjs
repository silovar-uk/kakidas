import test from "node:test";
import assert from "node:assert/strict";
import { matchesFormat, normalizeFormatRules, resolveFormat, upsertQuickFormat, splitQuickKeywords, applyQuickBatch } from "../src/lib/conditionalFormat.js";
const rule=(patch={})=>({id:"r",enabled:true,memoId:null,target:"outline",operator:"contains",keyword:"TODO",caseSensitive:false,style:{color:"#285b98"},...patch});
test("literal, normalized matching; no empty or disabled matches",()=>{
  assert.equal(matchesFormat("ＴＯＤＯ：確認",rule()),true);
  assert.equal(matchesFormat("todo",rule({caseSensitive:true})),false);
  assert.equal(matchesFormat("anything",rule({keyword:" "})),false);
  assert.equal(matchesFormat("TODO",rule({enabled:false})),false);
  assert.equal(matchesFormat(" ",rule({operator:"notContains"})),false);
  assert.equal(matchesFormat("a.b",rule({keyword:"a.b"})),true);
  assert.equal(matchesFormat("axb",rule({keyword:"a.b"})),false);
});
test("operators",()=>{
  assert.equal(matchesFormat("TODO: next",rule({operator:"startsWith"})),true);
  assert.equal(matchesFormat("before TODO",rule({operator:"startsWith"})),false);
  assert.equal(matchesFormat("ＴＯＤＯ",rule({operator:"equals"})),true);
  assert.equal(matchesFormat("TODO!",rule({operator:"equals"})),false);
  assert.equal(matchesFormat("next",rule({operator:"notContains"})),true);
});
test("memo precedence, independent property composition, and target isolation",()=>{
  const rules=[rule(),rule({id:"2",style:{backgroundColor:"#fff3d6",color:"#000000"}}),rule({id:"3",memoId:"m",style:{color:"#a03932"}}),rule({id:"4",target:"paragraphBody",style:{fontWeight:700}})];
  assert.deepEqual(resolveFormat(rules,"TODO","outline","m"),{color:"#a03932",backgroundColor:"#fff3d6"});
  assert.deepEqual(resolveFormat(rules,"TODO","outline","other"),{color:"#285b98",backgroundColor:"#fff3d6"});
  assert.deepEqual(resolveFormat(rules,"TODO","paragraphBody","m"),{fontWeight:700});
  assert.deepEqual(resolveFormat(rules,"done","outline","m"),{});
});
test("invalid stored data, duplicate IDs and unsafe colors are rejected",()=>{
  assert.deepEqual(normalizeFormatRules(null),[]);
  assert.deepEqual(normalizeFormatRules([null,rule({keyword:" "}),rule({style:{color:"url(x)"}})]),[]);
  assert.deepEqual(normalizeFormatRules([rule(),rule()]),[rule()]);
});

test("quick formatting creates an immediately effective rule and updates normalized duplicates",()=>{
  const input={id:"quick",keyword:" ＴＯＤＯ ",memoId:null,target:"outline",property:"backgroundColor",color:"#fff3d6"};
  const existing=[rule({id:"broad",keyword:"TO",style:{backgroundColor:"#000000"}}),rule({id:"r",style:{color:"#285b98"}})];
  const next=upsertQuickFormat(existing,input);
  assert.equal(next.length,2);
  assert.equal(next[0].id,"r");
  assert.deepEqual(resolveFormat(next,"TODO","outline","m"),{color:"#285b98",backgroundColor:"#fff3d6"});
  const local=upsertQuickFormat(next,{...input,id:"local",memoId:"m",color:"#ffffff"});
  assert.equal(local.length,3);
  assert.equal(resolveFormat(local,"TODO","outline","m").backgroundColor,"#ffffff");
  assert.equal(resolveFormat(local,"TODO","outline","other").backgroundColor,"#fff3d6");
  assert.throws(()=>upsertQuickFormat(next,{...input,keyword:" "}));
  assert.throws(()=>upsertQuickFormat(next,{...input,color:"url(x)"}));
  assert.throws(()=>upsertQuickFormat(Array.from({length:200},(_,i)=>rule({id:String(i),keyword:"old"+i})),input));
});

test("bulk keyword parsing is explicit and normalized duplicates are removed",()=>{
  assert.deepEqual(splitQuickKeywords("仮説、根拠"),["仮説、根拠"]);
  assert.deepEqual(splitQuickKeywords("仮説、根拠, ＴＯＤＯ;todo；\n結論",true),["仮説","根拠","ＴＯＤＯ","結論"]);
});
test("batch updates are atomic in memory and preserve other rule properties",()=>{
  const base=[rule({keyword:"仮説"})];
  const input={id:"new",keyword:"仮説",memoId:null,target:"outline",property:"backgroundColor",color:"#fff3d6"};
  const next=applyQuickBatch(base,[input,{...input,id:"second",keyword:"根拠"}]);
  assert.equal(next.length,2);
  assert.equal(resolveFormat(next,"仮説","outline","m").color,"#285b98");
  assert.throws(()=>applyQuickBatch(base,[input,{...input,color:"invalid"}]));
  assert.equal(base[0].style.backgroundColor,undefined);
});
