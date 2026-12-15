import test from "node:test";
import assert from "node:assert/strict";
import { COMMANDS, rankCommands, rememberCommand, readCommandHistory, HISTORY_KEY } from "../src/lib/commandRegistry.js";
test("command IDs are unique",()=>assert.equal(new Set(COMMANDS.map(c=>c.id)).size,COMMANDS.length));
test("Japanese aliases and normalized multiword query",()=>{
 assert.equal(rankCommands(COMMANDS,"カラー")[0].id,"color");
 assert.equal(rankCommands(COMMANDS,"段落 grow")[0].id,"grow");
 assert.equal(rankCommands(COMMANDS,"ＰＲＥＶＩＥＷ")[0].id,"seisho");
 assert.deepEqual(rankCommands(COMMANDS,"無関係な文字"),[]);
});
test("context and recent ordering do not hide commands",()=>{
 const ranked=rankCommands(COMMANDS,"",["margin","color"],["grow"]);
 assert.equal(ranked[0].id,"grow");assert.equal(ranked[1].id,"margin");
 assert.equal(ranked.length,COMMANDS.length);
});
test("history is bounded, unique, and invalid storage is ignored",()=>{
 assert.deepEqual(rememberCommand(["grow","color"],"color"),["color","grow"]);
 assert.equal(rememberCommand(COMMANDS.map(c=>c.id),"color").length,8);
 assert.deepEqual(readCommandHistory({getItem:key=>key===HISTORY_KEY?'["bad","grow","grow","color"]':null}),["grow","color"]);
 assert.deepEqual(readCommandHistory({getItem:()=>"{bad"}),[]);
});
