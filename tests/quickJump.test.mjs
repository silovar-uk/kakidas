import test from "node:test";
import assert from "node:assert/strict";
import {buildJumpRows,rankJumpTargets} from "../src/lib/quickJump.js";
const rows=[{id:"a",parent_id:null,content:"市場性",outline_number:"1",deleted_at:null},{id:"b",parent_id:"a",content:"市場規模",outline_number:"1.1",deleted_at:null},{id:"c",parent_id:"a",content:"",deleted_at:null},{id:"d",parent_id:"b",content:"顧客ニーズ",outline_number:"1.1.1",deleted_at:null},{id:"x",parent_id:null,content:"削除",deleted_at:"2026"}];
test("jump index includes ancestors and excludes blank/deleted entries",()=>{const targets=buildJumpRows(rows);assert.deepEqual(targets.map(t=>t.id),["a","b","d"]);assert.equal(targets[2].detail,"市場性 › 市場規模");assert.equal(rankJumpTargets(targets,"市場性 顧客")[0].id,"d");});
test("normalization and title matches take precedence",()=>{const targets=[{id:"a",kind:"memo",label:"資料",detail:"#ＡＩ",updatedAt:"2025"},{id:"b",kind:"memo",label:"AI事業",detail:"",updatedAt:"2024"}];assert.equal(rankJumpTargets(targets,"ａｉ")[0].id,"b");assert.equal(rankJumpTargets(targets,"")[0].id,"a");assert.deepEqual(rankJumpTargets(targets,"不明"),[]);});
test("cyclic parent links do not hang",()=>{const result=buildJumpRows([{...rows[0],parent_id:"b"},rows[1]]);assert.equal(result.length,2);});
