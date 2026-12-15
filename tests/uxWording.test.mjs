import test from "node:test";
import assert from "node:assert/strict";
import {COMMANDS,rankCommands} from "../src/lib/commandRegistry.js";
test("visible command labels describe the actual action",()=>{
 const labels=Object.fromEntries(COMMANDS.map(c=>[c.id,c.label]));
 assert.equal(labels["thought-lens"],"関連項目を表示");
 assert.equal(labels["bookmark-save"],"作業位置を保存");
 assert.equal(labels["bookmark-resume"],"前回の作業に戻る");
 assert.equal(labels["thought-branch"],"別案を作成");
 assert.equal(labels["logic-check"],"論証の記入チェック");
 assert.equal(labels.jump,"メモ・論点検索");
 assert.equal(labels["template-shuhari"],"守破離テンプレートを挿入");
 assert.ok(COMMANDS.every(c=>!/(思考のレンズ|色の筆|思考のしおり|瞬間移動)/.test(c.label)));
});
test("both new terminology and old search aliases locate the same action",()=>{
 assert.ok(rankCommands(COMMANDS,"関連項目").some(c=>c.id==="thought-lens"));
 assert.ok(rankCommands(COMMANDS,"作業位置").some(c=>c.id==="bookmark-save"));
 assert.ok(rankCommands(COMMANDS,"レンズ").some(c=>c.id==="thought-lens"));
 assert.ok(rankCommands(COMMANDS,"しおり").some(c=>c.id==="bookmark-resume"));
});
