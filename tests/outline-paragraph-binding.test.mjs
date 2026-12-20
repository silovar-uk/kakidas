import test from "node:test";
import assert from "node:assert/strict";
import { getOutlineBindings, outlineHeadingText } from "../src/lib/outlineBinding.ts";
const row=(id,content,extra={})=>({id,memo_id:"m",kind:"sentence",content,deleted_at:null,...extra});
const paragraph=(id,heading,extra={})=>({id,memo_id:"m",kind:"paragraph",heading,content:"本文",deleted_at:null,...extra});
test("explicit ID survives duplicate names, rename and multiple paragraphs",()=>{
  const a=row("a","# **新タイトル**"),b=row("b","# **新タイトル**");
  const p=paragraph("p","旧見出し",{outline_row_id:"b"}),q=paragraph("q","",{outline_row_id:"b"});
  const bindings=getOutlineBindings([a,b,p,q]);
  assert.equal(bindings.rowByParagraphId.get("p").id,"b");
  assert.deepEqual(bindings.paragraphsByRowId.get("b").map(p=>p.id),["p","q"]);
  assert.equal(outlineHeadingText(b.content),"新タイトル");
});
test("legacy matches remain unique, explicit unlink never rematches",()=>{
  const a=row("a","題"), p=paragraph("p","題"), q=paragraph("q","題",{outline_row_id:""});
  assert.equal(getOutlineBindings([a,p,q]).rowByParagraphId.get("p").id,"a");
  assert.equal(getOutlineBindings([a,p,q]).rowByParagraphId.has("q"),false);
  assert.equal(getOutlineBindings([a,row("b","題"),p,q]).rowByParagraphId.size,0);
});
test("missing/deleted/cross-memo targets do not rebind or remove bodies",()=>{
  const p=paragraph("p","題",{outline_row_id:"a"}),b=row("b","題");
  assert.equal(getOutlineBindings([p,b]).rowByParagraphId.size,0);
  assert.equal(getOutlineBindings([p,b,row("a","題",{deleted_at:"deleted"})]).rowByParagraphId.size,0);
  assert.equal(getOutlineBindings([p,b,row("a","題",{memo_id:"other"})]).rowByParagraphId.size,0);
  assert.equal(p.content,"本文");
  assert.equal(getOutlineBindings([p,b,row("a","復元")]).rowByParagraphId.get("p").id,"a");
});
