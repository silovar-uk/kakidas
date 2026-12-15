import test from "node:test";
import assert from "node:assert/strict";
import {buildThoughtLens} from "../src/lib/thoughtLens.js";
const row=(id,parent_id=null,extras={})=>({id,parent_id,kind:"sentence",content:id,deleted_at:null,is_completed:false,link_url:"",...extras});
const rows=[row("root",null,{link_url:"https://example.com/a"}),row("child","root"),row("grand","child",{is_completed:true}),row("other"),row("gone","root",{deleted_at:"2026"})];
const paragraph={...row("p"),kind:"paragraph"},ref={...row("r"),kind:"word",link_url:"https://example.com/a"},wrong={...row("w"),kind:"word",link_url:"https://example.com/b"};
const entries=[...rows,paragraph,ref,wrong];const bindings={paragraphsByRowId:new Map([["root",[paragraph]]])};
test("lens uses explicit bindings and direct URL, never unrelated entries",()=>{
 const m=buildThoughtLens(rows,entries,bindings,"root",v=>v);
 assert.deepEqual(m.children.map(r=>r.id),["child"]);assert.equal(m.descendants,2);assert.equal(m.openDescendants,1);
 assert.deepEqual(m.paragraphs,[paragraph]);assert.deepEqual(m.references,[ref]);
 assert.equal(buildThoughtLens(rows,entries,bindings,"gone",v=>v),null);
 assert.equal(buildThoughtLens(rows,entries,bindings,"grand",v=>v).parent.id,"child");
});
test("cycles terminate and duplicate headings are reported, not guessed",()=>{
 const cyclic=[row("a","b",{content:"same"}),row("b","a",{content:"same"})];
 const m=buildThoughtLens(cyclic,cyclic,{paragraphsByRowId:new Map()},"a",v=>v);
 assert.equal(m.descendants,1);assert.equal(m.duplicateHeading,true);assert.deepEqual(m.paragraphs,[]);
});
